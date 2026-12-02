# AGENTS.md

このリポジトリ（Guntt）で作業する AI エージェントおよび開発者向けの運用ルールです。

## バージョニング・Git タグ方針

- **メジャーバージョンは `0`（`v0.y.z`）で運用する**
  - ユーザーから明示的な指示があるまで、メジャーバージョンを `1`（`v1.0.0` 以上）へ上げてはならない。
  - 機能追加はマイナーバージョン（`v0.1.0` → `v0.2.0`）、不具合修正や軽微な改善はパッチバージョン（`v0.1.0` → `v0.1.1`）を上げる。
  - タグ作成時は `package.json` の `version` とも整合を取る（例: タグ `v0.1.0` ⇔ `"version": "0.1.0"`）。

## 開発・検証コマンド（Windows PowerShell 環境）

- PowerShell のスクリプト実行ポリシーにより `npm` / `npx` がブロックされる場合は `npm.cmd` / `npx.cmd` を使用する。
  - 開発サーバー起動: `npm.cmd run dev`（`vite.config.ts` で `host: '0.0.0.0'` / `allowedHosts: true` 設定済）
  - 単体テスト: `npm.cmd test`
  - 型チェック＋本番ビルド: `npm.cmd run build`

## ドキュメント運用

- 仕様や構成を変更した場合は、[README.md](./README.md) と [docs/architecture.md](./docs/architecture.md) を最新の実装に合わせて更新する。
