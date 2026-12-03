import type {
  Dependency,
  ISODate,
  Member,
  ProjectCalendar,
  ProjectSettings,
  Task,
} from './types';
import {
  addDaysISO,
  addWorkingDaysISO,
  countWorkingDays,
  diffDaysISO,
  endDateFromWorkingDuration,
  fromDayIndex,
  snapForwardToWorkday,
  toDayIndex,
  type CalendarEvalContext,
} from './dateUtils';
import { computeRollups, getDescendantIds } from './wbs';

export interface ScheduleCalendarContext {
  calendar?: ProjectCalendar;
  members?: Member[];
}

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
  succSpanDays: number,
  dep: Dependency,
  settings: ProjectSettings,
  evalCtx?: CalendarEvalContext
): ISODate {
  const workdays = evalCtx?.calendar?.workdays ?? settings.workdays;
  const hasCalendarRules =
    (workdays.length > 0 && workdays.length < 7) ||
    Boolean(evalCtx?.calendar?.exceptions?.length) ||
    Boolean(settings.respectMemberLeaves && evalCtx?.assigneeIds?.length);

  const shiftDate = (base: ISODate, delta: number): ISODate => {
    if (delta === 0) return base;
    return hasCalendarRules
      ? addWorkingDaysISO(base, delta, settings, evalCtx)
      : addDaysISO(base, delta);
  };

  let requiredStart: ISODate;

  switch (dep.type) {
    case 'FS': {
      const nextBase = hasCalendarRules
        ? snapForwardToWorkday(addDaysISO(predEnd, 1), settings, evalCtx)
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

  if (hasCalendarRules) {
    requiredStart = snapForwardToWorkday(requiredStart, settings, evalCtx);
  }

  return requiredStart;
}

/**
 * 変更されたタスク群から依存関係を辿り、制約違反している後続タスクを自動で後ろへ押し出す。
 * - pinned === true のタスクは移動させず保護する
 * - calendar / members（個別休暇）を考慮して稼働日数を維持する
 */
export function cascadeSchedule(
  tasks: Task[],
  dependencies: Dependency[],
  seedTaskIds: string[],
  settings: ProjectSettings,
  calCtx?: ScheduleCalendarContext
): Task[] {
  if (!settings.autoSchedule || dependencies.length === 0 || seedTaskIds.length === 0) {
    return tasks;
  }

  const nextTasks = tasks.map((t) => ({ ...t }));
  const taskMap = new Map(nextTasks.map((t) => [t.id, t]));

  const outgoing = new Map<string, Dependency[]>();
  for (const dep of dependencies) {
    const list = outgoing.get(dep.fromTaskId);
    if (list) list.push(dep);
    else outgoing.set(dep.fromTaskId, [dep]);
  }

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

      // ピン留めタスク・MSO固定開始制約タスクは自動移動から保護
      if (succTask.pinned || succTask.constraintType === 'MSO') continue;

      const evalCtx: CalendarEvalContext = {
        calendar: calCtx?.calendar,
        members: calCtx?.members,
        assigneeIds: succTask.assigneeIds,
      };
      const workdays = calCtx?.calendar?.workdays ?? settings.workdays;
      const useWorkingDays =
        (workdays.length > 0 && workdays.length < 7) ||
        Boolean(calCtx?.calendar?.exceptions?.length) ||
        Boolean(settings.respectMemberLeaves && succTask.assigneeIds.length > 0);

      const succSpan = Math.max(0, diffDaysISO(succRollup.startDate, succRollup.endDate));
      let requiredStart = computeConstrainedStartDate(
        predRollup.startDate,
        predRollup.endDate,
        succSpan,
        dep,
        settings,
        evalCtx
      );
      if (
        succTask.constraintType === 'SNET' &&
        succTask.constraintDate &&
        toDayIndex(succTask.constraintDate) > toDayIndex(requiredStart)
      ) {
        requiredStart = useWorkingDays
          ? snapForwardToWorkday(succTask.constraintDate, settings, evalCtx)
          : succTask.constraintDate;
      }

      const deltaDays = diffDaysISO(succRollup.startDate, requiredStart);
      if (deltaDays <= 0) continue;

      if (succRollup.hasChildren) {
        const descIds = getDescendantIds(nextTasks, succTask.id);
        for (const dId of descIds) {
          const desc = taskMap.get(dId);
          if (!desc || desc.pinned) continue;
          const descRollup = rollups.get(dId);
          if (descRollup?.hasChildren) continue;
          const descCtx: CalendarEvalContext = {
            calendar: calCtx?.calendar,
            members: calCtx?.members,
            assigneeIds: desc.assigneeIds,
          };
          shiftSingleTask(desc, deltaDays, useWorkingDays, settings, descCtx);
        }
        enqueueWithAncestors(succTask.id);
      } else {
        if (succTask.type === 'milestone') {
          succTask.startDate = requiredStart;
          succTask.endDate = requiredStart;
        } else if (useWorkingDays) {
          const origWorking = Math.max(
            1,
            countWorkingDays(succTask.startDate, succTask.endDate, settings, evalCtx)
          );
          succTask.startDate = requiredStart;
          succTask.endDate = endDateFromWorkingDuration(
            requiredStart,
            origWorking,
            settings,
            evalCtx
          );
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
  settings: ProjectSettings,
  evalCtx: CalendarEvalContext
): void {
  if (task.type === 'milestone') {
    let next = addDaysISO(task.startDate, deltaDays);
    if (useWorkingDays) next = snapForwardToWorkday(next, settings, evalCtx);
    task.startDate = next;
    task.endDate = next;
    return;
  }

  if (useWorkingDays) {
    const origWorking = Math.max(
      1,
      countWorkingDays(task.startDate, task.endDate, settings, evalCtx)
    );
    const nextStart = snapForwardToWorkday(
      addDaysISO(task.startDate, deltaDays),
      settings,
      evalCtx
    );
    task.startDate = nextStart;
    task.endDate = endDateFromWorkingDuration(nextStart, origWorking, settings, evalCtx);
  } else {
    task.startDate = addDaysISO(task.startDate, deltaDays);
    task.endDate = addDaysISO(task.endDate, deltaDays);
  }
}

/**
 * 現在のスケジュールで制約違反となっている依存関係ID集合を返す
 * （Auto-schedule OFF 時、または後続タスクが pinned の場合の警告表示に使用）
 */
export function findViolatedDependencyIds(
  tasks: Task[],
  dependencies: Dependency[],
  settings: ProjectSettings,
  calCtx?: ScheduleCalendarContext
): Set<string> {
  const violated = new Set<string>();
  const rollups = computeRollups(tasks);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  for (const dep of dependencies) {
    const pred = rollups.get(dep.fromTaskId);
    const succ = rollups.get(dep.toTaskId);
    const succTask = taskMap.get(dep.toTaskId);
    if (!pred || !succ || !succTask) continue;

    const evalCtx: CalendarEvalContext = {
      calendar: calCtx?.calendar,
      members: calCtx?.members,
      assigneeIds: succTask.assigneeIds,
    };

    const succSpan = Math.max(0, diffDaysISO(succ.startDate, succ.endDate));
    const requiredStart = computeConstrainedStartDate(
      pred.startDate,
      pred.endDate,
      succSpan,
      dep,
      settings,
      evalCtx
    );

    if (toDayIndex(succ.startDate) < toDayIndex(requiredStart)) {
      violated.add(dep.id);
    }
  }

  return violated;
}
