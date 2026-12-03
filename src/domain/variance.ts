import type { ComputedTaskRow, ISODate, ScheduleHealth, Task } from './types';
import { diffDaysISO, toDayIndex } from './dateUtils';
import type { RollupValue } from './wbs';

export interface TaskVarianceInfo {
  startVarianceDays: number | null;
  endVarianceDays: number | null;
  scheduleHealth: ScheduleHealth;
}

export interface ProjectVarianceSummary {
  totalWithBaseline: number;
  onTimeCount: number;
  delayedCount: number;
  aheadCount: number;
  onTimeRate: number; // 0..100
  maxDelayDays: number;
}

/**
 * 計画（ベースライン）vs 実績/最新予定の予実差異と健全性を算出する。
 * 正の値は「遅延」、負の値は「前倒し」、0 は「計画通り」。
 */
export function computeTaskVariance(
  task: Task,
  rollup: RollupValue,
  today: ISODate
): TaskVarianceInfo {
  const effectiveStart = task.actualStartDate || rollup.startDate;
  const effectiveEnd =
    rollup.progress >= 100 && task.actualEndDate ? task.actualEndDate : rollup.endDate;

  const startVarianceDays = task.baselineStartDate
    ? diffDaysISO(task.baselineStartDate, effectiveStart)
    : null;
  const endVarianceDays = task.baselineEndDate
    ? diffDaysISO(task.baselineEndDate, effectiveEnd)
    : null;

  let scheduleHealth: ScheduleHealth = 'on_track';
  if (rollup.progress >= 100) {
    scheduleHealth = 'completed';
  } else if (toDayIndex(rollup.endDate) < toDayIndex(today)) {
    scheduleHealth = 'overdue';
  } else if (endVarianceDays !== null && endVarianceDays > 0) {
    scheduleHealth = 'delayed';
  } else if (endVarianceDays !== null && endVarianceDays < 0) {
    scheduleHealth = 'ahead';
  }

  return {
    startVarianceDays,
    endVarianceDays,
    scheduleHealth,
  };
}

/** プロジェクト全体の予実サマリー指標（リーフタスク対象） */
export function computeProjectVarianceSummary(rows: ComputedTaskRow[]): ProjectVarianceSummary {
  const leaves = rows.filter((r) => !r.hasChildren && r.endVarianceDays !== null);
  const totalWithBaseline = leaves.length;
  if (totalWithBaseline === 0) {
    return {
      totalWithBaseline: 0,
      onTimeCount: 0,
      delayedCount: 0,
      aheadCount: 0,
      onTimeRate: 100,
      maxDelayDays: 0,
    };
  }

  let onTimeCount = 0;
  let delayedCount = 0;
  let aheadCount = 0;
  let maxDelayDays = 0;

  for (const row of leaves) {
    const v = row.endVarianceDays!;
    if (v > 0) {
      delayedCount++;
      if (v > maxDelayDays) maxDelayDays = v;
    } else if (v < 0) {
      aheadCount++;
      onTimeCount++;
    } else {
      onTimeCount++;
    }
  }

  return {
    totalWithBaseline,
    onTimeCount,
    delayedCount,
    aheadCount,
    onTimeRate: Math.round((onTimeCount / totalWithBaseline) * 100),
    maxDelayDays,
  };
}

export function formatVarianceDays(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return '±0';
  return days > 0 ? `+${days}日` : `${days}日`;
}
