import {
  DEFAULT_PROJECT_CALENDAR,
  DEFAULT_PROJECT_SETTINGS,
  TASK_COLORS,
  type CustomFieldDefinition,
  type CustomFieldValue,
  type Dependency,
  type DependencyType,
  type ISODate,
  type Member,
  type Project,
  type ProjectSnapshot,
  type Task,
  type TaskType,
} from '../domain/types';
import {
  addDaysISO,
  formatJapaneseWeekday,
  fromDayIndex,
  getDayCalendarMeta,
  getDayOfWeekFromIndex,
  isValidISODate,
  parseISOParts,
  todayISODate,
  toDayIndex,
} from '../domain/dateUtils';
import { buildComputedRows, buildWbsNumberMap } from '../domain/wbs';
import { calculateCriticalPath } from '../domain/criticalPath';
import { wouldCreateCycle } from '../domain/scheduler';
import { formatCustomFieldValue } from '../domain/customFields';
import { formatVarianceDays } from '../domain/variance';
import { generateId } from '../domain/id';
import { triggerFileDownload } from './jsonIO';

type ExcelJSModule = typeof import('exceljs');

async function loadExcelJS(): Promise<ExcelJSModule> {
  const mod = await import('exceljs');
  return (mod as unknown as { default?: ExcelJSModule }).default ?? mod;
}

function hexToArgb(hex: string, alpha = 'FF'): string {
  const cleaned = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `${alpha}${cleaned.toUpperCase()}`;
  }
  return `${alpha}4F46E5`;
}

/** 淡色化した ARGB を生成（未完了バー部分用） */
function lightenHexToArgb(hex: string, factor = 0.58): string {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return 'FFC7D2FE';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const lr = Math.round(r + (255 - r) * factor);
  const lg = Math.round(g + (255 - g) * factor);
  const lb = Math.round(b + (255 - b) * factor);
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `FF${toHex(lr)}${toHex(lg)}${toHex(lb)}`.toUpperCase();
}

export interface ExcelExportOptions {
  includeBaselineRows?: boolean;
  includeGanttGrid?: boolean;
  maxGanttDays?: number;
}

/**
 * プロジェクトスナップショットから書式・ガント帯・A3横向き印刷設定付きの .xlsx バイナリを生成する（S2）
 */
