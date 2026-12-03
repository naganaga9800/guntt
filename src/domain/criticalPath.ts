import type {
  CriticalInfo,
  CriticalPathResult,
  Dependency,
  Member,
  ProjectCalendar,
  ProjectSettings,
  Task,
} from './types';
import {
  countWorkingDays,
  fromDayIndex,
  isNonWorkingDay,
  toDayIndex,
  type CalendarEvalContext,
} from './dateUtils';
import { computeRollups } from './wbs';

export interface CriticalPathCalendarContext {
  calendar?: ProjectCalendar;
  members?: Member[];
}

/**
 * 高度なクリティカルパス法 (CPM) エンジン（S4）:
 * - プロジェクトカレンダー（稼働曜日・祝日・特別休業日/特別稼働日）およびメンバー個別休暇に準拠した営業日ベース計算
 * - Total Float (TF) と Free Float (FF) の分離算出
 * - タスク制約タイプ（ASAP / SNET / FNLT / MSO）の考慮と矛盾・違反検知
 * 計算量: O(V + E + SpanDays)
 */
export function calculateCriticalPath(
  tasks: Task[],
  dependencies: Dependency[],
  settings: ProjectSettings,
  calCtx?: CriticalPathCalendarContext
): CriticalPathResult {
  const taskInfo = new Map<string, CriticalInfo>();
  const criticalTaskIds = new Set<string>();
  const criticalDependencyIds = new Set<string>();

  if (tasks.length === 0) {
    return { taskInfo, criticalTaskIds, criticalDependencyIds, projectDurationDays: 0 };
  }

  const rollups = computeRollups(tasks);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  // CPM 対象ノード: リーフタスク
  const leafIds = tasks
    .filter((t) => !rollups.get(t.id)?.hasChildren)
    .map((t) => t.id);

  if (leafIds.length === 0) {
    return { taskInfo, criticalTaskIds, criticalDependencyIds, projectDurationDays: 0 };
  }

  const leafSet = new Set(leafIds);
  const workdays = calCtx?.calendar?.workdays ?? settings.workdays;
  const useCalendarWorkdays =
    (workdays.length > 0 && workdays.length < 7) ||
    Boolean(calCtx?.calendar?.exceptions?.length) ||
    Boolean(settings.skipHolidays && workdays.length < 7);

  let minDayIdx = Infinity;
  let maxDayIdx = -Infinity;

  for (const id of leafIds) {
    const r = rollups.get(id)!;
    const t = taskMap.get(id)!;
    const sIdx = toDayIndex(r.startDate);
    const eIdx = toDayIndex(r.endDate);
    if (sIdx < minDayIdx) minDayIdx = sIdx;
    if (eIdx > maxDayIdx) maxDayIdx = eIdx;
    if (t.constraintDate) {
      const cIdx = toDayIndex(t.constraintDate);
      if (cIdx < minDayIdx) minDayIdx = cIdx;
      if (cIdx > maxDayIdx) maxDayIdx = cIdx;
    }
  }

  // プロジェクト共通の暦日 <-> 稼働日序数マッピングを構築
  const spanOrigin = minDayIdx;
  const spanEnd = maxDayIdx + 365;
  const spanLen = Math.max(1, spanEnd - spanOrigin + 1);
  // startToWorkday[offset]: その日以降で最初に来る稼働日の序数（0始まり）
  // endToWorkday[offset]: その日終了時点までに含まれる稼働日の累計数（1始まり）
  const startToWorkday = new Int32Array(spanLen);
  const endToWorkday = new Int32Array(spanLen);

  let cumWork = 0;
  for (let i = 0; i < spanLen; i++) {
    const iso = fromDayIndex(spanOrigin + i);
    const isOff = useCalendarWorkdays
      ? isNonWorkingDay(iso, settings, { calendar: calCtx?.calendar })
      : false;
    startToWorkday[i] = cumWork;
    if (!isOff) {
      cumWork++;
    }
    endToWorkday[i] = cumWork;
  }

  const dateIdxToStartUnit = (dayIdx: number): number => {
    const offset = dayIdx - spanOrigin;
    if (offset <= 0) return 0;
    if (offset >= spanLen) return cumWork + (offset - spanLen + 1);
    return startToWorkday[offset];
  };

  const dateIdxToEndUnit = (dayIdx: number): number => {
    const offset = dayIdx - spanOrigin;
    if (offset < 0) return 0;
    if (offset >= spanLen) return cumWork + (offset - spanLen + 1);
    return endToWorkday[offset];
  };

  // 各ノードの期間（稼働日数または暦日数、マイルストーンは 0）と現在開始位置
  const durationMap = new Map<string, number>();
  const actualStartUnitMap = new Map<string, number>();

  for (const id of leafIds) {
    const r = rollups.get(id)!;
    const t = taskMap.get(id)!;
    const sIdx = toDayIndex(r.startDate);
    const eIdx = toDayIndex(r.endDate);
    actualStartUnitMap.set(id, dateIdxToStartUnit(sIdx));

    if (r.effectiveType === 'milestone') {
      durationMap.set(id, 0);
    } else if (useCalendarWorkdays) {
      const evalCtx: CalendarEvalContext = {
        calendar: calCtx?.calendar,
        members: calCtx?.members,
        assigneeIds: t.assigneeIds,
      };
      durationMap.set(id, Math.max(1, countWorkingDays(r.startDate, r.endDate, settings, evalCtx)));
    } else {
      durationMap.set(id, Math.max(1, eIdx - sIdx + 1));
    }
  }

  // 有効エッジ（両端がリーフタスクの依存関係）
  const validDeps = dependencies.filter(
    (d) => leafSet.has(d.fromTaskId) && leafSet.has(d.toTaskId) && d.fromTaskId !== d.toTaskId
  );

  const outgoing = new Map<string, Dependency[]>();
  const incoming = new Map<string, Dependency[]>();
  const inDegree = new Map<string, number>();

  for (const id of leafIds) {
    outgoing.set(id, []);
    incoming.set(id, []);
    inDegree.set(id, 0);
  }

  for (const dep of validDeps) {
    outgoing.get(dep.fromTaskId)!.push(dep);
    incoming.get(dep.toTaskId)!.push(dep);
    inDegree.set(dep.toTaskId, (inDegree.get(dep.toTaskId) ?? 0) + 1);
  }

  // Kahn のアルゴリズムでトポロジカルソート
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topoOrder.push(cur);
    for (const dep of outgoing.get(cur)!) {
      const nextDeg = (inDegree.get(dep.toTaskId) ?? 1) - 1;
      inDegree.set(dep.toTaskId, nextDeg);
      if (nextDeg === 0) queue.push(dep.toTaskId);
    }
  }

  // 循環が万が一含まれていた場合でも残りを追加して安全終了
  if (topoOrder.length < leafIds.length) {
    const inTopo = new Set(topoOrder);
    for (const id of leafIds) {
      if (!inTopo.has(id)) topoOrder.push(id);
    }
  }

  // フォワードパス (ES / EF)
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();
  const constraintViolations = new Map<string, string>();

  for (const id of topoOrder) {
    const t = taskMap.get(id)!;
    const dur = durationMap.get(id) ?? 1;
    const inc = incoming.get(id) ?? [];

    // 先行タスクがないノードは現在スケジュール開始位置を尊重しつつ 0 以上
    let es = inc.length === 0 ? Math.max(0, actualStartUnitMap.get(id) ?? 0) : 0;
    let depRequiredEs = -Infinity;

    for (const dep of inc) {
      const predES = esMap.get(dep.fromTaskId) ?? 0;
      const predEF = efMap.get(dep.fromTaskId) ?? 0;
      let candidate = 0;
      switch (dep.type) {
        case 'FS':
          candidate = predEF + dep.lagDays;
          break;
        case 'SS':
          candidate = predES + dep.lagDays;
          break;
        case 'FF':
          candidate = predEF + dep.lagDays - dur;
          break;
        case 'SF':
          candidate = predES + dep.lagDays - dur;
          break;
      }
      if (candidate > depRequiredEs) depRequiredEs = candidate;
      if (candidate > es) es = candidate;
    }

    // タスク制約 (SNET / MSO) の適用
    const cType = t.constraintType ?? 'ASAP';
    if (t.constraintDate) {
      const cUnit = dateIdxToStartUnit(toDayIndex(t.constraintDate));
      if (cType === 'SNET') {
        if (cUnit > es) es = cUnit;
      } else if (cType === 'MSO') {
        if (depRequiredEs > cUnit) {
          constraintViolations.set(
            id,
            `依存関係と固定開始制約 MSO (${t.constraintDate}) が矛盾しています`
          );
        }
        es = cUnit;
      }
    }

    esMap.set(id, es);
    efMap.set(id, es + dur);
  }

  let projectDurationDays = 0;
  for (const ef of efMap.values()) {
    if (ef > projectDurationDays) projectDurationDays = ef;
  }

  // バックワードパス (LS / LF)
  const lsMap = new Map<string, number>();
  const lfMap = new Map<string, number>();

  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const id = topoOrder[i];
    const t = taskMap.get(id)!;
    const dur = durationMap.get(id) ?? 1;
    const out = outgoing.get(id) ?? [];

    let lf = projectDurationDays;

    for (const dep of out) {
      const succLS = lsMap.get(dep.toTaskId) ?? projectDurationDays;
      const succLF = lfMap.get(dep.toTaskId) ?? projectDurationDays;
      let candidateLF = projectDurationDays;
      switch (dep.type) {
        case 'FS':
          candidateLF = succLS - dep.lagDays;
          break;
        case 'SS':
          candidateLF = succLS - dep.lagDays + dur;
          break;
        case 'FF':
          candidateLF = succLF - dep.lagDays;
          break;
        case 'SF':
          candidateLF = succLF - dep.lagDays + dur;
          break;
      }
      if (candidateLF < lf) lf = candidateLF;
    }

    // タスク制約 (FNLT / MSO) のバックワードパス適用
    const cType = t.constraintType ?? 'ASAP';
    if (t.constraintDate) {
      if (cType === 'FNLT') {
        const fnltEndUnit = dateIdxToEndUnit(toDayIndex(t.constraintDate));
        if (fnltEndUnit < lf) lf = fnltEndUnit;
        const ef = efMap.get(id) ?? 0;
        if (ef > fnltEndUnit) {
          constraintViolations.set(
            id,
            `期限制約 FNLT (${t.constraintDate}) を超過しています`
          );
        }
      } else if (cType === 'MSO') {
        const msoUnit = dateIdxToStartUnit(toDayIndex(t.constraintDate));
        const msoEnd = msoUnit + dur;
        if (msoEnd < lf) lf = msoEnd;
      }
    }

    lfMap.set(id, lf);
    lsMap.set(id, lf - dur);
  }

  // Total Float (TF)・Free Float (FF)・制約違反・クリティカル判定
  for (const id of leafIds) {
    const t = taskMap.get(id)!;
    const r = rollups.get(id)!;
    const es = esMap.get(id) ?? 0;
    const ef = efMap.get(id) ?? 0;
    const ls = lsMap.get(id) ?? 0;
    const lf = lfMap.get(id) ?? 0;

    const totalFloatDays = ls - es;
    const out = outgoing.get(id) ?? [];

    let freeFloatDays: number;
    if (out.length === 0) {
      freeFloatDays = Math.min(totalFloatDays, projectDurationDays - ef);
    } else {
      let minSuccGap = Infinity;
      for (const dep of out) {
        const succES = esMap.get(dep.toTaskId) ?? projectDurationDays;
        const succEF = efMap.get(dep.toTaskId) ?? projectDurationDays;
        let gap = projectDurationDays;
        switch (dep.type) {
          case 'FS':
            gap = succES - dep.lagDays - ef;
            break;
          case 'SS':
            gap = succES - dep.lagDays - es;
            break;
          case 'FF':
            gap = succEF - dep.lagDays - ef;
            break;
          case 'SF':
            gap = succEF - dep.lagDays - es;
            break;
        }
        if (gap < minSuccGap) minSuccGap = gap;
      }
      freeFloatDays = Number.isFinite(minSuccGap)
        ? Math.min(totalFloatDays, minSuccGap)
        : totalFloatDays;
    }

    // 実スケジュール日程に対する制約チェック
    let constraintMessage = constraintViolations.get(id);
    const cType = t.constraintType ?? 'ASAP';
    if (!constraintMessage && t.constraintDate) {
      const cIdx = toDayIndex(t.constraintDate);
      if (cType === 'SNET' && toDayIndex(r.startDate) < cIdx) {
        constraintMessage = `開始制約 SNET (${t.constraintDate}) より前に設定されています`;
      } else if (cType === 'FNLT' && toDayIndex(r.endDate) > cIdx) {
        constraintMessage = `期限制約 FNLT (${t.constraintDate}) を超過しています`;
      } else if (cType === 'MSO' && r.startDate !== t.constraintDate) {
        constraintMessage = `固定開始制約 MSO (${t.constraintDate}) と開始日が一致しません`;
      }
    }

    const isCritical = totalFloatDays <= 0;

    taskInfo.set(id, {
      es,
      ef,
      ls,
      lf,
      slackDays: totalFloatDays,
      totalFloatDays,
      freeFloatDays,
      isCritical,
      constraintViolated: Boolean(constraintMessage),
      constraintMessage,
    });
    if (isCritical) {
      criticalTaskIds.add(id);
    }
  }

  // クリティカル依存エッジの抽出
  for (const dep of validDeps) {
    if (!criticalTaskIds.has(dep.fromTaskId) || !criticalTaskIds.has(dep.toTaskId)) continue;
    const predES = esMap.get(dep.fromTaskId) ?? 0;
    const predEF = efMap.get(dep.fromTaskId) ?? 0;
    const succES = esMap.get(dep.toTaskId) ?? 0;
    const succDur = durationMap.get(dep.toTaskId) ?? 1;

    let expectedSuccES = 0;
    switch (dep.type) {
      case 'FS':
        expectedSuccES = predEF + dep.lagDays;
        break;
      case 'SS':
        expectedSuccES = predES + dep.lagDays;
        break;
      case 'FF':
        expectedSuccES = predEF + dep.lagDays - succDur;
        break;
      case 'SF':
        expectedSuccES = predES + dep.lagDays - succDur;
        break;
    }
    if (Math.abs(expectedSuccES - succES) <= 0) {
      criticalDependencyIds.add(dep.id);
    }
  }

  return {
    taskInfo,
    criticalTaskIds,
    criticalDependencyIds,
    projectDurationDays,
  };
}
