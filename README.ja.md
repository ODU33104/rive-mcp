# rive-mcp

**AIが作る。rive-mcpが証明する。**

**Verified Rive**：Claudeや任意のMCPクライアントから、Riveエディタなし・サブスクなしで `.riv` アニメーションを作成・編集・検査・描画・プレビューし、公式ランタイムで検証してから出荷するためのMCPサーバー。

|  | 公式Rive MCP | 公式Rive CLI | 画像→マスコット生成系 | **rive-mcp** |
|---|---|---|---|---|
| エディタ常駐 | 必要（デスクトップ） | 不要 | 不要 | **不要** |
| ゼロから `.riv` 生成 | エディタ内 | RMLテキストから | 画像1枚から | **JSONシーンスペックから** |
| 既存 `.riv` の編集 | 開いているファイル | 不可 | 不可 | **可能（ロスレス）** |
| AIが確認できる描画プレビュー | — | スクリーンショット | — | **フレーム・GIF/APNG/動画・critique** |
| lint／repair／ランタイム事前確認 | — | テスト | — | **あり** |
| 人間⇄AIチャット付きStudio | エディタ自体 | — | — | **あり** |
| ライセンス | Riveプラン | Riveプラン | 有料プラン | **FSL-1.1-MIT（Fair Source、各版2年後にMIT）** |

ロードマップ: [docs/ROADMAP.md](./docs/ROADMAP.md)。[GitHub Action](./docs/github-action.md) でCI検証でき、ローカルStudioの「検証」タブからも実行できます。

🌐 [English](./README.md) | **日本語** | [简体中文](./README.zh-CN.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português (Brasil)](./README.pt-BR.md)

