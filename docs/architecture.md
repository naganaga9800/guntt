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

### 現行実装構成（`v0.4.0`）

```text
src/
├── domain/                         # UI非依存のドメインロジック
│   ├── types.ts                    # コア＆拡張型定義・カラー定数・デフォルト設定
│   ├── id.ts                       # 非HTTPS環境対応の安全なID生成・ディープクローン
│   ├── normalize.ts                # 旧データ後方互換正規化（カレンダー・カスタム項目・保存ビュー）
│   ├── dateUtils.ts                # YYYY-MM-DD 整数日インデックス演算・4段階優先順位稼働日計算
│   ├── calendar.ts                 # 日本の国民の祝日計算（振替休日・国民の休日対応）
│   ├── variance.ts                 # 計画ベースライン vs 実績/予定の差異（Δ日）・予実サマリー計算
│   ├── progressLine.ts             # 任意基準日でのイナズマ線折れ点座標・進み/遅れ日数算出
│   ├── customFields.ts             # カスタム項目複合フィルタ評価・グルーピング行生成・色分け凡例
│   ├── tsvIO.ts                    # スプレッドシート互換 TSV コピー＆一括貼り付けパーサ
│   ├── workload.ts                 # 担当者別・日次の稼働キャパシティ・割当工数・負荷率・休暇衝突計算 (S1)
│   ├── wbs.ts                      # 階層構築・WBS採番・親集計・フィルタ行生成・動的色解決
│   ├── scheduler.ts                # 循環検出・カスケードスケジュール（ピン保護/個別休暇/制約連動）・違反検出
│   ├── criticalPath.ts             # 厳密営業日CPM（ES/EF/LS/LF・TF/FF分離・ASAP/SNET/FNLT/MSO制約）(S4)
│   ├── sampleData.ts               # 初回起動用サンプルプロジェクト生成（予実・休暇・カスタム項目付）
│   └── domain.test.ts              # ドメイン単体テスト（21テスト）
├── store/                          # 状態管理
│   ├── projectStore.ts             # プロジェクト/タスク/依存/カレンダー/カスタム項目/保存ビューCRUD・Undo/Redo・自動永続化
│   └── uiStore.ts                  # マルチビュー・ズーム・フィルタ・グルーピング・色分け・負荷表示・列表示/幅・localStorage永続化
├── persistence/                    # 永続化・ファイル入出力
│   ├── db.ts                       # Dexie.js IndexedDB スキーマ & トランザクションI/O
│   ├── jsonIO.ts                   # schemaVersion付 JSON シリアライズ/デシリアライズ
│   ├── csvIO.ts                    # RFC4180準拠 CSV パーサ & BOM付UTF-8出力（CF:カスタム項目対応）
│   ├── excelIO.ts                  # 遅延ロード ExcelJS による書式/ガント帯付 .xlsx 出力 & 3ステップ列マッピング取込 (S2)
│   ├── exportRenderer.ts           # 全域ベクターSVG生成（イナズマ線対応）→ SVG / 高解像度PNG / PDF印刷出力
│   └── io.test.ts                  # JSON / CSV / Excel (.xlsx) 往復テスト（3テスト）
├── hooks/
│   ├── useKeyboardNavigation.ts    # スプレッドシート級キーボード操作・TSVコピー＆ペースト制御
│   └── useIsMobile.ts              # 768px 未満のモバイルブレークポイント判定
├── components/
│   ├── layout/
│   │   ├── TopBar.tsx              # プロジェクト切替・4ビュー即時切替(S3)・保存状態・Undo/Redo・基準線・テーマ切替
│   │   ├── Toolbar.tsx             # 追加・一括操作・検索/複合フィルタ/保存ビューと表示/負荷/グルーピング/色分け/イナズマ線の分離UI
│   │   ├── StatusBar.tsx           # 進捗サマリー・計画遵守率/遅延統計・依存違反・CP期間表示（デスクトップ）
│   │   └── ToastContainer.tsx      # Undoアクション付きトースト通知
│   ├── wbs/
│   │   └── WbsTable.tsx            # 仮想スクロールWBSテーブル・グループ行・カスタム動的列・TF/FF/工数列・列表示/幅調整・Enter連続編集
│   ├── timeline/
│   │   └── GanttTimeline.tsx       # 2段ヘッダー・縦横仮想化・特別休業/休暇ハッチング・超過帯・フロート延長点線・イナズマ線・SVG依存線・凡例
│   ├── views/
│   │   ├── WorkloadPane.tsx        # タイムライン横同期の折りたたみ式リソース負荷ヒートマップペイン (S1)
│   │   ├── KanbanView.tsx          # 進捗状態・カスタム選択項目軸の D&D カンバンボード (S3)
│   │   ├── SummaryView.tsx         # KPI・担当者負荷・カスタム分布・遅延/CP 一覧ダッシュボード (S3)
│   │   └── CalendarView.tsx        # 月間/週間タスク・祝日・個別休暇カレンダービュー (S3)
│   ├── inspector/
│   │   └── TaskInspectorDrawer.tsx # 右スライドイン詳細パネル（制約/TF・FF・予実・工数配分・ピン留め・カスタム項目・依存管理）
│   └── modals/
│       ├── ProjectSettingsModal.tsx# 4タブ設定（基本・予実 / カレンダー例外 / メンバー・キャパ・個別休暇 / カスタム項目スキーマ）
│       ├── ImportExportModal.tsx   # Excel(.xlsx)書式出力＆3ステップ取込ウィザード・PNG/SVG/PDF/JSON/CSV入出力
│       ├── NewProjectModal.tsx     # 新規プロジェクト作成（テンプレート選択付）
│       └── ShortcutsModal.tsx      # ショートカット・操作ガイド一覧
├── App.tsx                         # マルチビュー統合・ガントスプリット＆負荷横同期・モバイル下部ナビバー
├── main.tsx                        # エントリポイント（UIProvider ラップ）
└── index.css                       # ビューポート・カスタムスクロールバー・印刷補助スタイル
```

