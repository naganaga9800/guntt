import type {
  DisplayRow,
  ISODate,
  Member,
  ProjectCalendar,
  ProjectSettings,
} from './types';
import { fromDayIndex, isNonWorkingDay, toDayIndex } from './dateUtils';

export type ProgressLineStatus = 'behind' | 'on_track' | 'ahead' | 'neutral';

export interface ProgressLinePoint {
  rowIndex: number;
  taskId: string | null;
  title: string;
  x: number;
  y: number;
  status: ProgressLineStatus;
  actualProgress: number;
  expectedProgress: number;
  deltaDays: number; // 負=遅れ、正=進み
}

export interface ProgressLineResult {
  referenceDate: ISODate;
  refX: number;
  points: ProgressLinePoint[];
  svgPath: string;
}

export interface ProgressLineOptions {
  referenceDate: ISODate;
  startDayIdx: number;
  dayWidth: number;
  rowHeight: number;
  bodyHeight: number;
  settings: ProjectSettings;
  calendar?: ProjectCalendar;
  members?: Member[];
  /** 展開中のサマリータスクも折れ点にするか（既定 false: 子タスクの凹凸を見やすくする） */
  includeExpandedSummary?: boolean;
}

/**
 * タスク期間内の稼働日比率（または暦日比率）から、指定進捗率(0..100)の到達日座標(dayIndex実数)を算出
 */
function progressToDayPosition(
  startIdx: number,
  endIdx: number,
  progress: number,
  settings: ProjectSettings,
  calendar?: ProjectCalendar,
  members?: Member[],
  assigneeIds?: string[]
): number {
  const ratio = Math.max(0, Math.min(1, progress / 100));
  if (ratio <= 0) return startIdx;
  if (ratio >= 1) return endIdx + 1;

  const workingIndices: number[] = [];
  for (let d = startIdx; d <= endIdx; d++) {
    if (
      !isNonWorkingDay(fromDayIndex(d), settings, {
        calendar,
        members,
        assigneeIds,
      })
    ) {
      workingIndices.push(d);
    }
  }

  if (workingIndices.length === 0) {
    return startIdx + (endIdx - startIdx + 1) * ratio;
  }

  const targetWorkPos = workingIndices.length * ratio;
  const fullDays = Math.floor(targetWorkPos);
  const frac = targetWorkPos - fullDays;

  if (fullDays >= workingIndices.length) {
    return workingIndices[workingIndices.length - 1] + 1;
  }
  return workingIndices[fullDays] + frac;
}

/**
 * 基準日時点でタスクが本来到達しているべき予定進捗率(0..100)を算出
 */
function calcExpectedProgress(
  startIdx: number,
  endIdx: number,
  refIdx: number,
  settings: ProjectSettings,
  calendar?: ProjectCalendar,
  members?: Member[],
  assigneeIds?: string[]
): number {
  if (refIdx < startIdx) return 0;
  if (refIdx > endIdx) return 100;

  let totalWork = 0;
  let elapsedWork = 0;
  for (let d = startIdx; d <= endIdx; d++) {
    const isWork = !isNonWorkingDay(fromDayIndex(d), settings, {
      calendar,
      members,
      assigneeIds,
    });
    if (isWork) {
      totalWork++;
      if (d < refIdx) elapsedWork += 1;
      else if (d === refIdx) elapsedWork += 0.5;
    }
  }

  if (totalWork === 0) {
    const span = Math.max(1, endIdx - startIdx + 1);
    return Math.round(((refIdx - startIdx + 0.5) / span) * 100);
  }

  return Math.max(0, Math.min(100, Math.round((elapsedWork / totalWork) * 100)));
}

/**
 * イナズマ線（Progress Line）の全行折れ点と SVG パスを計算する純粋関数
 */
