import type { Dependency, ISODate, ProjectSettings, Task } from './types';
import {
  addDaysISO,
  addWorkingDaysISO,
  countWorkingDays,
  diffDaysISO,
  endDateFromWorkingDuration,
  fromDayIndex,
  snapForwardToWorkday,
  toDayIndex,
} from './dateUtils';
import { computeRollups, getDescendantIds } from './wbs';

/**
 * 新しい依存関係 (fromTaskId -> toTaskId) を追加すると循環参照になるか判定する
 */
export function wouldCreateCycle(
  dependencies: Dependency[],
  fromTaskId: string,
  toTaskId: string
): boolean {
  if (fromTaskId === toTaskId) return true;

  const adj = new Map<string, string[]>();
  for (const dep of dependencies) {
    const list = adj.get(dep.fromTaskId);
    if (list) list.push(dep.toTaskId);
    else adj.set(dep.fromTaskId, [dep.toTaskId]);
  }

  // toTaskId から辿って fromTaskId に到達できるなら循環になる
  const visited = new Set<string>();
  const stack = [toTaskId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromTaskId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const nexts = adj.get(cur);
    if (nexts) {
      for (const n of nexts) stack.push(n);
    }
  }

  return false;
}

/**
 * 依存関係制約から、後続タスクに必要な最早開始日を算出する
 */
export function computeConstrainedStartDate(
  predStart: ISODate,
  predEnd: ISODate,
  succSpanDays: number, // endIdx - startIdx (>= 0)
  dep: Dependency,
  settings: ProjectSettings
): ISODate {
  const useWorkingDays = settings.workdays.length > 0 && settings.workdays.length < 7;
  const shiftDate = (base: ISODate, delta: number): ISODate => {
    if (delta === 0) return base;
    return useWorkingDays ? addWorkingDaysISO(base, delta, settings) : addDaysISO(base, delta);
  };

  let requiredStart: ISODate;

  switch (dep.type) {
    case 'FS': {
      // 先行終了日の翌営業日（または翌日） + lag
      const nextBase = useWorkingDays
        ? snapForwardToWorkday(addDaysISO(predEnd, 1), settings)
        : addDaysISO(predEnd, 1);
      requiredStart = shiftDate(nextBase, dep.lagDays);
      break;
    }
    case 'SS': {
      requiredStart = shiftDate(predStart, dep.lagDays);
      break;
    }
    case 'FF': {
      const targetEnd = shiftDate(predEnd, dep.lagDays);
      requiredStart = fromDayIndex(toDayIndex(targetEnd) - succSpanDays);
      break;
    }
    case 'SF': {
      const targetEnd = shiftDate(addDaysISO(predStart, -1), dep.lagDays);
      requiredStart = fromDayIndex(toDayIndex(targetEnd) - succSpanDays);
      break;
    }
  }

  if (useWorkingDays) {
    requiredStart = snapForwardToWorkday(requiredStart, settings);
  }

  return requiredStart;
}

/**
 * 変更されたタスク群から依存関係を辿り、制約違反している後続タスクを自動で後ろへ押し出す。
 * 変更がない場合も含め、新しい Task 配列を返す。
 */
