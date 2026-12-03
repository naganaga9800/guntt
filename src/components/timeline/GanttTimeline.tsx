import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Center,
  Flex,
  Grid,
  HStack,
  IconButton,
  Input,
  Text,
  VStack,
  useColorMode,
} from '@yamada-ui/react';
import { Trash2, X } from 'lucide-react';
import type {
  ComputedTaskRow,
  Dependency,
  DependencyType,
  DisplayRow,
  Member,
  ZoomLevel,
} from '../../domain/types';
import type { ColorLegendItem } from '../../domain/customFields';
import {
  addDaysISO,
  countWorkingDays,
  formatJapaneseWeekday,
  formatShortDate,
  fromDayIndex,
  getDayCalendarMeta,
  getDayOfWeekFromIndex,
  getTaskLeaveMembers,
  parseISOParts,
  todayISODate,
  toDayIndex,
  type DayCalendarKind,
} from '../../domain/dateUtils';
import { computeProgressLine } from '../../domain/progressLine';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

export interface TimelineMetrics {
  startDayIdx: number;
  totalDays: number;
  dayWidth: number;
}

interface GanttTimelineProps {
  rows: DisplayRow[];
  dependencies: Dependency[];
  criticalDependencyIds: Set<string>;
  violatedDependencyIds: Set<string>;
  colorLegend?: ColorLegendItem[];
  rowHeight: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  onHorizontalScroll?: (scrollLeft: number) => void;
  onTimelineMetricsChange?: (metrics: TimelineMetrics) => void;
  scrollTop: number;
  viewportHeight: number;
}

const DAY_WIDTH_BY_ZOOM: Record<ZoomLevel, number> = {
  day: 36,
  week: 16,
  month: 6,
  quarter: 2.5,
};

type DragMode =
  | {
      kind: 'move' | 'resize-left' | 'resize-right' | 'progress';
      taskId: string;
      isSummary: boolean;
      startClientX: number;
      origStart: string;
      origEnd: string;
      origProgress: number;
      barWidthPx: number;
      selectedAtStart: string[];
      deltaDays: number;
      previewProgress: number;
      clientX: number;
      clientY: number;
    }
  | {
      kind: 'link';
      fromTaskId: string;
      fromSide: 'start' | 'end';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      hoverTaskId: string | null;
      hoverSide: 'start' | 'end';
    };