---

## 3. 永続化・状態管理設計

- **データ本体 (`projectStore`)**:
  - Zustand + Immer による不変状態更新。
  - 最大 80 件の履歴スタックによる完全 Undo / Redo（一括シフト・削除・依存変更・設定変更・TSV一括貼付・カンバン移動を含む）。
  - 変更から 250ms デバウンスして IndexedDB（`GunttAppDB`）へトランザクション保存。
- **UI 状態 (`uiStore`)**:
  - ビューモード（`gantt` / `kanban` / `summary` / `calendar`）、ズーム倍率、行密度、テーブル幅、表示トグル（基準線・イナズマ線・リソース負荷・CP・依存線）、フィルタ・グルーピング・色分け、表示列・列幅カスタマイズを管理し、表示設定を `localStorage` (`guntt_ui_prefs_v2`) へ保存。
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
| **Excel (`.xlsx`)** | `excelIO.ts` | 動的 `import('exceljs')` により初期バンドルへ影響させず、3 ステップ列マッピング取込（大/中/小項目・WBS・インデント階層復元＋カスタム項目化）と書式・ガント帯・枠固定・A3 印刷設定付 `.xlsx` 出力を提供。 |
| **PNG / SVG / PDF** | `exportRenderer.ts` | 全期間・全表示行を専用ベクター SVG としてレンダリングし、見切れなしの高解像度 PNG / SVG / A3 横向き最適化 PDF 印刷として出力。 |

---

## 6. テスト方針

Vitest により純粋なドメインロジックおよび入出力パーサを自動検証します（`npm.cmd test`）。

- **現行テスト（24 テスト）**:
  - [src/domain/domain.test.ts](../src/domain/domain.test.ts): 日付往復・うるう年、日本の祝日・振替休日、営業日計算、WBS 親集計・フィルタ時親維持、循環依存検出、自動スケジュール連動、制約違反検知、クリティカルパス算出、非 HTTPS フォールバック ID 生成・ディープクローン、特別休業日/振替稼働日/メンバー個別休暇の 4 段階優先順位、ピン留め保護、予実差異・サマリー、イナズマ線進み/遅れ算出、カスタム項目複合 AND フィルタ・グルーピング・色分け凡例、TSV コピー＆ペースト、厳密営業日 CPM・Total/Free Float 分離・制約違反検知、リソース負荷率＆休暇衝突算出（21 テスト）
  - [src/persistence/io.test.ts](../src/persistence/io.test.ts): JSON 往復復元、CSV による WBS 階層・先行タスク依存関係の往復復元、書式付き Excel（`.xlsx`）ガント工程表の出力・3 ステップ解析・列マッピング・カスタム項目往復復元（3 テスト）
