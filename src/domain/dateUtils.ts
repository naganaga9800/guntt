import type { ISODate, ProjectSettings } from './types';
import { isJapaneseHoliday } from './calendar';

const MS_PER_DAY = 86_400_000;
const ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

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
  // 1970-01-01 は木曜日 (4)
  return (((idx + 4) % 7) + 7) % 7;
}

export function getDayOfWeekFromIndex(dayIndex: number): number {
  return (((dayIndex + 4) % 7) + 7) % 7;
}

export function isNonWorkingDay(iso: ISODate, settings: ProjectSettings): boolean {
  const dow = getDayOfWeek(iso);
  if (!settings.workdays.includes(dow)) return true;
  if (settings.skipHolidays && isJapaneseHoliday(iso)) return true;
  return false;
}

export function countWorkingDays(
  start: ISODate,
  end: ISODate,
  settings: ProjectSettings
): number {
  const s = toDayIndex(start);
  const e = toDayIndex(end);
  if (e < s) return 0;
  let count = 0;
  for (let idx = s; idx <= e; idx++) {
    if (!isNonWorkingDay(fromDayIndex(idx), settings)) {
      count++;
    }
  }
  return count;
}

/** 指定日以降で最も近い稼働日を返す */
export function snapForwardToWorkday(iso: ISODate, settings: ProjectSettings): ISODate {
  if (settings.workdays.length === 0) return iso;
  let idx = toDayIndex(iso);
  for (let i = 0; i < 30; i++) {
    const candidate = fromDayIndex(idx);
    if (!isNonWorkingDay(candidate, settings)) return candidate;
    idx++;
  }
  return iso;
}

/** 指定日以前で最も近い稼働日を返す */
export function snapBackwardToWorkday(iso: ISODate, settings: ProjectSettings): ISODate {
  if (settings.workdays.length === 0) return iso;
  let idx = toDayIndex(iso);
  for (let i = 0; i < 30; i++) {
    const candidate = fromDayIndex(idx);
    if (!isNonWorkingDay(candidate, settings)) return candidate;
    idx--;
  }
  return iso;
}

/**
 * 稼働日ベースで日数を加算する。
 * offset = 0 のときはそのまま（ただし稼働日調整なし）、
 * offset > 0 のときは稼働日を offset 日分進める。
 */
export function addWorkingDaysISO(
  iso: ISODate,
  offset: number,
  settings: ProjectSettings
): ISODate {
  if (offset === 0 || settings.workdays.length === 0) return iso;
  const step = offset > 0 ? 1 : -1;
  let remaining = Math.abs(offset);
  let idx = toDayIndex(iso);
  let guard = 0;
  while (remaining > 0 && guard < 3650) {
    idx += step;
    guard++;
    if (!isNonWorkingDay(fromDayIndex(idx), settings)) {
      remaining--;
    }
  }
  return fromDayIndex(idx);
}

/** 開始日と必要稼働日数（>=1）から終了日を算出 */
export function endDateFromWorkingDuration(
  start: ISODate,
  workingDays: number,
  settings: ProjectSettings
): ISODate {
  if (workingDays <= 1) return start;
  let idx = toDayIndex(start);
  let counted = isNonWorkingDay(start, settings) ? 0 : 1;
  let guard = 0;
  while (counted < workingDays && guard < 3650) {
    idx++;
    guard++;
    if (!isNonWorkingDay(fromDayIndex(idx), settings)) {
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
