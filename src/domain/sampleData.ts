import type { Dependency, Member, Project, ProjectSnapshot, Task } from './types';
import { DEFAULT_PROJECT_SETTINGS } from './types';
import { addDaysISO, snapForwardToWorkday, todayISODate } from './dateUtils';

export function createSampleProject(): ProjectSnapshot {
  const now = Date.now();
  const projectId = 'proj-sample-web';
  const settings = { ...DEFAULT_PROJECT_SETTINGS };
  const base = snapForwardToWorkday(addDaysISO(todayISODate(), -5), settings);

  const d = (offset: number) => addDaysISO(base, offset);

  const members: Member[] = [
    { id: 'mem-1', name: '佐藤 PM', color: '#4f46e5', leaves: [] },
    {
      id: 'mem-2',
      name: '鈴木 Design',
      color: '#db2777',
      leaves: [
        { id: 'lv-sample-1', startDate: d(11), endDate: d(11), label: '有給休暇' },
      ],
    },
    { id: 'mem-3', name: '高橋 Front', color: '#0891b2', leaves: [] },
    { id: 'mem-4', name: '田中 Back', color: '#059669', leaves: [] },
    { id: 'mem-5', name: '伊藤 QA', color: '#d97706', leaves: [] },
  ];

  const project: Project = {
    id: projectId,
    name: 'Webサービス 次世代リニューアル計画',
    description: 'デザイン刷新・パフォーマンス改善・新機能リリースのマスタースケジュール',
    settings: {
      ...settings,
      baselineCapturedAt: now - 86_400_000 * 3,
      baselineLabel: '初回承認計画',
    },
    calendar: {
      workdays: [...settings.workdays],
      skipJapaneseHolidays: settings.skipHolidays,
      exceptions: [
        { date: d(20), kind: 'holiday', label: '全社特別休業日' },
      ],
    },
    members,
    customFieldDefs: [
      {
        id: 'cf-priority',
        name: '優先度',
        type: 'select',
        visibleInTable: true,
        columnWidth: 72,
        order: 0,
        options: [
          { id: 'opt-high', label: '高', color: '#dc2626' },
          { id: 'opt-mid', label: '中', color: '#d97706' },
          { id: 'opt-low', label: '低', color: '#0891b2' },
        ],
      },
      {
        id: 'cf-category',
        name: '領域',
        type: 'select',
        visibleInTable: false,
        columnWidth: 80,
        order: 1,
        options: [
          { id: 'opt-plan', label: '企画', color: '#4f46e5' },
          { id: 'opt-design', label: 'デザイン', color: '#db2777' },
          { id: 'opt-dev', label: '開発', color: '#059669' },
          { id: 'opt-qa', label: 'QA', color: '#d97706' },
        ],
      },
    ],
    savedViews: [],
    createdAt: now,
    updatedAt: now,
  };

  const tasks: Task[] = [
    // Phase 1: 要件定義・企画
    {
      id: 't-p1',
      projectId,
      parentId: null,
      order: 0,
      type: 'summary',
      title: '1. 要件定義・企画フェーズ',
      startDate: d(0),
      endDate: d(7),
      progress: 85,
      assigneeIds: ['mem-1'],
      color: '#4f46e5',
      notes: 'ステークホルダー合意形成とスコープ確定を行うフェーズです。',
      collapsed: false,
    },
    {
      id: 't-1-1',
      projectId,
      parentId: 't-p1',
      order: 0,
      type: 'task',
      title: 'ユーザーヒアリング・課題整理',
      startDate: d(0),
      endDate: d(3),
      baselineStartDate: d(0),
      baselineEndDate: d(3),
      actualStartDate: d(0),
      actualEndDate: d(3),
      progress: 100,
      assigneeIds: ['mem-1', 'mem-2'],
      color: '#4f46e5',
      notes: '主要顧客5社へのインタビューとペインポイントの構造化。',
      collapsed: false,
      customFields: { 'cf-priority': 'opt-high', 'cf-category': 'opt-plan' },
    },
    {
      id: 't-1-2',
      projectId,
      parentId: 't-p1',
      order: 1,
      type: 'task',
      title: '機能要件・非機能要件定義書作成',
      startDate: d(4),
      endDate: d(7),
      baselineStartDate: d(4),
      baselineEndDate: d(6),
      actualStartDate: d(4),
      progress: 70,
      assigneeIds: ['mem-1', 'mem-4'],
      color: '#4f46e5',
      notes: 'SLA、セキュリティ要件、画面遷移の確定。',
      collapsed: false,
      customFields: { 'cf-priority': 'opt-high', 'cf-category': 'opt-plan' },
    },
    {
      id: 't-m1',
      projectId,
      parentId: 't-p1',
      order: 2,
      type: 'milestone',
      title: '要件定義フィックス（承認MTG）',
      startDate: d(8),
      endDate: d(8),
      progress: 0,
      assigneeIds: ['mem-1'],
      color: '#ea580c',
      notes: '経営陣・プロダクトオーナー承認マイルストーン。',
      collapsed: false,
    },

    // Phase 2: UI/UX デザイン & 設計
    {
      id: 't-p2',
      projectId,
      parentId: null,
      order: 1,
      type: 'summary',
      title: '2. UI/UX デザイン・アーキテクチャ設計',
      startDate: d(9),
      endDate: d(17),
      progress: 35,
      assigneeIds: ['mem-2'],
      color: '#db2777',
      notes: 'デザインシステム構築とAPI/DBスキーマ設計を並行推進。',
      collapsed: false,
    },
    {
      id: 't-2-1',
      projectId,
      parentId: 't-p2',
      order: 0,
      type: 'task',
      title: 'ワイヤーフレーム & 画面プロトタイプ',
      startDate: d(9),
      endDate: d(13),
      progress: 60,
      assigneeIds: ['mem-2'],
      color: '#db2777',
      notes: 'Figma で主要導線のクリック可能なプロトタイプを作成。',
      collapsed: false,
    },
    {
      id: 't-2-2',
      projectId,
      parentId: 't-p2',
      order: 1,
      type: 'task',
      title: 'デザインシステム・コンポーネント定義',
      startDate: d(14),
      endDate: d(17),
      progress: 10,
      assigneeIds: ['mem-2', 'mem-3'],
      color: '#db2777',
      notes: 'カラーパレット、タイポグラフィ、ライト/ダーク対応トークン。',
      collapsed: false,
    },
    {
      id: 't-2-3',
      projectId,
      parentId: 't-p2',
      order: 2,
      type: 'task',
      title: 'API スキーマ & DB 移行設計',
      startDate: d(9),
      endDate: d(14),
      progress: 40,
      assigneeIds: ['mem-4'],
      color: '#059669',
      notes: 'OpenAPI 仕様書作成とゼロダウンタイム移行手順。',
      collapsed: false,
    },

    // Phase 3: 開発実装
    {
      id: 't-p3',
      projectId,
      parentId: null,
      order: 2,
      type: 'summary',
      title: '3. 開発実装フェーズ',
      startDate: d(15),
      endDate: d(28),
      progress: 5,
      assigneeIds: ['mem-3', 'mem-4'],
      color: '#0891b2',
      notes: 'フロントエンド・バックエンド実装および結合。',
      collapsed: false,
    },
    {
      id: 't-3-1',
      projectId,
      parentId: 't-p3',
      order: 0,
      type: 'task',
      title: 'バックエンド API・認証基盤実装',
      startDate: d(15),
      endDate: d(22),
      progress: 15,
      assigneeIds: ['mem-4'],
      color: '#059669',
      notes: 'コアAPIとレート制限・監査ログの実装。',
      collapsed: false,
    },
    {
      id: 't-3-2',
      projectId,
      parentId: 't-p3',
      order: 1,
      type: 'task',
      title: 'フロントエンド画面・状態管理実装',
      startDate: d(18),
      endDate: d(26),
      progress: 0,
      assigneeIds: ['mem-3'],
      color: '#0891b2',
      notes: '主要ワークフロー画面とキーボードショートカット対応。',
      collapsed: false,
    },
    {
      id: 't-3-3',
      projectId,
      parentId: 't-p3',
      order: 2,
      type: 'task',
      title: 'フロント・バック結合 & パフォーマンス計測',
      startDate: d(27),
      endDate: d(29),
      progress: 0,
      assigneeIds: ['mem-3', 'mem-4'],
      color: '#0891b2',
      notes: 'Core Web Vitals 計測およびボトルネック最適化。',
      collapsed: false,
    },

    // Phase 4: QA & リリース
    {
      id: 't-p4',
      projectId,
      parentId: null,
      order: 3,
      type: 'summary',
      title: '4. QA・リリース準備',
      startDate: d(30),
      endDate: d(36),
      progress: 0,
      assigneeIds: ['mem-5'],
      color: '#d97706',
      notes: 'E2E テスト・受入試験・本番切替。',
      collapsed: false,
    },
    {
      id: 't-4-1',
      projectId,
      parentId: 't-p4',
      order: 0,
      type: 'task',
      title: '総合テスト・E2E 自動化テスト実施',
      startDate: d(30),
      endDate: d(33),
      progress: 0,
      assigneeIds: ['mem-5'],
      color: '#d97706',
      notes: '主要ブラウザでのクロスチェックと不具合修正確認。',
      collapsed: false,
    },
    {
      id: 't-4-2',
      projectId,
      parentId: 't-p4',
      order: 1,
      type: 'task',
      title: 'リリースノート作成 & 運用ランブック整備',
      startDate: d(32),
      endDate: d(35),
      progress: 0,
      assigneeIds: ['mem-1', 'mem-5'],
      color: '#7c3aed',
      notes: 'サポート窓口への展開資料とロールバック手順。',
      collapsed: false,
    },
    {
      id: 't-m2',
      projectId,
      parentId: 't-p4',
      order: 2,
      type: 'milestone',
      title: '本番リリース (v2.0 Go-Live)',
      startDate: d(36),
      endDate: d(36),
      progress: 0,
      assigneeIds: ['mem-1', 'mem-3', 'mem-4', 'mem-5'],
      color: '#dc2626',
      notes: '段階ロールアウト完了＆モニタリング開始！',
      collapsed: false,
    },
  ];

  const dependencies: Dependency[] = [
    { id: 'dep-1', projectId, fromTaskId: 't-1-1', toTaskId: 't-1-2', type: 'FS', lagDays: 0 },
    { id: 'dep-2', projectId, fromTaskId: 't-1-2', toTaskId: 't-m1', type: 'FS', lagDays: 0 },
    { id: 'dep-3', projectId, fromTaskId: 't-m1', toTaskId: 't-2-1', type: 'FS', lagDays: 0 },
    { id: 'dep-4', projectId, fromTaskId: 't-m1', toTaskId: 't-2-3', type: 'FS', lagDays: 0 },
    { id: 'dep-5', projectId, fromTaskId: 't-2-1', toTaskId: 't-2-2', type: 'FS', lagDays: 0 },
    { id: 'dep-6', projectId, fromTaskId: 't-2-3', toTaskId: 't-3-1', type: 'FS', lagDays: 0 },
    { id: 'dep-7', projectId, fromTaskId: 't-2-2', toTaskId: 't-3-2', type: 'FS', lagDays: 0 },
    { id: 'dep-8', projectId, fromTaskId: 't-3-1', toTaskId: 't-3-3', type: 'FS', lagDays: 0 },
    { id: 'dep-9', projectId, fromTaskId: 't-3-2', toTaskId: 't-3-3', type: 'FS', lagDays: 0 },
    { id: 'dep-10', projectId, fromTaskId: 't-3-3', toTaskId: 't-4-1', type: 'FS', lagDays: 0 },
    { id: 'dep-11', projectId, fromTaskId: 't-4-1', toTaskId: 't-m2', type: 'FS', lagDays: 0 },
    { id: 'dep-12', projectId, fromTaskId: 't-4-2', toTaskId: 't-m2', type: 'FS', lagDays: 0 },
  ];

  const finalTasks: Task[] = tasks.map((t) => {
    const isDev = t.id.startsWith('t-3') || t.id === 't-2-3';
    const isDesign = t.id.startsWith('t-2') && t.id !== 't-2-3';
    const isQa = t.id.startsWith('t-4') || t.id === 't-m2';
    const defaultCat = isDev
      ? 'opt-dev'
      : isDesign
        ? 'opt-design'
        : isQa
          ? 'opt-qa'
          : 'opt-plan';
    const defaultPrio =
      t.type === 'milestone' || t.id === 't-3-1' || t.id === 't-3-2'
        ? 'opt-high'
        : t.id === 't-4-2'
          ? 'opt-low'
          : 'opt-mid';

    return {
      ...t,
      baselineStartDate: t.baselineStartDate ?? t.startDate,
      baselineEndDate: t.baselineEndDate ?? t.endDate,
      customFields: t.customFields ?? {
        'cf-priority': defaultPrio,
        'cf-category': defaultCat,
      },
    };
  });

  return { project, tasks: finalTasks, dependencies };
}
