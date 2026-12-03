import type {
  ISODate,
  Member,
  ProjectCalendar,
  ProjectSettings,
  Task,
} from './types';
import {
  countWorkingDays,
  fromDayIndex,
  getTaskLeaveMembers,
  isNonWorkingDay,
  toDayIndex,
  type CalendarEvalContext,
} from './dateUtils';
import { computeRollups } from './wbs';

export interface DailyAllocationEntry {
  taskId: string;
  taskTitle: string;
  hours: number;
}

export type WorkloadStatus = 'idle' | 'ok' | 'high' | 'overloaded' | 'leave_conflict';

export interface MemberDayLoad {
  date: ISODate;
  dayIdx: number;
  capacityHours: number;
  allocatedHours: number;
  utilization: number; // 0..∞ (1.0 = 100%)
  status: WorkloadStatus;
  isLeave: boolean;
  isProjectOff: boolean;
  entries: DailyAllocationEntry[];
}

export interface MemberWorkloadRow {
  member: Member;
  dailyCapacityHours: number;
  days: MemberDayLoad[];
  totalAllocatedHours: number;
  totalCapacityHours: number;
  peakUtilization: number;
  overloadedDays: number;
  leaveConflictDays: number;
}

export interface ProjectWorkloadSummary {
  startDayIdx: number;
  endDayIdx: number;
  rows: MemberWorkloadRow[];
  overloadedMemberCount: number;
  totalOverloadedDays: number;
}

export const DEFAULT_DAILY_CAPACITY_HOURS = 8;

/**
 * 担当者ごとの日次稼働キャパシティ・割当工数・負荷率・休暇衝突を算出する（S1）
 */
