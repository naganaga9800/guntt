# Guntt アーキテクチャ・実装設計書

本ドキュメントは、実装済みのコードベースに基づく技術仕様・アーキテクチャ・アルゴリズム・データ設計をまとめたものです。

---

## 1. 全体アーキテクチャ

UI 層、状態管理層、純粋なドメインエンジン層、永続化・入出力層の 4 レイヤーに分離しています。ドメインエンジン層は React やブラウザ API に依存しない純粋関数で構成されており、Vitest による高速な単体テストが可能です。

```mermaid
flowchart TD
    UI["UI 層 (React 19 + Yamada UI v2)"]
    WBS["WbsTable (インライン編集 / 行D&D / 仮想スクロール)"]
    Timeline["GanttTimeline (HTMLバー + SVG依存線 / Pointer操作)"]
    Inspector["TaskInspectorDrawer / Modals"]

    Store["状態管理層 (Zustand + Immer)"]
    ProjStore["projectStore (データ本体 / Undo-Redo / 自動保存)"]
    UiStore["uiStore (ズーム / 選択 / フィルタ / テーマ)"]

    Domain["ドメインエンジン層 (Pure TypeScript)"]
    DateCal["dateUtils / calendar (日付・祝日・稼働日)"]
    WbsEngine["wbs (ツリー構築 / 集計 / フィルタ)"]
    Scheduler["scheduler (依存連動 / 循環検出 / 違反検知)"]
    CPM["criticalPath (CPM 計算)"]

    IO["永続化・入出力層"]
    Dexie["db (IndexedDB / Dexie.js)"]
    TextIO["jsonIO / csvIO"]
    SvgExport["exportRenderer (全域 SVG → PNG / PDF)"]

    UI --> WBS
    UI --> Timeline
    UI --> Inspector

    WBS --> Store
    Timeline --> Store
    Inspector --> Store
    Store --> ProjStore
    Store --> UiStore

    ProjStore --> Domain
    UI --> Domain
    Domain --> DateCal
    Domain --> WbsEngine
    Domain --> Scheduler
    Domain --> CPM

    ProjStore --> Dexie
    Inspector --> TextIO
    Inspector --> SvgExport
```

---

## 2. ディレクトリ構成とモジュール責務

```text
src/
├── domain/                         # UI非依存のドメインロジック
│   ├── types.ts                    # コア型定義・カラー定数・デフォルト設定
│   ├── id.ts                       # 非HTTPS環境対応の安全なID生成・ディープクローン
│   ├── dateUtils.ts                # YYYY-MM-DD 整数日インデックス演算・稼働日計算
│   ├── calendar.ts                 # 日本の国民の祝日計算（振替休日・国民の休日対応）
│   ├── wbs.ts                      # 階層構築・WBS採番・親集計・フィルタ行生成
│   ├── scheduler.ts                # 循環検出・カスケードスケジュール・制約違反検出
│   ├── criticalPath.ts             # CPM（ES/EF/LS/LF・スラック・クリティカル経路）
│   ├── sampleData.ts               # 初回起動用サンプルプロジェクト生成
│   └── domain.test.ts              # ドメイン単体テスト（11テスト）
├── store/                          # 状態管理
│   ├── projectStore.ts             # プロジェクト/タスク/依存CRUD・Undo/Redo・自動永続化
│   └── uiStore.ts                  # 表示設定・ズーム・フィルタ・選択・トースト・localStorage永続化
├── persistence/                    # 永続化・ファイル入出力
│   ├── db.ts                       # Dexie.js IndexedDB スキーマ & トランザクションI/O
│   ├── jsonIO.ts                   # schemaVersion付 JSON シリアライズ/デシリアライズ
│   ├── csvIO.ts                    # RFC4180準拠 CSV パーサ & BOM付UTF-8出力
│   ├── exportRenderer.ts           # 全域ベクターSVG生成 → SVG / 高解像度PNG / PDF印刷出力
│   └── io.test.ts                  # JSON / CSV 往復テスト（2テスト）
├── hooks/
│   ├── useKeyboardNavigation.ts    # スプレッドシート級キーボードショートカット制御
│   └── useIsMobile.ts              # 768px 未満のモバイルブレークポイント判定
├── components/
│   ├── layout/
│   │   ├── TopBar.tsx              # プロジェクト切替・保存状態・Undo/Redo・基準線・テーマ切替
│   │   ├── Toolbar.tsx             # 追加・一括操作・検索/フィルタと表示/スケジュール操作の分離ボタン・ズーム
│   │   ├── StatusBar.tsx           # 進捗サマリー・期限超過・依存違反・CP期間表示（デスクトップ）
│   │   └── ToastContainer.tsx      # Undoアクション付きトースト通知
│   ├── wbs/
│   │   └── WbsTable.tsx            # 仮想スクロールWBSテーブル・インライン編集・行D&D・モバイル分割コンパクト表示
│   ├── timeline/
│   │   └── GanttTimeline.tsx       # 2段ヘッダー・縦横仮想化・バー操作・SVG依存線・タッチ誤操作防止
│   ├── inspector/
│   │   └── TaskInspectorDrawer.tsx # 右スライドイン詳細パネル（モバイルでは全画面シート表示）
│   └── modals/
│       ├── ProjectSettingsModal.tsx# プロジェクト基本情報・稼働曜日・祝日・メンバー・基準線設定
│       ├── ImportExportModal.tsx   # PNG/SVG/PDF/JSON/CSV 出力 & JSON/CSV 取込
│       ├── NewProjectModal.tsx     # 新規プロジェクト作成（テンプレート選択付）
│       └── ShortcutsModal.tsx      # ショートカット・操作ガイド一覧
├── App.tsx                         # スプリットペイン統合・左右垂直スクロール同期・モバイル下部ナビバー
├── main.tsx                        # エントリポイント（UIProvider ラップ）
└── index.css                       # ビューポート・カスタムスクロールバー・印刷補助スタイル
```

