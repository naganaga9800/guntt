import {
  DEFAULT_PROJECT_SETTINGS,
  TASK_COLORS,
  type CustomFieldDefinition,
  type CustomFieldValue,
  type Dependency,
  type DependencyType,
  type Member,
  type Project,
  type ProjectSnapshot,
  type Task,
  type TaskType,
} from '../domain/types';
import { isValidISODate, todayISODate } from '../domain/dateUtils';
import { buildComputedRows, buildWbsNumberMap } from '../domain/wbs';
import { calculateCriticalPath } from '../domain/criticalPath';
import { formatCustomFieldValue } from '../domain/customFields';
import { generateId } from '../domain/id';

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeProjectToCsv(snapshot: ProjectSnapshot): string {
  const { project, tasks, dependencies } = snapshot;
  const memberMap = new Map(project.members.map((m) => [m.id, m.name]));
  const wbsMap = buildWbsNumberMap(tasks);
  const cpm = calculateCriticalPath(tasks, dependencies, project.settings);
  const rows = buildComputedRows(
    tasks,
    { search: '', assigneeId: 'all', status: 'all', onlyCritical: false, customFilters: [] },
    cpm,
    project.settings,
    todayISODate(),
    { ignoreCollapse: true, calendar: project.calendar, members: project.members }
  );

  // 後続タスクID -> 先行タスク表現リスト
  const predMap = new Map<string, string[]>();
  for (const dep of dependencies) {
    const fromWbs = wbsMap.get(dep.fromTaskId);
    if (!fromWbs) continue;
    const lagStr =
      dep.lagDays > 0 ? `+${dep.lagDays}` : dep.lagDays < 0 ? `${dep.lagDays}` : '';
    const token = `${fromWbs}${dep.type}${lagStr}`;
    const list = predMap.get(dep.toTaskId);
    if (list) list.push(token);
    else predMap.set(dep.toTaskId, [token]);
  }

  const customFieldDefs = [...(project.customFieldDefs ?? [])].sort(
    (a, b) => a.order - b.order
  );

  const header = [
    'WBS',
    'タスク名',
    '種別',
    '開始日',
    '終了日',
    '進捗率(%)',
    '担当者',
    '先行タスク',
    'メモ',
    ...customFieldDefs.map((def) => `CF:${def.name}`),
  ];

  const lines = [header.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const assignees = row.task.assigneeIds
      .map((id) => memberMap.get(id))
      .filter((v): v is string => Boolean(v))
      .join('; ');
    const preds = (predMap.get(row.task.id) ?? []).join('; ');
    const cfCells = customFieldDefs.map((def) => {
      const val = row.task.customFields?.[def.id];
      if (val === undefined || val === null || val === '') return '';
      if (Array.isArray(val) && val.length === 0) return '';
      return formatCustomFieldValue(val, def);
    });
    const line = [
      row.wbsNumber,
      row.task.title,
      row.effectiveType,
      row.startDate,
      row.endDate,
      row.progress,
      assignees,
      preds,
      row.task.notes,
      ...cfCells,
    ];
    lines.push(line.map(escapeCsvCell).join(','));
  }

  // Excel での文字化け防止のため BOM を付与
  return '\uFEFF' + lines.join('\r\n');
}

