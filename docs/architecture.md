# Guntt アーキテクチャ設計書

本ドキュメントは、Guntt のシステムアーキテクチャ、レイヤー責務、UI 基盤、描画パフォーマンス最適化、およびテスト構成を定義します。

> **関連設計ドキュメント**
> - 全体目次・設計方針: [docs/README.md](./README.md)
> - 機能要件・優先度（Must / Should / Out of Scope）: [docs/requirements.md](./requirements.md)
> - データモデル詳細（拡張余地含む）: [docs/data-model.md](./data-model.md)
> - コア機能詳細設計（Must Have）: [docs/core-features.md](./core-features.md)
> - 拡張機能設計（Should Have）: [docs/extended-features.md](./extended-features.md)

---

## 1. 全体アーキテクチャ

UI 層、状態管理層、純粋なドメインエンジン層、永続化・入出力層の 4 レイヤーに分離しています。ドメインエンジン層は React やブラウザ API に依存しない純粋関数で構成し、Vitest による高速な単体テストと将来のマルチビュー（ガント / カンバン / 集計 / カレンダー）での共通利用を実現します。

```mermaid
flowchart TD
    UI["UI 層 (React 19 + Yamada UI v2)"]
    Gantt["GanttView (WbsTable + GanttTimeline + イナズマ線SVG)"]
    FutureViews["マルチビュー拡張層 [Should] (Kanban / Summary / Calendar / Workload)"]
    Panels["TaskInspectorDrawer / Modals / Toolbar"]

    Store["状態管理層 (Zustand + Immer)"]
    ProjStore["projectStore (データ本体 / Undo-Redo / 自動保存)"]
    UiStore["uiStore (ズーム / 選択 / フィルタ / グルーピング / 色分け)"]

    Domain["ドメインエンジン層 (Pure TypeScript)"]
    DateCal["dateUtils / calendar (日付・祝日・特別休業・個別休暇)"]
    WbsEngine["wbs / filter / grouping (階層・集計・カスタムスキーマ)"]
    Scheduler["scheduler / criticalPath (依存連動・予実・CPM)"]
    ProgressLine["progressLine [Must拡張] / workload [Should拡張]"]

    IO["永続化・入出力層"]
    Dexie["db (IndexedDB / Dexie.js)"]
    TextIO["jsonIO / csvIO / excelIO [Should拡張]"]
    SvgExport["exportRenderer (全域 SVG → PNG / PDF)"]

    UI --> Gantt
    UI --> FutureViews
    UI --> Panels

    Gantt --> Store
    FutureViews --> Store
    Panels --> Store
    Store --> ProjStore
    Store --> UiStore

    ProjStore --> Domain
    UI --> Domain
    Domain --> DateCal
    Domain --> WbsEngine
    Domain --> Scheduler
    Domain --> ProgressLine

    ProjStore --> Dexie
    Panels --> TextIO
    Panels --> SvgExport
```

### アーキテクチャ上の非目標（Out of Scope）
[requirements.md](./requirements.md) の方針に従い、以下をアーキテクチャ設計の対象外として構成をシンプルに保ちます。
- 外部ツール連携・Webhook・自動化ワークフロー基盤
- リアルタイム共同編集（CRDT / WebSocket 同期）や一時 URL 共有
- リッチテキスト・ドキュメントエディタ統合
- AI 計画生成パイプライン
- オフライン同期保証（ServiceWorker / 競合解決）および MS Project（MPP / XML）互換
- サードパーティ向けプラグイン機構・公開スクリプト API

---

## 2. ディレクトリ構成とモジュール責務

### 現行実装構成（`v0.2.2`）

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

### 今後の追加予定モジュール（設計ロードマップ対応）

| モジュールパス | 優先度 | 責務 |
| :--- | :---: | :--- |
| `src/domain/variance.ts` | 高 (M2) | 計画ベースライン vs 実績/予定の差異（Δ日）・オンタイム率・予実サマリー計算 |
| `src/domain/progressLine.ts` | 高 (M4) | 任意基準日に対するイナズマ線折れ点座標・進み/遅れ日数算出 |
| `src/domain/customFields.ts` | 高 (M5) | カスタム項目フィルタ評価・グルーピング行生成・動的色分け解決 |
| `src/domain/workload.ts` | 中 (S1) | 担当者別・日次/週次の稼働キャパシティと割り当て負荷率計算 |
| `src/persistence/excelIO.ts` | 中 (S2) | 動的 `import()` による `.xlsx` 列マッピング取込・書式付き Excel 工程表出力 |
| `src/components/views/*` | 中 (S3) | `KanbanView` / `SummaryView` / `CalendarView` / `WorkloadPane` |

---

## 3. 永続化・状態管理設計