export async function exportProjectToExcelBuffer(
  snapshot: ProjectSnapshot,
  options: ExcelExportOptions = {}
): Promise<ArrayBuffer> {
  const ExcelJS = await loadExcelJS();
  const { project, tasks, dependencies } = snapshot;
  const includeBaselineRows = options.includeBaselineRows ?? false;
  const includeGanttGrid = options.includeGanttGrid ?? true;
  const maxGanttDays = options.maxGanttDays ?? 180;

  const memberMap = new Map(project.members.map((m) => [m.id, m.name]));
  const wbsMap = buildWbsNumberMap(tasks);
  const cpm = calculateCriticalPath(tasks, dependencies, project.settings, {
    calendar: project.calendar,
    members: project.members,
  });
  const rows = buildComputedRows(
    tasks,
    { search: '', assigneeId: 'all', status: 'all', onlyCritical: false, customFilters: [] },
    cpm,
    project.settings,
    todayISODate(),
    {
      ignoreCollapse: true,
      calendar: project.calendar,
      members: project.members,
      customFieldDefs: project.customFieldDefs,
    }
  );

  // 先行タスク表現マップ
  const predMap = new Map<string, string[]>();
  for (const dep of dependencies) {
    const fromWbs = wbsMap.get(dep.fromTaskId);
    if (!fromWbs) continue;
    const lagStr = dep.lagDays > 0 ? `+${dep.lagDays}` : dep.lagDays < 0 ? `${dep.lagDays}` : '';
    const token = `${fromWbs}${dep.type}${lagStr}`;
    const list = predMap.get(dep.toTaskId);
    if (list) list.push(token);
    else predMap.set(dep.toTaskId, [token]);
  }

  const customFieldDefs = [...(project.customFieldDefs ?? [])].sort((a, b) => a.order - b.order);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Guntt';
  wb.created = new Date();

  const ws = wb.addWorksheet('工程表', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }],
    pageSetup: {
      paperSize: 8 as unknown as number, // A3
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // 左テーブル列定義
  const fixedHeaders: Array<{ header: string; width: number }> = [
    { header: 'WBS', width: 9 },
    { header: 'タスク名', width: 32 },
    { header: '種別', width: 10 },
    { header: '担当者', width: 16 },
    { header: '開始日', width: 12 },
    { header: '終了日', width: 12 },
    { header: '営業日', width: 8 },
    { header: '予実差', width: 9 },
    { header: '進捗率', width: 9 },
    { header: '見積工数(h)', width: 11 },
    { header: '先行タスク', width: 14 },
    { header: 'メモ', width: 22 },
  ];
  const cfHeaders = customFieldDefs.map((d) => ({ header: `CF:${d.name}`, width: 13 }));
  const leftHeaders = [...fixedHeaders, ...cfHeaders];
  const leftColCount = leftHeaders.length;

  // ガント領域の日付範囲
  let ganttStartIdx = toDayIndex(todayISODate());
  let ganttDaysCount = 0;
  if (includeGanttGrid && rows.length > 0) {
    let minIdx = Infinity;
    let maxIdx = -Infinity;
    for (const r of rows) {
      minIdx = Math.min(minIdx, toDayIndex(r.startDate));
      maxIdx = Math.max(maxIdx, toDayIndex(r.endDate));
      if (includeBaselineRows && r.task.baselineStartDate && r.task.baselineEndDate) {
        minIdx = Math.min(minIdx, toDayIndex(r.task.baselineStartDate));
        maxIdx = Math.max(maxIdx, toDayIndex(r.task.baselineEndDate));
      }
    }
    if (Number.isFinite(minIdx) && Number.isFinite(maxIdx)) {
      ganttStartIdx = minIdx - 1;
      ganttDaysCount = Math.min(maxGanttDays, Math.max(7, maxIdx - ganttStartIdx + 3));
    }
  }

  // 列幅設定
  for (let c = 1; c <= leftColCount; c++) {
    ws.getColumn(c).width = leftHeaders[c - 1].width;
  }
  for (let d = 0; d < ganttDaysCount; d++) {
    ws.getColumn(leftColCount + 1 + d).width = 3.2;
  }

  const thinBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    left: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    right: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
  };

  // 2 段ヘッダー（Row 1: プロジェクト名 & 年月, Row 2: 列名 & 日・曜日）
  ws.getRow(1).height = 20;
  ws.getRow(2).height = 28;

  ws.mergeCells(1, 1, 1, leftColCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `${project.name} — ガント工程表 (${todayISODate()})`;
  titleCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

  for (let c = 1; c <= leftColCount; c++) {
    const cell = ws.getCell(2, c);
    cell.value = leftHeaders[c - 1].header;
    cell.font = { bold: true, size: 10, color: { argb: 'FF1E293B' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  }

  // 右ガント領域の 2 段日付ヘッダー
  const dayMetas: Array<{ iso: ISODate; kind: string }> = [];
  if (ganttDaysCount > 0) {
    let curMonthKey = '';
    let monthStartCol = leftColCount + 1;
    let monthLabel = '';

    const flushMonth = (endCol: number) => {
      if (!curMonthKey || endCol < monthStartCol) return;
      if (endCol > monthStartCol) {
        ws.mergeCells(1, monthStartCol, 1, endCol);
      }
      const mCell = ws.getCell(1, monthStartCol);
      mCell.value = monthLabel;
      mCell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      mCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
      mCell.alignment = { vertical: 'middle', horizontal: 'center' };
      mCell.border = thinBorder;
    };

    for (let d = 0; d < ganttDaysCount; d++) {
      const col = leftColCount + 1 + d;
      const dayIdx = ganttStartIdx + d;
      const iso = fromDayIndex(dayIdx);
      const [y, m, day] = parseISOParts(iso);
      const dow = getDayOfWeekFromIndex(dayIdx);
      const meta = getDayCalendarMeta(iso, project.settings, project.calendar);
      dayMetas.push({ iso, kind: meta.kind });

      const mk = `${y}-${m}`;
      if (mk !== curMonthKey) {
        flushMonth(col - 1);
        curMonthKey = mk;
        monthStartCol = col;
        monthLabel = `${y}/${m}`;
      }

      const dCell = ws.getCell(2, col);
      dCell.value = `${day}\n${meta.kind === 'special_workday' ? '出' : formatJapaneseWeekday(dow)}`;
      dCell.font = {
        size: 8,
        bold: meta.kind === 'holiday' || meta.kind === 'special_holiday',
        color: {
          argb:
            meta.kind === 'holiday' || dow === 0
              ? 'FFBE123C'
              : meta.kind === 'special_holiday'
                ? 'FFB45309'
                : dow === 6
                  ? 'FF1D4ED8'
                  : 'FF334155',
        },
      };
      dCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb:
            meta.kind === 'special_holiday'
              ? 'FFFEF3C7'
              : meta.kind === 'holiday'
                ? 'FFFFE4E6'
                : meta.kind === 'weekend'
                  ? 'FFF1F5F9'
                  : 'FFF8FAFC',
        },
      };
      dCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      dCell.border = thinBorder;
    }
    flushMonth(leftColCount + ganttDaysCount);
  }

  // データ行書き込み
  let excelRowIdx = 3;

  const paintGanttRow = (
    rIdx: number,
    barStart: ISODate,
    barEnd: ISODate,
    progressPct: number,
    colorHex: string,
    isMilestone: boolean,
    isBaseline = false
  ) => {
    if (ganttDaysCount === 0) return;
    const sIdx = toDayIndex(barStart);
    const eIdx = toDayIndex(barEnd);
    const span = Math.max(1, eIdx - sIdx + 1);
    const doneDays = Math.round((span * progressPct) / 100);
    const strongArgb = isBaseline ? 'FF94A3B8' : hexToArgb(colorHex);
    const lightArgb = isBaseline ? 'FFCBD5E1' : lightenHexToArgb(colorHex, 0.6);

    for (let d = 0; d < ganttDaysCount; d++) {
      const col = leftColCount + 1 + d;
      const dayIdx = ganttStartIdx + d;
      const meta = dayMetas[d];
      const cell = ws.getCell(rIdx, col);
      cell.border = thinBorder;

      if (dayIdx >= sIdx && dayIdx <= eIdx) {
        if (isMilestone) {
          cell.value = '◆';
          cell.font = { bold: true, size: 10, color: { argb: 'FFD97706' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        } else {
          const offsetInBar = dayIdx - sIdx;
          const isDonePart = !isBaseline && offsetInBar < doneDays;
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isDonePart ? strongArgb : lightArgb },
          };
        }
      } else if (meta.kind === 'special_holiday') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
      } else if (meta.kind === 'holiday') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
      } else if (meta.kind === 'weekend') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    }
  };

  for (const row of rows) {
    const isSummary = row.effectiveType === 'summary';
    const isMilestone = row.effectiveType === 'milestone';
    const assignees = row.task.assigneeIds
      .map((id) => memberMap.get(id))
      .filter((v): v is string => Boolean(v))
      .join('; ');
    const preds = (predMap.get(row.task.id) ?? []).join('; ');
    const cfValues = customFieldDefs.map((def) => {
      const val = row.task.customFields?.[def.id];
      if (val === undefined || val === null || val === '') return '';
      if (Array.isArray(val) && val.length === 0) return '';
      return formatCustomFieldValue(val, def);
    });

    const values: Array<string | number> = [
      row.wbsNumber,
      `${'  '.repeat(row.depth)}${row.task.title}`,
      row.effectiveType,
      assignees,
      row.startDate,
      row.endDate,
      isMilestone ? 0 : row.workingDays,
      formatVarianceDays(row.endVarianceDays),
      row.progress / 100,
      row.task.estimatedHours ?? '',
      preds,
      row.task.notes,
      ...cfValues,
    ];

    const r = ws.getRow(excelRowIdx);
    r.height = 20;

    values.forEach((v, idx) => {
      const cell = ws.getCell(excelRowIdx, idx + 1);
      cell.value = v;
      cell.border = thinBorder;
      cell.font = {
        size: 10,
        bold: isSummary,
        color:
          idx === 7 && row.endVarianceDays !== null && row.endVarianceDays > 0
            ? { argb: 'FFDC2626' }
            : idx === 7 && row.endVarianceDays !== null && row.endVarianceDays < 0
              ? { argb: 'FF059669' }
              : { argb: 'FF0F172A' },
      };
      if (isSummary) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      }
      if (idx === 1 && row.depth > 0) {
        cell.alignment = { vertical: 'middle', indent: row.depth };
      } else if (idx === 0 || idx === 2 || idx === 4 || idx === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (idx === 6 || idx === 7 || idx === 8 || idx === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle' };
      }
      if (idx === 8) {
        cell.numFmt = '0%';
      }
    });

    paintGanttRow(
      excelRowIdx,
      row.startDate,
      row.endDate,
      row.progress,
      row.resolvedColor,
      isMilestone,
      false
    );
    excelRowIdx++;

    if (
      includeBaselineRows &&
      !isSummary &&
      row.task.baselineStartDate &&
      row.task.baselineEndDate
    ) {
      const bRow = ws.getRow(excelRowIdx);
      bRow.height = 16;
      const bVals: Array<string | number> = [
        '',
        `${'  '.repeat(row.depth + 1)}└ 計画(基準線)`,
        'baseline',
        '',
        row.task.baselineStartDate,
        row.task.baselineEndDate,
        '',
        '',
        '',
        '',
        '',
        '',
        ...customFieldDefs.map(() => ''),
      ];
      bVals.forEach((v, idx) => {
        const cell = ws.getCell(excelRowIdx, idx + 1);
        cell.value = v;
        cell.font = { size: 8, italic: true, color: { argb: 'FF64748B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
        cell.border = thinBorder;
      });
      paintGanttRow(
        excelRowIdx,
        row.task.baselineStartDate,
        row.task.baselineEndDate,
        0,
        '#94a3b8',
        isMilestone,
        true
      );
      excelRowIdx++;
    }
  }

  // 左テーブルにオートフィルタ設定
  ws.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: Math.max(2, excelRowIdx - 1), column: leftColCount },
  };

  // シート 2: サマリー & メンバー
  const infoWs = wb.addWorksheet('サマリー・メンバー');
  infoWs.getColumn(1).width = 22;
  infoWs.getColumn(2).width = 30;
  infoWs.getColumn(3).width = 16;
  infoWs.getColumn(4).width = 16;

  infoWs.addRow(['プロジェクト名', project.name]);
  infoWs.addRow(['説明', project.description]);
  infoWs.addRow(['出力日', todayISODate()]);
  infoWs.addRow(['総タスク数', rows.length]);
  infoWs.addRow(['基準線ラベル', project.settings.baselineLabel ?? '未設定']);
  infoWs.addRow([]);
  const mHeader = infoWs.addRow(['メンバー名', '役割', '1日キャパ(h)', '個別休暇件数']);
  mHeader.font = { bold: true };
  for (const m of project.members) {
    infoWs.addRow([
      m.name,
      m.role ?? '',
      m.dailyCapacityHours ?? 8,
      m.leaves?.length ?? 0,
    ]);
  }

  const rawBuf = await wb.xlsx.writeBuffer();
  if (rawBuf instanceof ArrayBuffer) return rawBuf;
  const src = new Uint8Array(rawBuf as unknown as ArrayBufferLike);
  const copy = new Uint8Array(src.byteLength);
  copy.set(src);
  return copy.buffer;
}

