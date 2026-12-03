import type {
  ComputedTaskRow,
  Dependency,
  Member,
  Project,
  ZoomLevel,
} from '../domain/types';
import {
  fromDayIndex,
  getDayOfWeekFromIndex,
  parseISOParts,
  todayISODate,
  toDayIndex,
} from '../domain/dateUtils';
import { isJapaneseHoliday } from '../domain/calendar';
import { computeProgressLine } from '../domain/progressLine';
import { triggerFileDownload } from './jsonIO';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getDayWidth(zoom: ZoomLevel): number {
  switch (zoom) {
    case 'day':
      return 32;
    case 'week':
      return 16;
    case 'month':
      return 7;
    case 'quarter':
      return 3;
  }
}

export interface ExportRenderOptions {
  project: Project;
  rows: ComputedTaskRow[];
  dependencies: Dependency[];
  criticalDependencyIds: Set<string>;
  zoom: ZoomLevel;
  showCriticalPath: boolean;
  showDependencies: boolean;
  showProgressLine?: boolean;
  progressLineDate?: string | null;
}

/**
 * ガントチャート全体を1枚のベクターSVGとして構築する（スクロール領域外も見切れなし）
 */
export function buildFullGanttSvg(opts: ExportRenderOptions): {
  svg: string;
  width: number;
  height: number;
} {
  const {
    project,
    rows,
    dependencies,
    criticalDependencyIds,
    zoom,
    showCriticalPath,
    showDependencies,
    showProgressLine,
    progressLineDate,
  } = opts;
  const memberMap = new Map<string, Member>(project.members.map((m) => [m.id, m]));

  const titleHeight = 52;
  const headerHeight = 48;
  const rowHeight = 32;
  const tableWidth = 420;
  const dayWidth = getDayWidth(zoom);
  const todayIdx = toDayIndex(todayISODate());

  // 全体期間を算出
  let minIdx = todayIdx - 3;
  let maxIdx = todayIdx + 28;
  if (rows.length > 0) {
    minIdx = Math.min(...rows.map((r) => toDayIndex(r.startDate))) - 3;
    maxIdx = Math.max(...rows.map((r) => toDayIndex(r.endDate))) + 7;
  }
  const totalDays = Math.max(14, maxIdx - minIdx + 1);
  const timelineWidth = totalDays * dayWidth;
  const width = tableWidth + timelineWidth + 24;
  const bodyHeight = Math.max(rowHeight * 4, rows.length * rowHeight);
  const height = titleHeight + headerHeight + bodyHeight + 24;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', Meiryo, sans-serif">`
  );

  // 背景
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" />`);

  // タイトルバー
  parts.push(
    `<text x="16" y="26" font-size="16" font-weight="700" fill="#0f172a">${escXml(project.name)}</text>`
  );
  parts.push(
    `<text x="16" y="43" font-size="11" fill="#64748b">出力日: ${todayISODate()}  |  タスク数: ${rows.length}件</text>`
  );

  const gridTop = titleHeight + headerHeight;

  // テーブルヘッダー背景
  parts.push(`<rect x="0" y="${titleHeight}" width="${tableWidth}" height="${headerHeight}" fill="#f8fafc" stroke="#e2e8f0" />`);
  parts.push(`<rect x="${tableWidth}" y="${titleHeight}" width="${timelineWidth}" height="${headerHeight}" fill="#f8fafc" stroke="#e2e8f0" />`);

  // テーブルヘッダーテキスト
  parts.push(`<text x="12" y="${titleHeight + 30}" font-size="11" font-weight="600" fill="#475569">WBS</text>`);
  parts.push(`<text x="58" y="${titleHeight + 30}" font-size="11" font-weight="600" fill="#475569">タスク名</text>`);
  parts.push(`<text x="295" y="${titleHeight + 30}" font-size="11" font-weight="600" fill="#475569">期間</text>`);
  parts.push(`<text x="368" y="${titleHeight + 30}" font-size="11" font-weight="600" fill="#475569">進捗</text>`);

  // 日付グリッド＆月ヘッダー
  let prevMonthKey = '';
  let monthStartX = tableWidth;
  let monthLabel = '';

  const flushMonth = (endX: number) => {
    if (!monthLabel) return;
    parts.push(
      `<line x1="${endX}" y1="${titleHeight}" x2="${endX}" y2="${titleHeight + 24}" stroke="#cbd5e1" />`
    );
    if (endX - monthStartX > 36) {
      parts.push(
        `<text x="${monthStartX + 6}" y="${titleHeight + 16}" font-size="11" font-weight="600" fill="#334155">${escXml(monthLabel)}</text>`
      );
    }
  };

  for (let i = 0; i < totalDays; i++) {
    const idx = minIdx + i;
    const x = tableWidth + i * dayWidth;
    const iso = fromDayIndex(idx);
    const [y, m, d] = parseISOParts(iso);
    const dow = getDayOfWeekFromIndex(idx);
    const mKey = `${y}-${m}`;

    if (mKey !== prevMonthKey) {
      if (prevMonthKey) flushMonth(x);
      prevMonthKey = mKey;
      monthStartX = x;
      monthLabel = `${y}年${m}月`;
    }

    const isWeekend = dow === 0 || dow === 6;
    const isHol = project.settings.skipHolidays && isJapaneseHoliday(iso);

    if (isWeekend || isHol) {
      parts.push(
        `<rect x="${x}" y="${gridTop}" width="${dayWidth}" height="${bodyHeight}" fill="${isHol ? '#fef2f2' : '#f1f5f9'}" />`
      );
    }

    if (zoom === 'day') {
      parts.push(`<line x1="${x}" y1="${titleHeight + 24}" x2="${x}" y2="${gridTop + bodyHeight}" stroke="#e2e8f0" stroke-width="0.6" />`);
      parts.push(
        `<text x="${x + dayWidth / 2}" y="${titleHeight + 40}" text-anchor="middle" font-size="10" fill="${isHol || dow === 0 ? '#dc2626' : dow === 6 ? '#2563eb' : '#475569'}">${d}</text>`
      );
    } else if (zoom === 'week' && dow === 1) {
      parts.push(`<line x1="${x}" y1="${titleHeight + 24}" x2="${x}" y2="${gridTop + bodyHeight}" stroke="#e2e8f0" stroke-width="0.8" />`);
      parts.push(`<text x="${x + 3}" y="${titleHeight + 40}" font-size="10" fill="#475569">${m}/${d}</text>`);
    } else if ((zoom === 'month' || zoom === 'quarter') && d === 1) {
      parts.push(`<line x1="${x}" y1="${titleHeight + 24}" x2="${x}" y2="${gridTop + bodyHeight}" stroke="#e2e8f0" stroke-width="0.8" />`);
    }
  }
  flushMonth(tableWidth + totalDays * dayWidth);

  parts.push(
    `<line x1="${tableWidth}" y1="${titleHeight + 24}" x2="${tableWidth + timelineWidth}" y2="${titleHeight + 24}" stroke="#cbd5e1" />`
  );

  // 行とバーの座標記録
  const barRects = new Map<string, { x: number; right: number; cy: number }>();

  rows.forEach((row, rIdx) => {
    const y = gridTop + rIdx * rowHeight;
    const cy = y + rowHeight / 2;

    // 交互背景 & 罫線
    if (rIdx % 2 === 1) {
      parts.push(`<rect x="0" y="${y}" width="${tableWidth}" height="${rowHeight}" fill="#f8fafc" />`);
    }
    parts.push(`<line x1="0" y1="${y + rowHeight}" x2="${tableWidth + timelineWidth}" y2="${y + rowHeight}" stroke="#e2e8f0" stroke-width="0.7" />`);

    // テーブルセル文字
    const indent = row.depth * 14;
    const titleMaxChars = Math.max(10, Math.floor((225 - indent) / 11));
    const displayTitle =
      row.task.title.length > titleMaxChars
        ? row.task.title.slice(0, titleMaxChars - 1) + '…'
        : row.task.title;

    parts.push(`<text x="12" y="${cy + 4}" font-size="10.5" fill="#64748b">${escXml(row.wbsNumber)}</text>`);
    parts.push(
      `<text x="${58 + indent}" y="${cy + 4}" font-size="11" font-weight="${row.effectiveType === 'summary' ? '700' : '400'}" fill="#0f172a">${escXml(displayTitle)}</text>`
    );
    parts.push(
      `<text x="295" y="${cy + 4}" font-size="10.5" fill="#475569">${row.effectiveType === 'milestone' ? '◆ 0日' : `${row.workingDays}営業日`}</text>`
    );
    parts.push(`<text x="368" y="${cy + 4}" font-size="10.5" fill="#475569">${row.progress}%</text>`);

    // バー描画
    const sIdx = toDayIndex(row.startDate);
    const eIdx = toDayIndex(row.endDate);
    const bx = tableWidth + (sIdx - minIdx) * dayWidth;
    const bw = Math.max(dayWidth, (eIdx - sIdx + 1) * dayWidth);
    const baseColor = row.task.color || project.settings.defaultTaskColor;
    const isCrit = showCriticalPath && row.isCritical;

    if (row.effectiveType === 'milestone') {
      const mx = bx + dayWidth / 2;
      const size = 7;
      parts.push(
        `<polygon points="${mx},${cy - size} ${mx + size},${cy} ${mx},${cy + size} ${mx - size},${cy}" fill="${isCrit ? '#dc2626' : baseColor}" stroke="#ffffff" stroke-width="1.5" />`
      );
      parts.push(
        `<text x="${mx + 12}" y="${cy + 4}" font-size="10.5" font-weight="600" fill="#334155">${escXml(row.task.title)}</text>`
      );
      barRects.set(row.task.id, { x: mx - size, right: mx + size, cy });
    } else if (row.effectiveType === 'summary') {
      const barY = cy - 4;
      parts.push(
        `<path d="M ${bx} ${barY + 10} L ${bx} ${barY} L ${bx + bw} ${barY} L ${bx + bw} ${barY + 10} L ${bx + bw - 5} ${barY + 5} L ${bx + 5} ${barY + 5} Z" fill="#334155" />`
      );
      barRects.set(row.task.id, { x: bx, right: bx + bw, cy });
    } else {
      const bh = 18;
      const by = cy - bh / 2;
      const progW = Math.round((bw * row.progress) / 100);
      parts.push(
        `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="${baseColor}" fill-opacity="0.25" stroke="${isCrit ? '#dc2626' : baseColor}" stroke-width="${isCrit ? 2 : 1}" />`
      );
      if (progW > 0) {
        parts.push(
          `<rect x="${bx}" y="${by}" width="${progW}" height="${bh}" rx="4" fill="${baseColor}" />`
        );
      }
      const assigneeNames = row.task.assigneeIds
        .map((id) => memberMap.get(id)?.name)
        .filter(Boolean)
        .join(', ');
      const label = assigneeNames ? `${row.task.title} (${assigneeNames})` : row.task.title;
      parts.push(
        `<text x="${bx + bw + 6}" y="${cy + 4}" font-size="10.5" fill="#334155">${escXml(label)}</text>`
      );
      barRects.set(row.task.id, { x: bx, right: bx + bw, cy });
    }
  });

  // 依存関係矢印
  if (showDependencies) {
    parts.push(`<defs>
      <marker id="arrow-normal" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7 z" fill="#64748b" />
      </marker>
      <marker id="arrow-crit" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7 z" fill="#dc2626" />
      </marker>
    </defs>`);

    for (const dep of dependencies) {
      const from = barRects.get(dep.fromTaskId);
      const to = barRects.get(dep.toTaskId);
      if (!from || !to) continue;

      const x1 = dep.type === 'SS' || dep.type === 'SF' ? from.x : from.right;
      const x2 = dep.type === 'FF' || dep.type === 'SF' ? to.right : to.x;
      const y1 = from.cy;
      const y2 = to.cy;

      const isCrit = showCriticalPath && criticalDependencyIds.has(dep.id);
      const stroke = isCrit ? '#dc2626' : '#64748b';
      const marker = isCrit ? 'url(#arrow-crit)' : 'url(#arrow-normal)';

      let dPath: string;
      if (x2 >= x1 + 12) {
        const midX = x1 + 8;
        dPath = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
      } else {
        const midY = y1 < y2 ? y1 + rowHeight / 2 : y1 - rowHeight / 2;
        dPath = `M ${x1} ${y1} L ${x1 + 10} ${y1} L ${x1 + 10} ${midY} L ${x2 - 10} ${midY} L ${x2 - 10} ${y2} L ${x2} ${y2}`;
      }

      parts.push(
        `<path d="${dPath}" fill="none" stroke="${stroke}" stroke-width="${isCrit ? 1.8 : 1.2}" marker-end="${marker}" />`
      );
    }
  }

  // 今日線
  if (todayIdx >= minIdx && todayIdx <= maxIdx) {
    const tx = tableWidth + (todayIdx - minIdx) * dayWidth + dayWidth / 2;
    parts.push(
      `<line x1="${tx}" y1="${titleHeight}" x2="${tx}" y2="${gridTop + bodyHeight}" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4 3" />`
    );
  }

  // イナズマ線 (Progress Line)
  if (showProgressLine) {
    const pl = computeProgressLine(rows, {
      referenceDate: progressLineDate || todayISODate(),
      startDayIdx: minIdx,
      dayWidth,
      rowHeight,
      bodyHeight,
      settings: project.settings,
      calendar: project.calendar,
      members: project.members,
    });
    const shiftedPoints = [`M ${(tableWidth + pl.refX).toFixed(1)} ${gridTop}`];
    for (const pt of pl.points) {
      shiftedPoints.push(`L ${(tableWidth + pt.x).toFixed(1)} ${(gridTop + pt.y).toFixed(1)}`);
    }
    shiftedPoints.push(`L ${(tableWidth + pl.refX).toFixed(1)} ${gridTop + bodyHeight}`);
    parts.push(
      `<path d="${shiftedPoints.join(' ')}" fill="none" stroke="#d97706" stroke-width="2" stroke-linejoin="round" />`
    );
    for (const pt of pl.points) {
      if (pt.status === 'neutral' || !pt.taskId) continue;
      const fill =
        pt.status === 'behind' ? '#e11d48' : pt.status === 'ahead' ? '#059669' : '#4f46e5';
      parts.push(
        `<circle cx="${(tableWidth + pt.x).toFixed(1)}" cy="${(gridTop + pt.y).toFixed(1)}" r="3.5" fill="${fill}" stroke="#ffffff" stroke-width="1.2" />`
      );
    }
  }

  // テーブル右区切り線
  parts.push(
    `<line x1="${tableWidth}" y1="${titleHeight}" x2="${tableWidth}" y2="${gridTop + bodyHeight}" stroke="#cbd5e1" stroke-width="1.2" />`
  );

  parts.push('</svg>');
  return { svg: parts.join('\n'), width, height };
}

