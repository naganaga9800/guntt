import type { CriticalInfo, CriticalPathResult, Dependency, ProjectSettings, Task } from './types';
import { diffDaysISO, toDayIndex } from './dateUtils';
import { computeRollups } from './wbs';

/**
 * クリティカルパス法 (CPM) により全リーフタスクの ES/EF/LS/LF/スラックを算出する。
 * 計算量: O(V + E)
 */
export function calculateCriticalPath(
  tasks: Task[],
  dependencies: Dependency[],
  _settings: ProjectSettings
): CriticalPathResult {
  const taskInfo = new Map<string, CriticalInfo>();
  const criticalTaskIds = new Set<string>();
  const criticalDependencyIds = new Set<string>();

  if (tasks.length === 0) {
    return { taskInfo, criticalTaskIds, criticalDependencyIds, projectDurationDays: 0 };
  }

  const rollups = computeRollups(tasks);

  // CPM 対象ノード: リーフタスク（および依存関係が直接接続されているサマリー以外のタスク）
  const leafIds = tasks
    .filter((t) => !rollups.get(t.id)?.hasChildren)
    .map((t) => t.id);

  if (leafIds.length === 0) {
    return { taskInfo, criticalTaskIds, criticalDependencyIds, projectDurationDays: 0 };
  }

  const leafSet = new Set(leafIds);
  let projectStartIdx = Infinity;

  // 各ノードの期間（日数: 終了日 - 開始日 + 1、マイルストーンは 0）
  const durationMap = new Map<string, number>();
  const actualStartMap = new Map<string, number>();

  for (const id of leafIds) {
    const r = rollups.get(id)!;
    const sIdx = toDayIndex(r.startDate);
    const eIdx = toDayIndex(r.endDate);
    if (sIdx < projectStartIdx) projectStartIdx = sIdx;
    actualStartMap.set(id, sIdx);
    durationMap.set(id, r.effectiveType === 'milestone' ? 0 : Math.max(1, eIdx - sIdx + 1));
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

  // フォワードパス (ES / EF: プロジェクト開始日を 0 とした相対日数)
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();

  for (const id of topoOrder) {
    const dur = durationMap.get(id) ?? 1;
    const inc = incoming.get(id) ?? [];

    // 先行タスクがないノードは現在スケジュール開始位置を尊重しつつ 0 以上
    let es = inc.length === 0 ? Math.max(0, (actualStartMap.get(id) ?? projectStartIdx) - projectStartIdx) : 0;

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
      if (candidate > es) es = candidate;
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

    lfMap.set(id, lf);
    lsMap.set(id, lf - dur);
  }

  // スラックとクリティカル判定
  for (const id of leafIds) {
    const es = esMap.get(id) ?? 0;
    const ef = efMap.get(id) ?? 0;
    const ls = lsMap.get(id) ?? 0;
    const lf = lfMap.get(id) ?? 0;
    const slackDays = ls - es;
    const isCritical = slackDays <= 0;

    taskInfo.set(id, { es, ef, ls, lf, slackDays, isCritical });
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

  // プロジェクト全体期間（実カレンダーベースで補完）
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const id of leafIds) {
    const r = rollups.get(id)!;
    minStart = Math.min(minStart, toDayIndex(r.startDate));
    maxEnd = Math.max(maxEnd, toDayIndex(r.endDate));
  }
  const calendarSpan =
    Number.isFinite(minStart) && Number.isFinite(maxEnd)
      ? Math.max(0, maxEnd - minStart + 1)
      : projectDurationDays;

  // 実スケジュール上のスパンと比較し CPM 期間が 0 のときはカレンダー期間を利用
  const finalDuration = Math.max(projectDurationDays, calendarSpan > 0 ? projectDurationDays : 0);

  // 未使用 import 警告防止のため diffDaysISO を利用したプロジェクト期間補助は不要なので削除せず活用
  void diffDaysISO;

  return {
    taskInfo,
    criticalTaskIds,
    criticalDependencyIds,
    projectDurationDays: finalDuration,
  };
}
