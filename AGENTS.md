# AGENTS.md

このリポジトリ（Guntt）で作業する AI エージェントおよび開発者向けの運用ルール・実装規約です。

---

## 1. ドキュメント常時更新ルール（必須）

- **今後もコード・仕様・UI・構成に変更が発生した場合は、都度 `AGENTS.md`・[README.md](./README.md)・[docs/](./docs/README.md) 配下の関連設計ドキュメントを最新の実装に合わせて更新すること。**
  - コミット前に必ずドキュメントとの乖離（要件達成状況、コンポーネント構成、データモデル、操作仕様、テスト件数、依存ライブラリ、制約事項など）がないか点検する。
  - 新しい設計上の制約や再発防止ルールが生まれた場合は、本ファイル（`AGENTS.md`）へ追記する。

---

## 2. 機能優先度・スコープ規律

機能設計・実装は [docs/requirements.md](./docs/requirements.md) の優先度区分に従う。

- **重要度：高（Must Have）**: 依存関係と自動スケジュール、予実管理、スプレッドシートライクな操作、イナズマ線、柔軟なカスタムスキーマ/フィルタ/グルーピング/色分け、細かなカレンダー（休日・祝日・個別休暇）を最優先とする。
- **重要度：中（Should Have）**: リソース・負荷管理、Excel（`.xlsx`）互換、マルチビュー即時切替、高度なスケジューリングエンジンはコア機能の後に実装する。データ構造設計時は [docs/data-model.md](./docs/data-model.md) に定義した拡張余地を壊さないこと。
- **重要度：低・実装不要（Out of Scope）**: 外部ツール連携/自動化、一時編集URL共有、リッチテキストドキュメント統合、AI計画生成、オフライン動作保証/MPP・XML互換、プラグイン/API拡張は実装対象外とし、過剰設計を行わない。

---

## 3. バージョニング・Git タグ方針

- **メジャーバージョンは `0`（`v0.y.z`）で運用する**
  - ユーザーから明示的な指示があるまで、メジャーバージョンを `1`（`v1.0.0` 以上）へ上げてはならない。
  - 機能追加・大きな UI/アーキテクチャ変更はマイナーバージョン（例: `v0.1.1` → `v0.2.0`）、不具合修正や軽微な改善・ドキュメント整備はパッチバージョン（例: `v0.2.0` → `v0.2.1`）を上げる。
  - タグ作成時は [package.json](./package.json) の `version` と必ず整合を取る（例: タグ `v0.2.2` ⇔ `"version": "0.2.2"`）。

---

## 4. 技術スタック・実装規約

