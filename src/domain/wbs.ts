import type {
  ComputedTaskRow,
  CriticalPathResult,
  FilterState,
  ISODate,
  ProjectSettings,
  Task,
  TaskType,
} from './types';
import { countWorkingDays, inclusiveDays, toDayIndex } from './dateUtils';

export interface RollupValue {
  hasChildren: boolean;
  startDate: ISODate;
  endDate: ISODate;
  progress: number;
  effectiveType: TaskType;
}

/** 親IDごとにソート済み子タスク配列のマップを構築 */
export function buildChildrenMap(tasks: Task[]): Map<string | null, Task[]> {
  const validIds = new Set(tasks.map((t) => t.id));
  const map = new Map<string | null, Task[]>();

  for (const task of tasks) {
    const parentKey = task.parentId && validIds.has(task.parentId) ? task.parentId : null;
    const list = map.get(parentKey);
    if (list) {
      list.push(task);
    } else {
      map.set(parentKey, [task]);
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  return map;
}

/** 指定タスクの全子孫IDを取得（循環防止付き） */
export function getDescendantIds(tasks: Task[], rootId: string): Set<string> {
  const childrenMap = buildChildrenMap(tasks);
  const result = new Set<string>();
  const stack = [...(childrenMap.get(rootId) ?? [])];

  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (result.has(cur.id) || cur.id === rootId) continue;
    result.add(cur.id);
    const kids = childrenMap.get(cur.id);
    if (kids) {
      for (const k of kids) stack.push(k);
    }
  }

  return result;
}

/** WBS親タスクの自動集計（開始日・終了日・期間加重進捗率） */
export function computeRollups(tasks: Task[]): Map<string, RollupValue> {
  const childrenMap = buildChildrenMap(tasks);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const result = new Map<string, RollupValue>();
  const visiting = new Set<string>();

  function visit(taskId: string): RollupValue {
    const existing = result.get(taskId);
    if (existing) return existing;

    const task = taskMap.get(taskId)!;
    const children = childrenMap.get(taskId) ?? [];

    if (children.length === 0 || visiting.has(taskId)) {
      const effectiveType: TaskType = task.type === 'milestone' ? 'milestone' : 'task';
      const endDate = effectiveType === 'milestone' ? task.startDate : task.endDate;
      const val: RollupValue = {
        hasChildren: false,
        startDate: task.startDate,
        endDate: toDayIndex(endDate) < toDayIndex(task.startDate) ? task.startDate : endDate,
        progress: Math.max(0, Math.min(100, Math.round(task.progress))),
        effectiveType,
      };
      result.set(taskId, val);
      return val;
    }

    visiting.add(taskId);
    let minStartIdx = Infinity;
    let maxEndIdx = -Infinity;
    let minStart: ISODate = task.startDate;
    let maxEnd: ISODate = task.endDate;
    let weightedProgressSum = 0;
    let totalWeight = 0;

    for (const child of children) {
      const childVal = visit(child.id);
      const sIdx = toDayIndex(childVal.startDate);
      const eIdx = toDayIndex(childVal.endDate);

      if (sIdx < minStartIdx) {
        minStartIdx = sIdx;
        minStart = childVal.startDate;
      }
      if (eIdx > maxEndIdx) {
        maxEndIdx = eIdx;
        maxEnd = childVal.endDate;
      }

      const weight = childVal.effectiveType === 'milestone' ? 1 : inclusiveDays(childVal.startDate, childVal.endDate);
      weightedProgressSum += childVal.progress * weight;
      totalWeight += weight;
    }

    visiting.delete(taskId);

    const val: RollupValue = {
      hasChildren: true,
      startDate: minStart,
      endDate: maxEnd,
      progress: totalWeight > 0 ? Math.round(weightedProgressSum / totalWeight) : 0,
      effectiveType: 'summary',
    };
    result.set(taskId, val);
    return val;
  }

  for (const task of tasks) {
    visit(task.id);
  }

  return result;
}

export function isFilterActive(filter: FilterState): boolean {
  return (
    filter.search.trim().length > 0 ||
    filter.assigneeId !== 'all' ||
    filter.status !== 'all' ||
    filter.onlyCritical
  );
}

function matchesFilter(
  task: Task,
  rollup: RollupValue,
  isCritical: boolean,
  filter: FilterState,
  today: ISODate
): boolean {
  if (filter.search.trim().length > 0) {
    const q = filter.search.trim().toLowerCase();
    const inTitle = task.title.toLowerCase().includes(q);
    const inNotes = task.notes.toLowerCase().includes(q);
    if (!inTitle && !inNotes) return false;
  }

  if (filter.assigneeId !== 'all') {
    if (filter.assigneeId === 'unassigned') {
      if (task.assigneeIds.length > 0) return false;
    } else if (!task.assigneeIds.includes(filter.assigneeId)) {
      return false;
    }
  }

  if (filter.status !== 'all') {
    if (filter.status === 'not_started' && rollup.progress > 0) return false;
    if (filter.status === 'in_progress' && (rollup.progress <= 0 || rollup.progress >= 100)) {
      return false;
    }
    if (filter.status === 'completed' && rollup.progress < 100) return false;
    if (filter.status === 'overdue') {
      if (rollup.progress >= 100 || toDayIndex(rollup.endDate) >= toDayIndex(today)) {
        return false;
      }
    }
  }

  if (filter.onlyCritical && !isCritical) {
    return false;
  }

  return true;
}

/**
 * WBSツリーをフラットな表示行配列へ変換（WBS番号・集計値・フィルタ・折りたたみ反映）
 */
export function buildComputedRows(
  tasks: Task[],
  filter: FilterState,
  criticalResult: CriticalPathResult,
  settings: ProjectSettings,
  today: ISODate,
  options?: { ignoreCollapse?: boolean }
): ComputedTaskRow[] {
  const childrenMap = buildChildrenMap(tasks);
  const rollups = computeRollups(tasks);
  const filtering = isFilterActive(filter);

  // フィルタ有効時、表示すべきノード（直接マッチ + その祖先）を事前判定
  const directMatchIds = new Set<string>();
  const visibleIds = new Set<string>();

  if (filtering) {
    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    for (const task of tasks) {
      const r = rollups.get(task.id)!;
      const isCrit = criticalResult.criticalTaskIds.has(task.id);
      if (matchesFilter(task, r, isCrit, filter, today)) {
        directMatchIds.add(task.id);
        // 自身と全祖先を可視化
        let cur: Task | undefined = task;
        const guard = new Set<string>();
        while (cur && !guard.has(cur.id)) {
          guard.add(cur.id);
          visibleIds.add(cur.id);
          cur = cur.parentId ? taskMap.get(cur.parentId) : undefined;
        }
      }
    }
  }

  const rows: ComputedTaskRow[] = [];
  const visited = new Set<string>();

  function traverse(parentId: string | null, depth: number, prefix: string) {
    const children = childrenMap.get(parentId) ?? [];
    let index = 0;

    for (const task of children) {
      if (visited.has(task.id)) continue;
      visited.add(task.id);
      index++;

      const wbsNumber = prefix ? `${prefix}.${index}` : `${index}`;

      if (filtering && !visibleIds.has(task.id)) {
        continue;
      }

      const r = rollups.get(task.id)!;
      const critInfo = criticalResult.taskInfo.get(task.id);
      const isCritical = criticalResult.criticalTaskIds.has(task.id);

      const durationDays =
        r.effectiveType === 'milestone' ? 0 : inclusiveDays(r.startDate, r.endDate);
      const workingDays =
        r.effectiveType === 'milestone' ? 0 : countWorkingDays(r.startDate, r.endDate, settings);

      rows.push({
        task,
        wbsNumber,
        depth,
        hasChildren: r.hasChildren,
        effectiveType: r.effectiveType,
        startDate: r.startDate,
        endDate: r.endDate,
        progress: r.progress,
        durationDays,
        workingDays,
        isCritical,
        slackDays: critInfo ? critInfo.slackDays : null,
        isAncestorOnly: filtering && !directMatchIds.has(task.id),
      });

      const shouldTraverseChildren =
        r.hasChildren && (filtering || options?.ignoreCollapse || !task.collapsed);

      if (shouldTraverseChildren) {
        traverse(task.id, depth + 1, wbsNumber);
      }
    }
  }

  traverse(null, 0, '');
  return rows;
}

/** WBS番号マップ（全タスク分、折りたたみに影響されない） */
export function buildWbsNumberMap(tasks: Task[]): Map<string, string> {
  const childrenMap = buildChildrenMap(tasks);
  const map = new Map<string, string>();
  const visited = new Set<string>();

  function walk(parentId: string | null, prefix: string) {
    const list = childrenMap.get(parentId) ?? [];
    list.forEach((task, i) => {
      if (visited.has(task.id)) return;
      visited.add(task.id);
      const num = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
      map.set(task.id, num);
      walk(task.id, num);
    });
  }

  walk(null, '');
  return map;
}

/** 同階層の order を 0, 1, 2... に正規化 */
export function normalizeSiblingOrders(tasks: Task[]): Task[] {
  const childrenMap = buildChildrenMap(tasks);
  const orderMap = new Map<string, number>();

  for (const list of childrenMap.values()) {
    list.forEach((t, idx) => {
      orderMap.set(t.id, idx);
    });
  }

  return tasks.map((t) => ({
    ...t,
    order: orderMap.get(t.id) ?? t.order,
  }));
}
