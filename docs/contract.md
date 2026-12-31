# riv_contract — 型付き契約と破壊的変更検出

新しい公式ランタイムでは、アプリとアニメーションの境界は ViewModel が担います。
`riv_contract` は `.riv` の ViewModel 定義と状態機械 input から型付き契約を生成し、
旧契約との差分で破壊的変更を検出します。ブラウザ不要の静的解析です。

## 使い方

```bash
# TypeScript の型を出す
npx -y rive-mcp-server contract animation.riv

# 言語を指定する（typescript / swift / kotlin / dart /
# swiftui / kotlin-compose / react-native）
npx -y rive-mcp-server contract animation.riv --lang swift

# 契約JSONを保存してリポジトリにコミットする
npx -y rive-mcp-server contract animation.riv --out animation.contract.json

# 次版で破壊的変更をチェックする（破壊的変更があれば終了コード1）
npx -y rive-mcp-server contract animation.riv --check animation.contract.json
```

MCP ツールとしては `riv_contract`（`language` / `outPath` / `baselinePath`）で同じことができます。
`riv_generate_code` にも SwiftUI / Kotlin / React Native を追加しました。
ローカル Studio の「契約」タブでは、開いているファイルの契約をその場で確認できます。

GitHub Action では `contract-baselines` 入力に契約JSONの置き場所を指定すると、
PR コメントに契約差分が出て、破壊的変更でチェックが落ちます。

## 契約JSONの形式

```json
{
  "format": "rive-mcp-contract",
  "version": 1,
  "file": "animation.riv",
  "viewModels": [
    {
      "name": "Main",
      "properties": [
        { "name": "isHovered", "kind": "boolean", "required": true },
        { "name": "state", "kind": "enumCustom", "required": true, "enum": "State" },
        { "name": "child", "kind": "viewModel", "required": true, "viewModel": "Hover" }
      ]
    }
  ],
  "enums": [{ "name": "State", "values": ["idle", "done"] }],
  "artboards": [
    {
      "name": "Main",
      "stateMachines": [
        { "name": "State Machine 1", "inputs": [{ "name": "go", "type": "trigger" }] }
      ]
    }
  ]
}
```

- `kind` は ViewModel プロパティの種類（`boolean` / `number` / `string` / `color` /
  `trigger` / `enumCustom` / `list` / `viewModel` など）
- `required` は生成される型で必須かどうか。現行の `.riv` 定義では全プロパティが必須です
- 同じ入力からは常に同じ契約JSONと生成コードが出ます（決定性）

## 破壊的変更の判定

破壊的（終了コード1）:

- ViewModel / プロパティ / enum / enum値 / アートボード / 状態機械 / input の削除
- プロパティや input の型変更（参照先 ViewModel / enum の変更を含む）
- 任意プロパティの必須化、必須プロパティの追加

非破壊:

- ViewModel / enum値 / アートボード / 状態機械 / input の追加
- 任意プロパティの追加

名前の変更は「削除＋追加」として扱われ、削除側が破壊的変更になります。

## 型の対応

| kind | TypeScript | Swift | Kotlin | Dart |
|---|---|---|---|---|
| boolean | boolean | Bool | Boolean | bool |
| number | number | Double | Double | double |
| string | string | String | String | String |
| color | number (ARGB) | UInt32 (ARGB) | Long (ARGB) | int (ARGB) |
| trigger | () => void | () -> Void | () -> Unit | void Function() |
| enumCustom | 文字列ユニオン | enum | enum class | enum |
| viewModel | 参照先の型 | 参照先の型 | 参照先の型 | 参照先の型 |
| list | unknown[] | [Any] | List\<Any\> | List\<Object?\> |

リストの要素型はプロパティ定義だけでは決まらないため、汎用型で出します。
アートボード / アセット系プロパティも汎用型です。
