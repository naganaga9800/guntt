import type {
  ColorByOption,
  ComputedTaskRow,
  CustomFieldDefinition,
  CustomFieldValue,
  CustomFilterRule,
  DisplayRow,
  GroupByOption,
  GroupHeaderRow,
  ISODate,
  Project,
  Task,
} from './types';
import { inclusiveDays, toDayIndex } from './dateUtils';

function isEmptyValue(val: CustomFieldValue | undefined): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (Array.isArray(val)) return val.length === 0;
  return false;
}

/**
 * 1 つのカスタムフィルタ条件に対してタスクが合致するか評価する
 */
export function matchesSingleCustomRule(
  task: Task,
  rule: CustomFilterRule,
  defs: CustomFieldDefinition[]
): boolean {
  const def = defs.find((d) => d.id === rule.fieldId);
  const rawVal = task.customFields?.[rule.fieldId];

  if (rule.operator === 'is_empty') return isEmptyValue(rawVal);
  if (rule.operator === 'is_not_empty') return !isEmptyValue(rawVal);

  if (isEmptyValue(rawVal)) return false;

  switch (rule.operator) {
    case 'equals': {
      if (Array.isArray(rawVal)) {
        return rawVal.includes(String(rule.value ?? ''));
      }
      if (def?.type === 'number') {
        return Number(rawVal) === Number(rule.value);
      }
      if (def?.type === 'checkbox') {
        return Boolean(rawVal) === (rule.value === true || rule.value === 'true');
      }
      return String(rawVal) === String(rule.value ?? '');
    }
    case 'not_equals': {
      if (Array.isArray(rawVal)) {
        return !rawVal.includes(String(rule.value ?? ''));
      }
      if (def?.type === 'number') {
        return Number(rawVal) !== Number(rule.value);
      }
      if (def?.type === 'checkbox') {
        return Boolean(rawVal) !== (rule.value === true || rule.value === 'true');
      }
      return String(rawVal) !== String(rule.value ?? '');
    }
    case 'contains': {
      const target = String(rule.value ?? '').toLowerCase();
      if (!target) return true;
      if (Array.isArray(rawVal)) {
        return rawVal.some((v) => v.toLowerCase().includes(target));
      }
      return String(rawVal).toLowerCase().includes(target);
    }
    case 'in': {
      const allowed = Array.isArray(rule.value)
        ? rule.value.map(String)
        : String(rule.value ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      if (allowed.length === 0) return true;
      if (Array.isArray(rawVal)) {
        return rawVal.some((v) => allowed.includes(v));
      }
      return allowed.includes(String(rawVal));
    }
    case 'gte': {
      if (def?.type === 'number') {
        return Number(rawVal) >= Number(rule.value);
      }
      return String(rawVal) >= String(rule.value ?? '');
    }
    case 'lte': {
      if (def?.type === 'number') {
        return Number(rawVal) <= Number(rule.value);
      }
      return String(rawVal) <= String(rule.value ?? '');
    }
    default:
      return true;
  }
}

/** 複合 AND カスタムフィルタ判定 */
export function matchesCustomFilterRules(
  task: Task,
  rules: CustomFilterRule[],
  defs: CustomFieldDefinition[]
): boolean {
  if (!rules || rules.length === 0) return true;
  return rules.every((rule) => matchesSingleCustomRule(task, rule, defs));
}

function summarizeGroup(
  groupKey: string,
  label: string,
  color: string | undefined,
  rows: ComputedTaskRow[]
): GroupHeaderRow {
  let minStart: ISODate | null = null;
  let maxEnd: ISODate | null = null;
  let minIdx = Infinity;
  let maxIdx = -Infinity;
  let weightedSum = 0;
  let totalWeight = 0;

  for (const r of rows) {
    const s = toDayIndex(r.startDate);
    const e = toDayIndex(r.endDate);
    if (s < minIdx) {
      minIdx = s;
      minStart = r.startDate;
    }
    if (e > maxIdx) {
      maxIdx = e;
      maxEnd = r.endDate;
    }
    const w = r.effectiveType === 'milestone' ? 1 : inclusiveDays(r.startDate, r.endDate);
    weightedSum += r.progress * w;
    totalWeight += w;
  }

  return {
    rowKind: 'group',
    groupKey,
    label,
    color,
    taskCount: rows.length,
    startDate: minStart,
    endDate: maxEnd,
    progress: totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0,
  };
}

/**
 * グルーピング設定（WBS階層 / 担当者別 / 進捗状態別 / カスタム項目別）に従い
 * 表示行配列（DisplayRow[]）を構築する
 */
export function buildGroupedDisplayRows(
  rows: ComputedTaskRow[],
  groupBy: GroupByOption,
  project: Project | null
): DisplayRow[] {
  if (groupBy.kind === 'wbs' || !project) {
    return rows;
  }

  // グルーピング時はサマリー行やフィルタ祖先専用行を除いたリーフタスクを対象とする
  const leaves = rows.filter((r) => !r.hasChildren && !r.isAncestorOnly);
  const buckets = new Map<
    string,
    { label: string; color?: string; rows: ComputedTaskRow[] }
  >();

  const pushToBucket = (key: string, label: string, color: string | undefined, row: ComputedTaskRow) => {
    const existing = buckets.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      buckets.set(key, { label, color, rows: [row] });
    }
  };

  if (groupBy.kind === 'assignee') {
    for (const m of project.members) {
      buckets.set(m.id, { label: m.name, color: m.color, rows: [] });
    }
    for (const row of leaves) {
      if (row.task.assigneeIds.length === 0) {
        pushToBucket('__unassigned__', '未割り当て', '#94a3b8', row);
      } else {
        const primaryId = row.task.assigneeIds[0];
        const m = project.members.find((mem) => mem.id === primaryId);
        pushToBucket(primaryId, m?.name ?? '不明な担当者', m?.color ?? '#64748b', row);
      }
    }
  } else if (groupBy.kind === 'status') {
    buckets.set('overdue', { label: '期限超過', color: '#dc2626', rows: [] });
    buckets.set('in_progress', { label: '進行中', color: '#4f46e5', rows: [] });
    buckets.set('not_started', { label: '未着手 (0%)', color: '#64748b', rows: [] });
    buckets.set('completed', { label: '完了 (100%)', color: '#059669', rows: [] });

    for (const row of leaves) {
      if (row.progress >= 100) {
        buckets.get('completed')!.rows.push(row);
      } else if (row.scheduleHealth === 'overdue') {
        buckets.get('overdue')!.rows.push(row);
      } else if (row.progress > 0) {
        buckets.get('in_progress')!.rows.push(row);
      } else {
        buckets.get('not_started')!.rows.push(row);
      }
    }
  } else if (groupBy.kind === 'customField') {
    const def = (project.customFieldDefs ?? []).find((d) => d.id === groupBy.fieldId);
    if (!def) return rows;

    if (def.options) {
      for (const opt of def.options) {
        buckets.set(opt.id, { label: opt.label, color: opt.color, rows: [] });
      }
    }

    for (const row of leaves) {
      const raw = row.task.customFields?.[def.id];
      if (isEmptyValue(raw)) {
        pushToBucket('__empty__', `${def.name}: 未設定`, '#94a3b8', row);
      } else if (def.type === 'select' || def.type === 'multi_select') {
        const optId = Array.isArray(raw) ? raw[0] : String(raw);
        const opt = def.options?.find((o) => o.id === optId);
        pushToBucket(optId, opt?.label ?? optId, opt?.color ?? '#64748b', row);
      } else if (def.type === 'checkbox') {
        const flag = Boolean(raw);
        pushToBucket(
          flag ? 'true' : 'false',
          flag ? `${def.name}: あり` : `${def.name}: なし`,
          flag ? '#059669' : '#94a3b8',
          row
        );
      } else {
        const str = String(raw);
        pushToBucket(str, str, '#4f46e5', row);
      }
    }
  }

  const display: DisplayRow[] = [];
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.rows.length === 0) continue;
    display.push(summarizeGroup(key, bucket.label, bucket.color, bucket.rows));
    for (const r of bucket.rows) {
      display.push({ ...r, depth: 0 });
    }
  }

  return display;
}