export async function downloadProjectExcel(
  snapshot: ProjectSnapshot,
  fileName: string,
  options?: ExcelExportOptions
): Promise<void> {
  const buf = await exportProjectToExcelBuffer(snapshot, options);
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerFileDownload(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

/* ============================================================
 * Excel (.xlsx) 3 ステップ列マッピング取込ユーティリティ
 * ============================================================ */

export interface ExcelSheetPreview {
  name: string;
  rowCount: number;
  colCount: number;
  previewRows: string[][]; // 最大 20 行
}

export interface ExcelWorkbookInspection {
  sheets: ExcelSheetPreview[];
}

export interface ExcelColumnMapping {
  wbs: number | null;
  title: number | null;
  group1: number | null; // 大項目
  group2: number | null; // 中項目
  type: number | null;
  startDate: number | null;
  endDate: number | null;
  progress: number | null;
  assignee: number | null;
  predecessors: number | null;
  estimatedHours: number | null;
  notes: number | null;
}

export interface ExcelImportOptions {
  sheetName: string;
  headerRowIndex: number; // 0-based
  projectName: string;
  mapping: ExcelColumnMapping;
  customFieldColIndices: number[]; // 未マッピング列のうちカスタム項目として取り込む列インデックス
}

export interface ExcelImportResult {
  snapshot: ProjectSnapshot;
  warnings: string[];
  summary: {
    taskCount: number;
    summaryCount: number;
    dependencyCount: number;
    customFieldCount: number;
    memberCount: number;
  };
}

function cellValueToString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) {
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, '0');
    const d = String(raw.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((p) => p.text ?? '').join('');
    }
    if ('result' in obj && obj.result !== undefined) {
      return cellValueToString(obj.result);
    }
    if ('text' in obj && typeof obj.text === 'string') {
      return obj.text;
    }
  }
  return String(raw);
}