export function computeProjectWorkloads(
  tasks: Task[],
  members: Member[],
  settings: ProjectSettings,
  calendar: ProjectCalendar | undefined,
  startDayIdx: number,
  endDayIdx: number
): ProjectWorkloadSummary {
  const totalDays = Math.max(0, endDayIdx - startDayIdx + 1);
  if (members.length === 0 || totalDays === 0) {
    return {
      startDayIdx,
      endDayIdx,
      rows: [],
      overloadedMemberCount: 0,
      totalOverloadedDays: 0,
    };
  }

  const rollups = computeRollups(tasks);
  const leafTasks = tasks.filter((t) => {
    const r = rollups.get(t.id);
    return !r?.hasChildren && (r?.effectiveType ?? t.type) !== 'milestone' && t.assigneeIds.length > 0;
  });

  // 日付ごとの基本非稼働フラグを前計算
  const isoDates: ISODate[] = new Array(totalDays);
  const projectOffFlags: boolean[] = new Array(totalDays);
  for (let i = 0; i < totalDays; i++) {
    const iso = fromDayIndex(startDayIdx + i);
    isoDates[i] = iso;
    projectOffFlags[i] = isNonWorkingDay(iso, settings, { calendar });
  }

  // メンバーごとの初期日次セルを構築
  const memberIndexMap = new Map<string, number>();
  const rows: MemberWorkloadRow[] = members.map((member, mIdx) => {
    memberIndexMap.set(member.id, mIdx);
    const dailyCap =
      typeof member.dailyCapacityHours === 'number' && member.dailyCapacityHours > 0
        ? member.dailyCapacityHours
        : DEFAULT_DAILY_CAPACITY_HOURS;

    const days: MemberDayLoad[] = new Array(totalDays);
    let totalCap = 0;
    for (let i = 0; i < totalDays; i++) {
      const iso = isoDates[i];
      const isProjectOff = projectOffFlags[i];
      const isLeave = getTaskLeaveMembers(iso, [member.id], [member]).length > 0;
      const cap = isProjectOff || isLeave ? 0 : dailyCap;
      totalCap += cap;
      days[i] = {
        date: iso,
        dayIdx: startDayIdx + i,
        capacityHours: cap,
        allocatedHours: 0,
        utilization: 0,
        status: 'idle',
        isLeave,
        isProjectOff,
        entries: [],
      };
    }

    return {
      member,
      dailyCapacityHours: dailyCap,
      days,
      totalAllocatedHours: 0,
      totalCapacityHours: totalCap,
      peakUtilization: 0,
      overloadedDays: 0,
      leaveConflictDays: 0,
    };
  });

  // 各リーフタスクの工数を担当メンバーの各日へ配分
  for (const task of leafTasks) {
    const taskStartIdx = toDayIndex(task.startDate);
    const taskEndIdx = toDayIndex(task.endDate);
    if (taskEndIdx < startDayIdx || taskStartIdx > endDayIdx) continue;

    const assigneeCount = task.assigneeIds.length;
    const overlapStart = Math.max(startDayIdx, taskStartIdx);
    const overlapEnd = Math.min(endDayIdx, taskEndIdx);

    for (const memberId of task.assigneeIds) {
      const mIdx = memberIndexMap.get(memberId);
      if (mIdx === undefined) continue;
      const row = rows[mIdx];
      const member = row.member;
      const alloc = (task.allocations ?? []).find((a) => a.memberId === memberId);

      const evalCtx: CalendarEvalContext = {
        calendar,
        members: [member],
        assigneeIds: [memberId],
      };

      const respectLeaves = settings.respectMemberLeaves !== false;
      // メンバーにとってのタスク期間内の稼働日数（休暇考慮あり/なし）
      const memberWorkDays = countWorkingDays(task.startDate, task.endDate, settings, evalCtx);
      const projectWorkDays = countWorkingDays(task.startDate, task.endDate, settings, { calendar });
      const calendarDays = Math.max(1, taskEndIdx - taskStartIdx + 1);
      const effectiveDivisor =
        memberWorkDays > 0 ? memberWorkDays : projectWorkDays > 0 ? projectWorkDays : calendarDays;

      // 1 稼働日あたりの割当時間（優先順位: plannedHours > allocationPercent > estimatedHours > 100%占有）
      let dailyHours: number;
      if (alloc?.plannedHours !== undefined && alloc.plannedHours >= 0) {
        dailyHours = alloc.plannedHours / effectiveDivisor;
      } else if (alloc?.allocationPercent !== undefined && alloc.allocationPercent >= 0) {
        dailyHours = row.dailyCapacityHours * (alloc.allocationPercent / 100);
      } else if (task.estimatedHours !== undefined && task.estimatedHours >= 0) {
        dailyHours = task.estimatedHours / (effectiveDivisor * assigneeCount);
      } else {
        dailyHours = row.dailyCapacityHours;
      }

      if (dailyHours <= 0) continue;

      const forceConflictOnLeave =
        !respectLeaves || Boolean(task.pinned) || task.constraintType === 'MSO' || memberWorkDays === 0;
      const forceOnProjectOff = projectWorkDays === 0;

      for (let dIdx = overlapStart; dIdx <= overlapEnd; dIdx++) {
        const cell = row.days[dIdx - startDayIdx];
        if (!cell) continue;

        if (cell.isProjectOff && !forceOnProjectOff) continue;
        if (cell.isLeave && !forceConflictOnLeave) continue;

        const roundedHours = Math.round(dailyHours * 100) / 100;
        cell.allocatedHours = Math.round((cell.allocatedHours + roundedHours) * 100) / 100;
        cell.entries.push({
          taskId: task.id,
          taskTitle: task.title,
          hours: roundedHours,
        });
      }
    }
  }

  // 負荷率・ステータス・サマリー集計
  let overloadedMemberCount = 0;
  let totalOverloadedDays = 0;

  for (const row of rows) {
    let totalAlloc = 0;
    let peakUtil = 0;
    let overDays = 0;
    let leaveConflicts = 0;

    for (const cell of row.days) {
      totalAlloc += cell.allocatedHours;
      if (cell.allocatedHours <= 0) {
        cell.utilization = 0;
        cell.status = 'idle';
        continue;
      }

      if (cell.capacityHours <= 0) {
        cell.utilization = Infinity;
        if (cell.isLeave) {
          cell.status = 'leave_conflict';
          leaveConflicts++;
        } else {
          cell.status = 'overloaded';
        }
        overDays++;
        peakUtil = Math.max(peakUtil, 2);
      } else {
        const util = cell.allocatedHours / cell.capacityHours;
        cell.utilization = util;
        if (util > peakUtil) peakUtil = util;
        if (util > 1.001) {
          cell.status = 'overloaded';
          overDays++;
        } else if (util > 0.801) {
          cell.status = 'high';
        } else {
          cell.status = 'ok';
        }
      }
    }

    row.totalAllocatedHours = Math.round(totalAlloc * 10) / 10;
    row.peakUtilization = peakUtil;
    row.overloadedDays = overDays;
    row.leaveConflictDays = leaveConflicts;

    if (overDays > 0) {
      overloadedMemberCount++;
      totalOverloadedDays += overDays;
    }
  }

  return {
    startDayIdx,
    endDayIdx,
    rows,
    overloadedMemberCount,
    totalOverloadedDays,
  };
}