/** RFC4180 準拠の CSV パーサ */
export function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (cleaned[i + 1] === '\n') i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function normalizeDateCandidate(raw: string, fallback: string): string {
  const trimmed = raw.trim().replace(/\//g, '-');
  if (isValidISODate(trimmed)) return trimmed;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (m) {
    const candidate = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if (isValidISODate(candidate)) return candidate;
  }
  return fallback;
}

export function parseProjectFromCsv(csvText: string, projectName: string): ProjectSnapshot {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error('CSV にデータ行が含まれていません（ヘッダー＋1行以上必要です）。');
  }

  const rawHeaders = matrix[0].map((h) => h.trim());
  const headers = rawHeaders.map((h) => h.toLowerCase());
  const findCol = (patterns: string[], fallbackIdx: number) => {
    const found = headers.findIndex((h) => patterns.some((p) => h.includes(p)));
    return found >= 0 ? found : fallbackIdx;
  };

  const colWbs = findCol(['wbs', '番号', 'no'], 0);
  const colTitle = findCol(['タスク', 'title', 'name', '件名'], 1);
  const colType = findCol(['種別', 'type'], 2);
  const colStart = findCol(['開始', 'start'], 3);
  const colEnd = findCol(['終了', 'end'], 4);
  const colProgress = findCol(['進捗', 'progress', '%'], 5);
  const colAssignee = findCol(['担当', 'assignee', 'member'], 6);
  const colPred = findCol(['先行', 'pred', 'dep'], 7);
  const colNotes = findCol(['メモ', 'note', '備考'], 8);

  const customFieldCols: Array<{ colIdx: number; def: CustomFieldDefinition }> = [];
  rawHeaders.forEach((h, idx) => {
    if (/^cf:/i.test(h)) {
      const cfName = h.replace(/^cf:/i, '').trim();
      if (!cfName) return;
      customFieldCols.push({
        colIdx: idx,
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
  });

  const now = Date.now();
  const projectId = generateId('proj');
  const today = todayISODate();

  const membersByName = new Map<string, Member>();
  const ensureMember = (name: string): string => {
    const existing = membersByName.get(name);
    if (existing) return existing.id;
    const member: Member = {
      id: generateId('mem'),
      name,
      color: TASK_COLORS[membersByName.size % TASK_COLORS.length],
    };
    membersByName.set(name, member);
    return member.id;
  };

  const wbsToTaskId = new Map<string, string>();
  const rawPredList: Array<{ toTaskId: string; raw: string }> = [];
  const tasks: Task[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const cols = matrix[r];
    const wbsStr = (cols[colWbs] ?? String(r)).trim();
    const title = (cols[colTitle] ?? '').trim() || `タスク ${r}`;
    const rawType = (cols[colType] ?? 'task').trim().toLowerCase();
    const type: TaskType =
      rawType === 'milestone' || rawType === 'マイルストーン'
        ? 'milestone'
        : rawType === 'summary' || rawType === 'サマリー'
          ? 'summary'
          : 'task';

    const startDate = normalizeDateCandidate(cols[colStart] ?? '', today);
    const endDate =
      type === 'milestone'
        ? startDate
        : normalizeDateCandidate(cols[colEnd] ?? '', startDate);
    const progressRaw = Number(String(cols[colProgress] ?? '0').replace('%', '').trim());
    const progress = Number.isFinite(progressRaw)
      ? Math.max(0, Math.min(100, Math.round(progressRaw)))
      : 0;

    const assigneeRaw = (cols[colAssignee] ?? '').trim();
    const assigneeIds = assigneeRaw
      ? assigneeRaw
          .split(/[;、,]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map(ensureMember)
      : [];

    const notes = (cols[colNotes] ?? '').trim();
    const taskId = generateId('t');
    wbsToTaskId.set(wbsStr, taskId);

    // WBS番号のドット階層 (例: 1.2.1 -> 親は 1.2) から parentId を復元
    let parentId: string | null = null;
    if (wbsStr.includes('.')) {
      const parentWbs = wbsStr.slice(0, wbsStr.lastIndexOf('.'));
      parentId = wbsToTaskId.get(parentWbs) ?? null;
    }

    const customFields: Record<string, CustomFieldValue> = {};
    for (const cfCol of customFieldCols) {
      const rawVal = (cols[cfCol.colIdx] ?? '').trim();
      if (rawVal) {
        customFields[cfCol.def.id] = rawVal;
      }
    }

    tasks.push({
      id: taskId,
      projectId,
      parentId,
      order: r - 1,
      type,
      title,
      startDate,
      endDate,
      progress,
      assigneeIds,
      notes,
      collapsed: false,
      customFields,
    });

    const predCell = (cols[colPred] ?? '').trim();
    if (predCell) {
      rawPredList.push({ toTaskId: taskId, raw: predCell });
    }
  }

  const dependencies: Dependency[] = [];
  const predRegex = /^([0-9.]+)\s*(FS|SS|FF|SF)?\s*([+-]\d+)?$/i;

  for (const item of rawPredList) {
    const tokens = item.raw
      .split(/[;、,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const m = predRegex.exec(token);
      if (!m) continue;
      const fromTaskId = wbsToTaskId.get(m[1]);
      if (!fromTaskId || fromTaskId === item.toTaskId) continue;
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
    name: projectName.trim() || 'CSV インポート',
    description: 'CSV からインポートされたプロジェクト',
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    members: Array.from(membersByName.values()),
    customFieldDefs: customFieldCols.map((c) => c.def),
    savedViews: [],
    createdAt: now,
    updatedAt: now,
  };

  return { project, tasks, dependencies };
}