### UI フレームワーク（Yamada UI v2）
- UI は **[Yamada UI](https://github.com/yamada-ui/yamada-ui) (`@yamada-ui/react` v2)** + `lucide-react` で統一する（Tailwind CSS は使用しない）。
- ルートは [src/main.tsx](./src/main.tsx) の `<UIProvider config={appConfig}>` でラップし、ライト/ダーク切替は Yamada UI の `useColorMode` およびセマンティックトークン（`bg`, `bg.subtle`, `fg`, `fg.muted`, `border` 等）を使用する。
  - **注意（ブレークポイント方向）**: Yamada UI v2 の既定 `breakpoint.direction` は `'down'`（デスクトップファースト）のため、[src/main.tsx](./src/main.tsx) で必ず `extendConfig({ breakpoint: { direction: 'up' } })` を指定し、アプリ全体のモバイルファースト記法（`base`/`sm`/`md`/`lg`/`xl`）および `useIsMobile`（`767px` 境界 = `md: 48em`）と一致させること。
- Yamada UI v2 の compound API（`Modal.Root`, `Drawer.Root`, `Menu.Root`, `Popover.Root`, `Tabs.Root`, `SegmentedControl.Root`, `NativeSelect.Root`, `Slider.Root` 等）とプロパティ名（例: `truncated`, `open`, `disabled`）に準拠する。
  - **注意（Menu.Label）**: `Menu.Label` は内部で `useMenuGroupContext()`（strict）を参照するため、`Menu.Group` の内側以外で使うと実行時エラーで画面全体がクラッシュする。`Menu.Content` 直下の見出しには必ず `Menu.Header` を使用すること。
  - **注意（NativeSelect.Root の幅指定）**: `NativeSelect.Root` のトップレベル `w`/`flex`/`flexShrink` は内側 `<select>` にしか渡らず、外側ラッパー `InputGroupRoot` が `width: 100%` のまま残って折り返し・矢印ズレを起こす。幅・flex 配置は必ず **`rootProps={{ w: ..., flex: ..., minW: ..., flexShrink: ... }}`** で指定すること。
  - **注意（Drawer.Root の size prop）**: `Drawer.Root` のレシピ `size` prop はレスポンシブオブジェクト（`size={{ base: 'full', md: 'md' }}`）を展開しないため、`useIsMobile()` を用いてプリミティブ値（`size={isMobile ? 'full' : 'md'}`）を渡すこと。

### 非 HTTPS（HTTP / Tailscale IP / LAN IP）互換性
- スマホ等から `http://<IP>:5173` のような非セキュアコンテキストでアクセスしてもエラーにならないよう、**`crypto.randomUUID()` や `structuredClone()` を直接呼び出してはならない**。
- ID 生成およびディープクローンは必ず [src/domain/id.ts](./src/domain/id.ts) の `generateId()` / `safeDeepClone()` を使用する。

### モバイル UI・フォーム操作規約
- ツールバー（[Toolbar.tsx](./src/components/layout/Toolbar.tsx)）では、**検索・絞り込みフィルタ・保存済みビュー**（フィルターボタン）と、**表示・スケジュール操作**（グルーピング・バー色分け・イナズマ線・リソース負荷・クリティカルパス・依存線・自動連動・マイルストーン追加・行密度の別ボタン）を明確に分離して配置する。マルチビュー切替（ガント/カンバン/集計/カレンダー）は [TopBar.tsx](./src/components/layout/TopBar.tsx) に配置する。
- スマホでの submit 失敗やレイアウト崩れを防ぐため、フォーム・モーダルには以下を徹底する：
  - 横並びフォームの入力要素に `minW="0"`、送信ボタンに `flexShrink={0}` を指定する。
  - テキスト入力に `enterKeyHint="done"` および `fontSize={{ base: 'md', sm: 'xs' }}`（iOS 自動ズーム防止）を設定する。
  - インライン入力の `Enter` 確定では `e.nativeEvent.isComposing` で日本語 IME 変換中を除外する。
  - モーダルは `maxH="90dvh"` ＋内部スクロール＋ `autoFocus={false}` として仮想キーボード表示時も submit ボタンが押せるようにする。
- タイムライン上のタッチ入力（`pointerType === 'touch'`）では横スワイプを優先し、バーの誤ドラッグを防止する。

---

## 5. 開発・検証コマンド（Windows PowerShell 環境）

- PowerShell のスクリプト実行ポリシーにより `npm` / `npx` がブロックされる場合は `npm.cmd` / `npx.cmd` を使用する。
  - 開発サーバー起動: `npm.cmd run dev`（[vite.config.ts](./vite.config.ts) で `host: '0.0.0.0'` / `allowedHosts: true` 設定済、LAN / Tailscale 経由アクセス対応）
  - 単体テスト: `npm.cmd test`（Vitest）
  - 型チェック＋本番ビルド: `npm.cmd run build`

---

## 6. 主な変更履歴（タグ）

| タグ | 主な内容 |
| :--- | :--- |
| `v0.1.0` | 初回フル実装（WBS・依存連動・CPM・祝日・IndexedDB・JSON/CSV/PNG/PDF・モバイル対応・運用ルール整備） |
| `v0.1.1` | スマホ submit 修正（非 HTTPS 対応 `generateId`、IME ガード、モーダル・狭幅フォーム改善） |
| `v0.2.0` | UI を Tailwind CSS から Yamada UI v2（`@yamada-ui/react`）へ全面移行 |
| `v0.2.1` | モバイルツールバーでフィルターと表示・スケジュール操作ボタンを分離 |
| `v0.2.2` | `AGENTS.md`・`README.md`・`docs/architecture.md` へ最新変更とドキュメント常時更新ルールを反映 |
| `v0.3.0` | 重要度：高（Must Have）コア機能全実装（細かなカレンダー＆個別休暇、予実管理＆差異Δ、イナズマ線、カスタム項目/複合フィルタ/グルーピング/色分け/保存ビュー、列カスタマイズ・幅リサイズ・Enter連続入力・TSVコピー＆ペースト） |
| `v0.4.0` | 重要度：中（Should Have / Phase E）拡張機能全実装（厳密営業日CPM・TF/FF分離・タスク制約、リソース負荷計算＆タイムライン同期ヒートマップ、マルチビュー即時切替：ガント/カンバン/集計/カレンダー、遅延ロードExcelJSによる書式付 `.xlsx` 出力＆3ステップ列マッピング取込ウィザード） |
| `v0.4.1` | 左上プロジェクト切替メニュー開閉時のクラッシュ修正（`Menu.Label` → `Menu.Header` 変更・`AGENTS.md` へ再発防止規約を追記） |
| `v0.4.2` | ブラウザ E2E テストによる UI 不具合一括修正（Yamada UI ブレークポイント `direction: 'up'` 設定、全 `NativeSelect.Root` の `rootProps` 幅/矢印修正、`TaskInspectorDrawer` の `size` レスポンシブ修正、カンバン/カレンダー UI 改善） |
