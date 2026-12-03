# データモデル詳細設計書

本ドキュメントでは、重要度：高（Must Have）の全機能を支えつつ、重要度：中（Should Have：リソース負荷管理・Excel互換・マルチビュー・高度CPM）への自然な拡張余地を備えたデータモデルを定義します。

---

## 1. エンティティ関連図（ER 図）

```mermaid
erDiagram
    Project ||--o{ Task : contains
    Project ||--o{ Dependency : contains
    Project ||--o{ Member : has
    Project ||--o{ CustomFieldDefinition : defines
    Project ||--o| ProjectCalendar : configures
    Project ||--o{ SavedView : stores

    Task ||--o{ Task : "parent-child (WBS)"
    Task ||--o{ Dependency : "from / to"
    Task }o--o{ Member : assigned
    Member ||--o{ MemberLeave : takes
```

---

## 2. 拡張対応コア型定義

各フィールドには導入区分を明記しています。
- **`[現行]`**: `v0.2.2` で実装済み
- **`[Must]`**: 重要度：高（コア機能）で追加するフィールド
- **`[Should予約]`**: 重要度：中（拡張機能）のために型構造へ予約するオプショナルフィールド

### 2.1 日付・基本型

```ts
export type ISODate = string; // "YYYY-MM-DD" 固定フォーマット（タイムゾーン非依存）
export type TaskType = 'task' | 'summary' | 'milestone';
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';
export type ViewMode = 'gantt' | 'kanban' | 'summary' | 'calendar'; // [Should予約]
```

### 2.2 プロジェクト & 細かなカレンダー（M6）

```ts
export interface CalendarException {
  date: ISODate;                 // 対象日
  kind: 'holiday' | 'workday';   // 特別休業日（年末年始等） or 特別稼働日（土曜出勤等）
  label: string;                 // 例: "年末年始休暇", "振替出勤日"
}

export interface ProjectCalendar {
  workdays: number[];            // [現行] 基本稼働曜日 (0=日..6=土, default [1,2,3,4,5])
  skipJapaneseHolidays: boolean; // [現行] 日本の国民の祝日を非稼働日とする
  exceptions: CalendarException[]; // [Must] 会社・プロジェクト固有の特別休業日/特別稼働日
}

export interface ProjectSettings {
  workdays: number[];            // [現行] 後方互換（ProjectCalendar.workdays と同期）
  skipHolidays: boolean;         // [現行] 後方互換
  autoSchedule: boolean;         // [現行] 依存関係に基づく自動リスケジュール ON/OFF
  respectMemberLeaves: boolean;  // [Must] 自動スケジュール・営業日計算に担当者個別休暇を反映
  defaultTaskColor: string;      // [現行]
  showWeekends: boolean;         // [現行]
  baselineCapturedAt?: number;   // [Must] ベースライン最終取得日時 (epoch ms)
  baselineLabel?: string;        // [Must] ベースライン名称（例: "初回承認計画"）
}

export interface Project {
  id: string;                                  // [現行]
  name: string;                                // [現行]
  description: string;                         // [現行]
  settings: ProjectSettings;                   // [現行]
  calendar?: ProjectCalendar;                  // [Must] 細かなカレンダー設定
  members: Member[];                           // [現行]
  customFieldDefs?: CustomFieldDefinition[];   // [Must] カスタム項目スキーマ定義
  savedViews?: SavedView[];                    // [Must] フィルタ/グルーピング/色分けプリセット
  createdAt: number;                           // [現行]
  updatedAt: number;                           // [現行]
}
```

### 2.3 メンバー・個別休暇・リソースキャパシティ（M6 / S1）