export const GanttTimeline: React.FC<GanttTimelineProps> = ({
  rows,
  dependencies,
  criticalDependencyIds,
  violatedDependencyIds,
  colorLegend = [],
  rowHeight,
  scrollContainerRef,
  onScroll,
  onHorizontalScroll,
  onTimelineMetricsChange,
  scrollTop,
  viewportHeight,
}) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const updateTask = useProjectStore((s) => s.updateTask);
  const shiftTasksBulk = useProjectStore((s) => s.shiftTasksBulk);
  const addDependency = useProjectStore((s) => s.addDependency);
  const updateDependency = useProjectStore((s) => s.updateDependency);
  const deleteDependency = useProjectStore((s) => s.deleteDependency);

  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const stepZoom = useUiStore((s) => s.stepZoom);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const showTodayLine = useUiStore((s) => s.showTodayLine);
  const showBaseline = useUiStore((s) => s.showBaseline);
  const showProgressLine = useUiStore((s) => s.showProgressLine);
  const progressLineDate = useUiStore((s) => s.progressLineDate);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const selectTask = useUiStore((s) => s.selectTask);
  const openInspector = useUiStore((s) => s.openInspector);
  const selectedDependencyId = useUiStore((s) => s.selectedDependencyId);
  const selectDependency = useUiStore((s) => s.selectDependency);
  const scrollToTodayNonce = useUiStore((s) => s.scrollToTodayNonce);
  const pushToast = useUiStore((s) => s.pushToast);

  const { colorMode } = useColorMode();
  const isDark = colorMode === 'dark';

  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [dragState, setDragState] = useState<DragMode | null>(null);
  const [depPopupPos, setDepPopupPos] = useState<{ x: number; y: number } | null>(null);

  const hasAutoScrolledRef = useRef(false);
  const dayWidth = DAY_WIDTH_BY_ZOOM[zoomLevel];
  const todayISO = todayISODate();
  const todayIdx = toDayIndex(todayISO);

  const settings = currentProject?.settings;
  const projectCalendar = currentProject?.calendar;
  const projectMembers = currentProject?.members ?? [];
  const memberMap = useMemo(
    () => new Map<string, Member>(projectMembers.map((m) => [m.id, m])),
    [projectMembers]
  );

  // タイムライン全体範囲
  const { startDayIdx, totalDays } = useMemo(() => {
    let minIdx = todayIdx - 21;
    let maxIdx = todayIdx + 90;
    for (const row of rows) {
      if (row.rowKind === 'group') continue;
      const s = toDayIndex(row.startDate);
      const e = toDayIndex(row.endDate);
      if (s - 21 < minIdx) minIdx = s - 21;
      if (e + 60 > maxIdx) maxIdx = e + 60;
    }
    if (zoomLevel === 'month') maxIdx = Math.max(maxIdx, minIdx + 365);
    if (zoomLevel === 'quarter') maxIdx = Math.max(maxIdx, minIdx + 730);
    return { startDayIdx: minIdx, totalDays: Math.max(60, maxIdx - minIdx + 1) };
  }, [rows, todayIdx, zoomLevel]);

  const totalWidth = totalDays * dayWidth;
  const bodyHeight = Math.max(viewportHeight - 52, rows.length * rowHeight + rowHeight + 96);

  useEffect(() => {
    onTimelineMetricsChange?.({ startDayIdx, totalDays, dayWidth });
  }, [startDayIdx, totalDays, dayWidth, onTimelineMetricsChange]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollContainerRef]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (!hasAutoScrolledRef.current || scrollToTodayNonce > 0) {
      hasAutoScrolledRef.current = true;
      const todayX = (todayIdx - startDayIdx) * dayWidth;
      const margin =
        el.clientWidth < 500
          ? Math.min(80, el.clientWidth * 0.15)
          : Math.min(260, el.clientWidth * 0.25);
      const targetLeft = Math.max(0, todayX - margin);
      el.scrollTo({
        left: targetLeft,
        behavior: scrollToTodayNonce > 0 ? 'smooth' : 'auto',
      });
    }
  }, [scrollToTodayNonce, startDayIdx, todayIdx, dayWidth, scrollContainerRef]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 'in' : 'out');
    }
  };

  // 縦横仮想化範囲
  const overscan = 8;
  const startRowIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleRowCount = Math.ceil((viewportHeight || 700) / rowHeight) + overscan * 2;
  const endRowIdx = Math.min(rows.length, startRowIdx + visibleRowCount);

  const visStartDayOffset = Math.max(0, Math.floor(scrollLeft / dayWidth) - 5);
  const visEndDayOffset = Math.min(
    totalDays - 1,
    Math.ceil((scrollLeft + viewportWidth) / dayWidth) + 5
  );

  // 2段ヘッダー構築
  const headerTiers = useMemo(() => {
    const topCells: Array<{ key: string; label: string; left: number; width: number }> = [];
    const bottomCells: Array<{
      key: string;
      label: string;
      subLabel?: string;
      left: number;
      width: number;
      isWeekend?: boolean;
      isSunday?: boolean;
      isSaturday?: boolean;
      holidayName?: string;
      calKind?: DayCalendarKind;
      isToday?: boolean;
    }> = [];

    if (zoomLevel === 'day') {
      let curMonthKey = '';
      let monthStart = 0;
      let monthLabel = '';
      const flushTop = (endOffset: number) => {
        if (!curMonthKey) return;
        topCells.push({
          key: curMonthKey,
          label: monthLabel,
          left: monthStart * dayWidth,
          width: (endOffset - monthStart) * dayWidth,
        });
      };

      for (let i = 0; i < totalDays; i++) {
        const idx = startDayIdx + i;
        const iso = fromDayIndex(idx);
        const [y, m, d] = parseISOParts(iso);
        const mk = `${y}-${m}`;
        if (mk !== curMonthKey) {
          flushTop(i);
          curMonthKey = mk;
          monthStart = i;
          monthLabel = `${y}年 ${m}月`;
        }

        if (i >= visStartDayOffset && i <= visEndDayOffset) {
          const dow = getDayOfWeekFromIndex(idx);
          const meta = settings
            ? getDayCalendarMeta(iso, settings, projectCalendar)
            : { kind: 'workday' as DayCalendarKind, isNonWorking: false };
          bottomCells.push({
            key: iso,
            label: String(d),
            subLabel:
              meta.kind === 'special_workday' ? '出' : formatJapaneseWeekday(dow),
            left: i * dayWidth,
            width: dayWidth,
            isWeekend: meta.kind === 'weekend',
            isSunday: dow === 0,
            isSaturday: dow === 6,
            holidayName: meta.label,
            calKind: meta.kind,
            isToday: idx === todayIdx,
          });
        }
      }
      flushTop(totalDays);
    } else if (zoomLevel === 'week') {
      let curMonthKey = '';
      let monthStart = 0;
      let monthLabel = '';
      const flushTop = (endOffset: number) => {
        if (!curMonthKey) return;
        topCells.push({
          key: curMonthKey,
          label: monthLabel,
          left: monthStart * dayWidth,
          width: (endOffset - monthStart) * dayWidth,
        });
      };

      for (let i = 0; i < totalDays; i++) {
        const idx = startDayIdx + i;
        const iso = fromDayIndex(idx);
        const [y, m, d] = parseISOParts(iso);
        const mk = `${y}-${m}`;
        if (mk !== curMonthKey) {
          flushTop(i);
          curMonthKey = mk;
          monthStart = i;
          monthLabel = `${y}年 ${m}月`;
        }

        const dow = getDayOfWeekFromIndex(idx);
        if (dow === 1 && i >= visStartDayOffset - 7 && i <= visEndDayOffset + 7) {
          bottomCells.push({
            key: `w-${iso}`,
            label: `${m}/${d}〜`,
            left: i * dayWidth,
            width: 7 * dayWidth,
          });
        }
      }
      flushTop(totalDays);
    } else if (zoomLevel === 'month') {
      let curYear = -1;
      let yearStart = 0;
      let curMonthKey = '';
      let monthStart = 0;
      let monthNum = 1;

      const flushYear = (endOffset: number) => {
        if (curYear < 0) return;
        topCells.push({
          key: `y-${curYear}`,
          label: `${curYear}年`,
          left: yearStart * dayWidth,
          width: (endOffset - yearStart) * dayWidth,
        });
      };
      const flushMonth = (endOffset: number) => {
        if (!curMonthKey) return;
        bottomCells.push({
          key: `m-${curMonthKey}`,
          label: `${monthNum}月`,
          left: monthStart * dayWidth,
          width: (endOffset - monthStart) * dayWidth,
        });
      };

      for (let i = 0; i < totalDays; i++) {
        const iso = fromDayIndex(startDayIdx + i);
        const [y, m] = parseISOParts(iso);
        if (y !== curYear) {
          flushYear(i);
          curYear = y;
          yearStart = i;
        }
        const mk = `${y}-${m}`;
        if (mk !== curMonthKey) {
          flushMonth(i);
          curMonthKey = mk;
          monthStart = i;
          monthNum = m;
        }
      }
      flushYear(totalDays);
      flushMonth(totalDays);
    } else {
      let curYear = -1;
      let yearStart = 0;
      let curQKey = '';
      let qStart = 0;
      let qLabel = '';

      const flushYear = (endOffset: number) => {
        if (curYear < 0) return;
        topCells.push({
          key: `y-${curYear}`,
          label: `${curYear}年`,
          left: yearStart * dayWidth,
          width: (endOffset - yearStart) * dayWidth,
        });
      };
      const flushQ = (endOffset: number) => {
        if (!curQKey) return;
        bottomCells.push({
          key: curQKey,
          label: qLabel,
          left: qStart * dayWidth,
          width: (endOffset - qStart) * dayWidth,
        });
      };

      for (let i = 0; i < totalDays; i++) {
        const iso = fromDayIndex(startDayIdx + i);
        const [y, m] = parseISOParts(iso);
        if (y !== curYear) {
          flushYear(i);
          curYear = y;
          yearStart = i;
        }
        const q = Math.floor((m - 1) / 3) + 1;
        const qk = `${y}-Q${q}`;
        if (qk !== curQKey) {
          flushQ(i);
          curQKey = qk;
          qStart = i;
          qLabel = `Q${q}`;
        }
      }
      flushYear(totalDays);
      flushQ(totalDays);
    }

    return { topCells, bottomCells };
  }, [zoomLevel, totalDays, startDayIdx, dayWidth, visStartDayOffset, visEndDayOffset, settings, projectCalendar, todayIdx]);

  // バー座標マップ
  const barLayoutMap = useMemo(() => {
    const map = new Map<
      string,
      {
        rowIdx: number;
        left: number;
        width: number;
        right: number;
        cy: number;
        previewStart: string;
        previewEnd: string;
        previewProgress: number;
      }
    >();

    rows.forEach((row, idx) => {
      if (row.rowKind === 'group') return;
      let s = row.startDate;
      let e = row.endDate;
      let prog = row.progress;

      if (dragState && dragState.kind !== 'link') {
        const affected =
          dragState.taskId === row.task.id ||
          (dragState.kind === 'move' && dragState.selectedAtStart.includes(row.task.id));

        if (affected) {
          if (dragState.kind === 'move') {
            s = addDaysISO(row.startDate, dragState.deltaDays);
            e = row.effectiveType === 'milestone' ? s : addDaysISO(row.endDate, dragState.deltaDays);
          } else if (dragState.kind === 'resize-left' && dragState.taskId === row.task.id) {
            const candidate = addDaysISO(dragState.origStart, dragState.deltaDays);
            s = toDayIndex(candidate) > toDayIndex(dragState.origEnd) ? dragState.origEnd : candidate;
          } else if (dragState.kind === 'resize-right' && dragState.taskId === row.task.id) {
            const candidate = addDaysISO(dragState.origEnd, dragState.deltaDays);
            e = toDayIndex(candidate) < toDayIndex(dragState.origStart) ? dragState.origStart : candidate;
          } else if (dragState.kind === 'progress' && dragState.taskId === row.task.id) {
            prog = dragState.previewProgress;
          }
        }
      }

      const sIdx = toDayIndex(s);
      const eIdx = toDayIndex(e);
      const left = (sIdx - startDayIdx) * dayWidth;
      const width =
        row.effectiveType === 'milestone'
          ? Math.max(16, dayWidth)
          : Math.max(Math.max(8, dayWidth), (eIdx - sIdx + 1) * dayWidth);

      const cy = idx * rowHeight + rowHeight / 2;
      const right =
        row.effectiveType === 'milestone' ? left + dayWidth / 2 + 8 : left + width;
      const anchorLeft =
        row.effectiveType === 'milestone' ? left + dayWidth / 2 - 8 : left;

      map.set(row.task.id, {
        rowIdx: idx,
        left: anchorLeft,
        width,
        right,
        cy,
        previewStart: s,
        previewEnd: e,
        previewProgress: prog,
      });
    });

    return map;
  }, [rows, dragState, startDayIdx, dayWidth, rowHeight]);

  // Pointer ドラッグ処理
  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (e: PointerEvent) => {
      if (dragState.kind === 'link') {
        const container = scrollContainerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const x = e.clientX - rect.left + container.scrollLeft;
        const y = e.clientY - rect.top + container.scrollTop - 52;

        const hoveredRowIdx = Math.floor(y / rowHeight);
        const hoveredRow = rows[hoveredRowIdx];
        let hoverTaskId: string | null = null;
        let hoverSide: 'start' | 'end' = 'start';

        if (hoveredRow && hoveredRow.rowKind !== 'group' && hoveredRow.task.id !== dragState.fromTaskId) {
          const layout = barLayoutMap.get(hoveredRow.task.id);
          if (layout && x >= layout.left - 24 && x <= layout.right + 24) {
            hoverTaskId = hoveredRow.task.id;
            const mid = (layout.left + layout.right) / 2;
            hoverSide = x <= mid ? 'start' : 'end';
          }
        }

        setDragState((prev) =>
          prev && prev.kind === 'link'
            ? { ...prev, curX: x, curY: y, hoverTaskId, hoverSide }
            : prev
        );
        return;
      }

      const dx = e.clientX - dragState.startClientX;

      if (dragState.kind === 'progress') {
        const deltaRatio = dx / Math.max(20, dragState.barWidthPx);
        const raw = dragState.origProgress + deltaRatio * 100;
        const step = e.shiftKey ? 1 : 5;
        const snapped = Math.max(0, Math.min(100, Math.round(raw / step) * step));
        setDragState((prev) =>
          prev && prev.kind === 'progress'
            ? { ...prev, previewProgress: snapped, clientX: e.clientX, clientY: e.clientY }
            : prev
        );
      } else {
        const deltaDays = Math.round(dx / dayWidth);
        setDragState((prev) =>
          prev && prev.kind !== 'link'
            ? { ...prev, deltaDays, clientX: e.clientX, clientY: e.clientY }
            : prev
        );
      }
    };

    const onPointerUp = () => {
      if (dragState.kind === 'link') {
        if (dragState.hoverTaskId) {
          let depType: DependencyType = 'FS';
          if (dragState.fromSide === 'end' && dragState.hoverSide === 'start') depType = 'FS';
          else if (dragState.fromSide === 'start' && dragState.hoverSide === 'start') depType = 'SS';
          else if (dragState.fromSide === 'end' && dragState.hoverSide === 'end') depType = 'FF';
          else depType = 'SF';

          const res = addDependency(dragState.fromTaskId, dragState.hoverTaskId, depType, 0);
          if (res.ok) {
            pushToast(`依存関係 (${depType}) を接続しました`, 'success', true);
          } else if (res.error) {
            pushToast(res.error, 'error');
          }
        }
        setDragState(null);
        return;
      }

      if (dragState.kind === 'move' && dragState.deltaDays !== 0) {
        const targets =
          dragState.selectedAtStart.length > 1 &&
          dragState.selectedAtStart.includes(dragState.taskId)
            ? dragState.selectedAtStart
            : [dragState.taskId];
        shiftTasksBulk(targets, dragState.deltaDays);
      } else if (dragState.kind === 'resize-left' && dragState.deltaDays !== 0) {
        const candidate = addDaysISO(dragState.origStart, dragState.deltaDays);
        const nextStart =
          toDayIndex(candidate) > toDayIndex(dragState.origEnd) ? dragState.origEnd : candidate;
        updateTask(dragState.taskId, { startDate: nextStart });
      } else if (dragState.kind === 'resize-right' && dragState.deltaDays !== 0) {
        const candidate = addDaysISO(dragState.origEnd, dragState.deltaDays);
        const nextEnd =
          toDayIndex(candidate) < toDayIndex(dragState.origStart) ? dragState.origStart : candidate;
        updateTask(dragState.taskId, { endDate: nextEnd });
      } else if (
        dragState.kind === 'progress' &&
        dragState.previewProgress !== dragState.origProgress
      ) {
        updateTask(dragState.taskId, { progress: dragState.previewProgress });
      }

      setDragState(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    dragState,
    dayWidth,
    rowHeight,
    rows,
    barLayoutMap,
    scrollContainerRef,
    addDependency,
    shiftTasksBulk,
    updateTask,
    pushToast,
  ]);

  const startBarDrag = (
    e: React.PointerEvent,
    row: ComputedTaskRow,
    kind: 'move' | 'resize-left' | 'resize-right' | 'progress',
    barWidthPx: number
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    const isSelected = selectedTaskIds.includes(row.task.id);
    const activeSelection = isSelected ? selectedTaskIds : [row.task.id];
    if (!isSelected) {
      selectTask(row.task.id, 'replace');
    }

    // タッチ操作時は横スワイプスクロールを妨げないよう誤ドラッグ防止
    if (e.pointerType === 'touch') {
      return;
    }

    setDragState({
      kind,
      taskId: row.task.id,
      isSummary: row.effectiveType === 'summary',
      startClientX: e.clientX,
      origStart: row.startDate,
      origEnd: row.endDate,
      origProgress: row.progress,
      barWidthPx,
      selectedAtStart: activeSelection,
      deltaDays: 0,
      previewProgress: row.progress,
      clientX: e.clientX,
      clientY: e.clientY,
    });
  };

  const startLinkDrag = (
    e: React.PointerEvent,
    taskId: string,
    side: 'start' | 'end',
    anchorX: number,
    anchorY: number
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setDragState({
      kind: 'link',
      fromTaskId: taskId,
      fromSide: side,
      startX: anchorX,
      startY: anchorY,
      curX: anchorX,
      curY: anchorY,
      hoverTaskId: null,
      hoverSide: 'start',
    });
  };

  const selectedDep = selectedDependencyId
    ? dependencies.find((d) => d.id === selectedDependencyId) ?? null
    : null;

  const todayX = (todayIdx - startDayIdx) * dayWidth + dayWidth / 2;

  const progressLineResult = useMemo(() => {
    if (!showProgressLine || !settings) return null;
    return computeProgressLine(rows, {
      referenceDate: progressLineDate || todayISO,
      startDayIdx,
      dayWidth,
      rowHeight,
      bodyHeight,
      settings,
      calendar: projectCalendar,
      members: projectMembers,
    });
  }, [
    showProgressLine,
    progressLineDate,
    todayISO,
    rows,
    startDayIdx,
    dayWidth,
    rowHeight,
    bodyHeight,
    settings,
    projectCalendar,
    projectMembers,
  ]);

  return (
    <Box position="relative" flex="1" h="full" overflow="hidden" bg="bg" userSelect="none">
      <Box
        ref={scrollContainerRef}
        onScroll={(e) => {
          const left = (e.currentTarget as HTMLDivElement).scrollLeft;
          setScrollLeft(left);
          onHorizontalScroll?.(left);
          onScroll();
        }}
        onWheel={handleWheel}
        onClick={() => {
          if (selectedDependencyId) {
            selectDependency(null);
            setDepPopupPos(null);
          }
        }}
        w="full"
        h="full"
        overflow="auto"
        position="relative"
        className={dragState ? 'no-select' : undefined}
      >
        <Box w={`${totalWidth}px`} minH="full" position="relative">
          {/* 2-Tier Sticky Date Header (52px) */}
          <Box
            position="sticky"
            top="0"
            zIndex={20}
            h="52px"
            bg="bg.subtle"
            borderBottomWidth="1px"
            borderColor="border"
          >
            {/* Upper tier */}
            <Box position="relative" h="24px" borderBottomWidth="1px" borderColor="border.subtle">
              {headerTiers.topCells.map((cell) => (
                <Flex
                  key={cell.key}
                  position="absolute"
                  top="0"
                  bottom="0"
                  left={`${cell.left}px`}
                  w={`${cell.width}px`}
                  align="center"
                  px="2"
                  fontSize="11px"
                  fontWeight="semibold"
                  color="fg"
                  borderRightWidth="1px"
                  borderColor="border.subtle"
                  overflow="hidden"
                  whiteSpace="nowrap"
                >
                  {cell.label}
                </Flex>
              ))}
            </Box>

            {/* Lower tier */}
            <Box position="relative" h="28px">
              {headerTiers.bottomCells.map((cell) => {
                const bgColor = cell.isToday
                  ? 'rgba(244, 63, 94, 0.14)'
                  : cell.calKind === 'special_holiday'
                    ? isDark
                      ? 'rgba(180, 83, 9, 0.35)'
                      : 'rgba(254, 243, 199, 0.85)'
                    : cell.calKind === 'special_workday'
                      ? isDark
                        ? 'rgba(5, 150, 105, 0.28)'
                        : 'rgba(209, 250, 229, 0.7)'
                      : cell.calKind === 'holiday'
                        ? isDark
                          ? 'rgba(136, 19, 55, 0.35)'
                          : 'rgba(255, 228, 230, 0.7)'
                        : cell.isWeekend
                          ? isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : 'rgba(15, 23, 42, 0.04)'
                          : undefined;

                const textColor = cell.isToday
                  ? '#e11d48'
                  : cell.calKind === 'special_holiday'
                    ? isDark
                      ? '#fbbf24'
                      : '#b45309'
                    : cell.calKind === 'special_workday'
                      ? isDark
                        ? '#34d399'
                        : '#047857'
                      : cell.calKind === 'holiday' || cell.isSunday
                        ? isDark
                          ? '#fb7185'
                          : '#e11d48'
                        : cell.isSaturday
                          ? isDark
                            ? '#38bdf8'
                            : '#0284c7'
                          : undefined;

                return (
                  <Flex
                    key={cell.key}
                    position="absolute"
                    top="0"
                    bottom="0"
                    left={`${cell.left}px`}
                    w={`${cell.width}px`}
                    direction="column"
                    align="center"
                    justify="center"
                    borderRightWidth="1px"
                    borderColor="border.subtle"
                    fontSize="10px"
                    lineHeight="1.15"
                    overflow="hidden"
                    fontWeight={cell.isToday || cell.holidayName ? 'bold' : 'normal'}
                    color={textColor ?? 'fg.muted'}
                    style={{ backgroundColor: bgColor }}
                    title={cell.holidayName}
                  >
                    <Text as="span">{cell.label}</Text>
                    {cell.subLabel && (
                      <Text as="span" fontSize="9px" opacity={0.75}>
                        {cell.subLabel}
                      </Text>
                    )}
                  </Flex>
                );
              })}
            </Box>
          </Box>

          {/* Timeline Body Canvas */}
          <Box position="relative" h={`${bodyHeight}px`}>
            {/* Vertical Grid & Weekends / Holidays */}
            <Box position="absolute" inset="0" pointerEvents="none">
              {zoomLevel === 'day' || zoomLevel === 'week'
                ? Array.from(
                    { length: Math.max(0, visEndDayOffset - visStartDayOffset + 1) },
                    (_, idx) => visStartDayOffset + idx
                  ).map((offset) => {
                    const dayIdx = startDayIdx + offset;
                    const iso = fromDayIndex(dayIdx);
                    const dow = getDayOfWeekFromIndex(dayIdx);
                    const meta = settings
                      ? getDayCalendarMeta(iso, settings, projectCalendar)
                      : { kind: 'workday' as DayCalendarKind, isNonWorking: false };
                    const showLine = zoomLevel === 'day' || dow === 1;

                    if (meta.kind === 'workday' && !showLine) return null;

                    const bgColor =
                      meta.kind === 'special_holiday'
                        ? isDark
                          ? 'rgba(180, 83, 9, 0.18)'
                          : 'rgba(254, 243, 199, 0.55)'
                        : meta.kind === 'special_workday'
                          ? isDark
                            ? 'rgba(5, 150, 105, 0.1)'
                            : 'rgba(209, 250, 229, 0.3)'
                          : meta.kind === 'holiday'
                            ? isDark
                              ? 'rgba(136, 19, 55, 0.16)'
                              : 'rgba(255, 228, 230, 0.45)'
                            : meta.kind === 'weekend' && settings?.showWeekends !== false
                              ? isDark
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(15, 23, 42, 0.035)'
                              : undefined;

                    return (
                      <Box
                        key={offset}
                        position="absolute"
                        top="0"
                        bottom="0"
                        left={`${offset * dayWidth}px`}
                        w={`${dayWidth}px`}
                        borderLeftWidth={showLine ? '1px' : undefined}
                        borderColor="border.subtle"
                        style={{ backgroundColor: bgColor }}
                      />
                    );
                  })
                : headerTiers.bottomCells.map((cell) => (
                    <Box
                      key={`grid-${cell.key}`}
                      position="absolute"
                      top="0"
                      bottom="0"
                      left={`${cell.left}px`}
                      w={`${cell.width}px`}
                      borderRightWidth="1px"
                      borderColor="border.subtle"
                    />
                  ))}
            </Box>

            {/* Horizontal Row Stripes */}
            <Box position="absolute" inset="0" pointerEvents="none">
              {rows.slice(startRowIdx, endRowIdx).map((row, idx) => {
                const absIdx = startRowIdx + idx;
                if (row.rowKind === 'group') {
                  return (
                    <Box
                      key={`row-bg-grp-${row.groupKey}`}
                      position="absolute"
                      left="0"
                      right="0"
                      top={`${absIdx * rowHeight}px`}
                      h={`${rowHeight}px`}
                      borderBottomWidth="1px"
                      borderColor="border"
                      bg="bg.subtle"
                    />
                  );
                }
                const isSelected = selectedTaskIds.includes(row.task.id);
                return (
                  <Box
                    key={`row-bg-${row.task.id}`}
                    position="absolute"
                    left="0"
                    right="0"
                    top={`${absIdx * rowHeight}px`}
                    h={`${rowHeight}px`}
                    borderBottomWidth="1px"
                    borderColor="border.subtle"
                    bg={isSelected ? 'indigo.subtle' : undefined}
                    opacity={isSelected ? 0.55 : 1}
                  />
                );
              })}
            </Box>

            {/* Today Line */}
            {showTodayLine && todayIdx >= startDayIdx && todayIdx < startDayIdx + totalDays && (
              <Box
                position="absolute"
                top="0"
                bottom="0"
                left={`${todayX}px`}
                w="1px"
                borderLeftWidth="2px"
                borderStyle="dashed"
                borderColor="#f43f5e"
                zIndex={10}
                pointerEvents="none"
              >
                <Badge
                  position="sticky"
                  top="1"
                  ml="-14px"
                  size="sm"
                  variant="solid"
                  colorScheme="rose"
                  fullRounded
                  fontSize="9px"
                  px="1.5"
                >
                  今日
                </Badge>
              </Box>
            )}

            {/* SVG Dependencies Layer */}
            {showDependencies && (
              <svg
                width={totalWidth}
                height={bodyHeight}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 10,
                  pointerEvents: 'none',
                }}
              >
                <defs>
                  <marker
                    id="dep-arrow-default"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0.5 L6.5,3.5 L0,6.5 z" fill={isDark ? '#64748b' : '#94a3b8'} />
                  </marker>
                  <marker
                    id="dep-arrow-crit"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0.5 L6.5,3.5 L0,6.5 z" fill="#e11d48" />
                  </marker>
                  <marker
                    id="dep-arrow-warn"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0.5 L6.5,3.5 L0,6.5 z" fill="#d97706" />
                  </marker>
                  <marker
                    id="dep-arrow-selected"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0.5 L6.5,3.5 L0,6.5 z" fill="#4f46e5" />
                  </marker>
                </defs>

                {dependencies.map((dep) => {
                  const from = barLayoutMap.get(dep.fromTaskId);
                  const to = barLayoutMap.get(dep.toTaskId);
                  if (!from || !to) return null;

                  const x1 = dep.type === 'SS' || dep.type === 'SF' ? from.left : from.right;
                  const x2 = dep.type === 'FF' || dep.type === 'SF' ? to.right : to.left;
                  const y1 = from.cy;
                  const y2 = to.cy;

                  const dPath = buildOrthogonalPath(x1, y1, x2, y2, rowHeight, dep.type);
                  const isSel = selectedDependencyId === dep.id;
                  const isCrit = showCriticalPath && criticalDependencyIds.has(dep.id);
                  const isViolated = violatedDependencyIds.has(dep.id);

                  const strokeColor = isSel
                    ? '#4f46e5'
                    : isViolated
                      ? '#d97706'
                      : isCrit
                        ? '#e11d48'
                        : isDark
                          ? 'rgba(148, 163, 184, 0.7)'
                          : 'rgba(100, 116, 139, 0.75)';
                  const markerId = isSel
                    ? 'url(#dep-arrow-selected)'
                    : isViolated
                      ? 'url(#dep-arrow-warn)'
                      : isCrit
                        ? 'url(#dep-arrow-crit)'
                        : 'url(#dep-arrow-default)';

                  return (
                    <g key={dep.id} style={{ pointerEvents: 'auto', cursor: 'pointer' }}>
                      <path
                        d={dPath}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={12}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectDependency(dep.id);
                          setDepPopupPos({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
                        }}
                      />
                      <path
                        d={dPath}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isSel || isCrit ? 2 : 1.4}
                        strokeDasharray={isViolated ? '5 3' : undefined}
                        markerEnd={markerId}
                      />
                    </g>
                  );
                })}

                {dragState?.kind === 'link' && (
                  <path
                    d={`M ${dragState.startX} ${dragState.startY} L ${dragState.curX} ${dragState.curY}`}
                    fill="none"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    markerEnd="url(#dep-arrow-selected)"
                  />
                )}
              </svg>
            )}

            {/* Task Bars Layer */}
            {rows.slice(startRowIdx, endRowIdx).map((row, sliceIdx) => {
              if (row.rowKind === 'group') {
                if (!row.startDate || !row.endDate) return null;
                const absIdx = startRowIdx + sliceIdx;
                const gLeft = (toDayIndex(row.startDate) - startDayIdx) * dayWidth;
                const gWidth = Math.max(
                  dayWidth,
                  (toDayIndex(row.endDate) - toDayIndex(row.startDate) + 1) * dayWidth
                );
                const gCy = absIdx * rowHeight + rowHeight / 2;
                const gColor = row.color || '#4f46e5';
                return (
                  <Box
                    key={`grp-bar-${row.groupKey}`}
                    position="absolute"
                    left={`${gLeft}px`}
                    top={`${gCy - 4}px`}
                    w={`${gWidth}px`}
                    h="8px"
                    rounded="full"
                    zIndex={15}
                    pointerEvents="none"
                    style={{ backgroundColor: `${gColor}33` }}
                  >
                    <Box
                      h="full"
                      rounded="full"
                      style={{ width: `${row.progress}%`, backgroundColor: gColor }}
                    />
                  </Box>
                );
              }

              const layout = barLayoutMap.get(row.task.id);
              if (!layout) return null;

              const { task } = row;
              const baseColor = row.resolvedColor || task.color || settings?.defaultTaskColor || '#4f46e5';
              const isCrit = showCriticalPath && row.isCritical;
              const isSelected = selectedTaskIds.includes(task.id);
              const isLinkTarget =
                dragState?.kind === 'link' && dragState.hoverTaskId === task.id;
              const assigneeNames = task.assigneeIds
                .map((id) => memberMap.get(id)?.name.split(' ')[0])
                .filter(Boolean)
                .join(', ');

              const hasBaseline =
                showBaseline && task.baselineStartDate && task.baselineEndDate;
              const baselineLeft = hasBaseline
                ? (toDayIndex(task.baselineStartDate!) - startDayIdx) * dayWidth
                : 0;
              const baselineWidth = hasBaseline
                ? Math.max(
                    8,
                    (toDayIndex(task.baselineEndDate!) - toDayIndex(task.baselineStartDate!) + 1) *
                      dayWidth
                  )
                : 0;
              const baselineRight = baselineLeft + baselineWidth;
              const hasDelayOverrun =
                hasBaseline &&
                row.effectiveType === 'task' &&
                row.endVarianceDays !== null &&
                row.endVarianceDays > 0 &&
                layout.right > baselineRight;

              // メンバー個別休暇の行マーカー（日/週ビュー時のみ）
              const leaveOverlays: Array<{ offset: number; tooltip: string }> = [];
              if (
                (zoomLevel === 'day' || zoomLevel === 'week') &&
                !row.hasChildren &&
                task.assigneeIds.length > 0 &&
                settings?.respectMemberLeaves !== false
              ) {
                const taskStartOffset = Math.max(
                  visStartDayOffset,
                  toDayIndex(row.startDate) - startDayIdx - 2
                );
                const taskEndOffset = Math.min(
                  visEndDayOffset,
                  toDayIndex(row.endDate) - startDayIdx + 2
                );
                for (let off = taskStartOffset; off <= taskEndOffset; off++) {
                  const iso = fromDayIndex(startDayIdx + off);
                  const leaves = getTaskLeaveMembers(iso, task.assigneeIds, projectMembers);
                  if (leaves.length > 0) {
                    leaveOverlays.push({
                      offset: off,
                      tooltip: leaves.map((l) => `${l.member.name}: ${l.label}`).join(' / '),
                    });
                  }
                }
              }

              return (
                <React.Fragment key={task.id}>
                  {/* Member leave hatching markers on task row */}
                  {leaveOverlays.map((ov) => (
                    <Box
                      key={`lv-${task.id}-${ov.offset}`}
                      position="absolute"
                      left={`${ov.offset * dayWidth}px`}
                      top={`${layout.rowIdx * rowHeight}px`}
                      w={`${dayWidth}px`}
                      h={`${rowHeight}px`}
                      zIndex={5}
                      title={ov.tooltip}
                      style={{
                        backgroundImage: isDark
                          ? 'repeating-linear-gradient(-45deg, rgba(251,191,36,0.22) 0 4px, transparent 4px 8px)'
                          : 'repeating-linear-gradient(-45deg, rgba(245,158,11,0.22) 0 4px, transparent 4px 8px)',
                      }}
                    />
                  ))}

                  {/* Baseline ghost bar */}
                  {hasBaseline && (
                    <Box
                      position="absolute"
                      left={`${baselineLeft}px`}
                      top={`${layout.cy + (rowHeight >= 36 ? 9 : 7)}px`}
                      w={`${baselineWidth}px`}
                      h="5px"
                      rounded="full"
                      bg="fg.subtle"
                      opacity={0.45}
                      pointerEvents="none"
                      zIndex={10}
                      title={`計画(基準線): ${task.baselineStartDate} 〜 ${task.baselineEndDate}`}
                    />
                  )}

                  {/* Delay overrun highlight (計画超過帯) */}
                  {hasDelayOverrun && (
                    <Box
                      position="absolute"
                      left={`${Math.max(layout.left, baselineRight)}px`}
                      top={`${layout.cy + (rowHeight >= 36 ? 9 : 7)}px`}
                      w={`${Math.max(4, layout.right - Math.max(layout.left, baselineRight))}px`}
                      h="5px"
                      rounded="full"
                      bg="#e11d48"
                      opacity={0.85}
                      pointerEvents="none"
                      zIndex={11}
                      title={`計画比 +${row.endVarianceDays}日遅延`}
                    />
                  )}

                  {/* Float extension indicator (S4: CP表示ON時の Total / Free Float 延長点線) */}
                  {showCriticalPath &&
                    !row.hasChildren &&
                    row.totalFloatDays !== null &&
                    row.totalFloatDays > 0 && (
                      <Box
                        position="absolute"
                        left={`${layout.right}px`}
                        top={`${layout.cy - 2}px`}
                        w={`${Math.max(8, row.totalFloatDays * dayWidth)}px`}
                        h="4px"
                        zIndex={12}
                        borderTopWidth="2px"
                        borderTopStyle="dashed"
                        borderColor={isDark ? 'indigo.300' : 'indigo.500'}
                        opacity={0.7}
                        title={`余裕日数 — Total Float: ${row.totalFloatDays}営業日 / Free Float: ${row.freeFloatDays ?? 0}営業日`}
                      >
                        {row.freeFloatDays !== null && row.freeFloatDays > 0 && (
                          <Box
                            position="absolute"
                            left="0"
                            top="-2px"
                            w={`${Math.min(
                              Math.max(8, row.totalFloatDays * dayWidth),
                              Math.max(4, row.freeFloatDays * dayWidth)
                            )}px`}
                            h="2px"
                            bg="#10b981"
                            opacity={0.9}
                          />
                        )}
                      </Box>
                    )}

                  {row.effectiveType === 'milestone' ? (
                    <Flex
                      position="absolute"
                      left={`${layout.left - 2}px`}
                      top={`${layout.cy - 11}px`}
                      align="center"
                      gap="2"
                      zIndex={20}
                      cursor="grab"
                      _active={{ cursor: 'grabbing' }}
                      opacity={row.isAncestorOnly ? 0.5 : 1}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', 16)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      css={{ '&:hover .bar-connector': { opacity: 1 } }}
                    >
                      <Center position="relative" w="22px" h="22px">
                        <Box
                          w="14px"
                          h="14px"
                          transform="rotate(45deg)"
                          rounded="2px"
                          shadow="xs"
                          style={{
                            backgroundColor: isCrit ? '#e11d48' : baseColor,
                            boxShadow: isCrit
                              ? '0 0 0 2px #f43f5e'
                              : isSelected || isLinkTarget
                                ? '0 0 0 2px #6366f1'
                                : undefined,
                          }}
                        />
                        <Box
                          as="button"
                          type="button"
                          className="bar-connector"
                          opacity={0}
                          transition="opacity 0.15s"
                          position="absolute"
                          right="-10px"
                          w="12px"
                          h="12px"
                          rounded="full"
                          bg="bg"
                          borderWidth="2px"
                          borderColor="indigo.500"
                          cursor="crosshair"
                          title="ドラッグして依存関係を接続"
                          onPointerDown={(e) =>
                            startLinkDrag(e, task.id, 'end', layout.right, layout.cy)
                          }
                        />
                      </Center>
                      <Text
                        fontSize="11px"
                        fontWeight="medium"
                        color="fg.emphasized"
                        whiteSpace="nowrap"
                        pointerEvents="none"
                      >
                        {task.title}
                      </Text>
                    </Flex>
                  ) : row.effectiveType === 'summary' ? (
                    <Box
                      position="absolute"
                      left={`${layout.left}px`}
                      top={`${layout.cy - 6}px`}
                      w={`${layout.width}px`}
                      h="12px"
                      zIndex={20}
                      cursor="grab"
                      _active={{ cursor: 'grabbing' }}
                      opacity={row.isAncestorOnly ? 0.5 : 1}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', layout.width)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      title={`${task.title} (${row.startDate} 〜 ${row.endDate} / 進捗 ${row.progress}%) — ドラッグで子タスク一括移動`}
                    >
                      <Box
                        position="relative"
                        w="full"
                        h="7px"
                        bg={isDark ? 'gray.300' : 'gray.700'}
                        roundedTop="xs"
                        overflow="hidden"
                      >
                        <Box
                          h="full"
                          bg={isDark ? 'indigo.400' : 'indigo.500'}
                          w={`${layout.previewProgress}%`}
                        />
                      </Box>
                      <Box
                        position="absolute"
                        left="0"
                        top="6px"
                        w="0"
                        h="0"
                        style={{
                          borderLeft: `5px solid ${isDark ? '#d4d4d8' : '#334155'}`,
                          borderBottom: '5px solid transparent',
                        }}
                      />
                      <Box
                        position="absolute"
                        right="0"
                        top="6px"
                        w="0"
                        h="0"
                        style={{
                          borderRight: `5px solid ${isDark ? '#d4d4d8' : '#334155'}`,
                          borderBottom: '5px solid transparent',
                        }}
                      />
                      <Text
                        position="absolute"
                        left="100%"
                        ml="2"
                        top="-4px"
                        fontSize="11px"
                        fontWeight="semibold"
                        color="fg.emphasized"
                        whiteSpace="nowrap"
                        pointerEvents="none"
                      >
                        {task.title} ({row.progress}%)
                      </Text>
                    </Box>
                  ) : (
                    /* Standard Task Bar */
                    <Box
                      position="absolute"
                      left={`${layout.left}px`}
                      top={`${layout.cy - (rowHeight >= 36 ? 11 : 9)}px`}
                      w={`${layout.width}px`}
                      h={`${rowHeight >= 36 ? 22 : 18}px`}
                      rounded="md"
                      zIndex={20}
                      cursor="grab"
                      _active={{ cursor: 'grabbing' }}
                      opacity={row.isAncestorOnly ? 0.5 : 1}
                      style={{
                        boxShadow: isCrit
                          ? '0 0 0 2px #f43f5e'
                          : isSelected || isLinkTarget
                            ? '0 0 0 2px #6366f1'
                            : undefined,
                      }}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', layout.width)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      css={{
                        '&:hover .bar-handle': { opacity: 1 },
                      }}
                    >
                      {/* Fill */}
                      <Box
                        position="relative"
                        w="full"
                        h="full"
                        rounded="md"
                        overflow="hidden"
                        borderWidth="1px"
                        style={{
                          backgroundColor: `${baseColor}29`,
                          borderColor: isCrit ? '#e11d48' : `${baseColor}88`,
                        }}
                      >
                        <Box
                          h="full"
                          style={{
                            width: `${layout.previewProgress}%`,
                            backgroundColor: baseColor,
                          }}
                        />
                        {layout.width >= 48 && (
                          <Flex
                            position="absolute"
                            inset="0"
                            align="center"
                            px="2"
                            pointerEvents="none"
                          >
                            <Text
                              fontSize="10px"
                              fontWeight="semibold"
                              truncated
                              color={layout.previewProgress >= 50 ? 'white' : 'fg'}
                            >
                              {layout.previewProgress}%
                            </Text>
                          </Flex>
                        )}
                      </Box>

                      {/* Left Resize Handle */}
                      <Box
                        position="absolute"
                        left="0"
                        top="0"
                        bottom="0"
                        w="8px"
                        cursor="ew-resize"
                        roundedLeft="md"
                        _hover={{ bg: 'whiteAlpha.400' }}
                        title="開始日を調整"
                        onPointerDown={(e) => startBarDrag(e, row, 'resize-left', layout.width)}
                      />

                      {/* Right Resize Handle */}
                      <Box
                        position="absolute"
                        right="0"
                        top="0"
                        bottom="0"
                        w="8px"
                        cursor="ew-resize"
                        roundedRight="md"
                        _hover={{ bg: 'whiteAlpha.400' }}
                        title="終了日を調整"
                        onPointerDown={(e) => startBarDrag(e, row, 'resize-right', layout.width)}
                      />

                      {/* Progress Drag Knob */}
                      <Box
                        className="bar-handle"
                        opacity={0}
                        transition="opacity 0.15s"
                        position="absolute"
                        bottom="-6px"
                        w="10px"
                        h="10px"
                        transform="rotate(45deg)"
                        bg="bg"
                        borderWidth="2px"
                        borderColor="indigo.600"
                        cursor="ew-resize"
                        zIndex={30}
                        style={{ left: `calc(${layout.previewProgress}% - 5px)` }}
                        title="ドラッグして進捗率を調整 (Shiftで1%刻み)"
                        onPointerDown={(e) => startBarDrag(e, row, 'progress', layout.width)}
                      />

                      {/* Dependency Connectors */}
                      <Box
                        as="button"
                        type="button"
                        className="bar-handle"
                        opacity={0}
                        transition="opacity 0.15s"
                        position="absolute"
                        left="-12px"
                        top="50%"
                        transform="translateY(-50%)"
                        w="10px"
                        h="10px"
                        rounded="full"
                        bg="bg"
                        borderWidth="2px"
                        borderColor="indigo.500"
                        cursor="crosshair"
                        zIndex={30}
                        title="ドラッグして依存関係を接続（開始基準）"
                        onPointerDown={(e) =>
                          startLinkDrag(e, task.id, 'start', layout.left, layout.cy)
                        }
                      />
                      <Box
                        as="button"
                        type="button"
                        className="bar-handle"
                        opacity={0}
                        transition="opacity 0.15s"
                        position="absolute"
                        right="-12px"
                        top="50%"
                        transform="translateY(-50%)"
                        w="10px"
                        h="10px"
                        rounded="full"
                        bg="bg"
                        borderWidth="2px"
                        borderColor="indigo.500"
                        cursor="crosshair"
                        zIndex={30}
                        title="ドラッグして依存関係を接続（終了基準）"
                        onPointerDown={(e) =>
                          startLinkDrag(e, task.id, 'end', layout.right, layout.cy)
                        }
                      />

                      {/* Right Side Label */}
                      <HStack
                        position="absolute"
                        left="100%"
                        ml="2.5"
                        top="50%"
                        transform="translateY(-50%)"
                        gap="1.5"
                        whiteSpace="nowrap"
                        pointerEvents="none"
                      >
                        <Text fontSize="11px" fontWeight="medium" color="fg.emphasized">
                          {task.title}
                        </Text>
                        {assigneeNames && (
                          <Badge size="sm" variant="subtle" fullRounded fontSize="10px">
                            {assigneeNames}
                          </Badge>
                        )}
                      </HStack>
                    </Box>
                  )}
                </React.Fragment>
              );
            })}

            {/* Progress Line (イナズマ線 M4) Overlay */}
            {showProgressLine && progressLineResult && (
              <>
                {/* 基準日ガイド破線（今日と異なる基準日の場合は基準日バッジも表示） */}
                {progressLineDate && progressLineDate !== todayISO && (
                  <Box
                    position="absolute"
                    top="0"
                    bottom="0"
                    left={`${progressLineResult.refX}px`}
                    w="1px"
                    borderLeftWidth="1.5px"
                    borderStyle="dashed"
                    borderColor="#6366f1"
                    zIndex={24}
                    pointerEvents="none"
                  >
                    <Badge
                      position="sticky"
                      top="1"
                      ml="-24px"
                      size="sm"
                      variant="solid"
                      colorScheme="indigo"
                      fullRounded
                      fontSize="9px"
                      px="1.5"
                    >
                      基準 {formatShortDate(progressLineDate)}
                    </Badge>
                  </Box>
                )}

                <svg
                  width={totalWidth}
                  height={bodyHeight}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 25,
                    pointerEvents: 'none',
                  }}
                >
                  {/* 基準日垂直ガイドライン */}
                  <line
                    x1={progressLineResult.refX}
                    y1={0}
                    x2={progressLineResult.refX}
                    y2={bodyHeight}
                    stroke={isDark ? 'rgba(129, 140, 248, 0.35)' : 'rgba(79, 70, 229, 0.25)'}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                  {/* イナズマ折れ線 */}
                  <path
                    d={progressLineResult.svgPath}
                    fill="none"
                    stroke={isDark ? '#fbbf24' : '#d97706'}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {/* 各タスク行の進み/遅れ頂点ドット */}
                  {progressLineResult.points.map((pt) => {
                    if (pt.status === 'neutral' || !pt.taskId) return null;
                    const fill =
                      pt.status === 'behind'
                        ? '#e11d48'
                        : pt.status === 'ahead'
                          ? '#059669'
                          : '#4f46e5';
                    const statusLabel =
                      pt.status === 'behind'
                        ? `約${Math.abs(pt.deltaDays)}日遅れ`
                        : pt.status === 'ahead'
                          ? `約${pt.deltaDays}日前倒し`
                          : '予定通り';
                    return (
                      <circle
                        key={`pl-pt-${pt.taskId}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2}
                        fill={fill}
                        stroke={isDark ? '#09090b' : '#ffffff'}
                        strokeWidth={1.5}
                        style={{ pointerEvents: 'auto', cursor: 'help' }}
                      >
                        <title>
                          {`${pt.title}\n基準日 ${progressLineResult.referenceDate} 時点: 予定 ${pt.expectedProgress}% / 実績 ${pt.actualProgress}% (${statusLabel})`}
                        </title>
                      </circle>
                    );
                  })}
                </svg>
              </>
            )}

            {/* Dependency Edit Popover */}
            {selectedDep && depPopupPos && (
              <Box
                position="absolute"
                left={`${Math.max(16, depPopupPos.x - 110)}px`}
                top={`${Math.max(12, depPopupPos.y + 12)}px`}
                zIndex={40}
                w="230px"
                rounded="xl"
                borderWidth="1px"
                borderColor="border"
                bg="bg.float"
                shadow="xl"
                p="3"
                fontSize="xs"
                onClick={(e) => e.stopPropagation()}
              >
                <Flex align="center" justify="space-between" mb="2">
                  <Text fontWeight="semibold">依存関係の編集</Text>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    aria-label="閉じる"
                    icon={<X size={13} />}
                    onClick={() => {
                      selectDependency(null);
                      setDepPopupPos(null);
                    }}
                  />
                </Flex>

                <VStack gap="2.5" align="stretch">
                  <Box>
                    <Text fontSize="11px" color="fg.muted" mb="1">
                      接続タイプ
                    </Text>
                    <Grid templateColumns="repeat(4, 1fr)" gap="1">
                      {(['FS', 'SS', 'FF', 'SF'] as DependencyType[]).map((t) => (
                        <Button
                          key={t}
                          size="xs"
                          fontFamily="mono"
                          variant={selectedDep.type === t ? 'solid' : 'subtle'}
                          colorScheme={selectedDep.type === t ? 'indigo' : undefined}
                          onClick={() => updateDependency(selectedDep.id, { type: t })}
                        >
                          {t}
                        </Button>
                      ))}
                    </Grid>
                  </Box>

                  <Box>
                    <Text fontSize="11px" color="fg.muted" mb="1">
                      ラグ / リード日数（日）
                    </Text>
                    <Input
                      type="number"
                      size="xs"
                      fontFamily="mono"
                      value={selectedDep.lagDays}
                      onChange={(e) =>
                        updateDependency(selectedDep.id, {
                          lagDays: Number(e.target.value) || 0,
                        })
                      }
                    />
                  </Box>

                  <Button
                    size="xs"
                    variant="subtle"
                    colorScheme="red"
                    w="full"
                    startIcon={<Trash2 size={13} />}
                    onClick={() => {
                      deleteDependency(selectedDep.id);
                      selectDependency(null);
                      setDepPopupPos(null);
                      pushToast('依存関係を削除しました', 'info', true);
                    }}
                  >
                    依存関係を削除
                  </Button>
                </VStack>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      {/* Color-by Floating Legend */}
      {colorLegend.length > 0 && (
        <HStack
          position="absolute"
          top="60px"
          right="12px"
          zIndex={30}
          px="2.5"
          py="1"
          rounded="full"
          bg="bg.float"
          borderWidth="1px"
          borderColor="border"
          shadow="sm"
          gap="2.5"
          flexWrap="wrap"
          maxW="calc(100% - 24px)"
          pointerEvents="none"
        >
          {colorLegend.map((item) => (
            <HStack key={item.label} gap="1">
              <Box
                w="2"
                h="2"
                rounded="full"
                flexShrink={0}
                style={{ backgroundColor: item.color }}
              />
              <Text fontSize="10px" color="fg.emphasized">
                {item.label}
              </Text>
            </HStack>
          ))}
        </HStack>
      )}

      {/* Live Drag Tooltip */}
      {dragState && dragState.kind !== 'link' && (
        <Box
          position="fixed"
          left={`${dragState.clientX + 14}px`}
          top={`${dragState.clientY - 38}px`}
          zIndex={80}
          pointerEvents="none"
          px="2.5"
          py="1"
          rounded="lg"
          bg="bg.contrast"
          color="fg.contrast"
          fontSize="11px"
          fontWeight="medium"
          shadow="lg"
          whiteSpace="nowrap"
        >
          {dragState.kind === 'progress' ? (
            <Text>進捗率: {dragState.previewProgress}%</Text>
          ) : (
            (() => {
              const layout = barLayoutMap.get(dragState.taskId);
              if (!layout || !settings) return null;
              const wd = countWorkingDays(layout.previewStart, layout.previewEnd, settings);
              return (
                <Text>
                  {formatShortDate(layout.previewStart)} 〜 {formatShortDate(layout.previewEnd)} (
                  {wd}営業日)
                  {dragState.kind === 'move' && dragState.deltaDays !== 0
                    ? ` [${dragState.deltaDays > 0 ? '+' : ''}${dragState.deltaDays}日]`
                    : ''}
                </Text>
              );
            })()
          )}
        </Box>
      )}
    </Box>
  );
};

function buildOrthogonalPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rowHeight: number,
  type: DependencyType
): string {
  const gap = 12;
  const startDir = type === 'SS' || type === 'SF' ? -1 : 1;
  const endDir = type === 'FF' || type === 'SF' ? 1 : -1;

  const p1x = x1 + startDir * gap;
  const p2x = x2 + endDir * gap;

  if (startDir === 1 && endDir === -1 && p1x <= p2x) {
    const midX = p1x;
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }

  const midY = y1 <= y2 ? y1 + rowHeight / 2 : y1 - rowHeight / 2;
  return `M ${x1} ${y1} L ${p1x} ${y1} L ${p1x} ${midY} L ${p2x} ${midY} L ${p2x} ${y2} L ${x2} ${y2}`;
}