export function computeProgressLine(
  rows: DisplayRow[],
  opts: ProgressLineOptions
): ProgressLineResult {
  const {
    referenceDate,
    startDayIdx,
    dayWidth,
    rowHeight,
    bodyHeight,
    settings,
    calendar,
    members,
    includeExpandedSummary = false,
  } = opts;

  const refIdx = toDayIndex(referenceDate);
  const refDayPos = refIdx + 0.5;
  const refX = (refDayPos - startDayIdx) * dayWidth;
  const points: ProgressLinePoint[] = [];

  rows.forEach((row, idx) => {
    const y = idx * rowHeight + rowHeight / 2;

    if (row.rowKind === 'group') {
      points.push({
        rowIndex: idx,
        taskId: null,
        title: row.label,
        x: refX,
        y,
        status: 'neutral',
        actualProgress: row.progress,
        expectedProgress: 0,
        deltaDays: 0,
      });
      return;
    }

    const { task } = row;
    const sIdx = toDayIndex(row.startDate);
    const eIdx = toDayIndex(row.endDate);
    const expectedProgress = calcExpectedProgress(
      sIdx,
      eIdx,
      refIdx,
      settings,
      calendar,
      members,
      task.assigneeIds
    );

    // 展開中のサマリータスクは基準線上を直進（子タスクの進捗凹凸を見やすくする）
    if (row.hasChildren && !task.collapsed && !includeExpandedSummary) {
      points.push({
        rowIndex: idx,
        taskId: task.id,
        title: task.title,
        x: refX,
        y,
        status: 'neutral',
        actualProgress: row.progress,
        expectedProgress,
        deltaDays: 0,
      });
      return;
    }

    // マイルストーン判定
    if (row.effectiveType === 'milestone') {
      const msX = (sIdx + 0.5 - startDayIdx) * dayWidth;
      if (row.progress >= 100) {
        if (refIdx >= sIdx) {
          points.push({
            rowIndex: idx,
            taskId: task.id,
            title: task.title,
            x: refX,
            y,
            status: 'neutral',
            actualProgress: 100,
            expectedProgress: 100,
            deltaDays: 0,
          });
        } else {
          points.push({
            rowIndex: idx,
            taskId: task.id,
            title: task.title,
            x: msX,
            y,
            status: 'ahead',
            actualProgress: 100,
            expectedProgress: 0,
            deltaDays: sIdx - refIdx,
          });
        }
      } else {
        if (refIdx > sIdx) {
          points.push({
            rowIndex: idx,
            taskId: task.id,
            title: task.title,
            x: msX,
            y,
            status: 'behind',
            actualProgress: row.progress,
            expectedProgress: 100,
            deltaDays: sIdx - refIdx,
          });
        } else {
          points.push({
            rowIndex: idx,
            taskId: task.id,
            title: task.title,
            x: refX,
            y,
            status: 'neutral',
            actualProgress: row.progress,
            expectedProgress: 0,
            deltaDays: 0,
          });
        }
      }
      return;
    }

    // 通常タスクおよび折りたたみサマリー
    if (row.progress <= 0 && sIdx > refIdx) {
      points.push({
        rowIndex: idx,
        taskId: task.id,
        title: task.title,
        x: refX,
        y,
        status: 'neutral',
        actualProgress: 0,
        expectedProgress: 0,
        deltaDays: 0,
      });
      return;
    }

    if (row.progress >= 100 && eIdx < refIdx) {
      points.push({
        rowIndex: idx,
        taskId: task.id,
        title: task.title,
        x: refX,
        y,
        status: 'neutral',
        actualProgress: 100,
        expectedProgress: 100,
        deltaDays: 0,
      });
      return;
    }

    const progDayPos = progressToDayPosition(
      sIdx,
      eIdx,
      row.progress,
      settings,
      calendar,
      members,
      task.assigneeIds
    );
    const x = (progDayPos - startDayIdx) * dayWidth;
    const deltaDays = Math.round(progDayPos - refDayPos);

    let status: ProgressLineStatus = 'on_track';
    if (x < refX - Math.max(2, dayWidth * 0.15)) {
      status = 'behind';
    } else if (x > refX + Math.max(2, dayWidth * 0.15)) {
      status = 'ahead';
    }

    points.push({
      rowIndex: idx,
      taskId: task.id,
      title: task.title,
      x,
      y,
      status,
      actualProgress: row.progress,
      expectedProgress,
      deltaDays,
    });
  });

  // 上端 (refX, 0) から各行を通過して下端 (refX, bodyHeight) へ結ぶ SVG パス
  const pathSegments: string[] = [`M ${refX.toFixed(1)} 0`];
  for (const pt of points) {
    pathSegments.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
  }
  const bottomY = Math.max(bodyHeight, rows.length * rowHeight);
  pathSegments.push(`L ${refX.toFixed(1)} ${bottomY.toFixed(1)}`);

  return {
    referenceDate,
    refX,
    points,
    svgPath: pathSegments.join(' '),
  };
}