export function exportGanttAsSvg(opts: ExportRenderOptions): void {
  const { svg } = buildFullGanttSvg(opts);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerFileDownload(blob, `${sanitizeFileName(opts.project.name)}.svg`);
}

export async function exportGanttAsPng(opts: ExportRenderOptions): Promise<void> {
  const { svg, width, height } = buildFullGanttSvg(opts);
  const scale = width > 3200 ? 1 : 2;
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('PNG レンダリングに失敗しました。'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas コンテキストを作成できませんでした。');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG データの生成に失敗しました。'));
      }, 'image/png');
    });

    triggerFileDownload(pngBlob, `${sanitizeFileName(opts.project.name)}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function exportGanttAsPdfPrint(opts: ExportRenderOptions): void {
  const { svg } = buildFullGanttSvg(opts);
  const win = window.open('', '_blank', 'width=1200,height=800');
  if (!win) {
    throw new Error('ポップアップがブロックされました。ブラウザのポップアップ許可を確認してください。');
  }
  win.document.write(`<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${escXml(opts.project.name)} - PDF出力</title>
  <style>
    @page { size: A3 landscape; margin: 8mm; }
    body { margin: 0; padding: 12px; background: #fff; }
    svg { max-width: 100%; height: auto; display: block; }
  </style>
</head>
<body>
  ${svg}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 200);
    };
  </script>
</body>
</html>`);
  win.document.close();
}

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'gantt-chart';
}
