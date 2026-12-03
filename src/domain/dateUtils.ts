import type {
  CalendarException,
  ISODate,
  Member,
  ProjectCalendar,
  ProjectSettings,
} from './types';
import { getJapaneseHolidayName, isJapaneseHoliday } from './calendar';

const MS_PER_DAY = 86_400_000;
const ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface CalendarEvalContext {
  calendar?: ProjectCalendar;
  members?: Member[];
  assigneeIds?: string[];
}

export type DayCalendarKind =
  | 'workday'
  | 'special_workday'
  | 'weekend'
  | 'holiday'
  | 'special_holiday';

export interface DayCalendarMeta {
  kind: DayCalendarKind;
  isNonWorking: boolean;
  label?: string;
}

export function isValidISODate(value: string): boolean {
  const m = ISO_REGEX.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseISOParts(iso: ISODate): [number, number, number] {
  const m = ISO_REGEX.exec(iso);
  if (!m) {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function formatISOParts(year: number, month: number, day: number): ISODate {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISODate(): ISODate {
  const now = new Date();
  return formatISOParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 1970-01-01 を 0 とする整数日インデックス（タイムゾーン非依存） */
export function toDayIndex(iso: ISODate): number {
  const [y, m, d] = parseISOParts(iso);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromDayIndex(dayIndex: number): ISODate {
  const dt = new Date(dayIndex * MS_PER_DAY);
  return formatISOParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDaysISO(iso: ISODate, days: number): ISODate {
  return fromDayIndex(toDayIndex(iso) + days);
}

/** end - start の日数差（同一日は 0） */
export function diffDaysISO(start: ISODate, end: ISODate): number {
  return toDayIndex(end) - toDayIndex(start);
}

/** 両端を含むカレンダー日数（同一日は 1） */
export function inclusiveDays(start: ISODate, end: ISODate): number {
  return Math.max(1, diffDaysISO(start, end) + 1);
}

/** 曜日 (0=日 .. 6=土) */
export function getDayOfWeek(iso: ISODate): number {
  const idx = toDayIndex(iso);
  return (((idx + 4) % 7) + 7) % 7;
}

export function getDayOfWeekFromIndex(dayIndex: number): number {
  return (((dayIndex + 4) % 7) + 7) % 7;
}

/** メンバーが指定日に個別休暇かどうか */
export function isMemberOnLeave(member: Member, iso: ISODate): boolean {
  if (!member.leaves || member.leaves.length === 0) return false;
  const idx = toDayIndex(iso);
  return member.leaves.some(
    (lv) => idx >= toDayIndex(lv.startDate) && idx <= toDayIndex(lv.endDate)
  );
}

/** タスクの担当者のうち指定日に休暇中のメンバー名リストを返す */
export function getTaskLeaveMembers(
  iso: ISODate,
  assigneeIds: string[],
  members: Member[]
): Array<{ member: Member; label: string }> {
  if (assigneeIds.length === 0 || members.length === 0) return [];
  const idx = toDayIndex(iso);
  const result: Array<{ member: Member; label: string }> = [];
  for (const id of assigneeIds) {
    const member = members.find((m) => m.id === id);
    if (!member || !member.leaves) continue;
    const hit = member.leaves.find(
      (lv) => idx >= toDayIndex(lv.startDate) && idx <= toDayIndex(lv.endDate)
    );
    if (hit) {
      result.push({ member, label: hit.label || '個別休暇' });
    }
  }
  return result;
}

function findCalendarException(
  iso: ISODate,
  calendar?: ProjectCalendar
): CalendarException | undefined {
  if (!calendar?.exceptions || calendar.exceptions.length === 0) return undefined;
  return calendar.exceptions.find((ex) => ex.date === iso);
}

/**
 * プロジェクトカレンダー視点での1日の種別（タイムライン背景描画用）
 * 優先順位: プロジェクト例外(workday/holiday) > 日本の祝日 > 基本稼働曜日
 */
export function getDayCalendarMeta(
  iso: ISODate,
  settings: ProjectSettings,
  calendar?: ProjectCalendar
): DayCalendarMeta {
  const ex = findCalendarException(iso, calendar);
  if (ex) {
    if (ex.kind === 'workday') {
      return { kind: 'special_workday', isNonWorking: false, label: ex.label || '特別稼働日' };
    }
    return { kind: 'special_holiday', isNonWorking: true, label: ex.label || '特別休業日' };
  }

  const skipHolidays = calendar?.skipJapaneseHolidays ?? settings.skipHolidays;
  if (skipHolidays) {
    const holName = getJapaneseHolidayName(iso);
    if (holName) {
      return { kind: 'holiday', isNonWorking: true, label: holName };
    }
  }

  const workdays = calendar?.workdays ?? settings.workdays;
  const dow = getDayOfWeek(iso);
  if (!workdays.includes(dow)) {
    return { kind: 'weekend', isNonWorking: true };
  }

  return { kind: 'workday', isNonWorking: false };
}

/**
 * 非稼働日判定（4段階優先順位）:
 * 1. メンバー個別休暇（respectMemberLeaves ON & 全担当者が休暇）
 * 2. プロジェクト例外カレンダー（special_workday / special_holiday）
 * 3. 日本の祝日
 * 4. 基本稼働曜日
 */
export function isNonWorkingDay(
  iso: ISODate,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): boolean {
  // 1. メンバー個別休暇（タスクに担当者がおり、全員が休暇中なら非稼働日）
  if (
    settings.respectMemberLeaves !== false &&
    ctx?.members &&
    ctx.assigneeIds &&
    ctx.assigneeIds.length > 0
  ) {
    const assignedMembers = ctx.assigneeIds
      .map((id) => ctx.members!.find((m) => m.id === id))
      .filter((m): m is Member => Boolean(m));
    if (
      assignedMembers.length > 0 &&
      assignedMembers.every((m) => isMemberOnLeave(m, iso))
    ) {
      return true;
    }
  }

  // 2〜4. プロジェクトカレンダー判定
  if (ctx?.calendar) {
    return getDayCalendarMeta(iso, settings, ctx.calendar).isNonWorking;
  }

  const dow = getDayOfWeek(iso);
  if (!settings.workdays.includes(dow)) return true;
  if (settings.skipHolidays && isJapaneseHoliday(iso)) return true;
  return false;
}

export function countWorkingDays(
  start: ISODate,
  end: ISODate,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): number {
  const s = toDayIndex(start);
  const e = toDayIndex(end);
  if (e < s) return 0;
  let count = 0;
  for (let idx = s; idx <= e; idx++) {
    if (!isNonWorkingDay(fromDayIndex(idx), settings, ctx)) {
      count++;
    }
  }
  return count;
}

/** 指定日以降で最も近い稼働日を返す */
export function snapForwardToWorkday(
  iso: ISODate,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): ISODate {
  const workdays = ctx?.calendar?.workdays ?? settings.workdays;
  if (workdays.length === 0) return iso;
  let idx = toDayIndex(iso);
  for (let i = 0; i < 60; i++) {
    const candidate = fromDayIndex(idx);
    if (!isNonWorkingDay(candidate, settings, ctx)) return candidate;
    idx++;
  }
  return iso;
}

/** 指定日以前で最も近い稼働日を返す */
export function snapBackwardToWorkday(
  iso: ISODate,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): ISODate {
  const workdays = ctx?.calendar?.workdays ?? settings.workdays;
  if (workdays.length === 0) return iso;
  let idx = toDayIndex(iso);
  for (let i = 0; i < 60; i++) {
    const candidate = fromDayIndex(idx);
    if (!isNonWorkingDay(candidate, settings, ctx)) return candidate;
    idx--;
  }
  return iso;
}

/** 稼働日ベースで日数を加算する */
export function addWorkingDaysISO(
  iso: ISODate,
  offset: number,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): ISODate {
  const workdays = ctx?.calendar?.workdays ?? settings.workdays;
  if (offset === 0 || workdays.length === 0) return iso;
  const step = offset > 0 ? 1 : -1;
  let remaining = Math.abs(offset);
  let idx = toDayIndex(iso);
  let guard = 0;
  while (remaining > 0 && guard < 3650) {
    idx += step;
    guard++;
    if (!isNonWorkingDay(fromDayIndex(idx), settings, ctx)) {
      remaining--;
    }
  }
  return fromDayIndex(idx);
}

/** 開始日と必要稼働日数（>=1）から終了日を算出 */
export function endDateFromWorkingDuration(
  start: ISODate,
  workingDays: number,
  settings: ProjectSettings,
  ctx?: CalendarEvalContext
): ISODate {
  if (workingDays <= 1) return start;
  let idx = toDayIndex(start);
  let counted = isNonWorkingDay(start, settings, ctx) ? 0 : 1;
  let guard = 0;
  while (counted < workingDays && guard < 3650) {
    idx++;
    guard++;
    if (!isNonWorkingDay(fromDayIndex(idx), settings, ctx)) {
      counted++;
    }
  }
  return fromDayIndex(idx);
}

export function formatShortDate(iso: ISODate): string {
  const [, m, d] = parseISOParts(iso);
  return `${m}/${d}`;
}

export function formatJapaneseWeekday(dow: number): string {
  return ['日', '月', '火', '水', '木', '金', '土'][dow] ?? '';
}

export function getMondayOfWeek(dayIndex: number): number {
  const dow = getDayOfWeekFromIndex(dayIndex);
  const diff = dow === 0 ? -6 : 1 - dow;
  return dayIndex + diff;
}
