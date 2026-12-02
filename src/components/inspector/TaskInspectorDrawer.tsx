import React, { useState } from 'react';
import {
  Copy,
  Diamond,
  Flame,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  TASK_COLORS,
  type ComputedTaskRow,
  type DependencyType,
} from '../../domain/types';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface TaskInspectorDrawerProps {
  allRows: ComputedTaskRow[];
}

export const TaskInspectorDrawer: React.FC<TaskInspectorDrawerProps> = ({ allRows }) => {
  const inspectorTaskId = useUiStore((s) => s.inspectorTaskId);
  const openInspector = useUiStore((s) => s.openInspector);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const dependencies = useProjectStore((s) => s.dependencies);
  const updateTask = useProjectStore((s) => s.updateTask);
  const addTask = useProjectStore((s) => s.addTask);
  const duplicateTasks = useProjectStore((s) => s.duplicateTasks);
  const deleteTasks = useProjectStore((s) => s.deleteTasks);
  const addDependency = useProjectStore((s) => s.addDependency);
  const updateDependency = useProjectStore((s) => s.updateDependency);
  const deleteDependency = useProjectStore((s) => s.deleteDependency);

  const [newPredId, setNewPredId] = useState('');
  const [newPredType, setNewPredType] = useState<DependencyType>('FS');
  const [newPredLag, setNewPredLag] = useState(0);

  if (!inspectorTaskId || !currentProject) return null;

  const row = allRows.find((r) => r.task.id === inspectorTaskId);
  if (!row) return null;

  const { task } = row;
  const isSummary = row.effectiveType === 'summary';
  const isMilestone = row.effectiveType === 'milestone';

  const incomingDeps = dependencies.filter((d) => d.toTaskId === task.id);
  const outgoingDeps = dependencies.filter((d) => d.fromTaskId === task.id);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const rowMap = new Map(allRows.map((r) => [r.task.id, r]));

  const candidatePreds = allRows.filter(
    (r) =>
      r.task.id !== task.id &&
      !incomingDeps.some((d) => d.fromTaskId === r.task.id)
  );

  const handleAddPred = () => {
    if (!newPredId) return;
    const res = addDependency(newPredId, task.id, newPredType, newPredLag);
    if (res.ok) {
      setNewPredId('');
      setNewPredLag(0);
      pushToast('先行タスクを接続しました', 'success', true);
    } else if (res.error) {
      pushToast(res.error, 'error');
    }
  };

  return (
    <aside className="fixed inset-0 md:static md:inset-auto w-full md:w-80 lg:w-96 shrink-0 h-full md:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col shadow-xl z-50 md:z-30">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            WBS {row.wbsNumber}
          </span>
          {row.isCritical && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <Flame className="w-3 h-3" />
              CP
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openInspector(null)}
            className="md:hidden px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
          >
            完了
          </button>
          <button
            type="button"
            onClick={() => openInspector(null)}
            className="hidden md:inline-flex p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* Title */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">タスク名</label>
          <input
            type="text"
            enterKeyHint="done"
            value={task.title}
            onChange={(e) => updateTask(task.id, { title: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base md:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>

        {/* Type selector */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">種別</label>
          {isSummary ? (
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
              サマリータスク（子タスクから日程・進捗を自動集計）
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateTask(task.id, { type: 'task' })}
                className={`py-1.5 rounded-lg border font-medium transition ${
                  !isMilestone
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                通常タスク
              </button>
              <button
                type="button"
                onClick={() =>
                  updateTask(task.id, { type: 'milestone', endDate: task.startDate })
                }
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border font-medium transition ${
                  isMilestone
                    ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-400 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Diamond className="w-3.5 h-3.5" />
                マイルストーン
              </button>
            </div>
          )}
        </div>

        {/* Schedule Dates */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">開始日</label>
            <input
              type="date"
              disabled={isSummary}
              value={row.startDate}
              onChange={(e) => {
                if (e.target.value) updateTask(task.id, { startDate: e.target.value });
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-50"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">終了日</label>
            <input
              type="date"
              disabled={isSummary || isMilestone}
              value={row.endDate}
              onChange={(e) => {
                if (e.target.value) updateTask(task.id, { endDate: e.target.value });
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 disabled:opacity-50"
            />
          </div>
        </div>

        {/* Duration & Slack info */}
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
          <span>
            期間: <strong>{isMilestone ? '0日' : `${row.workingDays}営業日`}</strong> (暦
            {row.durationDays}日)
          </span>
          {row.slackDays !== null && (
            <span>
              余裕(Slack):{' '}
              <strong className={row.slackDays <= 0 ? 'text-rose-600 dark:text-rose-400' : ''}>
                {row.slackDays}日
              </strong>
            </span>
          )}
        </div>

        {/* Progress */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold text-slate-500">進捗率</label>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
              {row.progress}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={isSummary}
            value={row.progress}
            onChange={(e) => updateTask(task.id, { progress: Number(e.target.value) })}
            className="w-full accent-indigo-600 disabled:opacity-40"
          />
          {!isSummary && (
            <div className="flex items-center gap-1 mt-1">
              {[0, 25, 50, 75, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => updateTask(task.id, { progress: v })}
                  className={`flex-1 py-0.5 rounded text-[11px] font-mono border transition ${
                    row.progress === v
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {v}%
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Assignees */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">担当者</label>
          <div className="flex flex-wrap gap-1.5">
            {currentProject.members.map((m) => {
              const active = task.assigneeIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const next = active
                      ? task.assigneeIds.filter((id) => id !== m.id)
                      : [...task.assigneeIds, m.id];
                    updateTask(task.id, { assigneeIds: next });
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium border transition ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-500/20 border-indigo-400 text-indigo-700 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: m.color }}
                  />
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Color Palette */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">
            バーカラー
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TASK_COLORS.map((c) => {
              const selected =
                (task.color || currentProject.settings.defaultTaskColor) === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateTask(task.id, { color: c })}
                  style={{ backgroundColor: c }}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    selected
                      ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-950 scale-110'
                      : 'hover:scale-110'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Dependencies Section */}
        <div>
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1.5">
            <Link2 className="w-3.5 h-3.5" />
            先行タスク（依存関係）
          </div>

          {incomingDeps.length === 0 ? (
            <p className="text-[11px] text-slate-400 mb-2">先行タスクはありません</p>
          ) : (
            <div className="space-y-1.5 mb-2">
              {incomingDeps.map((dep) => {
                const pred = taskMap.get(dep.fromTaskId);
                const predWbs = rowMap.get(dep.fromTaskId)?.wbsNumber;
                return (
                  <div
                    key={dep.id}
                    className="flex items-center gap-1.5 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <span className="font-mono text-[10px] text-slate-400">{predWbs}</span>
                    <span className="truncate flex-1 text-slate-700 dark:text-slate-200">
                      {pred?.title ?? '(削除済)'}
                    </span>
                    <select
                      value={dep.type}
                      onChange={(e) =>
                        updateDependency(dep.id, { type: e.target.value as DependencyType })
                      }
                      className="text-[10px] font-mono px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="FS">FS</option>
                      <option value="SS">SS</option>
                      <option value="FF">FF</option>
                      <option value="SF">SF</option>
                    </select>
                    <input
                      type="number"
                      value={dep.lagDays}
                      onChange={(e) =>
                        updateDependency(dep.id, { lagDays: Number(e.target.value) || 0 })
                      }
                      title="ラグ日数"
                      className="w-11 text-[10px] font-mono text-right px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => deleteDependency(dep.id)}
                      className="p-0.5 text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add new predecessor */}
          <div className="flex items-center gap-1">
            <select
              value={newPredId}
              onChange={(e) => setNewPredId(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <option value="">先行タスクを選択...</option>
              {candidatePreds.map((r) => (
                <option key={r.task.id} value={r.task.id}>
                  {r.wbsNumber} {r.task.title}
                </option>
              ))}
            </select>
            <select
              value={newPredType}
              onChange={(e) => setNewPredType(e.target.value as DependencyType)}
              className="w-14 px-1 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            >
              <option value="FS">FS</option>
              <option value="SS">SS</option>
              <option value="FF">FF</option>
              <option value="SF">SF</option>
            </select>
            <button
              type="button"
              disabled={!newPredId}
              onClick={handleAddPred}
              className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
              title="先行タスクを追加"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {outgoingDeps.length > 0 && (
            <div className="mt-2 text-[11px] text-slate-400">
              後続タスク:{' '}
              {outgoingDeps
                .map((d) => `${rowMap.get(d.toTaskId)?.wbsNumber ?? ''} ${taskMap.get(d.toTaskId)?.title ?? ''}`)
                .join(', ')}
            </div>
          )}
        </div>

        {/* Notes */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">メモ・詳細</label>
          <textarea
            rows={4}
            value={task.notes}
            onChange={(e) => updateTask(task.id, { notes: e.target.value })}
            placeholder="完了条件や補足事項を記入..."
            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base md:text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
          />
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const child = addTask({ parentId: task.id });
              if (child) openInspector(child.id);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Plus className="w-3.5 h-3.5" />
            子タスク
          </button>
          <button
            type="button"
            onClick={() => {
              const ids = duplicateTasks([task.id]);
              if (ids[0]) openInspector(ids[0]);
              pushToast('タスクを複製しました', 'success', true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <Copy className="w-3.5 h-3.5" />
            複製
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const count = deleteTasks([task.id]);
            openInspector(null);
            pushToast(`${count}件のタスクを削除しました`, 'info', true);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
        >
          <Trash2 className="w-3.5 h-3.5" />
          削除
        </button>
      </div>
    </aside>
  );
};