function normalizeExcelDate(raw: unknown, fallback: ISODate): { date: ISODate; valid: boolean } {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, '0');
    const d = String(raw.getUTCDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (isValidISODate(iso)) return { date: iso, valid: true };
  }
  // Excel シリアル値 (1899-12-30 基準)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    const epochMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
    const dt = new Date(epochMs);
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    if (isValidISODate(iso)) return { date: iso, valid: true };
  }

  const str = cellValueToString(raw).trim().replace(/\//g, '-');
  if (!str) return { date: fallback, valid: false };
  if (isValidISODate(str)) return { date: str, valid: true };

  const fullMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
  if (fullMatch) {
    const candidate = `${fullMatch[1]}-${fullMatch[2].padStart(2, '0')}-${fullMatch[3].padStart(2, '0')}`;
    if (isValidISODate(candidate)) return { date: candidate, valid: true };
  }

  const shortMatch = /^(\d{1,2})-(\d{1,2})$/.exec(str);
  if (shortMatch) {
    const year = parseISOParts(fallback)[0];
    const candidate = `${year}-${shortMatch[1].padStart(2, '0')}-${shortMatch[2].padStart(2, '0')}`;
    if (isValidISODate(candidate)) return { date: candidate, valid: true };
  }

  return { date: fallback, valid: false };
}