---

## 3. データモデル & 永続化設計

### エンティティ関連図

```mermaid
erDiagram
    Project ||--o{ Task : contains
    Project ||--o{ Dependency : contains
    Project ||--o{ Member : has
    Task ||--o{ Task : "parent-child"
    Task ||--o{ Dependency : "from / to"
    Task }o--o{ Member : assigned
```

### IndexedDB スキーマ（`src/persistence/db.ts`）

データベース名: `GunttAppDB` (Dexie v1)

| テーブル | インデックス定義 | 内容 |
| :--- | :--- | :--- |
| `projects` | `id, updatedAt` | プロジェクトメタ情報、`settings`、`members` |
| `tasks` | `id, projectId, parentId, order` | 全プロジェクトのタスクレコード |
| `dependencies` | `id, projectId, fromTaskId, toTaskId` | タスク間の依存関係（`FS` / `SS` / `FF` / `SF` + `lagDays`） |

### 永続化戦略
- **プロジェクトデータ**: `projectStore` の変更アクションごとに 250ms デバウンスし、Dexie トランザクションでプロジェクト単位に一貫保存します。
- **UI 設定**: ズーム倍率、行密度、テーブル幅、各オーバーレイ表示状態は `localStorage` (`guntt_ui_prefs_v1`) に保存し、カラーモード（ライト/ダーク）は Yamada UI の `UIProvider` / `useColorMode` で管理します。

---

## 4. コアアルゴリズム解説

### 4.1 タイムゾーン安全な日付演算 & 祝日計算
- すべてのタスク日付は **`YYYY-MM-DD` 文字列（`ISODate`）** として保持し、計算時は `Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)` の整数日インデックスへ変換します。これによりローカルタイムゾーンや夏時間による1日ズレを構造的に排除しています。
- `calendar.ts` は現行の国民の祝日法に基づき、固定祝日・ハッピーマンデー・春分/秋分の日（1980〜2099年近似式）・振替休日・国民の休日をオフラインで年単位キャッシュ算出します。

### 4.2 WBS 自動集計 & フィルタ時のコンテキスト維持（`src/domain/wbs.ts`）
- 子タスクを 1 つ以上持つタスクは `effectiveType: 'summary'` として扱い、ボトムアップ走査で以下を自動計算します。
  - `startDate` = 全子孫の最小開始日
  - `endDate` = 全子孫の最大終了日
  - `progress` = 子タスクの暦日数による加重平均（マイルストーン重み = 1）
- 検索や担当者/ステータスフィルタ適用時は、条件に合致したタスクに加えて**そのすべての祖先タスクを `isAncestorOnly: true` として表示**し、文脈を失わないようにしています。

### 4.3 依存関係カスケードスケジューリング（`src/domain/scheduler.ts`）
- **循環検出 (`wouldCreateCycle`)**: 新規依存 `from -> to` 追加時、`to` から DFS で `from` へ到達可能なら循環と判定してブロックします。
- **カスケード更新 (`cascadeSchedule`)**:
  - 変更タスクとその祖先をシードとしてキューに積み、各依存種別（`FS` / `SS` / `FF` / `SF`）および `lagDays`・稼働日設定から後続タスクの必要開始日を算出します。
  - 現在の開始日が制約より早い場合のみ後続タスクを押し出します（リーフは稼働日数を維持して再計算、サマリーが後続の場合は子孫リーフを一括シフト）。
  - 無限ループ防止ガード付きで収束します。
- **制約違反検知 (`findViolatedDependencyIds`)**: `autoSchedule: false` のとき、制約違反している依存関係 ID を抽出し、タイムライン上で警告点線表示します。

### 4.4 クリティカルパス法（`src/domain/criticalPath.ts`）
- リーフタスクと有効エッジで構成される DAG に対し、Kahn のアルゴリズムでトポロジカルソートを実施（計算量 $O(V + E)$）。
- **フォワードパス**で最早開始/終了（`es` / `ef`）、**バックワードパス**で最遅開始/終了（`ls` / `lf`）を算出し、`slackDays = ls - es <= 0` のタスクおよびタイトな依存エッジをクリティカルパスとして特定します。