export interface ColorLegendItem {
  label: string;
  color: string;
}

/** 動的色分け（Color-by）の凡例リストを生成 */
export function buildColorLegend(
  colorBy: ColorByOption,
  project: Project | null
): ColorLegendItem[] {
  if (!project || colorBy.kind === 'task') return [];

  if (colorBy.kind === 'assignee') {
    return [
      ...project.members.map((m) => ({ label: m.name, color: m.color })),
      { label: '未割当', color: '#94a3b8' },
    ];
  }

  if (colorBy.kind === 'variance') {
    return [
      { label: '完了', color: '#059669' },
      { label: '前倒し', color: '#0891b2' },
      { label: '予定通り', color: '#4f46e5' },
      { label: '計画遅延', color: '#ea580c' },
      { label: '期限超過', color: '#dc2626' },
    ];
  }

  if (colorBy.kind === 'customField') {
    const def = (project.customFieldDefs ?? []).find((d) => d.id === colorBy.fieldId);
    if (!def?.options) return [];
    return [
      ...def.options.map((o) => ({ label: o.label, color: o.color })),
      { label: '未設定', color: '#94a3b8' },
    ];
  }

  return [];
}

/** カスタムフィールド値の表示文字列を整形 */
export function formatCustomFieldValue(
  value: CustomFieldValue | undefined,
  def: CustomFieldDefinition
): string {
  if (isEmptyValue(value)) return '—';
  if (def.type === 'checkbox') return value ? '✓' : '—';
  if (def.type === 'number') {
    return def.unit ? `${value}${def.unit}` : String(value);
  }
  if (def.type === 'select') {
    const opt = def.options?.find((o) => o.id === String(value));
    return opt?.label ?? String(value);
  }
  if (def.type === 'multi_select' && Array.isArray(value)) {
    return value
      .map((id) => def.options?.find((o) => o.id === id)?.label ?? id)
      .join(', ');
  }
  return String(value);
}
