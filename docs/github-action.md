# GitHub Action で .riv を検証する

`riv_verify` をCIに入れると、到達できない状態や壊れた遷移がある `.riv` で
チェックが落ちます。結果はPRコメントに付き、HTML/JSONレポート・代表
フレーム・バッジは `rive-verify-report` artifact に入ります
（1つのworkflowで2回以上使うときは `artifact-name` 入力で名前を分けます）。

## 使い方

`.github/workflows/verify.yml` を作って、次を置きます。

```yaml
name: Verified Rive

on:
  pull_request:
    paths: ["**/*.riv"]
  push:
    branches: [main]
    paths: ["**/*.riv"]

permissions:
  contents: read
  pull-requests: write

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ODU33104/rive-mcp@v0.17.1
        with:
          files: "**/*.riv"
          # strict: "true"          # warning も失敗にする
          # require-dynamic: "true" # ブラウザが無い環境では失敗にする
          # min-fps: "30"           # 性能予算
          # max-js-ms: "8"
```

`.riv` の変更が無いPRでは、paths フィルタでワークフロー自体が走りません。

## 入力

| 入力 | 既定 | 説明 |
|---|---|---|
| `files` | `**/*.riv` | 検証するファイルのglob（カンマ/改行区切り） |
| `version` | Actionと同じバージョン | npxで実行する rive-mcp-server のバージョン |
| `artifact-name` | `rive-verify-report` | レポートを入れるartifactの名前 |
| `strict` | `false` | warningも失敗にする |
| `require-dynamic` | `false` | 動的探索ができない場合に失敗にする |
| `fail-on-warning` | `false` | warningが1件でもあればチェックを落とす |
| `min-fps` / `max-js-ms` | 空 | 性能予算（空なら無効） |
| `comment` | `true` | PRに結果コメントを投稿・更新する |
| `contract-baselines` | 空 | 契約の基準JSON（`名前.contract.json`）を置いたディレクトリ。破壊的変更があると失敗にする |

出力は `pass`（全ファイル合格なら `true`）と `report-dir` です。

## バッジ

artifact の `badge.svg` / `badge.json`（shields.io endpoint形式）を
公開場所に置けば、READMEに「Verified by rive-mcp」バッジを出せます。

```md
![Verified by rive-mcp](https://img.shields.io/endpoint?url=<badge.jsonのURL>)
```

## Studioでも検証できる

ローカルStudioの右ペイン「検証」タブから、開いている `.riv` に対して
同じ検証を実行できます。到達した状態、検出結果、代表フレームが
その場で表示されます。