```ts
export interface MemberLeave {
  id: string;
  startDate: ISODate;            // 休暇開始日（1日休暇は start === end）
  endDate: ISODate;              // 休暇終了日（両端含む）
  label?: string;                // 例: "有給休暇", "夏季休暇"
}

export interface Member {
  id: string;                    // [現行]
  name: string;                  // [現行]
  color: string;                 // [現行]
  leaves?: MemberLeave[];        // [Must] メンバー個別の休暇・非稼働日
  dailyCapacityHours?: number;   // [Should予約] 1日あたり標準稼働キャパシティ（既定 8.0h）
  role?: string;                 // [Should予約] 職種・チーム分類（集計・負荷分析用）
}
```

### 2.4 柔軟なカスタムスキーマ（M5）

```ts
export type CustomFieldType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'date'
  | 'checkbox';

export interface CustomFieldOption {
  id: string;
  label: string;                 // 例: "高", "中", "低" / "設計", "実装", "試験"
  color: string;                 // バッジ表示・色分けルール（Color-by）で使用
}

export interface CustomFieldDefinition {
  id: string;                    // generateId('cf')
  name: string;                  // 列ヘッダー・フォームラベル表示名
  type: CustomFieldType;
  options?: CustomFieldOption[]; // select / multi_select のみ
  unit?: string;                 // number 型の単位表記（例: "人日", "pt"）
  visibleInTable: boolean;       // WBS テーブルに列表示するか
  columnWidth?: number;          // テーブル列幅 (px)
  order: number;                 // 表示順
}

export type CustomFieldValue = string | number | boolean | string[] | null;
```

### 2.5 タスク（予実・カスタム値・リソース・高度制約の統合）

```ts
export type ScheduleConstraintType = 'ASAP' | 'SNET' | 'FNLT' | 'MSO'; // [Should予約]

export interface TaskAllocation {
  memberId: string;
  plannedHours?: number;         // 割り当て予定工数 (h)
  allocationPercent?: number;    // 日次稼働割合 (0..100%, 既定 100%)
}

export interface Task {
  id: string;                                      // [現行]
  projectId: string;                               // [現行]
  parentId: string | null;                         // [現行] null はルート階層
  order: number;                                   // [現行] 同階層内ソート順
  type: TaskType;                                  // [現行] 子ありは自動的に summary 扱い
  title: string;                                   // [現行]

  // --- 現行予定（スケジュール） ---
  startDate: ISODate;                              // [現行]
  endDate: ISODate;                                // [現行] inclusive, milestone は start === end
  progress: number;                                // [現行] 0..100

  // --- 予実管理（M2: 計画ベースライン & 実績） ---
  baselineStartDate?: ISODate;                     // [現行] 計画開始日
  baselineEndDate?: ISODate;                       // [現行] 計画終了日
  actualStartDate?: ISODate;                       // [Must] 実績開始日
  actualEndDate?: ISODate;                         // [Must] 実績終了日（完了時）

  // --- 担当・見た目・メモ ---
  assigneeIds: string[];                           // [現行]
  color?: string;                                  // [現行]
  notes: string;                                   // [現行] 簡潔なプレーンテキストメモ（※リッチドキュメント統合は Out of Scope）
  collapsed: boolean;                              // [現行]

  // --- 柔軟スキーマ（M5） ---
  customFields?: Record<string, CustomFieldValue>; // [Must] key = CustomFieldDefinition.id

  // --- 自動スケジュール制御（M1 / S4） ---
  pinned?: boolean;                                // [Must] 自動リスケジュールの押し出し対象外にする固定フラグ
  constraintType?: ScheduleConstraintType;         // [Should予約] 高度スケジュール制約
  constraintDate?: ISODate;                        // [Should予約]

  // --- リソース・工数管理（S1） ---
  estimatedHours?: number;                         // [Should予約] 見積り工数 (h)
  actualHours?: number;                            // [Should予約] 実績工数 (h)
  allocations?: TaskAllocation[];                  // [Should予約] 担当者ごとの詳細配分
}
```

### 2.6 依存関係 & ビュー設定（フィルタ・グルーピング・色分け）

