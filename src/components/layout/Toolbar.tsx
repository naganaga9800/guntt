import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Crosshair,
  Diamond,
  Filter,
  Flame,
  Link2,
  ListCollapse,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { StatusFilter, ZoomLevel } from '../../domain/types';
import { isFilterActive } from '../../domain/wbs';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const ZOOM_OPTIONS: Array<{ value: ZoomLevel; label: string; shortLabel: string }> = [
  { value: 'day', label: '日', shortLabel: '日' },
  { value: 'week', label: '週', shortLabel: '週' },
  { value: 'month', label: '月', shortLabel: '月' },
  { value: 'quarter', label: '四半期', shortLabel: 'Q' },
];

export const Toolbar: React.FC = () => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const shiftTasksBulk = useProjectStore((s) => s.shiftTasksBulk);
  const duplicateTasks = useProjectStore((s) => s.duplicateTasks);
  const deleteTasks = useProjectStore((s) => s.deleteTasks);

  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const setZoomLevel = useUiStore((s) => s.setZoomLevel);
  const density = useUiStore((s) => s.density);
  const setDensity = useUiStore((s) => s.setDensity);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const toggleCriticalPath = useUiStore((s) => s.toggleCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const toggleDependencies = useUiStore((s) => s.toggleDependencies);
  const filter = useUiStore((s) => s.filter);
  const setFilter = useUiStore((s) => s.setFilter);
  const resetFilter = useUiStore((s) => s.resetFilter);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setSelectedTaskIds = useUiStore((s) => s.setSelectedTaskIds);
  const setEditingCell = useUiStore((s) => s.setEditingCell);
  const setFocusedCell = useUiStore((s) => s.setFocusedCell);
  const openInspector = useUiStore((s) => s.openInspector);
  const requestScrollToToday = useUiStore((s) => s.requestScrollToToday);
  const pushToast = useUiStore((s) => s.pushToast);

  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  const members = currentProject?.members ?? [];
  const autoSchedule = currentProject?.settings.autoSchedule ?? true;
  const filtering = isFilterActive(filter);

  const handleQuickAdd = (type: 'task' | 'milestone', openSheetOnMobile = false) => {
    const afterTaskId =
      selectedTaskIds.length > 0 ? selectedTaskIds[selectedTaskIds.length - 1] : null;
    const created = addTask({ afterTaskId, type });
    if (created) {
      setSelectedTaskIds([created.id]);
      setFocusedCell({ taskId: created.id, column: 'title' });
      if (openSheetOnMobile && window.innerWidth < 768) {
        openInspector(created.id);
      } else {
        setEditingCell({ taskId: created.id, column: 'title' });
      }
    }
  };

  return (
    <div className="shrink-0 flex flex-col border-b border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 select-none z-20">
      {/* Main Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2">
        {/* Left: Create & Bulk Selection Bar */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => handleQuickAdd('task', true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition cursor-pointer"
            title="タスクを追加 (Ctrl+Enter)"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>追加</span>
          </button>

          <button
            type="button"
            onClick={() => handleQuickAdd('milestone', true)}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            title="マイルストーンを追加"
          >
            <Diamond className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden xl:inline">マイルストーン</span>
          </button>

          {/* Mobile Filter & Options Expand Toggle */}
          <button
            type="button"
            onClick={() => setMobileToolsOpen((o) => !o)}
            className={`md:hidden relative inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition ${
              mobileToolsOpen || filtering
                ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
            title="検索・フィルタ・表示オプション"
          >
            <Filter className="w-3.5 h-3.5" />
            {filtering && (
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
            )}
          </button>

          {/* Bulk action bar when >=2 tasks selected */}
          {selectedTaskIds.length >= 2 && (
            <div className="flex items-center gap-1 ml-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-xs">
              <span className="font-semibold text-indigo-700 dark:text-indigo-300 px-1">
                {selectedTaskIds.length}件選択
              </span>
              <button
                type="button"
                onClick={() => {
                  shiftTasksBulk(selectedTaskIds, -1);
                  pushToast(`${selectedTaskIds.length}件を1日前へシフトしました`, 'info', true);
                }}
                className="p-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                title="選択タスクを1日前へ"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  shiftTasksBulk(selectedTaskIds, 1);
                  pushToast(`${selectedTaskIds.length}件を1日後へシフトしました`, 'info', true);
                }}
                className="p-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                title="選択タスクを1日後へ"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = duplicateTasks(selectedTaskIds);
                  setSelectedTaskIds(ids);
                  pushToast(`${ids.length}件を複製しました`, 'success', true);
                }}
                className="p-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                title="選択タスクを複製 (Ctrl+D)"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const count = deleteTasks(selectedTaskIds);
                  clearSelection();
                  pushToast(`${count}件のタスクを削除しました`, 'info', true);
                }}
                className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400"
                title="選択タスクを削除 (Delete)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="p-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-slate-500"
                title="選択解除"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center: Search & Filters (Desktop inline) */}
        <div className="hidden md:flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filter.search}
              onChange={(e) => setFilter({ search: e.target.value })}
              placeholder="タスクを検索..."
              className="w-36 sm:w-44 pl-8 pr-6 py-1 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition"
            />
            {filter.search && (
              <button
                type="button"
                onClick={() => setFilter({ search: '' })}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={filter.assigneeId}
            onChange={(e) => setFilter({ assigneeId: e.target.value })}
            className="px-2 py-1 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            title="担当者で絞り込み"
          >
            <option value="all">担当者: すべて</option>
            <option value="unassigned">未割り当て</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
            className="px-2 py-1 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            title="ステータスで絞り込み"
          >
            <option value="all">状態: すべて</option>
            <option value="not_started">未着手 (0%)</option>
            <option value="in_progress">進行中</option>
            <option value="completed">完了 (100%)</option>
            <option value="overdue">期限超過</option>
          </select>

          {filtering && (
            <button
              type="button"
              onClick={resetFilter}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
              title="フィルタを解除"
            >
              <RotateCcw className="w-3 h-3" />
              解除
            </button>
          )}
        </div>

        {/* Right: Zoom & View Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Zoom Segmented Control */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            {ZOOM_OPTIONS.map((z) => (
              <button
                key={z.value}
                type="button"
                onClick={() => setZoomLevel(z.value)}
                className={`px-1.5 sm:px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                  zoomLevel === z.value
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="sm:hidden">{z.shortLabel}</span>
                <span className="hidden sm:inline">{z.label}</span>
              </button>
            ))}
          </div>

          {/* Today jump */}
          <button
            type="button"
            onClick={requestScrollToToday}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            title="今日へジャンプ (T)"
          >
            <Crosshair className="w-3.5 h-3.5 text-rose-500" />
            <span className="hidden xs:inline sm:inline">今日</span>
          </button>

          {/* Desktop Toggles */}
          <div className="hidden md:flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleCriticalPath}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                showCriticalPath
                  ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
              title="クリティカルパス（遅延許容ゼロの重要経路）を強調表示"
            >
              <Flame className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">CP</span>
            </button>

            <button
              type="button"
              onClick={toggleDependencies}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                showDependencies
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
              title="依存関係矢印の表示切替"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                updateProjectSettings({ autoSchedule: !autoSchedule });
                pushToast(
                  !autoSchedule
                    ? '自動スケジュール連動を ON にしました'
                    : '自動スケジュール連動を OFF にしました（違反矢印を警告表示）',
                  'info'
                );
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                autoSchedule
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
              title={
                autoSchedule
                  ? '自動スケジュール連動 ON（先行タスク変更時に後続を自動調整）'
                  : '自動スケジュール連動 OFF（手動調整モード）'
              }
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">連動</span>
            </button>

            <button
              type="button"
              onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
              title={density === 'comfortable' ? 'コンパクト表示へ切替' : '標準行高へ切替'}
            >
              {density === 'comfortable' ? (
                <ListCollapse className="w-3.5 h-3.5" />
              ) : (
                <Rows3 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Mobile Filter & Options Drawer */}
      {mobileToolsOpen && (
        <div className="md:hidden px-2.5 pb-2.5 pt-1 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filter.search}
                onChange={(e) => setFilter({ search: e.target.value })}
                placeholder="タスクを検索..."
                className="w-full pl-8 pr-6 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              {filter.search && (
                <button
                  type="button"
                  onClick={() => setFilter({ search: '' })}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {filtering && (
              <button
                type="button"
                onClick={resetFilter}
                className="px-2 py-1.5 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/15"
              >
                解除
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={filter.assigneeId}
              onChange={(e) => setFilter({ assigneeId: e.target.value })}
              className="px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <option value="all">担当者: すべて</option>
              <option value="unassigned">未割り当て</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={filter.status}
              onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
              className="px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <option value="all">状態: すべて</option>
              <option value="not_started">未着手 (0%)</option>
              <option value="in_progress">進行中</option>
              <option value="completed">完了 (100%)</option>
              <option value="overdue">期限超過</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={toggleCriticalPath}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                showCriticalPath
                  ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 text-rose-700 dark:text-rose-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              クリティカルパス
            </button>
            <button
              type="button"
              onClick={toggleDependencies}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                showDependencies
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 text-indigo-700 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              依存線
            </button>
            <button
              type="button"
              onClick={() => updateProjectSettings({ autoSchedule: !autoSchedule })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                autoSchedule
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              自動連動
            </button>
            <button
              type="button"
              onClick={() => handleQuickAdd('milestone', true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Diamond className="w-3.5 h-3.5 text-amber-500" />
              + マイルストーン
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