---

## 5. UI / パフォーマンス設計

1. **HTML/CSS + SVG ハイブリッド描画**
   - タスクバー・テーブルセルは HTML/CSS で描画し、テキスト鮮明度・アクセシビリティ・ホバー演出・インライン入力の操作性を最大化しています。
   - 依存関係矢印（直交ルーティングパス＋矢印マーカー＋ヒット領域）とリンク作成プレビュー線は SVG レイヤーで描画しています。
2. **縦横仮想化 & スクロール同期**
   - `WbsTable` と `GanttTimeline` はどちらも表示行範囲 + 上下オーバースキャン 8 行のみ DOM レンダリングします。
   - `GanttTimeline` の日/週グリッド背景も横方向の可視範囲のみ描画します。
   - 両ペインのヘッダー高（`52px`）、行高（標準 `38px` / コンパクト `30px`）、下部余白を完全一致させ、相互ループ防止フラグ付きで垂直スクロールを双方向同期しています。
3. **Undo / Redo 履歴管理**
   - `projectStore` が変更前スナップショット（`project`, `tasks`, `dependencies`）を最大 80 件の履歴スタックに保持し、一括シフト・削除・依存変更・設定変更まで一貫して元に戻せます。
4. **モバイル / レスポンシブ & タッチ操作設計**
   - `useIsMobile`（`max-width: 767px`）によりスマホ幅を検知し、画面下部のナビバーで `split`（左に幅 42% のコンパクトなタスク名列＋右にタイムライン）/ `list`（WBS 全画面）/ `timeline`（タイムライン全画面）の 3 モードを切り替えます。
   - タスク詳細ドロワーはモバイル時に全画面シートへ自動切替し、`Toolbar` は「検索・絞り込みフィルタ」ボタンと「表示・スケジュール操作（クリティカルパス・依存線・自動連動・マイルストーン追加・行密度）」ボタンを分離して排他的に折りたたみ表示します。
   - タッチ入力（`pointerType === 'touch'`）ではタイムラインバーの誤ドラッグを防止してスワイプスクロールを優先し、タップ選択＋詳細シートから安全に編集できます。`100dvh` と `viewport-fit=cover` によりモバイルブラウザの動的アドレスバーにも対応しています。
   - 非 HTTPS（LAN / Tailscale IP）アクセスでも全フォーム submit やタスク作成が失敗しないよう、`src/domain/id.ts` に `crypto.getRandomValues` フォールバック付き `generateId()` と `safeDeepClone()` を集約しています。また日本語 IME 変換中（`isComposing`）の誤確定防止、狭幅フォームの `minW="0"` / `flexShrink={0}`、iOS 自動ズーム防止（16px 入力）および `maxH="90dvh"` モーダル設計を採用しています。
   - 開発サーバーは `vite.config.ts` で `host: '0.0.0.0'` / `allowedHosts: true` を設定しており、LAN や Tailscale（IP / MagicDNS）経由での実機検証・利用が可能です。

---

## 6. インポート / エクスポート仕様

| 形式 | モジュール | 仕様 |
| :--- | :--- | :--- |
| **JSON** | `jsonIO.ts` | `schemaVersion: 1` 付きの完全バックアップ。インポート時は全 ID を再採番し、新規プロジェクトとして安全に取り込みます。 |
| **CSV** | `csvIO.ts` | Excel 文字化け防止の BOM 付 UTF-8。列: `WBS, タスク名, 種別, 開始日, 終了日, 進捗率(%), 担当者, 先行タスク, メモ`。インポート時は WBS 番号のドット階層（例: `1.2.1`）から親子関係、先行タスク列（例: `1.1FS+1; 1.2SS`）から依存関係を自動復元します。 |
| **PNG / SVG / PDF** | `exportRenderer.ts` | 画面の DOM キャプチャではなく、全期間・全表示行を 1 枚のベクター SVG として専用レンダリングします。これにより画面外にスクロールしている領域も見切れなく高解像度 PNG・ベクター SVG・A3 横向き最適化 PDF 印刷として出力できます。 |

---

## 7. テスト

Vitest により以下の自動テストを備えています（`npm test` で実行）。

- [src/domain/domain.test.ts](../src/domain/domain.test.ts): 日付往復・うるう年、日本の祝日・振替休日、営業日計算、WBS 親集計・フィルタ時親維持、循環依存検出、自動スケジュール連動、制約違反検知、クリティカルパス算出、非 HTTPS フォールバック ID 生成・ディープクローン（11 テスト）
- [src/persistence/io.test.ts](../src/persistence/io.test.ts): JSON 往復復元、CSV による WBS 階層および先行タスク依存関係の往復復元（2 テスト）