```ts
export interface Dependency {
  id: string;                    // [現行]
  projectId: string;             // [現行]
  fromTaskId: string;            // [現行] 先行タスク
  toTaskId: string;              // [現行] 後続タスク
  type: DependencyType;          // [現行] FS | SS | FF | SF
  lagDays: number;               // [現行] ラグ/リード日数（稼働日ベース）
}

export type FilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'in'
  | 'gte'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export interface CustomFilterRule {
  id: string;
  fieldId: string;               // CustomFieldDefinition.id
  operator: FilterOperator;
  value: CustomFieldValue;
}

export type GroupByOption =
  | { kind: 'wbs' }                              // 標準 WBS 階層
  | { kind: 'assignee' }                         // 担当者別グルーピング
  | { kind: 'status' }                           // 進捗状態別グルーピング
  | { kind: 'customField'; fieldId: string };    // カスタム項目別グルーピング

export type ColorByOption =
  | { kind: 'task' }                             // タスク個別色（既定）
  | { kind: 'assignee' }                         // 主担当者の色
  | { kind: 'variance' }                         // 予実差異（遅延=赤 / 予定通り=青 / 完了=緑）
  | { kind: 'customField'; fieldId: string };    // 選択型カスタム項目の色

export interface SavedView {
  id: string;
  name: string;
  viewMode: ViewMode;                            // 既定 'gantt'（Should でマルチビュー対応）
  groupBy: GroupByOption;
  colorBy: ColorByOption;
  customFilters: CustomFilterRule[];
  showProgressLine: boolean;                     // イナズマ線 ON/OFF
  showBaseline: boolean;
}
```

---

## 3. 派生計算モデル（`ComputedTaskRow`）

UI 描画およびエクスポートで使用する読み取り専用の派生行モデルです。すべて `src/domain/` の純粋関数で毎フレームまたはメモ化して算出します。

| 追加フィールド | 型 | 算出元 |
| :--- | :--- | :--- |
| `startVarianceDays` | `number \| null` | `diffDaysISO(baselineStartDate, actualStartDate ?? startDate)`（正＝開始遅れ、負＝前倒し） |
| `endVarianceDays` | `number \| null` | `diffDaysISO(baselineEndDate, actualEndDate ?? endDate)`（正＝終了遅れ、負＝前倒し） |
| `scheduleHealth` | `'completed' \| 'ahead' \| 'on_track' \| 'delayed' \| 'overdue'` | 基準日・進捗率・ベースライン差異から判定 |
| `progressLineDate` | `ISODate \| null` | イナズマ線がこのタスク行で通過する日付座標（[core-features.md §4](./core-features.md#4-視覚的な進捗把握イナズマ線)） |
| `resolvedColor` | `string` | `ColorByOption` に基づき解決された最終バー表示色 |
| `freeFloatDays` | `number \| null` | `[Should予約]` 後続タスクの最早開始を遅らせない余裕日数 |

---

## 4. 永続化とスキーマ移行方針

- **現行永続化（IndexedDB / Dexie.js `GunttAppDB`）**:
  - `projects`, `tasks`, `dependencies` の 3 テーブル構成を維持します。
  - 追加フィールド（`calendar`, `customFieldDefs`, `leaves`, `actualStartDate`, `customFields`, `allocations` 等）はいずれも既存レコードにオプショナルプロパティとして追加するため、**既存データの破壊的移行なし（後方互換 100%）** で読み込めます。
  - 読み込み時の正規化関数（`normalizeProjectSnapshot`）を用意し、欠損した新フィールドへ安全なデフォルト値を補完します。
- **ID 生成規約**:
  - すべての ID（`proj-`, `t-`, `dep-`, `mem-`, `cf-`, `opt-`, `lv-`, `vw-`）は必ず `src/domain/id.ts` の `generateId()` で生成し、非 HTTPS 環境（Tailscale IP / LAN IP）でも動作を保証します。
- **Out of Scope の扱い**:
  - オフライン同期競合解決（CRDT / Operational Transform 等）や MS Project XML / MPP 固有フィールドはデータモデルへ持ち込みません。
