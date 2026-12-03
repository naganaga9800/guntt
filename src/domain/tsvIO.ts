import type { ComputedTaskRow, ISODate, Member } from './types';
import { isValidISODate } from './dateUtils';
import type { AddTaskOptions } from '../store/projectStore';

function sanitizeTsvCell(text: string): string {
  return text.replace(/\r?\n/g, ' ').replace(/\t/g, ' ').trim();
}

function normalizeDateToken(raw: string): ISODate | null {
  const cleaned = raw.trim().replace(/\//g, '-');
  if (isValidISODate(cleaned)) return cleaned;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cleaned);
  if (m) {
    const candidate = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if (isValidISODate(candidate)) return candidate;
  }
  return null;
}

function parseProgressToken(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const m = /^(\d{1,3})\s*%?$/.exec(cleaned);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return num;
}

/**
 * 選択されたタスク行を Excel / スプレッドシート貼付互換の TSV 文字列へ変換する
 * 列構成: タスク名 \t 開始日 \t 終了日 \t 進捗率(%) \t 担当者 \t メモ
 */
export function tasksToTsv(rows: ComputedTaskRow[], members: Member[]): string {
  const memberMap = new Map(members.map((m) => [m.id, m.name]));
  const lines = rows.map((row) => {
    const assignees = row.task.assigneeIds
      .map((id) => memberMap.get(id))
      .filter((v): v is string => Boolean(v))
      .join('; ');
    return [
      sanitizeTsvCell(row.task.title),
      row.startDate,
      row.endDate,
      `${row.progress}%`,
      sanitizeTsvCell(assignees),
      sanitizeTsvCell(row.task.notes),
    ].join('\t');
  });
  return lines.join('\n');
}

function looksLikeHeaderRow(cols: string[]): boolean {
  if (cols.length === 0) return false;
  const joined = cols.join(' ').toLowerCase();
  const titleMatch = /(タスク名|タスク|タイトル|件名|title|task)/i.test(cols[0] ?? '');
  const metaMatch = /(開始|終了|進捗|担当|start|end|progress|assignee)/i.test(joined);
  return titleMatch && metaMatch;
}

/**
 * クリップボードの TSV / 複数行テキストを解析し、addTasksBatch 用の入力配列へ変換する
 */
export function parseTsvToTaskInputs(
  tsvText: string,
  afterTaskId: string | null = null,
  members: Member[] = []
): AddTaskOptions[] {
  const rawLines = tsvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim().length > 0);

  if (rawLines.length === 0) return [];

  const matrix = rawLines.map((line) => line.split('\t').map((c) => c.trim()));
  const startRow = looksLikeHeaderRow(matrix[0]) ? 1 : 0;

  const memberNameToId = new Map(
    members.map((m) => [m.name.trim().toLowerCase(), m.id])
  );

  const results: AddTaskOptions[] = [];

  for (let i = startRow; i < matrix.length; i++) {
    const cols = matrix[i];
    const title = (cols[0] ?? '').trim();
    if (!title) continue;

    let startDate: ISODate | undefined;
    let endDate: ISODate | undefined;
    let progress: number | undefined;
    let assigneeIds: string[] | undefined;
    const extraNotes: string[] = [];

    for (let c = 1; c < cols.length; c++) {
      const cell = cols[c];
      if (!cell) continue;

      const dateVal = normalizeDateToken(cell);
      if (dateVal) {
        if (!startDate) {
          startDate = dateVal;
        } else if (!endDate) {
          endDate = dateVal;
        }
        continue;
      }

      if (progress === undefined) {
        const prog = parseProgressToken(cell);
        if (prog !== null) {
          progress = prog;
          continue;
        }
      }

      if (!assigneeIds && members.length > 0) {
        const tokens = cell
          .split(/[;、,]/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        const matched = tokens
          .map((tok) => memberNameToId.get(tok))
          .filter((id): id is string => Boolean(id));
        if (matched.length > 0) {
          assigneeIds = Array.from(new Set(matched));
          continue;
        }
      }

      extraNotes.push(cell);
    }

    const opt: AddTaskOptions = {
      title,
      startDate,
      endDate: endDate ?? startDate,
      progress,
      assigneeIds,
      notes: extraNotes.join(' / '),
    };
    if (results.length === 0 && afterTaskId) {
      opt.afterTaskId = afterTaskId;
    }
    results.push(opt);
  }

  return results;
}

/**
 * HTTPS / 非 HTTPS 両環境で動作するクリップボードコピーヘルパー
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 非セキュアコンテキスト等ではフォールバックへ
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
