import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, GanttChart, List, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_PROJECT_SETTINGS } from './domain/types';
import { todayISODate } from './domain/dateUtils';
import { buildComputedRows } from './domain/wbs';
import { calculateCriticalPath } from './domain/criticalPath';
import { findViolatedDependencyIds } from './domain/scheduler';
import { useProjectStore } from './store/projectStore';
import { DEFAULT_FILTER, useUiStore, type MobileViewMode } from './store/uiStore';
import { TopBar } from './components/layout/TopBar';
import { Toolbar } from './components/layout/Toolbar';
import { StatusBar } from './components/layout/StatusBar';
import { ToastContainer } from './components/layout/ToastContainer';
import { WbsTable } from './components/wbs/WbsTable';
import { GanttTimeline } from './components/timeline/GanttTimeline';
import { TaskInspectorDrawer } from './components/inspector/TaskInspectorDrawer';
import { ProjectSettingsModal } from './components/modals/ProjectSettingsModal';
import { ImportExportModal } from './components/modals/ImportExportModal';
import { NewProjectModal } from './components/modals/NewProjectModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useIsMobile } from './hooks/useIsMobile';

export function App() {
  const init = useProjectStore((s) => s.init);
  const isInitialized = useProjectStore((s) => s.isInitialized);
  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const dependencies = useProjectStore((s) => s.dependencies);

  const density = useUiStore((s) => s.density);
  const filter = useUiStore((s) => s.filter);
  const tableWidth = useUiStore((s) => s.tableWidth);
  const setTableWidth = useUiStore((s) => s.setTableWidth);
  const mobileView = useUiStore((s) => s.mobileView);
  const setMobileView = useUiStore((s) => s.setMobileView);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const openInspector = useUiStore((s) => s.openInspector);

  const isMobile = useIsMobile();

  const wbsScrollRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const mainAreaRef = useRef<HTMLDivElement>(null);
  const syncingSourceRef = useRef<'wbs' | 'timeline' | null>(null);

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(700);
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  // メイン領域の高さ監視（仮想スクロール用）
  useEffect(() => {
    const el = mainAreaRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const settings = currentProject?.settings ?? DEFAULT_PROJECT_SETTINGS;
  const today = todayISODate();
  const rowHeight = density === 'compact' ? 30 : 38;

  // クリティカルパス計算 (メモ化)
  const criticalResult = useMemo(
    () => calculateCriticalPath(tasks, dependencies, settings),
    [tasks, dependencies, settings]
  );

  // 制約違反依存関係
  const violatedDependencyIds = useMemo(
    () => findViolatedDependencyIds(tasks, dependencies, settings),
    [tasks, dependencies, settings]
  );

  // 全行（フィルタなし、インスペクタ・統計用）
  const allRows = useMemo(
    () =>
      buildComputedRows(tasks, DEFAULT_FILTER, criticalResult, settings, today, {
        ignoreCollapse: true,
      }),
    [tasks, criticalResult, settings, today]
  );

  // 表示行（フィルタ・折りたたみ反映）
  const visibleRows = useMemo(
    () => buildComputedRows(tasks, filter, criticalResult, settings, today),
    [tasks, filter, criticalResult, settings, today]
  );

  // キーボードナビゲーション有効化
  useKeyboardNavigation(visibleRows);

  // 左右垂直スクロール双方向同期
  const handleWbsScroll = () => {
    const wbsEl = wbsScrollRef.current;
    const tlEl = timelineScrollRef.current;
    if (!wbsEl) return;
    setScrollTop(wbsEl.scrollTop);
    if (!tlEl) return;
    if (syncingSourceRef.current === 'timeline') {
      syncingSourceRef.current = null;
      return;
    }
    syncingSourceRef.current = 'wbs';
    tlEl.scrollTop = wbsEl.scrollTop;
  };

  const handleTimelineScroll = () => {
    const wbsEl = wbsScrollRef.current;
    const tlEl = timelineScrollRef.current;
    if (!tlEl) return;
    setScrollTop(tlEl.scrollTop);
    if (!wbsEl) return;
    if (syncingSourceRef.current === 'wbs') {
      syncingSourceRef.current = null;
      return;
    }
    syncingSourceRef.current = 'timeline';
    wbsEl.scrollTop = tlEl.scrollTop;
  };

  // スプリッター幅リサイズ（PC用）
  const handleStartSplitResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = tableWidth;
    setIsResizingSplit(true);

    const onMove = (ev: PointerEvent) => {
      setTableWidth(startWidth + (ev.clientX - startX));
    };
    const onUp = () => {
      setIsResizingSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!isInitialized) {
    return (
      <div className="h-dvh flex items-center justify-center bg-white dark:bg-slate-950 text-slate-500 text-sm">
        プロジェクトを読み込んでいます...
      </div>
    );
  }

  const showWbsPane = !isMobile || mobileView === 'split' || mobileView === 'list';
  const showTimelinePane = !isMobile || mobileView === 'split' || mobileView === 'timeline';
  const isMobileSplit = isMobile && mobileView === 'split';
  const primarySelectedId = selectedTaskIds.length > 0 ? selectedTaskIds[selectedTaskIds.length - 1] : null;

  return (
    <div
      className={`h-dvh flex flex-col overflow-hidden bg-white dark:bg-slate-950 ${
        isResizingSplit ? 'no-select cursor-col-resize' : ''
      }`}
    >
      <TopBar />
      <Toolbar />

      {/* Main Split Workspace */}
      <div ref={mainAreaRef} className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Pane: WBS Table */}
        {showWbsPane && (
          <div
            style={
              isMobile
                ? mobileView === 'list'
                  ? { width: '100%' }
                  : undefined
                : { width: tableWidth }
            }
            className={`shrink-0 h-full overflow-hidden ${
              isMobileSplit ? 'w-[42%] min-w-[132px] max-w-[180px]' : ''
            }`}
          >
            <WbsTable
              rows={visibleRows}
              rowHeight={rowHeight}
              scrollContainerRef={wbsScrollRef}
              onScroll={handleWbsScroll}
              scrollTop={scrollTop}
              viewportHeight={viewportHeight}
              compactMobileSplit={isMobileSplit}
            />
          </div>
        )}

        {/* Resizable Split Handle (PC) / Thin Divider (Mobile Split) */}
        {showWbsPane && showTimelinePane && (
          isMobile ? (
            <div className="w-px shrink-0 h-full bg-slate-200 dark:bg-slate-800" />
          ) : (
            <div
              onPointerDown={handleStartSplitResize}
              title="ドラッグしてテーブル幅を調整"
              className="w-1.5 shrink-0 h-full cursor-col-resize bg-slate-200/80 dark:bg-slate-800 hover:bg-indigo-500 dark:hover:bg-indigo-500 transition-colors z-20"
            />
          )
        )}

        {/* Right Pane: Gantt Timeline */}
        {showTimelinePane && (
          <GanttTimeline
            rows={visibleRows}
            dependencies={dependencies}
            criticalDependencyIds={criticalResult.criticalDependencyIds}
            violatedDependencyIds={violatedDependencyIds}
            rowHeight={rowHeight}
            scrollContainerRef={timelineScrollRef}
            onScroll={handleTimelineScroll}
            scrollTop={scrollTop}
            viewportHeight={viewportHeight}
          />
        )}

        {/* Right Slide-in Inspector Drawer (Fullscreen Sheet on Mobile) */}
        <TaskInspectorDrawer allRows={allRows} />
      </div>

      {/* Desktop StatusBar */}
      <div className="hidden md:block">
        <StatusBar
          allRows={allRows}
          visibleRows={visibleRows}
          dependencyCount={dependencies.length}
          violatedCount={violatedDependencyIds.size}
          criticalResult={criticalResult}
        />
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="表示切替"
        className="md:hidden shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs select-none z-30"
      >
        <div className="flex items-center flex-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          {(
            [
              { id: 'split', label: '分割', icon: Columns2 },
              { id: 'list', label: '一覧', icon: List },
              { id: 'timeline', label: 'チャート', icon: GanttChart },
            ] as Array<{ id: MobileViewMode; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobileView(id)}
              className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                mobileView === id
                  ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {primarySelectedId && (
          <button
            type="button"
            onClick={() => openInspector(primarySelectedId)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold shadow-xs shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            詳細
          </button>
        )}
      </nav>

      {/* Modals & Toasts */}
      <ProjectSettingsModal />
      <ImportExportModal
        rows={visibleRows}
        criticalDependencyIds={criticalResult.criticalDependencyIds}
      />
      <NewProjectModal />
      <ShortcutsModal />
      <ToastContainer />
    </div>
  );
}

export default App;