**公式サイト: [rive-mcp.pages.dev](https://rive-mcp.pages.dev/ja/)**

[![rive-mcp on Glama](https://glama.ai/mcp/servers/ODU33104/rive-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ODU33104/rive-mcp)

ページの中で動くものは、すべて rive-mcp で作った `.riv` です。鯨を Studio で開いて、インストールせずにその場で編集できます。

<p align="center"><a href="https://rive-mcp.pages.dev/ja/"><img src="docs/media/ocean-hero.gif" width="640" alt="rive-mcp のサイト。rive-mcp で作った鯨がサンゴ礁を泳ぐ"></a></p>

## v0.15で制作を始める

編集可能なベクターテンプレート61種類から選び、色・テーマ・速度・サイズを変更し、ステートマシンの入力を試して検証済みの .riv を保存できます。MCPクライアントなしでもStudioを起動できます。以下はnpm公開版を使う手順です。

```bash
npx -y rive-mcp-server setup   # 環境確認。ブラウザが無い場合のみChromiumを取得
npx -y rive-mcp-server studio
```

非公開Studio URLを開き「テンプレート」を選び、3ステップのガイドに従ってください。外部AI APIは不要で、編集中のファイルは上書きされません。

<p align="center"><img src="docs/media/gallery-demo-ja.gif" width="640" alt="Template gallery: change color and theme, then download a validated .riv"></p>

[実物のプレビュー集とデモ](https://github.com/ODU33104/rive-mcp/actions/workflows/first-experience.yml) · [品質検証と制約](docs/v0.13-first-experience.md)

エディタ不要・無料・ローカルで動く Rive (`.riv`) MCP サーバー。

![Studio スクリーンショット](docs/media/studio-overview-v05-ja.jpg)

<p align="center"><img src="docs/media/showcase-weather.gif" width="380" alt="トークン→プロ素材→プリセット→critiqueパイプラインで生成した天気ウィジェット（アートワーク: Twemoji）"></p>
<p align="center"><i>このアニメーションは <code>riv_create</code> だけで生成（Riveエディタ不使用）</i></p>

Claude（や任意の MCP クライアント）から `.riv` アニメーションファイルの
**解析・データバインディング解析・レンダリング（バッチ書き出し・A/B比較含む）・State Machine 実行・統合コード生成** ができる。

公式 Rive MCP（エディタ常駐が前提）や有料のサードパーティ MCP と違い、
`.riv` ファイルさえあれば動く。レンダリングには公式 Rive ランタイム
（`@rive-app/canvas-advanced` WASM）を headless Chromium 内で駆動するため、
描画は公式ランタイムと同じ WASM で行うが、このサーバーの Canvas2D プレビューには既知の表示差がある（[制約](#制約)）。

## セットアップ

**Claude Code プラグイン（推奨）** — MCPサーバー・デザインガイドラインskill・`rive-designer`エージェントを1インストールで導入:

```
/plugin marketplace add ODU33104/rive-mcp
/plugin install rive-mcp@rive-tools
```

または npm からインストール:

```bash
# Claude Code に登録（ユーザースコープ = 全プロジェクトで利用可）。初回の起動時に npm から取得する
claude mcp add --scope user rive -- npx -y rive-mcp-server
```

グローバルに入れてから登録する場合:

```bash
npm install -g rive-mcp-server
claude mcp add --scope user rive -- rive-mcp
```

またはソースから:

```bash
npm install
npm run build
claude mcp add --scope user rive -- node /absolute/path/to/rive-mcp/dist/index.js
```

登録できたかは `claude mcp list` で確かめる。`rive` が Connected と出れば接続できている。登録後は Claude Code を開き直す。

ブラウザは以下の順で自動検出される（Chrome か Edge が入っていればインストール不要）:

1. 環境変数 `RIVE_MCP_CHROME`（Chrome/Edge 実行ファイルパス）
2. Playwright キャッシュ（`%LOCALAPPDATA%\ms-playwright\chromium-*`）
3. インストール済み Chrome → Edge

動作には Node.js 20 以上が必要。ブラウザ（Chrome・Edge・Chromium のどれか）も必要で、見つからないときは環境変数 `RIVE_MCP_CHROME` に実行ファイルのパスを指定する。

ツールに渡す相対パスは、MCP サーバーを起動したときの作業フォルダを基準に解決される。迷ったら絶対パスを使う。

## 最初の 1 本（インストールから GIF まで）

1. **登録を確かめる**: `claude mcp list` で `rive` が Connected と出るか見る。Claude Code 内では `/mcp` で rive の状態を見られる。
2. **最初の 1 本を作る**: Claude に「ボールが跳ねる riv を作って、riv_studio で開いて」と頼む。`riv_create` が `.riv` を作り、`riv_studio` がブラウザで Studio を開く。
3. **Studio で直す**: キャンバスの物をクリックして選び、インスペクタで数値や色を変える（即時反映）。大きな変更は左下の「エージェント」に書いて送り、Claude に「スタジオの指示を確認して」と伝える。
4. **GIF に書き出す**: Studio のツールバーで GIF を押す。Claude に頼むなら「そのファイルを GIF にして」（`riv_render_gif`）。

詰まりやすい点:

- `No Chromium-based browser found` と出る: Chrome か Edge の実行ファイルのパスを環境変数 `RIVE_MCP_CHROME` に設定して登録し直す（`claude mcp add --scope user -e RIVE_MCP_CHROME=<パス> rive -- npx -y rive-mcp-server`）。
- `rive` が一覧に無い: 登録が `--scope user` で実行されたか、`claude mcp list` で確かめる。
- `File not found`: 相対パスの基準は作業フォルダ。絶対パスで指定する。

## テンプレートの詳細

キャラクター以外の 50 種類のテンプレートの動きは、バネモデルで計算した値を、区間をまたいで速度が連続するキーフレームに焼き込んであります。実際のランタイムで 240 Hz 測定したところ、速度の折れ目はどれにもなく、ループの継ぎ目での値のずれは 0.5% 未満でした。数値で動くテンプレート（進捗リングとバー、バッテリー表示、速度計）は、0〜100 のすべての整数で入力どおりに動きます。測定の対象は位置・回転・スケールだけで、キャラクター系のテンプレートはまだ測っていません。

自分のシーンをテンプレートとして残すには、`riv_quick_create` に `scene` と `register: {"id": "my-hero-card", "label": "Hero card"}` を渡します。id は `my-` で始まり、小文字・数字・ハイフンのみで、40 文字以内にしてください。組み込みの id は使えず、既存の id は `overwrite: true` を指定しない限り拒否されます。登録したテンプレートは `RIVE_MCP_TEMPLATES_DIR`（既定は `~/.rive-mcp/templates`）のフォルダに 1 件 1 つの JSON ファイルとして保存され、以後 `template: "my-hero-card"` で使えます。カスタムテンプレートにテキストや画像は含められず、登録したものは Studio のギャラリーで "custom" カテゴリに表示されます。

複数の組み込みテンプレートを 1 つの .riv にまとめるには、`riv_quick_create` に `compose` を渡し、2〜4 個のテンプレートを指定します。各項目に個別のカスタマイズと任意の `name` を指定でき、それぞれが同じ .riv 内の別のアートボードになります。`compose` と併用して最上位のカスタマイズは指定できません。Studio のギャラリーでは、お気に入りとプリセットを `rive-mcp-gallery-settings.json` に書き出し、再び読み込めます。不正な値と重複したキーは拒否され、既存の有効なプリセットは残したうえで競合として報告されます。Animate モードでキーフレームを選択しているとき、← / → キーで 1 フレーム、Shift+← / → キーで 10 フレーム移動します。

## ツール一覧

| ツール | 機能 |
|---|---|
| `riv_quick_create` | カスタマイズしたテンプレートの生成・検証、プレビューまたは .riv 保存。`batch` と `outDir` を渡すと、複数のテンプレートを 1 回で作って一覧画像を返す |
| `riv_doctor` | Node・ブラウザ・WASM・ポート・実際の描画を診断。 |
| `riv_list` | ディレクトリ配下の `.riv` を再帰検索（サイズ・フォーマット版） |
| `riv_inspect` | アートボード / アニメーション（duration・fps・loop）/ State Machine と入力（型・初期値）の全メタデータ抽出。ViewModel/データバインディングを使うファイルでは、定義・インスタンス（解決済み値付き）・enum・converter・バインド先（対象オブジェクト/プロパティ/flags）を `dataBinding` フィールドとして併せて返す |
| `riv_verify` | 状態機械の検証: 入力の組み合わせを上限付き・seed決定的に探索し、到達状態と代表フレーム、HTML/JSONレポートを保存。到達不能・行き止まり・無条件自己遷移・非有限値・ちらつき・性能予算超過を検出。CLI `rive-mcp verify <file.riv>` はCI用に終了コード0/1を返す |
| `riv_contract` | ViewModelと状態機械inputの定義から型付き契約を生成（TypeScript/Swift/Kotlin/Dartの型、SwiftUI/Kotlin/React Nativeの組み込みコード）。契約JSONを保存して次版と比較し、破壊的変更を検出。CLI `rive-mcp contract <file.riv> [--check baseline.json]` はCI用に終了コード0/1を返す。[docs/contract.md](./docs/contract.md) |
| `riv_lint` | 静的診断: 壊れた参照、巨大な埋め込みアセット、到達不能な state、条件無しの自己遷移（無限ループの恐れ）、未使用input、トラック最終キーフレームで無効化されるeasing、**モーション品質ルール**（全区間linearの機械的な動き・瞬間移動・同時出現のstagger不足・片側だけのscale）を検出 |
| `riv_perf` | ファイルをヘッドレスブラウザで再生し、fps・1 フレームあたりの JavaScript の時間・曲線数・描画回数と、毎フレーム作り直されている図形を報告。数値は手元のマシンでの目安 |
| `riv_preview` | チャットの中で `.riv` を再生。スクラブ、入力、ViewModel の値の変更ができる（MCP Apps 対応クライアント）。それ以外では要約と静止画を返す |
| `riv_render_frame` | 任意時刻の1フレームを PNG レンダリング（インライン画像 + ファイル保存） |
| `riv_render_gif` | アニメーションをプレビュー GIF に変換 |
| `riv_render_apng` | アニメーションPNG（APNG）書き出し — 24bit色+アルファ透過（GitHub上でも再生される） |
| `riv_render_video` | アニメーション/SM 実行を WebM 動画に録画 |
| `riv_render_sprites` | スプライトシート PNG + メタデータ JSON（ゲームエンジン向け） |
| `riv_batch_render` | 複数ジョブ（単一ファイル or glob）を png/gif/apng/webm/sprites に一括レンダリング。ジョブごとにエラーを分離して所要時間つきレポートを返す。CI向け |
| `riv_play_state_machine` | 入力の set / fire → advance → 状態遷移レポート（+任意でフレームキャプチャ）|
| `riv_generate_code` | 実在の artboard / state machine / input 名を埋め込んだ統合コード生成（react / js / vue / svelte / flutter）。`worker: true`（js のみ）で Web Worker 内の描画になり、重い絵でもページが固まらない |
| `riv_create` | **JSONシーン仕様から .riv を生成**（エディタ不要）。シェイプ（rect/ellipse/polygon、**ベジェハンドル付き頂点で有機的な曲線も可**）、単色/グラデ塗り、ストローク、**PNG画像埋め込み**、**グループ階層（リグ）**、**メッシュ変形（頂点アニメーション）**、キーフレームアニメーション（イージング付き、**elastic系のバネ挙動対応**）、物理ベイク、パーティクル、State Machine（入力・状態・条件付き遷移・exit time）、**セマンティック・モーションプリセット**（`{"preset":"pop-in","target":"card"}` の1行がプロ調整済みキーフレーム群にサーバー側で展開。入場/退場/強調/常時ループ28種、`stagger`で時差出現）。**音声埋め込み**にも対応: WAV/MP3/FLAC を AudioAsset として埋め込み、タイムライン上の指定フレームまたは State 進入時に AudioEvent を発火（データは正しく書き込まれるが、GPU版Riveランタイムでのみ再生され、このサーバー自身のプレビューでは無音）。生成後に公式ランタイムで自動検証しプレビュー画像を返す |
| `riv_design_tokens` | **設計前にデザイントークンを生成**: OKLCH色空間で調和させたパレット（WCAGコントラスト比付き）、グラデーションペア、Material Motion準拠のduration/easingロール、余白・角丸・文字スケール。シード色+ムードから決定論的に生成 |
| `riv_import_svg` | **SVG → Riveベジェシェイプ変換**（Figma/Illustrator書き出し・アイコン・イラスト）: cubic頂点・複合パス（穴あき）・グラデーション・ストローク・入れ子transformを完全変換。AIが「プリミティブで描く」代わりに「プロが描いたベクターを構成する」ための素材パイプライン。`riv_create` の `imports` で配置 |
| `riv_asset_search` | **Iconifyの約20万個のプロ製アイコンを検索**し、そのままRiveシェイプとしてインポート（要ネットワーク） |
| `riv_lottie_import` | **Lottie/bodymovin JSON → Riveシーン断片**: LottieFilesの膨大な無料プロ製アニメーションを、形状だけでなく振り付けごと取り込む。キーフレーム化されたトランスフォームを名前近似せず正確な3次ベジェイージングのまま変換、パスモーフィング（頂点単位のキーフレーム）、shape/null/precompレイヤー階層、グラデーション、トリムパスのdraw-onアニメ、レイヤーの出現/消滅範囲に対応。未対応機能（テキストレイヤー・マスク・マット等）は隠さずカウント報告 |
| `riv_from_gif` | **GIFアニメ → 編集できて触れる .riv**: GIFをキーフレーム付きのベクター部品に起こし、待機ループを選び、タップの反応・`lookX`/`lookY`・部品をばらすスイッチ・色を変えられるViewModelを付ける。公式ランタイムで全コマをGIFと見比べ、再現できない絵は崩れたまま返さず理由を伝えて断る。平らな塗りのイラスト調のアニメに向く |
| `riv_decompile` | **.riv → 編集可能なシーン仕様**: プロのファイルを手本として解析・リミックス（ベジェパス・グラデ・Solo・トリムパス・名前付きイージングのアニメを復元）。未対応型は隠さずカウント報告 |
| `riv_critique` | **ワンコールのレビューバンドル**: アニメ全域からサンプリングしたフレーム + 客観メトリクス（ベジェ/プリミティブ比・彩度フラグ・イージング分布・リグ/SM統計）+ lint結果 + 7軸採点チェックリスト。「レンダ→批評→修正」ループ用 |
| `riv_dump` | .riv バイナリの低レベル構造ダンプ（typeKey / プロパティ / 階層）。フォーマット調査・デバッグ用 |
| `riv_slice_image` | キャラクターPNGをポリゴン領域でパーツ切り出し（カットアウトリグ用）。各パーツPNG + 消去済みbase + 配置情報を出力 |
| `riv_edit` | 既存.rivの**無損失編集**: 任意プロパティ変更・名前付きテキスト差し替え・オブジェクト削除（サブツリー+参照自動再マップ）・**キーフレーム追加/置換/削除**。roundtripはvehicles.rivでピクセル完全一致を検証済み。`scope` で対象のアニメーション・時間・領域を指定すると、範囲外が1画素でも変わる編集は書き込まずに止める |
| `riv_optimize` | **見た目を変えずに.rivを軽量化**: 過去の編集で残った未参照interpolator/event/空トラックの除去、全区間linearのトラックに限定した冗長キーフレーム間引き（Douglas-Peucker、easing安全 — cubic/holdの区間には一切触れない）。`dryRun` で書き込み前に削減プランだけ確認可能 |
| `riv_repair` | **lint の指摘を 1 件ずつ安全に修復**: 候補ごとに元と**ピクセル比較**し、見た目が変わるものは理由を付けてスキップ。対象は未使用 input・無効な easing・壊れた参照・未使用 interpolator。`dryRun` は書き込まず計画だけ返す。`out` 指定先へ書き出し、省略時は元ファイルの隣に `<名前>.repaired.riv` を作る（元ファイルは上書きしない） |
| `riv_export_lottie` | **.riv アニメーションを Lottie JSON に書き出し**: 変換できない要素は `lost`、近似した要素は `approximated` として報告。画素比較は未確認と返す |
| `riv_preflight` | **.riv の実行互換性を確認**: 使われている機能を検出し、web / iOS / Android / Flutter / Unity / React Native ごとに `ok` / `warn` / `unsupported` / `unknown` を返す。対応表は出典のある組み合わせだけで、それ以外は `unknown`。同梱の公式 WASM ランタイムで実際に読み込めるかも確かめる |
| `riv_extract_assets` | .riv 埋め込み画像/フォントの抽出 |
| `riv_visual_diff` | 2つの .riv のピクセル差分（一致率 + 相違箇所を赤表示した差分画像）。`scope` を付けると、指定した範囲の外が変わったときに不合格にする |
| `riv_ab_compare` | 2つの .riv を同条件でレンダリングし、ラベル付き横並び/縦並びの GIF/APNG を1本に合成（レビュー用）。riv_visual_diff がピクセル単位の定量差分なのに対し、こちらは別々のファイルを並べて目視比較するためのツール |
| `riv_rig_character` | **キャラPNG1枚→完成リグをワンコール生成**: パーツ切り出し+2ボーン頭メッシュ+目パチ+idle/happyアニメ+SM |
| `riv_diff` | 2つの.rivの構造差分（型数変化・オブジェクト単位のプロパティ差分） |
| `riv_studio` | **ローカルWebスタジオ**（公式エディタ風ダークUI・日英対応）: 階層ツリー（アイコン付き）/ キャンバス選択・ドラッグ・四隅リサイズ / インスペクタ（ラベル横ドラッグで数値変更）/ タイムライン編集（キーフレームのドラッグ移動・ダブルクリック追加・削除）/ **ベジェカーブエディタ**（区間選択→制御点ドラッグ、hold/linear/cubic切替、10種のワンクリックイージングプリセット、riv-onlyモードでも編集可）/ **State Machineグラフビュー**（レイヤー/状態/遷移をノードグラフ表示、遷移条件をクリックで詳細表示、到達不能state・条件無し自己遷移をlint連動で色分け、実行中stateをライブハイライト）/ **オニオンスキン**（前後0-5フレームを距離に応じた濃さで重ね表示、再生中は自動オフ）/ Undo/Redo / 矢印キー移動・Deleteキー削除 / オブジェクト追加ボタン / 再生速度切替 / **ワンクリック書き出し（PNG/APNG/GIF/WebM）** / ライブプレビュー+ホットリロード / SM入力コントロール。scenePath 無しでも .riv を生プロパティ単位で直接編集可能。`share: true` で、推測できないトークン付き URL の**読み取り専用 LAN ビュー**も開ける（再生・シーク・SM入力のみ。編集できる Studio は 127.0.0.1 のまま） |
| `riv_setup` | **ワンコール環境セットアップ**: 同梱の `rive-design-guidelines` スキルを `.claude/skills/`（プロジェクト）または `~/.claude/skills/`（ユーザー共通）へコピー。ツール許可プロンプトがそのまま「確認だけされて任意」の同意UXになる |
| `riv_studio_notes` | **スタジオの「エージェント」チャットの読み書き**: 人間が書いた修正依頼を取得（選択中オブジェクト・アートボード・アニメーション・再生時刻が自動添付）し、作業後は `reply` で結果を同じチャットに書き戻す。「スタジオの指示を確認して」で呼ばれる |
| `riv_ui_detect` | **UIスクリーンショットを読む** — `svgPath` を渡せば Figma/Illustrator の SVG も: パネル・テキスト行・画像を検出し、矩形・角丸・塗り色つきの入れ子ツリーと番号付きオーバーレイPNGを返す。各要素は「どう再構築されるか」（`vector-panel` / `vector-shape` / `vector-text` / `raster`）と「何に見えるか」（`panel` / `text` / `image` / `line`）を別々のフィールドで持つ。幾何のみ — ボタンとカードの区別はしない |
| `riv_ui_prototype` | **スクリーンショット→動く `.riv` をもう1コールで**: 検出済み要素にロールを割り当てると動くプロトタイプが出る — 再構築できる面は編集可能なベクター矩形、できない部分は画像スライス、ロールごとの入場アニメ、カードとボタンには hover / press。テキストは色モデルが成り立つ範囲で本物のアルファマットで切り出し、成り立たない要素はその場でフェードに切り替えて warnings で報告する |

### スクリーンショット / SVG → 動くプロトタイプ

![screenshot to prototype](docs/media/ui-prototype-demo.gif)

`riv_ui_detect` がスクリーンショットを番号付きオーバーレイ入りの要素ツリーに読み取り、各要素にロールを付けて `riv_ui_prototype` に渡すと動く `.riv` が書き出される。パネルは編集可能なベクター矩形、写真は画像スライスとして戻り、テキストは色モデルが成り立つ範囲で本物のアルファマットつきで切り出される — 成り立たない要素は動かさずフェードに落とし、そのことを warnings が伝える。検出器の限界は主張ではなく実測で書いてある: [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md)。

**元のベクターデータが残っているなら、`imagePath` の代わりに `svgPath` を渡す**（Figma の右クリック → Copy as SVG、Illustrator の書き出しなど）。このとき推定は一切行われない: 矩形・塗り・角丸・親子ツリーはファイルから読み出され、アートワークは本物のベジェ頂点のまま、`<text>` は編集可能な Rive テキストになり（デザインのフォントは `fonts` で渡す。グリフの無い文字を含む行は豆腐ではなく画像として焼き、必ず警告する）、埋め込み `<image>` は画像アセットに、Figma のレイヤー名はロール候補として届く。ネットワークには一切出ない — `FIGMA_TOKEN` を設定して opt-in した場合だけ `figmaUrl` 引数が有効になり、Figma の REST API からフレームを直接取得できる（変数が無ければこの引数はエラーになり、リクエストは1つも飛ばない）。Rive のエディタは 2023 年から SVG 貼り付けに対応している — この2コールが足すのは、エディタも人も介在せずに CI やエージェントから回ること、そしてロールと一緒にモーション（入場・環境ループ・hover/press）が付いてくることの2点。

### デザイン品質のガイダンス

`riv_create` はシーン仕様を雑に書くと、いかにも「AIが仮置きした」ような平坦な図形になりがちです。品質を構造的に担保するため、複雑なシーンでは次のフローを推奨します:

1. `riv_design_tokens` → 返ってきたパレット/グラデ/duration/easing**だけ**を使う（生の16進数や恣意的な時間を発明しない）
2. **プロ製アートワークを取り込む（イラスト的な要素をAIがフリーハンドで描かない）**: `riv_asset_search`（Iconify約20万アイコン、要ネットワーク）/ `riv_import_svg`（Figma/Illustrator書き出し。ネットワーク制限下でも npm から `npm pack @twemoji/svg`(CC-BY 4.0)・`@mdi/svg`・`@tabler/icons` 等のプロ製SVG集を取得可）/ `riv_decompile`（プロ製.rivの手打ちベジェ+調整済みアニメトラックをリミックス）。プリミティブ手描きは背景・パネル・パーティクル等の単純形状のみ
3. `riv_create` — キーフレーム手打ちの代わりに、当てはまる箇所は全てモーション`presets`で表現
4. `riv_critique` → フレームを見て7軸チェックリストで採点し、4未満を修正して再実行（最低2周）

### ショーケース: プロ素材イン→プロ品質アウト

いずれも `node samples/<名前>/build-scene.mjs` で再現可能:

- [`samples/weather-widget/`](samples/weather-widget/) — 冒頭のヒーローアニメ。晴れ→雨（稲妻つき）→晴れを1本のループタイムラインで演出するUI天気カード。Twemojiの太陽/雲/稲妻をSVG取り込み、配色はトークン、環境動作はプリセット、全要素をカードにクリップ
- [`samples/cosmic-journey/`](samples/cosmic-journey/) — **アートワークが全てプロデザイン**（Twemojiのロケット/環付き惑星/月/星/彗星をnpm経由で取得し `riv_import_svg` で変換）。配色はトークン、動きはプリセット、構図はcritiqueループで修正
- [`samples/night-delivery/`](samples/night-delivery/) — **プロ製.rivのリミックス**: Rive公式トラック（手打ちベジェ+調整済み車輪/車体アニメ）を `riv_decompile` で抽出し、Twemojiの月・スクロールする道路・`screen`合成のヘッドライトと合成
- [`samples/launch-success/`](samples/launch-success/) — 自作SVG+トークン+プリセット+TrimPath描画演出+パーティクル+SM

<p align="center"><img src="samples/cosmic-journey/cosmic.gif" width="420" alt="Cosmic Journey"><br><img src="samples/night-delivery/delivery.gif" width="420" alt="Night Delivery"></p>

Twemojiアートワーク © Twitter/X and contributors（[CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)）、トラックはRive公式サンプル由来。

同じワークフロー+手打ち部分の作法（ベジェ曲線・イージングの意味論・リギング）は `rive-design-guidelines` MCP prompt として公開。数値レシピ（余白・タイミングのトークン、構図・レイヤリングのルール、避けるべきアンチパターン）を扱う6セクションも追加済み。MCP prompts 非対応クライアント向けに [`skills/rive-design-guidelines/SKILL.md`](skills/rive-design-guidelines/SKILL.md) としても同梱している。

## キャラクターアニメーション

1枚絵のキャラクターPNGから「自然に動く」.riv を生成できる:

- `images[].pngPath` — PNG を .riv に埋め込み（ImageAsset + FileAssetContents）
- `groups` — Node 階層。ピボット・親子関係でリグを構成
- `images[].mesh: {columns, rows}` — 自動グリッドメッシュ。頂点は `"<imageId>#v<行>_<列>"` で
  キーフレーム対象にでき、行別ウェイトで首かしげ・呼吸などの自然な変形が可能
- `bones` — ボーンチェーン（RootBone/Bone）。`mesh.bones` でスキニング（距離ベース自動ウェイト）、
  ボーン回転キーフレームで滑らかな「しなり」。グループ/シェイプ/画像はボーンに剛体アタッチも可
- **推奨ワークフロー（カットアウト）**: `riv_slice_image` で耳・尻尾等を切り出し →
  パーツをピボットグループに配置 → 頭の傾きは2ボーンスキンメッシュ → 目パチはベクターまぶたoverlay
- 実例: `test/koneko-parts-demo.mjs`（実絵柄パーツリグ）/ `test/koneko-vector-demo.mjs`（ベクター再構築）/
  `test/bones-demo.mjs`（ボーン曲げ）/ `test/uchinoko-demo.mjs`（1枚絵メッシュ）

## 対応機能（riv_create シーン仕様）

- **描画**: rect(角丸)/ellipse/polygon（**ベジェハンドル付き頂点**でCubicMirrored/CubicAsymmetric対応）、単色・線形/放射グラデ、ストローク、feather（ぼかし。データは正しく書き込まれるがCanvas2Dプレビューでは非表示、下記「対象外」参照）、統一z順序、PNG画像
- **描画の効果と合成**: 線を内側・外側に描く、破線、角度グラデーション、画像を塗りや線の素材に使う、加算合成、柔らかい縁のレイヤーマスク、重い作品向けのビットマップキャッシュを、シーン仕様から指定できる。ローカルのプレビューはレイヤーマスクと加算合成の部分的な強さを描画せず、使うと `riv_create` が警告する
- **テキスト**: フォント埋め込み（既定: 同梱Inter/OFL）、スタイル付きラン（サイズ・色）、名前付きランはランタイム差し替え可、パスに沿わせる text on path（`followPath`）
- **構造**: 複数アートボード、ネストアートボード（SM入力自動公開）、グループ階層、ボーン+スキニング、IKコンストレイント
- **アニメ**: キーフレーム（linear/hold/ease系 + **elastic-in/out/in-out**）、色アニメ、メッシュ頂点アニメ、物理ベイク（gravity/spring/pendulum/wind → Douglas-Peucker圧縮 + 自動イージング付与）、パーティクル（rain/snow/sparks/dust/confetti/bubbles）
- **State Machine**: 複数SM・複数レイヤー、ブレンドステート(1D)、条件付き遷移（==,!=,<,>,<=,>=）、duration/exit time、**リスナー**（click/down/up/enter/exit/move → trigger発火・bool設定/トグル・number設定）、**イベント**（カスタム/OpenURL、state進入時発火）
- **音声**: WAV/MP3/FLAC を AudioAsset として埋め込み、タイムライン上の指定フレームまたは State 進入時に AudioEvent を発火（データは正しく書き込まれるが、このサーバーのプレビューでは再生されない）
- **風景を数行で**: `generators` で魚の群れ・周回・揺れる枝・触手・立ちのぼる泡を、継ぎ目のないループとして生成（`seed` で結果が決まる）。`"smooth": true` で点を通る曲線、`points` トラックで輪郭の変形、`dots` で数百の小さな点を 1 つの図形に。大きな仕様は `scenePath` で JSON ファイルから読める
- **診断と修復**: `riv_preflight` は web / iOS / Android / Flutter / Unity / React Native ごとに、出典のある対応表で確認できる範囲だけを返し、残りは `unknown`。`riv_repair` は lint の指摘を 1 件ずつ直し、描画が変わる修正は実行しない。`riv_export_lottie` は失われた機能・近似した機能を一覧にする

### 対象外（理由）

- Spline変換・.revエディタ形式: 別プロダクト/非公開仕様のため
- Luauスクリプティング・Layoutエンジン: ランタイム仕様が流動的なため保留

## .riv 生成について

`riv_create` は Rive エディタを使わず .riv バイナリを直接シリアライズする
（typeKey / propertyKey は rive-runtime 公式リポジトリの型定義 `vendor/rive-defs/defs.json` から解決）。
フォーマット知見は `docs/riv-format.md` を参照。
生成ファイルは公式ランタイムでの読み込み・レンダリング・State Machine 駆動まで E2E テストで検証済み。

## チャット内プレビューとツールの絞り込み

[MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) に対応したクライアントでは、`riv_preview` がチャットの中にプレイヤーを開きます。再生、スクラブ、入力や ViewModel の値の変更、絵への直接操作ができます。`riv_create`・`riv_quick_create`・`riv_critique` の結果も同じプレイヤーに出ます。対応していないクライアントには、これまでどおり文章と静止画を返します。ランタイムは同梱なので、プレイヤーは外部から何も読み込みません。クライアントが WebAssembly を止めている場合は、手元で描いたコマを表示します。

ツールの定義は、毎回モデルの文脈を使います。環境変数 `RIVE_MCP_PROFILE` で必要な分だけに絞れます。

| プロファイル | ツール数 | 用途 |
|---|---|---|
| `full`（既定） | 42 | すべて |
| `creator` | 30 | 制作、素材の取り込み、書き出し、Studio |
| `ci` | 13 | 検査と差分。`.riv` を書き換えるツールは含まない |
| `core` | 8 | 作成・編集・描画・プレビュー・講評・lint。定義は4,000トークン未満 |

例: `claude mcp add --scope user -e RIVE_MCP_PROFILE=core rive -- npx -y rive-mcp-server`。`RIVE_MCP_UI=off` でチャット内プレイヤーを出さなくなり、`on` で必ず出します。

同じプレイヤーを、`.riv` を開いて再生し、壊れている箇所を一覧にするVS Code拡張としても使えます。ビルド方法は [vscode/](vscode/README.md) にあります。

## Studio（Web UI）での人間↔AI協働

`riv_studio` で開くローカルWeb画面は、AIが作った .riv を人間がその場で確認・直接編集・修正指示するためのものです（日本語/英語切替対応・初回ガイド付き）:

1. **AIに作らせる** — 「ボールが跳ねる riv を作って riv_studio で開いて」
2. **直接さわる** — キャンバスでクリック選択・ドラッグ移動、インスペクタで数値/色/テキストを変更（即時反映）。イージングはベジェカーブエディタで、State Machineの遷移はグラフビューで直接確認・編集できる。オニオンスキンをオンにすれば前後のフレームを重ねて動きを一目でチェックできる。画像をキャンバスへドラッグ&ドロップすれば埋め込みアセットを無損失差し替え、複数アートボードはタブで切替、編集内容は名前付きスナップショットで保存/復元できる。ドープシートは矩形選択・Shift+クリックで複数キーフレームを選び一括ドラッグ、Ctrl+C/Vでコピペできる。ボーンはオーバーレイ表示してドラッグでポーズ付け→現在フレームへキーフレーム化できる
3. **AIに頼む** — 大きな変更は左下の「エージェント」に書いて送信（選択中オブジェクト・アートボード・時刻などが自動添付される）→ チャットで「スタジオの指示を確認して」。AI が何を直したかは同じチャットに返ってくる
4. AIが `riv_edit` / `riv_create` で修正すると、ブラウザは自動で最新状態に更新される

![Studio が生成するアニメーションプレビュー](docs/media/studio-anim-preview-v05.gif)

### 機能ツアー

**本家エディタと同じ操作モデル** — 右上の **デザイン / アニメート** モード切替、右クリックに `すべて展開` / `すべて折りたたむ` / `この配下をすべて展開・折りたたむ` を持つ階層パネルと名前フィルタ、左パネル下部の `データ / アセット / アニメーション / エージェント` アコーディオン、最下段の `コンソール / 問題 / 変更` ステータスバー（「問題」は `riv_lint` と同じ静的検査の結果で、行をクリックするとSMグラフの該当箇所へ飛ぶ）。

**キーは打つべき場所で打てる** — アニメートモードでは、インスペクタの各行にダイヤ型のキーボタンが出る。3状態（中空＝キーなし／青枠＝アニメ済みだが再生ヘッド上にキーなし／青塗り＝ここにキーあり）で、クリックすると再生ヘッド位置のキーを作成・削除する。下のドープシートは既にあるキーを読んで並べ替えるための場所。

**複数アートボード & スナップショット** — タブでアートボードを切替、編集内容を名前付きスナップショットとして保存/復元/削除できる（undo/redo とは別枠の履歴）。

![アートボードタブとスナップショット](docs/media/studio-artboards-v05-en.jpg)

**タイムライン / ドープシート** — トラックごとのキーフレームを一覧・シーク。ズームと再生速度切替付き。矩形選択・Shift+クリックで複数キーフレームを選び一括ドラッグ、再生ヘッド起点でCtrl+C/Vコピペ（カーブも保持）。

![タイムライン](docs/media/studio-timeline-v05-en.jpg)

![ドープシート複数選択](docs/media/studio-dopesheet-v05-en.jpg)

**ベジェカーブエディタ** — キーフレーム区間を選んで制御点をドラッグ。hold / linear / cubic 切替と定番プリセット10種。

![カーブエディタ](docs/media/studio-curve-v05-en.jpg)

**State Machine グラフビュー** — レイヤー・状態・遷移をノードグラフで表示。遷移クリックで duration / exitTime / 条件を確認。リント連動で到達不能 state は赤、条件なし自己遷移は黄、再生中のアクティブ state は緑にハイライト。

![SMグラフビュー](docs/media/studio-smgraph-v05-en.jpg)

**State Machine 実行パネル** — bool の ON/OFF・trigger の発火をブラウザから操作して遷移を確認。

![SM実行パネル](docs/media/studio-sm-inputs-v05-en.jpg)

**オニオンスキン** — 前後 0〜5 フレームを距離に応じた濃さで重ね表示。動きの軌跡が一目で分かる。

![オニオンスキン](docs/media/studio-onion-v05-en.jpg)

**直接編集** — 階層ツリーやキャンバスで選択し、インスペクタで位置・回転・スケール・色・テキストを即時変更（undo/redo 対応）。

![インスペクタ編集](docs/media/studio-edit-v05-en.jpg)

**ボーンオーバーレイ & ポージング** — キャンバス上にボーン骨格を表示（再生ヘッドに追従。スクラブ・再生・停止のどれでもランタイムが評価した姿勢で描画）、一時停止中はドラッグでボーンを回転（FK）、現在のポーズを現在フレームへキーフレーム化できる。

![ボーンオーバーレイ](docs/media/studio-bones-v05-en.jpg)

**エージェント（チャット）** — 投稿箱ではなく会話。修正依頼を書いて送ると選択中オブジェクト・アートボード・アニメーション・再生時刻が自動で添付され、AI 側が `riv_studio_notes` で受け取り、作業結果を同じスレッドに返す。スタジオを離れずに「何が変わったか」が読める。

![エージェントチャット](docs/media/studio-agent-chat-v05-en.jpg)

## ワンクリック書き出し

Studio のツールバーで PNG / APNG / GIF / WebM を押すだけで、その場でレンダリングして書き出せる。ちょっとしたプレビュー用途なら MCP 経由の往復は不要。

![エクスポートパネル](docs/media/studio-export-v05-en.jpg)

## 使用例（Claude での指示）

リポジトリを clone した場合の例。npm 版では、グローバルインストールなら `<npm root -g>/rive-mcp-server/samples/` にあるサンプルを使うか、自分の .riv のパスを使う。

- 「`samples/` にある riv ファイルを一覧して」
- 「`vehicles.riv` の中身を調べて」
- 「`vehicles.riv` の `curves` アニメーションを GIF にして」
- 「`bumpy` ステートマシンで `bump` トリガーを発火したらどの状態に遷移する？」
- 「このファイル用の React 組み込みコードを書いて」

## 開発

```bash
npm run build      # vendor（ランタイム同梱）+ tsc
npm run test:e2e   # 実サーバーを spawn して全ツールを JSON-RPC 実呼び出し
```

## ベンチマーク

[benchmark/](https://github.com/ODU33104/rive-mcp/tree/main/benchmark) では、壊したファイルと場面をrive-mcp・公式Webランタイム・公式CLIにかけて、見つけられるかを比べています。問題、判定基準、生の結果、成績が悪かった最初の実行結果まで置いてあり、コマンド1つで再実行できます。

## 制約

- テキストラン列挙は Rive ランタイム API 制約により非対応（名前指定アクセスは可）
- Canvas2D プレビューは、ファイル上には無いメッシュの継ぎ目を表示することがある（WebGL / Skia の描画では出ない）
- GIF は透過非対応のため既定で白背景合成（`background` で変更可）
- `fill.feather`/`stroke.feather`（ぼかし）は .riv には正しく書き込まれるが、このサーバーのCanvas2Dプレビューでは描画されない（GPU版Rive Rendererのみ対応）
- スクリーンショット検出（`riv_ui_detect`）は小さな画素変化に敏感（無損失PNG再エンコードは完全一致だが、RGB±2 のノイズで大半のベクターパネルが再分類され要素数が3倍近くになりうる）。平坦塗りは出荷前に必ずスクリーンショットと突き合わせて実測されるため、生き残った塗りは一致が保証される — 代償として写真主体のページでは忠実度が編集性に勝ち、大半の要素がフェードのみのスライスになる。実測値と限界の全リストは [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md)

## ファイルアクセス

ツールが読み書きするパスは、許可されたフォルダの中にあるものだけです。既定はサーバーの作業ディレクトリ（作業ディレクトリが `/` のときはホームフォルダ）です。`..`・絶対パス・シンボリックリンクで外に出るパスは拒否します。ほかのフォルダも使うときは環境変数 `RIVE_MCP_ROOTS` に `:` 区切り（Windows は `;` 区切り）で指定します（例: `claude mcp add --scope user -e RIVE_MCP_ROOTS=C:\work\designs rive -- npx -y rive-mcp-server`）。指定すると既定は置き換わるので、作業ディレクトリも使うなら一緒に入れてください。

## ネットワーク通信

このサーバーはローカルで動く。外部へ通信するのは次の場合だけ:

- `riv_asset_search`: Iconify API（`api.iconify.design`）で検索・アイコン取得
- `riv_ui_detect` / `riv_ui_prototype` の `figmaUrl`: Figma REST API（`api.figma.com`）から取得。環境変数 `FIGMA_TOKEN` を設定したときだけ。未設定ならリクエストは出ない
- `riv_studio` の `share: true`: 同じ LAN の端末から読み取り専用ビューを開ける（外向きの通信ではなく待ち受け）
- 初回の `npx -y rive-mcp-server`（npm からのパッケージ取得）

## よくある質問

### 公式の Rive MCP と何が違いますか？

公式の MCP サーバーは、Windows・macOS 用の Rive エディタに入っています。エディタを開いておく必要があり、AI はそこで開いているファイルを編集します。rive-mcp はエディタを使わずに `.riv` ファイルを直接扱い、描画して AI に結果を見せます。普段からエディタで作っている人には公式のほうが向いています。公式の CLI は、Rive 独自のテキスト形式（RML）からファイルを組み立てる道具で、エディタを開かずに使えます。rive-mcp は手元の `.riv` を開いて直し、描画した画像を AI に返すので、できあがったファイルに手を入れたいときに向いています。

### SVG を Rive に変換できますか？

できます。`riv_import_svg` が SVG のパス・グラデーション・線を Rive の図形に変えるので、そのあと動きを頼めます。SVG のグループ分けは残りません。

### Lottie と Rive は相互に変換できますか？

どちらの向きもできます。`riv_lottie_import` は Lottie JSON の図形とキーフレームを取り込みます（テキストレイヤー・マスク・マットは対象外）。`riv_export_lottie` は Rive から Lottie へ書き出し、変換できなかった要素を一覧で返します。

### どの AI アプリで使えますか？

自分のパソコンで MCP サーバーを起動できるクライアントなら使えます。案内しているコマンドは Claude Code 用で、Codex でも使った実績があります。ほかのクライアントでは、起動コマンドに `npx -y rive-mcp-server` を登録してください。

### 仕事でも無料で使えますか？

使えます。できた `.riv` ファイルとコードは制限なく自由に使うことも売ることもできます。rive-mcp 自体は FSL-1.1-MIT（Fair Source）で、競合製品・競合サービスへの転用以外は改変・再配布も自由です。各バージョンは公開から2年後にMITになります。AI アプリの料金は別です。

### ファイルはどこかに送信されますか？

rive-mcp は手元のパソコンで読み込みと描画をし、ファイルをアップロードしません。通信するのは、アイコンの検索や、渡された Figma の URL を読むときなどに限られます。AI アプリがモデルに何を送るかは、そのアプリ次第です。

### 作ったファイルはどこで再生できますか？

公式の Rive ランタイムを組み込んだアプリやサイトで再生できます。`riv_preflight` を使うと、Web・iOS・Android・Flutter・Unity・React Native で動くかを調べられます。Rive の資料に記載が無い項目は `unknown` と答えます。

### 入れる前に試せますか？

試せます。サイトでは、完成したアニメーションを開いた状態の Studio（編集画面）がブラウザで動きます。AI とのチャットは、インストールすると使えます。

## ライセンス / 利用条件

**FSL-1.1-MIT**（Functional Source License 1.1, MIT Future License）— Fair Source:

- ✅ 個人・商用を問わず、使用・複製・改変・再配布が自由
- ✅ 生成した `.riv` ファイルと生成コードは制限なくあなたのもの
- ❌ rive-mcpと競合する商用製品・サービスとして他者に提供すること
- 🕑 各バージョンは公開から2年後にMITライセンスでも利用可能になる

正確な条文は [LICENSE](./LICENSE)、貢献方法は [CONTRIBUTING.md](./CONTRIBUTING.md)、出典情報は [NOTICE.md](./NOTICE.md) を参照。
同梱物のライセンス: Inter フォント（OFL）/ Rive 公式ランタイム・型定義（rive-runtime, MIT）。
本プロジェクトは Rive, Inc. と無関係な非公式ツールです。