- **データ本体 (`projectStore`)**:
  - Zustand + Immer による不変状態更新。
  - 最大 80 件の履歴スタックによる完全 Undo / Redo（一括シフト・削除・依存変更・設定変更を含む）。
  - 変更から 250ms デバウンスして IndexedDB（`GunttAppDB`）へトランザクション保存。
- **UI 状態 (`uiStore`)**:
  - ズーム倍率、行密度、テーブル幅、表示トグル（基準線・イナズマ線・CP・依存線）、フィルタ・グルーピング・色分け設定を管理し、表示設定を `localStorage` (`guntt_ui_prefs_v1`) へ保存。
  - ライト / ダーク切替は Yamada UI の `<UIProvider>` / `useColorMode()` で一元管理。

---

## 4. UI / パフォーマンス・モバイル設計

1. **Yamada UI v2 + HTML/SVG ハイブリッド描画**
   - コンポーネント基盤は `@yamada-ui/react` v2 とセマンティックトークン（`bg`, `bg.subtle`, `fg`, `fg.muted`, `border` 等）で統一。
   - タスクバー・テーブルセルは HTML/CSS で描画し、依存関係矢印・イナズマ線（M4）・リンク作成プレビュー線は SVG オーバーレイ層で描画します。
2. **縦横仮想化 & スクロール同期**
   - `WbsTable` と `GanttTimeline` は表示行範囲＋上下オーバースキャン 8 行のみ DOM レンダリング。
   - `GanttTimeline` の日/週グリッド背景も横方向の可視範囲のみ描画。
   - 両ペインのヘッダー高（`52px`）、行高（標準 `38px` / コンパクト `30px`）、下部余白を完全一致させ、相互ループ防止フラグ付きで垂直スクロールを双方向同期します。
3. **モバイル / レスポンシブ & 非 HTTPS 互換設計**
   - `useIsMobile`（`max-width: 767px`）によりスマホ幅を検知し、画面下部ナビバーで `split` / `list` / `timeline` の 3 モードを切り替えます。
   - `Toolbar` では「検索・絞り込みフィルタ」ボタンと「表示・スケジュール操作」ボタンを分離して排他的に折りたたみ表示します。
   - タッチ入力（`pointerType === 'touch'`）では横スワイプを優先し、バーの誤ドラッグを防止します。
   - 非 HTTPS（LAN / Tailscale IP）でも全フォーム submit や ID 生成が確実に動作するよう、`src/domain/id.ts` の `generateId()` / `safeDeepClone()`、IME `isComposing` ガード、狭幅フォームの `minW="0"` / `flexShrink={0}`、iOS 自動ズーム防止（16px 入力）、`maxH="90dvh"` モーダルを徹底しています。
   - 開発サーバーは `vite.config.ts` で `host: '0.0.0.0'` / `allowedHosts: true` を設定済です。

---

## 5. インポート / エクスポート設計

| 形式 | モジュール | 仕様 |
| :--- | :--- | :--- |
| **JSON** | `jsonIO.ts` | `schemaVersion: 1` 付きバックアップ。インポート時は全 ID を再採番し新規プロジェクトとして取込。 |
| **CSV** | `csvIO.ts` | Excel 文字化け防止の BOM 付 UTF-8。WBS 番号から親子関係、先行タスク記法（例: `1.1FS+1`）から依存関係を復元。 |
| **Excel (`.xlsx`)** | `excelIO.ts` `[Should]` | 動的ロードにより既存 Excel 工程表の列マッピング取込・書式＋ガント帯付き Excel 出力を提供（[extended-features.md §2](./extended-features.md#2-excel-との高い互換性)）。 |
| **PNG / SVG / PDF** | `exportRenderer.ts` | 全期間・全表示行を専用ベクター SVG としてレンダリングし、見切れなしの高解像度 PNG / SVG / A3 横向き最適化 PDF 印刷として出力。 |

---

## 6. テスト方針

Vitest により純粋なドメインロジックおよび入出力パーサを自動検証します（`npm.cmd test`）。

- **現行テスト（13 テスト）**:
  - [src/domain/domain.test.ts](../src/domain/domain.test.ts): 日付往復・うるう年、日本の祝日・振替休日、営業日計算、WBS 親集計・フィルタ時親維持、循環依存検出、自動スケジュール連動、制約違反検知、クリティカルパス算出、非 HTTPS フォールバック ID 生成・ディープクローン（11 テスト）
  - [src/persistence/io.test.ts](../src/persistence/io.test.ts): JSON 往復復元、CSV による WBS 階層および先行タスク依存関係の往復復元（2 テスト）
- **今後の追加テスト対象**: 特別休業日・振替稼働日・個別休暇の優先順位判定、予実差異算出、イナズマ線折れ点計算、カスタム項目フィルタ/グルーピング評価、負荷率算出。