/**
 * Step 1 用: .xlsx ファイルを解析しシート一覧と先頭プレビュー行を返す
 */
export async function inspectExcelWorkbook(
  buffer: ArrayBuffer
): Promise<ExcelWorkbookInspection> {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheets: ExcelSheetPreview[] = [];

  wb.eachSheet((ws) => {
    const maxCols = Math.min(40, Math.max(1, ws.columnCount || 1));
    const maxPreview = Math.min(20, ws.rowCount || 0);
    const previewRows: string[][] = [];

    for (let r = 1; r <= maxPreview; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= maxCols; c++) {
        cells.push(cellValueToString(row.getCell(c).value).trim());
      }
      previewRows.push(cells);
    }

    sheets.push({
      name: ws.name,
      rowCount: ws.rowCount,
      colCount: maxCols,
      previewRows,
    });
  });

  if (sheets.length === 0) {
    throw new Error('Excel ファイル内に読み込めるシートが見つかりませんでした。');
  }

  return { sheets };
}

/**
 * Step 2 用: ヘッダー文字列配列から各フィールドの列インデックスを自動推定する
 */
export function guessExcelColumnMapping(headers: string[]): ExcelColumnMapping {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const used = new Set<number>();

  const pick = (patterns: RegExp[]): number | null => {
    for (let i = 0; i < norm.length; i++) {
      if (used.has(i) || !norm[i]) continue;
      if (patterns.some((re) => re.test(norm[i]))) {
        used.add(i);
        return i;
      }
    }
    return null;
  };

  return {
    wbs: pick([/^wbs$/, /wbs/, /^no\.?$/, /番号/]),
    group1: pick([/大項目/, /フェーズ/, /phase/, /カテゴリ/]),
    group2: pick([/中項目/, /機能群/, /サブ/]),
    title: pick([/タスク名/, /小項目/, /作業名/, /項目名/, /件名/, /title/, /task/, /name/]),
    type: pick([/種別/, /^type$/]),
    startDate: pick([/開始/, /start/, /着手/]),
    endDate: pick([/終了/, /完了予定/, /期限/, /end/, /finish/, /due/]),
    progress: pick([/進捗/, /progress/, /完了率/, /%$/]),
    assignee: pick([/担当/, /assignee/, /owner/, /member/, /責任者/]),
    predecessors: pick([/先行/, /依存/, /pred/, /dep/]),
    estimatedHours: pick([/見積/, /工数/, /時間/, /hours/, /effort/]),
    notes: pick([/メモ/, /備考/, /詳細/, /note/, /remark/, /comment/]),
  };
}