export function cascadeSchedule(
  tasks: Task[],
  dependencies: Dependency[],
  seedTaskIds: string[],
  settings: ProjectSettings
): Task[] {
  if (!settings.autoSchedule || dependencies.length === 0 || seedTaskIds.length === 0) {
    return tasks;
  }

  const nextTasks = tasks.map((t) => ({ ...t }));
  const taskMap = new Map(nextTasks.map((t) => [t.id, t]));

  // outgoing edges map
  const outgoing = new Map<string, Dependency[]>();
  for (const dep of dependencies) {
    const list = outgoing.get(dep.fromTaskId);
    if (list) list.push(dep);
    else outgoing.set(dep.fromTaskId, [dep]);
  }

  // 親タスクが変更された場合も検知するため、変更タスクの祖先IDもキューに含める
  const queue: string[] = [];
  const enqueueWithAncestors = (taskId: string) => {
    let cur = taskMap.get(taskId);
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      queue.push(cur.id);
      cur = cur.parentId ? taskMap.get(cur.parentId) : undefined;
    }
  };

  for (const id of seedTaskIds) {
    enqueueWithAncestors(id);
  }

  const useWorkingDays = settings.workdays.length > 0 && settings.workdays.length < 7;
  let iterations = 0;
  const maxIterations = Math.max(500, nextTasks.length * 20);

  while (queue.length > 0 && iterations < maxIterations) {
    iterations++;
    const fromId = queue.shift()!;
    const deps = outgoing.get(fromId);
    if (!deps || deps.length === 0) continue;

    const rollups = computeRollups(nextTasks);
    const predRollup = rollups.get(fromId);
    if (!predRollup) continue;

    for (const dep of deps) {
      const succTask = taskMap.get(dep.toTaskId);
      const succRollup = rollups.get(dep.toTaskId);
      if (!succTask || !succRollup) continue;

      const succSpan = Math.max(0, diffDaysISO(succRollup.startDate, succRollup.endDate));
      const requiredStart = computeConstrainedStartDate(
        predRollup.startDate,
        predRollup.endDate,
        succSpan,
        dep,
        settings
      );

      const deltaDays = diffDaysISO(succRollup.startDate, requiredStart);
      if (deltaDays <= 0) continue;

      if (succRollup.hasChildren) {
        // サマリータスクが後続の場合は、その子孫リーフを一括シフトする
        const descIds = getDescendantIds(nextTasks, succTask.id);
        for (const dId of descIds) {
          const desc = taskMap.get(dId);
          if (!desc) continue;
          const descRollup = rollups.get(dId);
          if (descRollup?.hasChildren) continue;
          shiftSingleTask(desc, deltaDays, useWorkingDays, settings);
        }
        enqueueWithAncestors(succTask.id);
      } else {
        // リーフタスク（通常タスクまたはマイルストーン）を新しい開始日へ移動
        if (succTask.type === 'milestone') {
          succTask.startDate = requiredStart;
          succTask.endDate = requiredStart;
        } else if (useWorkingDays) {
          const origWorking = Math.max(
            1,
            countWorkingDays(succTask.startDate, succTask.endDate, settings)
          );
          succTask.startDate = requiredStart;
          succTask.endDate = endDateFromWorkingDuration(requiredStart, origWorking, settings);
        } else {
          succTask.startDate = requiredStart;
          succTask.endDate = addDaysISO(requiredStart, succSpan);
        }
        enqueueWithAncestors(succTask.id);
      }
    }
  }

  return nextTasks;
}

function shiftSingleTask(
  task: Task,
  deltaDays: number,
  useWorkingDays: boolean,
  settings: ProjectSettings
): void {
  if (task.type === 'milestone') {
    let next = addDaysISO(task.startDate, deltaDays);
    if (useWorkingDays) next = snapForwardToWorkday(next, settings);
    task.startDate = next;
    task.endDate = next;
    return;
  }

  if (useWorkingDays) {
    const origWorking = Math.max(1, countWorkingDays(task.startDate, task.endDate, settings));
    const nextStart = snapForwardToWorkday(addDaysISO(task.startDate, deltaDays), settings);
    task.startDate = nextStart;
    task.endDate = endDateFromWorkingDuration(nextStart, origWorking, settings);
  } else {
    task.startDate = addDaysISO(task.startDate, deltaDays);
    task.endDate = addDaysISO(task.endDate, deltaDays);
  }
}

/**
 * 現在のスケジュールで制約違反（後続タスクが先行タスク制約より前に開始している）
 * となっている依存関係ID集合を返す
 */
export function findViolatedDependencyIds(
  tasks: Task[],
  dependencies: Dependency[],
  settings: ProjectSettings
): Set<string> {
  const violated = new Set<string>();
  const rollups = computeRollups(tasks);

  for (const dep of dependencies) {
    const pred = rollups.get(dep.fromTaskId);
    const succ = rollups.get(dep.toTaskId);
    if (!pred || !succ) continue;

    const succSpan = Math.max(0, diffDaysISO(succ.startDate, succ.endDate));
    const requiredStart = computeConstrainedStartDate(
      pred.startDate,
      pred.endDate,
      succSpan,
      dep,
      settings
    );

    if (toDayIndex(succ.startDate) < toDayIndex(requiredStart)) {
      violated.add(dep.id);
    }
  }

  return violated;
}
