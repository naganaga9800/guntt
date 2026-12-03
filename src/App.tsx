import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Center,
  Flex,
  HStack,
  SegmentedControl,
  Text,
} from '@yamada-ui/react';
import { Columns2, GanttChart, List, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_PROJECT_SETTINGS } from './domain/types';
import { todayISODate, toDayIndex } from './domain/dateUtils';
import { buildComputedRows } from './domain/wbs';
import { calculateCriticalPath } from './domain/criticalPath';
import { findViolatedDependencyIds } from './domain/scheduler';
import {
  buildColorLegend,
  buildGroupedDisplayRows,
  matchesCustomFilterRules,
} from './domain/customFields';
import { useProjectStore } from './store/projectStore';
import { DEFAULT_FILTER, useUiStore, type MobileViewMode } from './store/uiStore';
import { TopBar } from './components/layout/TopBar';
import { Toolbar } from './components/layout/Toolbar';
import { StatusBar } from './components/layout/StatusBar';
import { ToastContainer } from './components/layout/ToastContainer';
import { WbsTable } from './components/wbs/WbsTable';
import { GanttTimeline, type TimelineMetrics } from './components/timeline/GanttTimeline';
import { WorkloadPane } from './components/views/WorkloadPane';
import { KanbanView } from './components/views/KanbanView';
import { SummaryView } from './components/views/SummaryView';
import { CalendarView } from './components/views/CalendarView';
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

  const viewMode = useUiStore((s) => s.viewMode);
  const density = useUiStore((s) => s.density);
  const filter = useUiStore((s) => s.filter);
  const groupBy = useUiStore((s) => s.groupBy);
  const colorBy = useUiStore((s) => s.colorBy);
  const showWorkload = useUiStore((s) => s.showWorkload);
  const tableWidth = useUiStore((s) => s.tableWidth);
  const setTableWidth = useUiStore((s) => s.setTableWidth);
  const mobileView = useUiStore((s) => s.mobileView);
  const setMobileView = useUiStore((s) => s.setMobileView);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const openInspector = useUiStore((s) => s.openInspector);

  const isMobile = useIsMobile();

  const wbsScrollRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const workloadScrollRef = useRef<HTMLDivElement>(null);
  const mainAreaRef = useRef<HTMLDivElement>(null);
  const syncingSourceRef = useRef<'wbs' | 'timeline' | null>(null);
  const syncingHorizRef = useRef<'timeline' | 'workload' | null>(null);

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(700);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const [timelineMetrics, setTimelineMetrics] = useState<TimelineMetrics>(() => ({
    startDayIdx: toDayIndex(todayISODate()) - 21,
    totalDays: 120,
    dayWidth: 36,
  }));

  const handleTimelineMetricsChange = useCallback((m: TimelineMetrics) => {
    setTimelineMetrics((prev) =>
      prev.startDayIdx === m.startDayIdx &&
      prev.totalDays === m.totalDays &&
      prev.dayWidth === m.dayWidth
        ? prev
        : m
    );
  }, []);

  const handleTimelineHorizontalScroll = useCallback((scrollLeft: number) => {
    const wl = workloadScrollRef.current;
    if (!wl) return;
    if (syncingHorizRef.current === 'workload') {
      syncingHorizRef.current = null;
      return;
    }
    syncingHorizRef.current = 'timeline';
    wl.scrollLeft = scrollLeft;
  }, []);

  const handleWorkloadHorizontalScroll = useCallback((scrollLeft: number) => {
    const tl = timelineScrollRef.current;
    if (!tl) return;
    if (syncingHorizRef.current === 'timeline') {
      syncingHorizRef.current = null;
      return;
    }
    syncingHorizRef.current = 'workload';
    tl.scrollLeft = scrollLeft;
  }, []);

  useEffect(() => {
    void init();
  }, [init]);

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

  const criticalResult = useMemo(
    () =>
      calculateCriticalPath(tasks, dependencies, settings, {
        calendar: currentProject?.calendar,
        members: currentProject?.members,
      }),
    [tasks, dependencies, settings, currentProject?.calendar, currentProject?.members]
  );

  const violatedDependencyIds = useMemo(
    () =>
      findViolatedDependencyIds(tasks, dependencies, settings, {
        calendar: currentProject?.calendar,
        members: currentProject?.members,
      }),
    [tasks, dependencies, settings, currentProject?.calendar, currentProject?.members]
  );

  const allRows = useMemo(
    () =>
      buildComputedRows(tasks, DEFAULT_FILTER, criticalResult, settings, today, {
        ignoreCollapse: true,
        calendar: currentProject?.calendar,
        members: currentProject?.members,
        customFieldDefs: currentProject?.customFieldDefs,
        colorBy,
      }),
    [
      tasks,
      criticalResult,
      settings,
      today,
      currentProject?.calendar,
      currentProject?.members,
      currentProject?.customFieldDefs,
      colorBy,
    ]
  );

  const visibleRows = useMemo(
    () =>
      buildComputedRows(tasks, filter, criticalResult, settings, today, {
        calendar: currentProject?.calendar,
        members: currentProject?.members,
        customFieldDefs: currentProject?.customFieldDefs,
        colorBy,
        customFilterMatcher:
          filter.customFilters.length > 0
            ? (task) =>
                matchesCustomFilterRules(
                  task,
                  filter.customFilters,
                  currentProject?.customFieldDefs ?? []
                )
            : undefined,
      }),
    [
      tasks,
      filter,
      criticalResult,
      settings,
      today,
      currentProject?.calendar,
      currentProject?.members,
      currentProject?.customFieldDefs,
      colorBy,
    ]
  );

  const displayRows = useMemo(
    () => buildGroupedDisplayRows(visibleRows, groupBy, currentProject),
    [visibleRows, groupBy, currentProject]
  );

  const colorLegend = useMemo(
    () => buildColorLegend(colorBy, currentProject),
    [colorBy, currentProject]
  );

  useKeyboardNavigation(displayRows);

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
      <Center h="100dvh" bg="bg" color="fg.muted" fontSize="sm">
        プロジェクトを読み込んでいます...
      </Center>
    );
  }

  const showWbsPane = !isMobile || mobileView === 'split' || mobileView === 'list';
  const showTimelinePane = !isMobile || mobileView === 'split' || mobileView === 'timeline';
  const isMobileSplit = isMobile && mobileView === 'split';
  const primarySelectedId =
    selectedTaskIds.length > 0 ? selectedTaskIds[selectedTaskIds.length - 1] : null;

  return (
    <Flex
      direction="column"
      h="100dvh"
      overflow="hidden"
      bg="bg"
      color="fg"
      className={isResizingSplit ? 'no-select' : undefined}
      cursor={isResizingSplit ? 'col-resize' : undefined}
    >
      <TopBar />
      <Toolbar />

      {/* Main Workspace (Multi-View Instant Switch S3) */}
      {viewMode === 'gantt' ? (
        <>
          <Flex ref={mainAreaRef} flex="1" minH="0" overflow="hidden" position="relative">
            {/* Left Pane: WBS Table */}
            {showWbsPane && (
              <Box
                flexShrink={0}
                h="full"
                overflow="hidden"
                w={
                  isMobile
                    ? mobileView === 'list'
                      ? '100%'
                      : '42%'
                    : `${tableWidth}px`
                }
                minW={isMobileSplit ? '132px' : undefined}
                maxW={isMobileSplit ? '180px' : undefined}
              >
                <WbsTable
                  rows={displayRows}
                  rowHeight={rowHeight}
                  scrollContainerRef={wbsScrollRef}
                  onScroll={handleWbsScroll}
                  scrollTop={scrollTop}
                  viewportHeight={viewportHeight}
                  compactMobileSplit={isMobileSplit}
                />
              </Box>
            )}

            {/* Split Handle / Divider */}
            {showWbsPane &&
              showTimelinePane &&
              (isMobile ? (
                <Box w="1px" flexShrink={0} h="full" bg="border" />
              ) : (
                <Box
                  w="6px"
                  flexShrink={0}
                  h="full"
                  cursor="col-resize"
                  bg="border"
                  _hover={{ bg: 'indigo.500' }}
                  transition="background-color 0.15s"
                  zIndex={20}
                  title="ドラッグしてテーブル幅を調整"
                  onPointerDown={handleStartSplitResize}
                />
              ))}

            {/* Right Pane: Gantt Timeline */}
            {showTimelinePane && (
              <GanttTimeline
                rows={displayRows}
                dependencies={dependencies}
                criticalDependencyIds={criticalResult.criticalDependencyIds}
                violatedDependencyIds={violatedDependencyIds}
                colorLegend={colorLegend}
                rowHeight={rowHeight}
                scrollContainerRef={timelineScrollRef}
                onScroll={handleTimelineScroll}
                onHorizontalScroll={handleTimelineHorizontalScroll}
                onTimelineMetricsChange={handleTimelineMetricsChange}
                scrollTop={scrollTop}
                viewportHeight={viewportHeight}
              />
            )}
          </Flex>

          {/* Collapsible Resource Workload Heatmap Pane (S1) */}
          {showWorkload && (
            <WorkloadPane
              tasks={tasks}
              members={currentProject?.members ?? []}
              settings={settings}
              calendar={currentProject?.calendar}
              startDayIdx={timelineMetrics.startDayIdx}
              totalDays={timelineMetrics.totalDays}
              dayWidth={timelineMetrics.dayWidth}
              leftPaneWidth={isMobile ? (isMobileSplit ? 140 : 160) : tableWidth + 6}
              showLeftPane={!isMobile || mobileView !== 'timeline'}
              scrollContainerRef={workloadScrollRef}
              onHorizontalScroll={handleWorkloadHorizontalScroll}
            />
          )}
        </>
      ) : viewMode === 'kanban' ? (
        <KanbanView rows={visibleRows} />
      ) : viewMode === 'summary' ? (
        <SummaryView rows={visibleRows} criticalResult={criticalResult} />
      ) : (
        <CalendarView rows={visibleRows} />
      )}

      {/* Desktop StatusBar */}
      <Box display={{ base: 'none', md: 'block' }}>
        <StatusBar
          allRows={allRows}
          visibleRows={visibleRows}
          dependencyCount={dependencies.length}
          violatedCount={violatedDependencyIds.size}
          criticalResult={criticalResult}
        />
      </Box>

      {/* Mobile Bottom Navigation Bar (Gantt view only) */}
      {viewMode === 'gantt' && (
        <Flex
          as="nav"
          aria-label="表示切替"
          display={{ base: 'flex', md: 'none' }}
          flexShrink={0}
          align="center"
          justify="space-between"
          gap="2"
          px="2.5"
          py="1.5"
          pb="max(0.375rem, env(safe-area-inset-bottom))"
          borderTopWidth="1px"
          borderColor="border"
          bg="bg"
          userSelect="none"
          zIndex={30}
        >
          <SegmentedControl.Root
            flex="1"
            size="sm"
            value={mobileView}
            onChange={(v) => setMobileView(v as MobileViewMode)}
          >
            <SegmentedControl.Item value="split" flex="1">
              <HStack gap="1" justify="center">
                <Columns2 size={14} />
                <Text fontSize="xs">分割</Text>
              </HStack>
            </SegmentedControl.Item>
            <SegmentedControl.Item value="list" flex="1">
              <HStack gap="1" justify="center">
                <List size={14} />
                <Text fontSize="xs">一覧</Text>
              </HStack>
            </SegmentedControl.Item>
            <SegmentedControl.Item value="timeline" flex="1">
              <HStack gap="1" justify="center">
                <GanttChart size={14} />
                <Text fontSize="xs">チャート</Text>
              </HStack>
            </SegmentedControl.Item>
          </SegmentedControl.Root>

          {primarySelectedId && (
            <Button
              size="sm"
              colorScheme="indigo"
              variant="solid"
              flexShrink={0}
              startIcon={<SlidersHorizontal size={14} />}
              onClick={() => openInspector(primarySelectedId)}
            >
              詳細
            </Button>
          )}
        </Flex>
      )}

      {/* Inspector Drawer, Modals & Toasts */}
      <TaskInspectorDrawer allRows={allRows} />
      <ProjectSettingsModal />
      <ImportExportModal
        rows={visibleRows}
        criticalDependencyIds={criticalResult.criticalDependencyIds}
      />
      <NewProjectModal />
      <ShortcutsModal />
      <ToastContainer />
    </Flex>
  );
}

export default App;
