import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type {
  ComputedTaskRow,
  Dependency,
  DependencyType,
  Member,
  ZoomLevel,
} from '../../domain/types';
import {
  addDaysISO,
  countWorkingDays,
  formatJapaneseWeekday,
  formatShortDate,
  fromDayIndex,
  getDayOfWeekFromIndex,
  parseISOParts,
  todayISODate,
  toDayIndex,
} from '../../domain/dateUtils';
import { getJapaneseHolidayName } from '../../domain/calendar';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface GanttTimelineProps {
  rows: ComputedTaskRow[];
  dependencies: Dependency[];
  criticalDependencyIds: Set<string>;
  violatedDependencyIds: Set<string>;
  rowHeight: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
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
  rowHeight,
  scrollContainerRef,
  onScroll,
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
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const selectTask = useUiStore((s) => s.selectTask);
  const openInspector = useUiStore((s) => s.openInspector);
  const selectedDependencyId = useUiStore((s) => s.selectedDependencyId);
  const selectDependency = useUiStore((s) => s.selectDependency);
  const scrollToTodayNonce = useUiStore((s) => s.scrollToTodayNonce);
  const pushToast = useUiStore((s) => s.pushToast);

  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [dragState, setDragState] = useState<DragMode | null>(null);
  const [depPopupPos, setDepPopupPos] = useState<{ x: number; y: number } | null>(null);

  const hasAutoScrolledRef = useRef(false);
  const dayWidth = DAY_WIDTH_BY_ZOOM[zoomLevel];
  const todayISO = todayISODate();
  const todayIdx = toDayIndex(todayISO);

  const settings = currentProject?.settings;
  const memberMap = useMemo(
    () => new Map<string, Member>((currentProject?.members ?? []).map((m) => [m.id, m])),
    [currentProject?.members]
  );

  // タイムライン全体の開始日・終了日インデックス
  const { startDayIdx, totalDays } = useMemo(() => {
    let minIdx = todayIdx - 21;
    let maxIdx = todayIdx + 90;
    for (const row of rows) {
      const s = toDayIndex(row.startDate);
      const e = toDayIndex(row.endDate);
      if (s - 21 < minIdx) minIdx = s - 21;
      if (e + 60 > maxIdx) maxIdx = e + 60;
    }
    // 四半期・月ビュー時は余裕を持たせる
    if (zoomLevel === 'month') maxIdx = Math.max(maxIdx, minIdx + 365);
    if (zoomLevel === 'quarter') maxIdx = Math.max(maxIdx, minIdx + 730);
    return { startDayIdx: minIdx, totalDays: Math.max(60, maxIdx - minIdx + 1) };
  }, [rows, todayIdx, zoomLevel]);

  const totalWidth = totalDays * dayWidth;
  const bodyHeight = Math.max(viewportHeight - 52, rows.length * rowHeight + rowHeight + 96);

  // コンテナ幅監視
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

  // 初回表示時と「今日へジャンプ」トリガー時に今日位置へスクロール
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (!hasAutoScrolledRef.current || scrollToTodayNonce > 0) {
      hasAutoScrolledRef.current = true;
      const todayX = (todayIdx - startDayIdx) * dayWidth;
      const margin = el.clientWidth < 500 ? Math.min(80, el.clientWidth * 0.15) : Math.min(260, el.clientWidth * 0.25);
      const targetLeft = Math.max(0, todayX - margin);
      el.scrollTo({
        left: targetLeft,
        behavior: scrollToTodayNonce > 0 ? 'smooth' : 'auto',
      });
    }
  }, [scrollToTodayNonce, startDayIdx, todayIdx, dayWidth, scrollContainerRef]);

  // Ctrl + ホイールでズーム切替
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 'in' : 'out');
    }
  };

  // 表示範囲の縦仮想化
  const overscan = 8;
  const startRowIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleRowCount = Math.ceil((viewportHeight || 700) / rowHeight) + overscan * 2;
  const endRowIdx = Math.min(rows.length, startRowIdx + visibleRowCount);

  // 表示範囲の横仮想化（日付グリッド）
  const visStartDayOffset = Math.max(0, Math.floor(scrollLeft / dayWidth) - 5);
  const visEndDayOffset = Math.min(
    totalDays - 1,
    Math.ceil((scrollLeft + viewportWidth) / dayWidth) + 5
  );

  // ヘッダー構造（上段・下段）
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
          const holidayName = settings?.skipHolidays ? getJapaneseHolidayName(iso) : undefined;
          bottomCells.push({
            key: iso,
            label: String(d),
            subLabel: formatJapaneseWeekday(dow),
            left: i * dayWidth,
            width: dayWidth,
            isWeekend: dow === 0 || dow === 6,
            isSunday: dow === 0,
            isSaturday: dow === 6,
            holidayName,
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
      // quarter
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
  }, [zoomLevel, totalDays, startDayIdx, dayWidth, visStartDayOffset, visEndDayOffset, settings?.skipHolidays, todayIdx]);

  // バーの位置計算マップ（依存関係SVG描画とドラッグプレビュー兼用）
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

  // Pointer move / up グローバルハンドラ
  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (e: PointerEvent) => {
      if (dragState.kind === 'link') {
        const container = scrollContainerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const x = e.clientX - rect.left + container.scrollLeft;
        const y = e.clientY - rect.top + container.scrollTop - 52;

        // どのタスク行の上にあるか判定
        const hoveredRowIdx = Math.floor(y / rowHeight);
        const hoveredRow = rows[hoveredRowIdx];
        let hoverTaskId: string | null = null;
        let hoverSide: 'start' | 'end' = 'start';

        if (hoveredRow && hoveredRow.task.id !== dragState.fromTaskId) {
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

    // タッチ操作時はスワイプスクロールを妨げないよう誤ドラッグを防止（タップ選択＋詳細ボタンで編集）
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

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-white dark:bg-slate-950 select-none">
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          setScrollLeft((e.currentTarget as HTMLDivElement).scrollLeft);
          onScroll();
        }}
        onWheel={handleWheel}
        onClick={() => {
          if (selectedDependencyId) {
            selectDependency(null);
            setDepPopupPos(null);
          }
        }}
        className={`w-full h-full overflow-auto relative ${dragState ? 'no-select' : ''}`}
      >
        <div style={{ width: totalWidth, minHeight: '100%' }} className="relative">
          {/* 2-Tier Sticky Date Header (52px) */}
          <div className="sticky top-0 z-20 h-[52px] bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
            {/* Upper tier: Month / Year */}
            <div className="relative h-[24px] border-b border-slate-200/70 dark:border-slate-800">
              {headerTiers.topCells.map((cell) => (
                <div
                  key={cell.key}
                  style={{ left: cell.left, width: cell.width }}
                  className="absolute top-0 bottom-0 flex items-center px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-200/70 dark:border-slate-800 overflow-hidden whitespace-nowrap"
                >
                  {cell.label}
                </div>
              ))}
            </div>

            {/* Lower tier: Days / Weeks / Months / Quarters */}
            <div className="relative h-[28px]">
              {headerTiers.bottomCells.map((cell) => (
                <div
                  key={cell.key}
                  style={{ left: cell.left, width: cell.width }}
                  title={cell.holidayName}
                  className={`absolute top-0 bottom-0 flex flex-col items-center justify-center border-r border-slate-200/50 dark:border-slate-800/70 text-[10px] leading-tight overflow-hidden ${
                    cell.isToday
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold'
                      : cell.holidayName
                        ? 'bg-rose-50/80 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-medium'
                        : cell.isSunday
                          ? 'bg-slate-100/70 dark:bg-slate-800/40 text-rose-500/80'
                          : cell.isSaturday
                            ? 'bg-slate-100/70 dark:bg-slate-800/40 text-sky-600/80 dark:text-sky-400/80'
                            : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span>{cell.label}</span>
                  {cell.subLabel && <span className="text-[9px] opacity-75">{cell.subLabel}</span>}
                </div>
              ))}
            </div>
          </div>

          {/* Timeline Body Canvas */}
          <div className="relative" style={{ height: bodyHeight }}>
            {/* Background Vertical Grid & Weekends / Holidays (virtualized horizontally) */}
            <div className="absolute inset-0 pointer-events-none">
              {zoomLevel === 'day' || zoomLevel === 'week'
                ? Array.from(
                    { length: Math.max(0, visEndDayOffset - visStartDayOffset + 1) },
                    (_, idx) => visStartDayOffset + idx
                  ).map((offset) => {
                    const dayIdx = startDayIdx + offset;
                    const iso = fromDayIndex(dayIdx);
                    const dow = getDayOfWeekFromIndex(dayIdx);
                    const isWeekend = dow === 0 || dow === 6;
                    const isHol = Boolean(settings?.skipHolidays && getJapaneseHolidayName(iso));
                    const showLine = zoomLevel === 'day' || dow === 1;

                    if (!isWeekend && !isHol && !showLine) return null;

                    return (
                      <div
                        key={offset}
                        style={{ left: offset * dayWidth, width: dayWidth }}
                        className={`absolute top-0 bottom-0 ${
                          showLine
                            ? 'border-l border-slate-100 dark:border-slate-800/60'
                            : ''
                        } ${
                          isHol
                            ? 'bg-rose-50/45 dark:bg-rose-950/15'
                            : isWeekend && settings?.showWeekends !== false
                              ? 'bg-slate-100/55 dark:bg-slate-900/45'
                              : ''
                        }`}
                      />
                    );
                  })
                : headerTiers.bottomCells.map((cell) => (
                    <div
                      key={`grid-${cell.key}`}
                      style={{ left: cell.left, width: cell.width }}
                      className="absolute top-0 bottom-0 border-r border-slate-100 dark:border-slate-800/60"
                    />
                  ))}
            </div>

            {/* Horizontal Row Stripes (virtualized vertically) */}
            <div className="absolute inset-0 pointer-events-none">
              {rows.slice(startRowIdx, endRowIdx).map((row, idx) => {
                const absIdx = startRowIdx + idx;
                const isSelected = selectedTaskIds.includes(row.task.id);
                return (
                  <div
                    key={`row-bg-${row.task.id}`}
                    style={{ top: absIdx * rowHeight, height: rowHeight }}
                    className={`absolute left-0 right-0 border-b border-slate-100 dark:border-slate-800/60 ${
                      isSelected ? 'bg-indigo-50/50 dark:bg-indigo-500/10' : ''
                    }`}
                  />
                );
              })}
            </div>

            {/* Today Vertical Line */}
            {showTodayLine && todayIdx >= startDayIdx && todayIdx < startDayIdx + totalDays && (
              <div
                style={{ left: todayX }}
                className="absolute top-0 bottom-0 w-px border-l-2 border-dashed border-rose-500/75 z-10 pointer-events-none"
              >
                <span className="sticky top-1 -ml-4 inline-block px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold shadow-xs">
                  今日
                </span>
              </div>
            )}

            {/* SVG Dependencies Layer */}
            {showDependencies && (
              <svg
                width={totalWidth}
                height={bodyHeight}
                className="absolute inset-0 z-10 pointer-events-none"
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
                    <path d="M0,0.5 L6.5,3.5 L0,6.5 z" className="fill-slate-400 dark:fill-slate-500" />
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
                  const isViolated = !settings?.autoSchedule && violatedDependencyIds.has(dep.id);

                  const strokeColor = isSel
                    ? '#4f46e5'
                    : isViolated
                      ? '#d97706'
                      : isCrit
                        ? '#e11d48'
                        : undefined;
                  const markerId = isSel
                    ? 'url(#dep-arrow-selected)'
                    : isViolated
                      ? 'url(#dep-arrow-warn)'
                      : isCrit
                        ? 'url(#dep-arrow-crit)'
                        : 'url(#dep-arrow-default)';

                  return (
                    <g key={dep.id} className="pointer-events-auto cursor-pointer group">
                      {/* Wide invisible hit target for easy clicking */}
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
                        className={
                          strokeColor
                            ? ''
                            : 'stroke-slate-400/80 dark:stroke-slate-500/80 group-hover:stroke-indigo-500 transition-colors'
                        }
                        strokeWidth={isSel || isCrit ? 2 : 1.4}
                        strokeDasharray={isViolated ? '5 3' : undefined}
                        markerEnd={markerId}
                      />
                    </g>
                  );
                })}

                {/* Live Linking Preview Arrow */}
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

            {/* Task Bars Layer (virtualized vertically) */}
            {rows.slice(startRowIdx, endRowIdx).map((row) => {
              const layout = barLayoutMap.get(row.task.id);
              if (!layout) return null;

              const { task } = row;
              const baseColor = task.color || settings?.defaultTaskColor || '#4f46e5';
              const isCrit = showCriticalPath && row.isCritical;
              const isSelected = selectedTaskIds.includes(task.id);
              const isLinkTarget =
                dragState?.kind === 'link' && dragState.hoverTaskId === task.id;
              const assigneeNames = task.assigneeIds
                .map((id) => memberMap.get(id)?.name.split(' ')[0])
                .filter(Boolean)
                .join(', ');

              // Baseline bar calculation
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

              return (
                <React.Fragment key={task.id}>
                  {/* Baseline ghost bar */}
                  {hasBaseline && (
                    <div
                      style={{
                        left: baselineLeft,
                        top: layout.cy + (rowHeight >= 36 ? 9 : 7),
                        width: baselineWidth,
                      }}
                      title={`基準線: ${task.baselineStartDate} 〜 ${task.baselineEndDate}`}
                      className="absolute h-1.5 rounded-full bg-slate-400/55 dark:bg-slate-500/60 pointer-events-none z-10"
                    />
                  )}

                  {row.effectiveType === 'milestone' ? (
                    <div
                      style={{
                        left: layout.left - 2,
                        top: layout.cy - 11,
                      }}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', 16)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      className={`group absolute flex items-center gap-2 z-20 cursor-grab active:cursor-grabbing ${
                        row.isAncestorOnly ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="relative flex items-center justify-center w-[22px] h-[22px]">
                        <div
                          className={`w-3.5 h-3.5 rotate-45 rounded-[2px] shadow-xs transition-transform group-hover:scale-110 ${
                            isCrit
                              ? 'ring-2 ring-rose-500 ring-offset-1 dark:ring-offset-slate-950'
                              : isSelected || isLinkTarget
                                ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950'
                                : ''
                          }`}
                          style={{ backgroundColor: isCrit ? '#e11d48' : baseColor }}
                        />
                        {/* Connector handle */}
                        <button
                          type="button"
                          onPointerDown={(e) =>
                            startLinkDrag(e, task.id, 'end', layout.right, layout.cy)
                          }
                          title="ドラッグして依存関係を接続"
                          className="opacity-0 group-hover:opacity-100 absolute -right-2.5 w-3 h-3 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-500 hover:scale-125 transition cursor-crosshair"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap pointer-events-none">
                        {task.title}
                      </span>
                    </div>
                  ) : row.effectiveType === 'summary' ? (
                    <div
                      style={{
                        left: layout.left,
                        top: layout.cy - 6,
                        width: layout.width,
                      }}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', layout.width)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      title={`${task.title} (${row.startDate} 〜 ${row.endDate} / 進捗 ${row.progress}%) — ドラッグで子タスク一括移動`}
                      className={`group absolute h-3 z-20 cursor-grab active:cursor-grabbing ${
                        row.isAncestorOnly ? 'opacity-50' : ''
                      }`}
                    >
                      {/* Summary bracket bar */}
                      <div className="relative w-full h-[7px] bg-slate-700 dark:bg-slate-300 rounded-t-xs overflow-hidden shadow-xs">
                        <div
                          className="h-full bg-indigo-500 dark:bg-indigo-400"
                          style={{ width: `${layout.previewProgress}%` }}
                        />
                      </div>
                      {/* Downward hooks at both ends */}
                      <div className="absolute left-0 top-[6px] w-0 h-0 border-l-[5px] border-l-slate-700 dark:border-l-slate-300 border-b-[5px] border-b-transparent" />
                      <div className="absolute right-0 top-[6px] w-0 h-0 border-r-[5px] border-r-slate-700 dark:border-r-slate-300 border-b-[5px] border-b-transparent" />
                      <span className="absolute left-full ml-2 -top-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap pointer-events-none">
                        {task.title} ({row.progress}%)
                      </span>
                    </div>
                  ) : (
                    /* Standard Task Bar */
                    <div
                      style={{
                        left: layout.left,
                        top: layout.cy - (rowHeight >= 36 ? 11 : 9),
                        width: layout.width,
                        height: rowHeight >= 36 ? 22 : 18,
                      }}
                      onPointerDown={(e) => startBarDrag(e, row, 'move', layout.width)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                      className={`group absolute rounded-md z-20 cursor-grab active:cursor-grabbing transition-shadow ${
                        isCrit
                          ? 'ring-2 ring-rose-500 shadow-sm shadow-rose-500/25'
                          : isSelected || isLinkTarget
                            ? 'ring-2 ring-indigo-500 shadow-sm'
                            : 'hover:shadow-md'
                      } ${row.isAncestorOnly ? 'opacity-50' : ''}`}
                    >
                      {/* Bar Background & Progress Fill */}
                      <div
                        className="relative w-full h-full rounded-md overflow-hidden border"
                        style={{
                          backgroundColor: `${baseColor}29`,
                          borderColor: isCrit ? '#e11d48' : `${baseColor}88`,
                        }}
                      >
                        <div
                          className="h-full transition-[width] duration-75"
                          style={{
                            width: `${layout.previewProgress}%`,
                            backgroundColor: baseColor,
                          }}
                        />
                        {layout.width >= 48 && (
                          <div className="absolute inset-0 flex items-center px-2 pointer-events-none">
                            <span
                              className={`text-[10px] font-semibold truncate ${
                                layout.previewProgress >= 50
                                  ? 'text-white drop-shadow-xs'
                                  : 'text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {layout.previewProgress}%
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Left Resize Handle */}
                      <div
                        onPointerDown={(e) => startBarDrag(e, row, 'resize-left', layout.width)}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 rounded-l-md"
                        title="開始日を調整"
                      />

                      {/* Right Resize Handle */}
                      <div
                        onPointerDown={(e) => startBarDrag(e, row, 'resize-right', layout.width)}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 rounded-r-md"
                        title="終了日を調整"
                      />

                      {/* Progress Drag Knob (bottom edge) */}
                      <div
                        onPointerDown={(e) => startBarDrag(e, row, 'progress', layout.width)}
                        style={{ left: `calc(${layout.previewProgress}% - 5px)` }}
                        title="ドラッグして進捗率を調整 (Shiftで1%刻み)"
                        className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 w-2.5 h-2.5 rotate-45 bg-white dark:bg-slate-900 border-2 border-indigo-600 cursor-ew-resize z-30 transition-opacity shadow-xs"
                      />

                      {/* Dependency Link Connectors (left & right dots) */}
                      <button
                        type="button"
                        onPointerDown={(e) =>
                          startLinkDrag(e, task.id, 'start', layout.left, layout.cy)
                        }
                        title="ドラッグして依存関係を接続（開始基準）"
                        className="opacity-0 group-hover:opacity-100 absolute -left-3 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-500 hover:scale-125 transition cursor-crosshair z-30"
                      />
                      <button
                        type="button"
                        onPointerDown={(e) =>
                          startLinkDrag(e, task.id, 'end', layout.right, layout.cy)
                        }
                        title="ドラッグして依存関係を接続（終了基準）"
                        className="opacity-0 group-hover:opacity-100 absolute -right-3 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-500 hover:scale-125 transition cursor-crosshair z-30"
                      />

                      {/* Right Side Label */}
                      <div className="absolute left-full ml-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 whitespace-nowrap pointer-events-none">
                        <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                          {task.title}
                        </span>
                        {assigneeNames && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            {assigneeNames}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* Dependency Edit Popover */}
            {selectedDep && depPopupPos && (
              <div
                style={{
                  left: Math.max(16, depPopupPos.x - 105),
                  top: Math.max(12, depPopupPos.y + 12),
                }}
                onClick={(e) => e.stopPropagation()}
                className="absolute z-40 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3 text-xs"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    依存関係の編集
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      selectDependency(null);
                      setDepPopupPos(null);
                    }}
                    className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">接続タイプ</label>
                    <div className="grid grid-cols-4 gap-1">
                      {(['FS', 'SS', 'FF', 'SF'] as DependencyType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updateDependency(selectedDep.id, { type: t })}
                          className={`py-1 rounded font-mono font-semibold text-[11px] transition ${
                            selectedDep.type === t
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      ラグ / リード日数（日）
                    </label>
                    <input
                      type="number"
                      value={selectedDep.lagDays}
                      onChange={(e) =>
                        updateDependency(selectedDep.id, {
                          lagDays: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      deleteDependency(selectedDep.id);
                      selectDependency(null);
                      setDepPopupPos(null);
                      pushToast('依存関係を削除しました', 'info', true);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/25 font-medium transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    依存関係を削除
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Drag Tooltip */}
      {dragState && dragState.kind !== 'link' && (
        <div
          style={{
            left: dragState.clientX + 14,
            top: dragState.clientY - 38,
          }}
          className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-medium shadow-lg whitespace-nowrap"
        >
          {dragState.kind === 'progress' ? (
            <span>進捗率: {dragState.previewProgress}%</span>
          ) : (
            (() => {
              const layout = barLayoutMap.get(dragState.taskId);
              if (!layout || !settings) return null;
              const wd = countWorkingDays(layout.previewStart, layout.previewEnd, settings);
              return (
                <span>
                  {formatShortDate(layout.previewStart)} 〜 {formatShortDate(layout.previewEnd)} (
                  {wd}営業日)
                  {dragState.kind === 'move' && dragState.deltaDays !== 0
                    ? ` [${dragState.deltaDays > 0 ? '+' : ''}${dragState.deltaDays}日]`
                    : ''}
                </span>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
};

/** 依存関係用の見やすい直交ルーティングパスを生成 */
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
