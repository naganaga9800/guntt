import React from 'react';
import { AlertTriangle, CheckCircle2, Flame, Layers, Link2 } from 'lucide-react';
import type { ComputedTaskRow, CriticalPathResult } from '../../domain/types';
import { todayISODate, toDayIndex } from '../../domain/dateUtils';

interface StatusBarProps {
  allRows: ComputedTaskRow[];
  visibleRows: ComputedTaskRow[];
  dependencyCount: number;
  violatedCount: number;
  criticalResult: CriticalPathResult;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  allRows,
  visibleRows,
  dependencyCount,
  violatedCount,
  criticalResult,
}) => {
  const leafRows = allRows.filter((r) => !r.hasChildren);
  const completedCount = leafRows.filter((r) => r.progress >= 100).length;
  const todayIdx = toDayIndex(todayISODate());
  const overdueCount = leafRows.filter(
    (r) => r.progress < 100 && toDayIndex(r.endDate) < todayIdx
  ).length;
  const avgProgress =
    leafRows.length > 0
      ? Math.round(leafRows.reduce((acc, r) => acc + r.progress, 0) / leafRows.length)
      : 0;

  return (
    <footer className="h-7 shrink-0 flex items-center justify-between px-3 border-t border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-500 dark:text-slate-400 select-none">
      <div className="flex items-center gap-4">
        <span className="inline-flex items-center gap-1">
          <Layers className="w-3 h-3 text-slate-400" />
          表示 {visibleRows.length} / 全 {allRows.length} タスク
        </span>

        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
          完了 {completedCount}/{leafRows.length} ({avgProgress}%)
        </span>

        {overdueCount > 0 && (
          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
            <AlertTriangle className="w-3 h-3" />
            期限超過 {overdueCount}件
          </span>
        )}

        <span className="hidden sm:inline-flex items-center gap-1">
          <Link2 className="w-3 h-3 text-slate-400" />
          依存関係 {dependencyCount}
          {violatedCount > 0 && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              (制約違反 {violatedCount})
            </span>
          )}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <span className="hidden md:inline-flex items-center gap-1">
          <Flame className="w-3 h-3 text-rose-500" />
          クリティカルパス: {criticalResult.criticalTaskIds.size}タスク・
          {criticalResult.projectDurationDays}日
        </span>
        <span className="hidden lg:inline text-slate-400 dark:text-slate-500">
          Enter編集 / Ctrl+Enter追加 / Alt+←→階層 / Ctrl+ホイールズーム
        </span>
      </div>
    </footer>
  );
};
