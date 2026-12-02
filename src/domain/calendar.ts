import type { ISODate } from './types';

const yearCache = new Map<number, Map<ISODate, string>>();

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function iso(year: number, month: number, day: number): ISODate {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function dayOfWeek(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** 第 n 曜日（weekday: 0=日..6=土, nth: 1..5）の日付を返す */
function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  const firstDow = dayOfWeek(year, month, 1);
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

/** 春分の日（1980〜2099年近似式） */
function vernalEquinoxDay(year: number): number {
  return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

/** 秋分の日（1980〜2099年近似式） */
function autumnalEquinoxDay(year: number): number {
  return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

/**
 * 日本の国民の祝日（振替休日・国民の休日含む）を計算してキャッシュする
 */
export function getJapaneseHolidays(year: number): Map<ISODate, string> {
  const cached = yearCache.get(year);
  if (cached) return cached;

  const holidays = new Map<ISODate, string>();
  const add = (m: number, d: number, name: string) => {
    holidays.set(iso(year, m, d), name);
  };

  // 固定祝日・ハッピーマンデー（現行国民の祝日法準拠）
  add(1, 1, '元日');
  add(1, nthWeekday(year, 1, 1, 2), '成人の日');
  add(2, 11, '建国記念の日');
  if (year >= 2020) {
    add(2, 23, '天皇誕生日');
  }
  add(3, vernalEquinoxDay(year), '春分の日');
  add(4, 29, '昭和の日');
  add(5, 3, '憲法記念日');
  add(5, 4, 'みどりの日');
  add(5, 5, 'こどもの日');
  add(7, nthWeekday(year, 7, 1, 3), '海の日');
  if (year >= 2016) {
    add(8, 11, '山の日');
  }
  add(9, nthWeekday(year, 9, 1, 3), '敬老の日');
  add(9, autumnalEquinoxDay(year), '秋分の日');
  add(10, nthWeekday(year, 10, 1, 2), 'スポーツの日');
  add(11, 3, '文化の日');
  add(11, 23, '勤労感謝の日');

  // 振替休日（祝日が日曜の場合、以降の最初の平日を振替休日とする）
  const baseEntries = Array.from(holidays.keys()).sort();
  for (const dateStr of baseEntries) {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (dayOfWeek(y, m, d) === 0) {
      let cur = new Date(Date.UTC(y, m - 1, d + 1));
      while (true) {
        const key = iso(cur.getUTCFullYear(), cur.getUTCMonth() + 1, cur.getUTCDate());
        if (!holidays.has(key)) {
          holidays.set(key, '振替休日');
          break;
        }
        cur = new Date(cur.getTime() + 86_400_000);
      }
    }
  }

  // 国民の休日（前日と翌日がともに祝日で、当日が祝日でない平日）
  // 主に9月のシルバーウィーク（敬老の日と秋分の日の間）
  const sepEnd = 30;
  for (let d = 2; d < sepEnd; d++) {
    const cur = iso(year, 9, d);
    const prev = iso(year, 9, d - 1);
    const next = iso(year, 9, d + 1);
    if (!holidays.has(cur) && holidays.has(prev) && holidays.has(next)) {
      if (dayOfWeek(year, 9, d) !== 0) {
        holidays.set(cur, '国民の休日');
      }
    }
  }

  yearCache.set(year, holidays);
  return holidays;
}

export function getJapaneseHolidayName(date: ISODate): string | undefined {
  const year = Number(date.slice(0, 4));
  if (!Number.isFinite(year) || year < 1980 || year > 2099) return undefined;
  return getJapaneseHolidays(year).get(date);
}

export function isJapaneseHoliday(date: ISODate): boolean {
  return getJapaneseHolidayName(date) !== undefined;
}