/**
 * Step 3 用: 指定シート・列マッピングで ProjectSnapshot を構築する
 */
export async function buildProjectFromExcelSheet(
  buffer: ArrayBuffer,
  options: ExcelImportOptions
): Promise<ExcelImportResult> {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.getWorksheet(options.sheetName);
  if (!ws) {
    throw new Error(`シート「${options.sheetName}」が見つかりません。`);
  }

  const { mapping, headerRowIndex, customFieldColIndices } = options;
  const headerExcelRow = ws.getRow(headerRowIndex + 1);
  const maxCol = Math.max(1, ws.columnCount || 1);
  const headers: string[] = [];
  for (let c = 1; c <= maxCol; c++) {
    headers.push(cellValueToString(headerExcelRow.getCell(c).value).trim());
  }

  if (mapping.title === null && mapping.group1 === null) {
    throw new Error('「タスク名」列（または「大項目」列）をマッピングしてください。');
  }

  const now = Date.now();
  const projectId = generateId('proj');
  const today = todayISODate();
  const warnings: string[] = [];

  // カスタム項目定義を作成（チェックされた未マッピング列）
  const customFieldCols: Array<{ colIdx: number; def: CustomFieldDefinition }> = [];
  for (const colIdx of customFieldColIndices) {
    const rawHeader = (headers[colIdx] ?? '').replace(/^cf:/i, '').trim();
    const cfName = rawHeader || `項目${colIdx + 1}`;
    customFieldCols.push({
      colIdx,
      def: {
        id: generateId('cf'),
        name: cfName,
        type: 'text',
        visibleInTable: true,
        columnWidth: 96,
        order: customFieldCols.length,
      },
    });
  }

  const membersByName = new Map<string, Member>();
  const ensureMember = (name: string): string => {
    const existing = membersByName.get(name);
    if (existing) return existing.id;
    const m: Member = {
      id: generateId('mem'),
      name,
      color: TASK_COLORS[membersByName.size % TASK_COLORS.length],
      leaves: [],
      dailyCapacityHours: 8,
    };
    membersByName.set(name, m);
    return m.id;
  };

  const tasks: Task[] = [];
  const wbsToTaskId = new Map<string, string>();
  const rawPreds: Array<{ toTaskId: string; raw: string; rowNum: number }> = [];

  // 大項目・中項目ツリー生成用キャッシュ
  const group1Map = new Map<string, string>();
  const group2Map = new Map<string, string>();
  // インデントベース階層用スタック
  const indentStack: Array<{ level: number; taskId: string }> = [];

  let orderCounter = 0;

  for (let r = headerRowIndex + 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const getRaw = (colIdx: number | null) =>
      colIdx !== null && colIdx >= 0 ? row.getCell(colIdx + 1).value : undefined;
    const getStr = (colIdx: number | null) => cellValueToString(getRaw(colIdx)).trim();

    const titleRaw =
      mapping.title !== null ? cellValueToString(row.getCell(mapping.title + 1).value) : '';
    const titleTrimmed = titleRaw.trim();
    const g1 = getStr(mapping.group1);
    const g2 = getStr(mapping.group2);

    // ベースライン補助行（エクスポート時に出力した行）はスキップ
    const rawTypeCheck = getStr(mapping.type).toLowerCase();
    if (rawTypeCheck === 'baseline' || titleTrimmed.startsWith('└ 計画')) continue;

    if (!titleTrimmed && !g1 && !g2) continue;

    // 1. 大項目 / 中項目列からの親サマリー自動生成
    let parentFromGroups: string | null = null;
    if (g1) {
      let g1Id = group1Map.get(g1);
      if (!g1Id) {
        g1Id = generateId('t');
        group1Map.set(g1, g1Id);
        tasks.push({
          id: g1Id,
          projectId,
          parentId: null,
          order: orderCounter++,
          type: 'summary',
          title: g1,
          startDate: today,
          endDate: addDaysISO(today, 2),
          progress: 0,
          assigneeIds: [],
          notes: '',
          collapsed: false,
          customFields: {},
        });
      }
      parentFromGroups = g1Id;

      if (g2) {
        const g2Key = `${g1}::${g2}`;
        let g2Id = group2Map.get(g2Key);
        if (!g2Id) {
          g2Id = generateId('t');
          group2Map.set(g2Key, g2Id);
          tasks.push({
            id: g2Id,
            projectId,
            parentId: g1Id,
            order: orderCounter++,
            type: 'summary',
            title: g2,
            startDate: today,
            endDate: addDaysISO(today, 2),
            progress: 0,
            assigneeIds: [],
            notes: '',
            collapsed: false,
            customFields: {},
          });
        }
        parentFromGroups = g2Id;
      }
    }

    if (!titleTrimmed) continue;

    const wbsStr = getStr(mapping.wbs);
    const type: TaskType =
      rawTypeCheck === 'milestone' || rawTypeCheck === 'マイルストーン'
        ? 'milestone'
        : rawTypeCheck === 'summary' || rawTypeCheck === 'サマリー'
          ? 'summary'
          : 'task';

    const startRes = normalizeExcelDate(getRaw(mapping.startDate), today);
    const startDate = startRes.date;
    if (mapping.startDate !== null && getStr(mapping.startDate) && !startRes.valid) {
      warnings.push(`${r}行目「${titleTrimmed}」の開始日を認識できず本日へ補正しました`);
    }

    const endFallback = type === 'milestone' ? startDate : addDaysISO(startDate, 2);
    const endRes = normalizeExcelDate(getRaw(mapping.endDate), endFallback);
    let endDate = type === 'milestone' ? startDate : endRes.date;
    if (toDayIndex(endDate) < toDayIndex(startDate)) {
      endDate = startDate;
      warnings.push(`${r}行目「${titleTrimmed}」の終了日が開始日より前のため補正しました`);
    }

    // 進捗率（Excel の 0.5 書式と 50% / 50 の両対応）
    const rawProg = getRaw(mapping.progress);
    let progress = 0;
    if (typeof rawProg === 'number' && Number.isFinite(rawProg)) {
      progress = rawProg > 0 && rawProg <= 1 ? Math.round(rawProg * 100) : Math.round(rawProg);
    } else {
      const pStr = cellValueToString(rawProg).replace('%', '').trim();
      const num = Number(pStr);
      if (Number.isFinite(num)) progress = Math.round(num);
    }
    progress = Math.max(0, Math.min(100, progress));

    const assigneeRaw = getStr(mapping.assignee);
    const assigneeIds = assigneeRaw
      ? assigneeRaw
          .split(/[;、,]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map(ensureMember)
      : [];

    const estRaw = Number(getStr(mapping.estimatedHours).replace(/h$/i, '').trim());
    const estimatedHours = Number.isFinite(estRaw) && estRaw > 0 ? estRaw : undefined;

    const notes = getStr(mapping.notes);

    const customFields: Record<string, CustomFieldValue> = {};
    for (const cf of customFieldCols) {
      const val = cellValueToString(row.getCell(cf.colIdx + 1).value).trim();
      if (val) customFields[cf.def.id] = val;
    }

    // 親階層の決定優先順位: (1)大/中項目 -> (2)WBS番号ドット階層 -> (3)セルインデント/先頭空白
    let parentId: string | null = parentFromGroups;
    const taskId = generateId('t');

    if (parentId === null && wbsStr && wbsStr.includes('.')) {
      const parentWbs = wbsStr.slice(0, wbsStr.lastIndexOf('.'));
      parentId = wbsToTaskId.get(parentWbs) ?? null;
    }

    if (parentId === null && mapping.title !== null && !wbsStr) {
      const excelIndent = Number(row.getCell(mapping.title + 1).alignment?.indent ?? 0);
      const leadingSpaces = /^(\s+)/.exec(titleRaw)?.[1].length ?? 0;
      const level = excelIndent > 0 ? excelIndent : Math.floor(leadingSpaces / 2);

      while (indentStack.length > 0 && indentStack[indentStack.length - 1].level >= level) {
        indentStack.pop();
      }
      if (indentStack.length > 0) {
        parentId = indentStack[indentStack.length - 1].taskId;
      }
      indentStack.push({ level, taskId });
    }

    if (wbsStr) {
      wbsToTaskId.set(wbsStr, taskId);
    }

    tasks.push({
      id: taskId,
      projectId,
      parentId,
      order: orderCounter++,
      type,
      title: titleTrimmed,
      startDate,
      endDate,
      progress,
      assigneeIds,
      estimatedHours,
      notes,
      collapsed: false,
      customFields,
    });

    const predRaw = getStr(mapping.predecessors);
    if (predRaw) {
      rawPreds.push({ toTaskId: taskId, raw: predRaw, rowNum: r });
    }
  }

  if (tasks.length === 0) {
    throw new Error('取り込めるタスク行が見つかりませんでした。ヘッダー行や列マッピングを確認してください。');
  }

  // 先行タスク依存関係の解決＋循環チェック
  const dependencies: Dependency[] = [];
  const predRegex = /^([0-9.]+)\s*(FS|SS|FF|SF)?\s*([+-]\d+)?$/i;

  for (const item of rawPreds) {
    const tokens = item.raw
      .split(/[;、,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const m = predRegex.exec(token);
      if (!m) {
        warnings.push(`${item.rowNum}行目の先行タスク記法「${token}」をスキップしました`);
        continue;
      }
      const fromTaskId = wbsToTaskId.get(m[1]);
      if (!fromTaskId || fromTaskId === item.toTaskId) continue;
      if (wouldCreateCycle(dependencies, fromTaskId, item.toTaskId)) {
        warnings.push(`${item.rowNum}行目の依存「${token}」は循環参照になるためスキップしました`);
        continue;
      }
      const depType = ((m[2]?.toUpperCase() as DependencyType) ?? 'FS');
      const lagDays = m[3] ? Number(m[3]) : 0;
      dependencies.push({
        id: generateId('dep'),
        projectId,
        fromTaskId,
        toTaskId: item.toTaskId,
        type: depType,
        lagDays: Number.isFinite(lagDays) ? lagDays : 0,
      });
    }
  }

  const project: Project = {
    id: projectId,
    name: options.projectName.trim() || `${options.sheetName} (Excel取込)`,
    description: `Excel (${options.sheetName}) からインポートされたプロジェクト`,
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    calendar: { ...DEFAULT_PROJECT_CALENDAR, exceptions: [] },
    members: Array.from(membersByName.values()),
    customFieldDefs: customFieldCols.map((c) => c.def),
    savedViews: [],
    createdAt: now,
    updatedAt: now,
  };

  const summaryCount = tasks.filter((t) => t.type === 'summary').length;

  return {
    snapshot: { project, tasks, dependencies },
    warnings,
    summary: {
      taskCount: tasks.length,
      summaryCount,
      dependencyCount: dependencies.length,
      customFieldCount: customFieldCols.length,
      memberCount: project.members.length,
    },
  };
}
