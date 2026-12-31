// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// .riv バイナリライター + シーンビルダー
// typeKey/propertyKey は vendor/rive-defs/defs.json から動的解決（ハードコード禁止）
// 参照semantics（vehicles.riv 等の実ファイルで実証済み。docs/riv-format.md 参照）:
//   - parentId/objectId/interpolatorId/targetId/eventId = アートボード内ローカルindex（artboard=0）
//   - animationId = アートボード内 LinearAnimation の出現順 / stateToId = レイヤー内 state の出現順
//   - 遷移は直前の state、条件は直前の遷移、FireEvent は直前の state に帰属
//   - アセット(Image/Font)は Backboard 直後、assetId/fontAssetId = ファイル内アセット出現順
import { createHash } from "node:crypto";
import { loadDefs, fieldTypeOf, encodeVaruintList, isSignedInt, zigzagEncode, type Defs } from "./rivBinary.js";
import { expandScene } from "./sceneExpand.js";
import { checkScene } from "./sceneCheck.js";
import { unknownKeyWarnings } from "./sceneKeys.js";
import { subsetTtf } from "./fontSubset.js";

// ---- defs 解決ヘルパ -----------------------------------------------------
let fileToName: Map<string, string> | null = null;

function defs(): Defs {
  const d = loadDefs();
  if (!d) throw new Error("vendor/rive-defs/defs.json not found — run scripts/merge-defs.mjs");
  if (!fileToName) {
    fileToName = new Map();
    for (const [name, t] of Object.entries(d.types)) {
      fileToName.set(t.file.split("/").pop()!, name);
    }
  }
  return d;
}

function typeKeyOf(typeName: string): number {
  const t = defs().types[typeName];
  if (!t || t.typeKey == null) throw new Error(`Unknown type: ${typeName}`);
  return t.typeKey;
}

// extends チェーンを遡ってプロパティを解決
const resolved = new Map<string, { key: number; type: string }>();
function resolveProp(typeName: string, propName: string): { key: number; type: string } {
  const id = `${typeName}.${propName}`, known = resolved.get(id);
  if (known) return known;
  const d = defs();
  let cur: string | null = typeName;
  while (cur) {
    const t: Defs["types"][string] | undefined = d.types[cur];
    if (!t) break;
    const p = t.properties[propName];
    if (p) { resolved.set(id, p); return p; }
    cur = t.extends ? (fileToName!.get(t.extends.split("/").pop()!) ?? null) : null;
  }
  throw new Error(`Property ${propName} not found on ${typeName} (or ancestors)`);
}

// ---- バイナリライタ -------------------------------------------------------
class BinaryWriter {
  private chunks: number[] = [];
  private word = new DataView(new ArrayBuffer(4));
  varuint(v: number): void {
    if (v < 0 || !Number.isInteger(v)) throw new Error(`varuint expects non-negative int, got ${v}`);
    do {
      let b = v & 0x7f;
      v >>>= 7;
      if (v) b |= 0x80;
      this.chunks.push(b);
    } while (v);
  }
  float32(v: number): void {
    this.word.setFloat32(0, v, true);
    this.pushWord();
  }
  uint32(v: number): void {
    this.word.setUint32(0, v >>> 0, true);
    this.pushWord();
  }
  private pushWord(): void {
    for (let i = 0; i < 4; i++) this.chunks.push(this.word.getUint8(i));
  }
  string(s: string): void {
    const bytes = new TextEncoder().encode(s);
    this.varuint(bytes.length);
    this.chunks.push(...bytes);
  }
  raw(bytes: Uint8Array | number[]): void {
    for (const b of bytes) this.chunks.push(b);
  }
  bytes(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

export interface WriterObject {
  type: string; // defs の型名 (例: "Shape")
  props: Record<string, unknown>; // defs のプロパティ名 → 値
}

const FIELD_BITS: Record<string, number> = { uint: 0, string: 1, double: 2, color: 3 };

export function writeRiv(objects: WriterObject[], opts?: { major?: number; minor?: number }): Uint8Array {
  const w = new BinaryWriter();
  w.raw([0x52, 0x49, 0x56, 0x45]); // "RIVE"
  w.varuint(opts?.major ?? 7);
  w.varuint(opts?.minor ?? 0);
  w.varuint(0); // fileId

  // ToC: 使用する全 propertyKey とフィールドタイプ
  const used = new Map<number, string>();
  for (const obj of objects) {
    for (const propName of Object.keys(obj.props)) {
      const p = resolveProp(obj.type, propName);
      used.set(p.key, fieldTypeOf(p.type));
    }
  }
  const tocKeys = [...used.keys()];
  for (const k of tocKeys) w.varuint(k);
  w.varuint(0);
  // ビットマップ: uint32 1つに4プロパティ（2bitずつLSBから）
  for (let i = 0; i < tocKeys.length; i += 4) {
    let word = 0;
    for (let j = 0; j < 4 && i + j < tocKeys.length; j++) {
      word |= FIELD_BITS[used.get(tocKeys[i + j])!] << (j * 2);
    }
    w.uint32(word);
  }

  for (const obj of objects) {
    w.varuint(typeKeyOf(obj.type));
    for (const [propName, value] of Object.entries(obj.props)) {
      if (value === undefined || value === null) continue;
      const p = resolveProp(obj.type, propName);
      w.varuint(p.key);
      switch (fieldTypeOf(p.type)) {
        case "double":
          if (!Number.isFinite(Number(value))) throw new Error(`${obj.type}.${propName} must be a number, got ${String(value)}`);
          w.float32(value as number);
          break;
        case "string":
          if (value instanceof Uint8Array) {
            w.varuint(value.length);
            w.raw(value);
          } else {
            w.string(String(value));
          }
          break;
        case "color":
          w.uint32(value as number);
          break;
        default:
          if (isSignedInt(p.type)) w.varuint(zigzagEncode(Number(value)));
          else if (typeof value === "boolean") w.varuint(value ? 1 : 0);
          else w.varuint(value as number);
      }
    }
    w.varuint(0);
  }
  return w.bytes();
}

// ---- シーン定義 (riv_create の入力) ---------------------------------------
export interface GradientSpec {
  // angular: start を中心に一周し、end の向きが色の始点
  type?: "linear" | "radial" | "angular";
  // bind: 段ごとの色を ViewModel の色プロパティに配線する（fill.bind と同じ書き方）
  stops: Array<{ color: string; position?: number; bind?: DataBindSpec }>;
  start?: { x: number; y: number };
  end?: { x: number; y: number };
}
export interface LayoutSpec {
  id: string;
  parent?: string; // 先に定義した layouts[].id（省略時は Artboard）
  width?: number;
  height?: number;
  widthMode?: "fixed" | "percent" | "auto" | "fill";
  heightMode?: "fixed" | "percent" | "auto" | "fill";
  widthWeight?: number;
  heightWeight?: number;
  direction?: "row" | "column";
  justifyContent?: "start" | "center" | "end" | "space-between";
  alignItems?: "start" | "center" | "end";
  wrap?: boolean;
  gap?: number | { horizontal?: number; vertical?: number };
  padding?: number | { left?: number; right?: number; top?: number; bottom?: number };
  margin?: number | { left?: number; right?: number; top?: number; bottom?: number };
  fillColor?: string;
}
// 別の形の濃淡（alpha / 明るさ）で切り抜く。clipBy と違い境界がぼかせる
export interface MaskSpec {
  source: string; // shapes[] か groups[] の id。マスクされる側の子孫は指定できない
  mode?: "alpha" | "invertedAlpha" | "luminance" | "invertedLuminance";
  sourceVisible?: boolean; // 既定 false: マスク元そのものは描かない
}
export interface PaintImageSpec {
  pngPath?: string; // ツール層で bytes に解決される
  bytes?: Uint8Array;
  scaleX?: number; // 1 で図形にぴったり。1 未満 + wrap:"repeat" でタイル
  scaleY?: number;
  offsetX?: number; // 図形の幅に対する割合
  offsetY?: number;
  rotation?: number; // 度
  wrap?: "clamp" | "repeat" | "mirror";
  size?: "fill" | "original";
}
export interface GroupSpec {
  id: string;
  x: number;
  y: number;
  parent?: string; // グループ or ボーン
  rotation?: number; // 度
  opacity?: number;
  scaleX?: number;
  scaleY?: number;
  solo?: boolean; // trueでSoloノード: 子のうちactiveの1つだけ表示（口パク・ポーズ切替用）
  active?: string; // solo時の初期アクティブ子要素id
  clipBy?: string;
  mask?: MaskSpec;
}
export interface MeshSpec {
  columns?: number; // 自動グリッド（既定6x6）。頂点は "<imageId>#v<row>_<col>" で参照可能
  rows?: number;
  bones?: string[]; // 指定するとメッシュをボーンにスキニング（距離ベース自動ウェイト）
}
export interface BoneSpec {
  id: string;
  parent: string; // グループid（チェーン先頭=RootBone）またはボーンid（子Bone）
  x?: number;
  y?: number;
  rotation?: number; // 度。子Boneは親ボーン先端からの相対角
  length: number;
}
export interface ConstraintSpec {
  type: "ik" | "followPath";
  // ik
  bone?: string; // チェーン末端のボーン
  target?: string; // 目標のグループ（このグループのx/yをアニメするとIKが解決）
  parentBoneCount?: number; // 末端から遡って参加するボーン数（既定1）
  invertDirection?: boolean;
  strength?: number; // 0-1
  // followPath: item(グループ/画像)を path(シェイプ)のパスに沿って配置。
  // followDistance トラック(0-1)をアニメすると軌道に沿って移動する
  item?: string;
  path?: string;
  distance?: number; // 0-1 初期位置
  orient?: boolean; // パスの向きに回転を合わせる（既定 true）
}
export interface ImageSpec {
  id: string;
  bytes?: Uint8Array;
  pngPath?: string; // ツール層で bytes に解決される
  x: number;
  y: number;
  scale?: number;
  rotation?: number; // 度
  opacity?: number;
  parent?: string;
  mesh?: MeshSpec;
  clipBy?: string;
  mask?: MaskSpec;
  z?: number; // 描画順（大きいほど前面）。既定: shapes=配列順, images=1000+, texts=2000+, nested=3000+
}
export interface ShapeSpec {
  id: string;
  type: "rect" | "ellipse" | "triangle" | "polygon";
  x: number;
  y: number;
  parent?: string;
  z?: number;
  width?: number;
  height?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
  cornerRadius?: number;
  closed?: boolean; // polygon専用。false で開いたパス（線・軌跡など）。既定 true
  clipBy?: string; // このシェイプを指定シェイプの形でクリップ（マスク元は fill/stroke 無しの不可視シェイプ推奨）
  blendMode?: BlendModeName; // 合成モード。影=multiply、光=screen/colorDodge/additive が定番
  additiveAmount?: number; // blendMode:"additive" の強さ 0-1（既定 1）
  mask?: MaskSpec;
  pathX?: number; // rect/ellipse/triangle のパス自体のShape内オフセット (主にdecompile復元用)
  pathY?: number;
  // polygon専用: 複数輪郭（穴あき形状・複合パス）。points の代わりに指定
  subpaths?: Array<{
    closed?: boolean;
    points: NonNullable<ShapeSpec["points"]>;
    // 以下 2 つは generators の展開が使う。node: この輪郭を載せる pathNodes[].id。skin: at は頂点ごとのボーン列上の位置（ハンドルも同じ重みにすると接線が折れない）
    node?: string;
    skin?: { bones: string[]; at: number[] };
  }>;
  // generators の展開用: 図形の中の入れ子ノード。輪郭だけを別々に回せて、塗りと描画回数は 1 図形のまま
  pathNodes?: Array<{ id: string; x: number; y: number; parent?: string }>;
  points?: Array<{
    x: number;
    y: number;
    radius?: number; // 直線頂点(StraightVertex)の角丸半径。cubicと併用不可
    // 指定するとベジェハンドル付き頂点(Cubic*Vertex)になる。有機的な曲線シェイプ用
    cubic?: {
      rotation: number; // 度。この頂点の接線方向（out側。inRotation指定時はout側のみ）
      distance?: number; // 対称ハンドル長（省略時はinDistance/outDistanceを個別指定）
      inDistance?: number; // 非対称: 入り側ハンドル長
      outDistance?: number; // 非対称: 出側ハンドル長
      inRotation?: number; // 度。入り側の接線方向（指定すると CubicDetachedVertex。SVGインポート用）
    };
  }>;
  fill?: {
    color?: string; // image を使うときは省ける（白＝画像そのままの色）
    image?: PaintImageSpec;
    gradient?: GradientSpec;
    feather?: FeatherSpec;
    bind?: DataBindSpec;
    // 真偽値プロパティをFillの表示/非表示（ShapePaint.isVisible）に配線する
    visibleBind?: DataBindSpec;
  };
  // 数値/真偽値プロパティをViewModelの値に配線する。sourceはアートボードのviewModel内のプロパティ名
  // （ArtboardSpec.viewModel が必須）。対応プロパティ: opacity/rotation/scaleX/scaleY/width/height/x/y
  binds?: DataBindSpec[];
  stroke?: {
    color: string; // 場面 JSON では gradient か image を書くとき省ける
    gradient?: GradientSpec; // fill.gradient と同じ書き方
    image?: PaintImageSpec;
    thickness: number;
    position?: "inside" | "center" | "outside"; // 輪郭線の内側・中央（既定）・外側
    // 破線。pattern は線と隙間の長さを交互に。percent: true でパス全長に対する割合(0-1)
    dash?: { pattern: number[]; offset?: number; percent?: boolean };
    feather?: FeatherSpec;
    cap?: "butt" | "round" | "square";
    join?: "miter" | "round" | "bevel";
    // トリムパス: ストロークの一部だけ描く。start/end 0-1。trimStart/trimEnd トラックで
    // アニメすると「線が描かれていく」draw-on 演出になる
    trim?: { start?: number; end?: number; offset?: number; mode?: "sequential" | "synchronized" };
    // 真偽値プロパティをStrokeの表示/非表示（ShapePaint.isVisible）に配線する
    visibleBind?: DataBindSpec;
  };
}
export interface FeatherSpec {
  strength?: number; // ぼかし半径。既定 12
  offsetX?: number;
  offsetY?: number;
  inner?: boolean; // true で内側シャドウ的な効果
}
export interface TextRunSpec {
  text: string;
  name?: string; // 付けるとランタイムから文字列を差し替え可能
  fontSize?: number; // 既定 32
  color?: string; // 既定 #000000
  font?: string; // fonts[].id（既定: 先頭のフォント）
  bind?: DataBindSpec; // text をViewModelの文字列プロパティに配線
}
/** テキストをパスに沿わせる（TextFollowPathModifier）。runs の位置（アドバンス）がパス上の距離に写される */
export interface TextFollowPathSpec {
  path: string; // 沿わせる先の shapes[].id（パスを持つシェイプ）
  start?: number; // パス上の開始位置（0〜1 の割合。既定 0）
  end?: number; // パス上の終了位置（0〜1。既定 1）
  strength?: number; // 効きの強さ 0〜1（既定 1。0.5 でパスと元の位置の中間）
  offset?: number; // パス上のずらし量（パス長に対する割合。既定 0）
  orient?: boolean; // 文字をパスの接線方向へ回転させる（既定 true）
  radial?: boolean; // 放射状（パスを円として扱う）モード（既定 false）
}
export interface TextSpec {
  id: string;
  x: number;
  y: number;
  width?: number; // 指定時は固定サイズ（折り返し）、省略時は auto
  height?: number;
  align?: "left" | "right" | "center";
  parent?: string;
  z?: number;
  runs: TextRunSpec[];
  followPath?: TextFollowPathSpec; // text on path。プレビュー対応状況は docs/riv-format.md 参照
}
export interface NestedSpec {
  id: string;
  artboard: string; // 埋め込む先のアートボード名
  x: number;
  y: number;
  parent?: string;
  z?: number;
  stateMachine?: string; // 対象アートボードのSM名（既定: 先頭）。入力は自動で公開される
}
export interface EventSpec {
  id: string;
  type?: "custom" | "openUrl" | "audio";
  url?: string; // type=openUrl
  audio?: string; // type=audio: audio[].id（再生する埋め込みクリップ）。playback support depends on the runtime — this server's preview (Canvas2D) does not play audio.
}
export interface AudioSpec {
  id: string;
  path?: string; // ツール層で bytes に解決される（wav/mp3/ogg/flac 等。デコード可否はランタイム依存）
  bytes?: Uint8Array;
}
export interface KeyframeSpec {
  frame: number;
  value?: number;
  color?: string;
  ref?: string; // soloActive 専用: アクティブにする子要素の id
  // 名前付きイージングに加え、[x1,y1,x2,y2] のカスタム3次ベジェも直接指定可能
  // (Lottieインポート等、プロが調整した正確なカーブを名前近似で潰さないための拡張)
  easing?: EasingName | [number, number, number, number];
  amplitude?: number; // elastic-* 専用。既定 1
  period?: number; // elastic-* 専用。既定 0.5（秒）
}
export type EasingName =
  | "hold" | "linear" | "ease" | "ease-in" | "ease-out" | "ease-in-out"
  | "ease-out-back" | "ease-in-back" | "smooth" | "snap"
  | "emphasized-decel" | "emphasized-accel"
  | "elastic-in" | "elastic-out" | "elastic-in-out";
export interface TrackSpec {
  target: string;
  property:
    | "x" | "y" | "rotation" | "scaleX" | "scaleY" | "opacity"
    | "width" | "height" | "fillColor"
    | "strokeColor" | "strokeThickness" // stroke を持つシェイプ対象
    | "trimStart" | "trimEnd" | "trimOffset" // stroke.trim を持つシェイプ対象。0-1
    | "followDistance" // followPath 制約を持つ item 対象。0-1
    | "soloActive" // solo グループ対象。keyframes[].ref に子id
    // パス頂点(#p)/メッシュ頂点(#v)ターゲット専用。x/y は既存メンバーを頂点でも流用する
    | "inRotation" | "inDistance" | "outRotation" | "outDistance" | "distance" | "radius";
  keyframes: KeyframeSpec[];
}
export interface AnimationSpec {
  name: string;
  fps?: number;
  duration: number; // フレーム数
  loop?: "oneShot" | "loop" | "pingPong";
  tracks: TrackSpec[];
  // events[].id をこのアニメーションの指定フレームでトリガー（AudioEvent の再生タイミング等）
  events?: Array<{ event: string; frame: number }>;
}
export interface SMStateSpec {
  name: string;
  animation?: string;
  blend1d?: {
    input: string; // number入力名。値で複数アニメをミックス
    animations: Array<{ animation: string; value: number }>;
  };
  // Direct blend: each animation is applied with mix = its number input / 100 (clamped to 0..1). Put a base pose on a
  // lower layer so the result is base + (pose - base) * mix, exact and stateless (blend1d converges to a non-linear fixed point).
  blendDirect?: { animations: Array<{ animation: string; input: string }> };
  fireEvent?: string; // state 進入時に発火する events[].id
}
export interface SMTransitionSpec {
  from: string; // "entry" | "any" | state名
  to: string;
  durationMs?: number;
  exitTimeMs?: number;
  // 遷移の mix に掛ける補間。名前付き/カスタム3次ベジェ/elastic-*。省略は線形。hold は無効（線形扱い）
  easing?: EasingName | [number, number, number, number];
  amplitude?: number; // elastic-* 専用。既定 1
  period?: number; // elastic-* 専用。既定 0.5（秒）
  flags?: number; // StateTransition.flags の生ビット（exitTimeMs 指定時の 4 に OR される）
  condition?: { input: string; op?: "==" | "!=" | "<=" | ">=" | "<" | ">"; value?: number | boolean };
}
export interface SMLayerSpec {
  name?: string;
  states: SMStateSpec[];
  transitions: SMTransitionSpec[];
}
export interface ListenerSpec {
  target: string; // shape/image/group/text/nested の id
  type?: "click" | "down" | "up" | "enter" | "exit" | "move";
  actions: Array<{ input: string; value?: number | boolean | "toggle" }>;
}
export interface StateMachineSpec {
  name: string;
  inputs?: Array<{ name: string; type: "bool" | "number" | "trigger"; initial?: number | boolean }>;
  // 単一レイヤー簡易形式（states/transitions）または複数レイヤー（layers）
  states?: SMStateSpec[];
  transitions?: SMTransitionSpec[];
  layers?: SMLayerSpec[];
  listeners?: ListenerSpec[];
}
// shapes の塗り・線が参照する画像。パス解決（ツール層・Studio）と埋め込みの両方で使う
export function paintImagesOf(shapes: ShapeSpec[]): PaintImageSpec[] {
  return shapes.flatMap((s) => [s.fill?.image, s.stroke?.image]).filter((i): i is PaintImageSpec => !!i);
}
export interface ArtboardSpec {
  // アートボードを一度ビットマップに焼いて再利用する（動かない複雑な絵の描画負荷を下げる）
  bitmapCache?: boolean | { resolution?: number };
  name?: string;
  width: number;
  height: number;
  backgroundColor?: string;
  layouts?: LayoutSpec[];
  groups?: GroupSpec[];
  bones?: BoneSpec[];
  constraints?: ConstraintSpec[];
  shapes?: ShapeSpec[];
  images?: ImageSpec[];
  audio?: AudioSpec[];
  texts?: TextSpec[];
  nested?: NestedSpec[];
  events?: EventSpec[];
  animations?: AnimationSpec[];
  stateMachine?: StateMachineSpec | StateMachineSpec[];
  // データバインディング（v1: このアートボード直下の非ネストViewModelのみ。viewModels[].name を指す）
  viewModel?: string;
  // viewModelInstances[].name を指す。省略時は viewModel の最初のインスタンス
  viewModelInstance?: string;
}
export interface FontSpec {
  id: string;
  path?: string; // ツール層で bytes に解決される（ttf/otf）
  bytes?: Uint8Array;
  // 既定 true: シーン内で実際に使う文字だけにサブセットして埋め込む（Inter全量806KB→数KB）。
  // ランタイムからテキストを未知の文字列に差し替える予定があるなら false か文字列
  // （追加で残す文字集合）を指定する
  subset?: boolean | string;
}

// ---- データバインディング（詳細は docs/riv-format.md の Data Binding 節）
export interface DataConverterSpec {
  type: "rangeMapper"; // 数値レンジ変換のみ対応（DataConverterRangeMapper）
  minInput?: number; // 既定 0
  maxInput?: number; // 既定 1
  minOutput?: number; // 既定 0
  maxOutput?: number; // 既定 1
}
export interface DataBindSpec {
  // ArtboardSpec.viewModel 内のプロパティ名。"." 区切りでネストしたViewModel参照を辿れる
  // （例: "profile.name" は viewModel 型プロパティ profile の先にある viewModel の name プロパティ）
  source: string;
  // ShapeSpec.binds[] でのみ必須（どのプロパティに配線するか）。
  // fill.bind / fill.visibleBind / stroke.visibleBind / TextRunSpec.bind は対象が1つに決まっているため不要
  property?: "opacity" | "rotation" | "scaleX" | "scaleY" | "width" | "height" | "x" | "y";
  twoWay?: boolean; // 既定false（ViewModel→ビジュアルの一方向）
  converter?: DataConverterSpec; // 数値レンジ変換（例: health 0-100 を width 0-300 にマップ）
}
export interface DataEnumSpec {
  name: string;
  values: string[]; // key===value（単純な列挙。ローカライズ等の区別が要る場合は非対応）
}
export interface ViewModelPropertySpec {
  name: string;
  type: "number" | "string" | "boolean" | "color" | "trigger" | "enum" | "viewModel" | "list";
  enum?: string; // type: "enum" のとき、dataEnums[].name を指す
  // type: "viewModel" のとき、参照先の ViewModelSpec.name を指す（ネスト構造）。
  // type: "list" では使わない（リスト要素の型はインスタンス側 values で渡す最初の要素から決まる）
  viewModel?: string;
}
export interface ViewModelSpec {
  name: string;
  properties: ViewModelPropertySpec[];
}
export interface ViewModelInstanceSpec {
  name: string;
  viewModel: string; // ViewModelSpec.name
  // プロパティ名 → 初期値。enum型は values 内の文字列、viewModel型は別の ViewModelInstanceSpec.name、
  // list型は ViewModelInstanceSpec.name の配列（全要素が同じViewModelに属する必要あり）を指定
  values?: Record<string, string | number | boolean | string[]>;
}

export interface SceneSpec extends Partial<Omit<ArtboardSpec, "name" | "width" | "height">> {
  artboard?: { name?: string; width: number; height: number }; // 単一アートボード形式
  artboards?: ArtboardSpec[]; // 複数アートボード形式
  fonts?: FontSpec[];
  dataEnums?: DataEnumSpec[];
  viewModels?: ViewModelSpec[];
  viewModelInstances?: ViewModelInstanceSpec[];
}

// ---- 2D行列（内部表現: px = x*xx + y*xy + tx / xx,yx = 第1列） -------------
interface Mat {
  xx: number; yx: number; xy: number; yy: number; tx: number; ty: number;
}
const matIdentity: Mat = { xx: 1, yx: 0, xy: 0, yy: 1, tx: 0, ty: 0 };
function matMul(a: Mat, b: Mat): Mat {
  return {
    xx: a.xx * b.xx + a.xy * b.yx,
    yx: a.yx * b.xx + a.yy * b.yx,
    xy: a.xx * b.xy + a.xy * b.yy,
    yy: a.yx * b.xy + a.yy * b.yy,
    tx: a.xx * b.tx + a.xy * b.ty + a.tx,
    ty: a.yx * b.tx + a.yy * b.ty + a.ty,
  };
}
function matTRS(x: number, y: number, rotRad: number, sx = 1, sy = 1): Mat {
  const c = Math.cos(rotRad), s = Math.sin(rotRad);
  return { xx: c * sx, yx: s * sx, xy: -s * sy, yy: c * sy, tx: x, ty: y };
}
function matApply(m: Mat, x: number, y: number): { x: number; y: number } {
  return { x: x * m.xx + y * m.xy + m.tx, y: x * m.yx + y * m.yy + m.ty };
}

// PNG の IHDR から natural size を読む
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    throw new Error("Not a PNG file");
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: dv.getUint32(16, false), height: dv.getUint32(20, false) };
}

// WAV(RIFF/WAVE) の fmt/data チャンクから sampleRate/channels/durationSeconds を読む（ベストエフォート、AudioAsset のメタデータ用）。
// mp3/ogg/flac 等は null を返す（デコードはランタイム側の音声デコーダが担うため、この情報は必須ではない）
export function wavInfo(bytes: Uint8Array): { sampleRate: number; channels: number; durationSeconds: number } | null {
  if (
    bytes.length < 44 ||
    bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46 || // "RIFF"
    bytes[8] !== 0x57 || bytes[9] !== 0x41 || bytes[10] !== 0x56 || bytes[11] !== 0x45 // "WAVE"
  ) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  let channels = 0, sampleRate = 0, byteRate = 0, dataSize = 0;
  while (pos + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = dv.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      channels = dv.getUint16(body + 2, true);
      sampleRate = dv.getUint32(body + 4, true);
      byteRate = dv.getUint32(body + 8, true);
    } else if (id === "data") {
      dataSize = size;
    }
    pos = body + size + (size % 2); // チャンクは偶数境界にパディング
  }
  if (!sampleRate || !channels) return null;
  return { sampleRate, channels, durationSeconds: byteRate ? dataSize / byteRate : 0 };
}

// #RGB / #RRGGBB / #AARRGGBB → ARGB uint32
export function parseColor(c: string): number {
  let s = c.replace(/^#/, "");
  if (s.length === 3) s = s.split("").map((ch) => ch + ch).join("");
  if (s.length === 6) s = "ff" + s;
  if (!/^[0-9a-f]{8}$/i.test(s)) throw new Error(`Invalid color: ${c} (use #RGB/#RRGGBB/#AARRGGBB)`);
  return Number.parseInt(s, 16) >>> 0;
}

// Rive の BlendMode 列挙値 (Skia SkBlendMode 準拠)
export type BlendModeName =
  | "srcOver" | "screen" | "overlay" | "darken" | "lighten" | "colorDodge" | "colorBurn"
  | "hardLight" | "softLight" | "difference" | "exclusion" | "multiply"
  | "hue" | "saturation" | "color" | "luminosity" | "additive";
export const BLEND_MODE_VALUE: Record<BlendModeName, number> = {
  srcOver: 3, additive: 12, screen: 14, overlay: 15, darken: 16, lighten: 17, colorDodge: 18,
  colorBurn: 19, hardLight: 20, softLight: 21, difference: 22, exclusion: 23,
  multiply: 24, hue: 25, saturation: 26, color: 27, luminosity: 28,
};

export const EASING_BEZIER: Record<string, [number, number, number, number] | null> = {
  hold: null,
  linear: null,
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
  "ease-out-back": [0.34, 1.56, 0.64, 1], // オーバーシュート
  "ease-in-back": [0.36, 0, 0.66, -0.56], // 溜め
  smooth: [0.4, 0, 0.2, 1], // Material standard
  snap: [0.7, 0, 0.1, 1],
  "emphasized-decel": [0.05, 0.7, 0.1, 1], // M3 emphasized decelerate — 入場・到着
  "emphasized-accel": [0.3, 0, 0.8, 0.15], // M3 emphasized accelerate — 退場・離脱
};

// ボーン列上の位置 u（0..本数）を、隣り合う 2 本の重み [values, indices] にする（byte 詰め、tendon は 1 始まり）
function boneBlend(u: number, count: number): [number, number] {
  const c = Math.min(count - 1, Math.max(0, u - 0.5)), i = Math.min(Math.floor(c), Math.max(0, count - 2));
  const b = Math.round(255 * Math.min(1, c - i));
  return b ? [(255 - b) | (b << 8), (i + 1) | ((i + 2) << 8)] : [255, i + 1];
}

// ElasticInterpolator.easingValue: Easing::easeIn=0 / easeOut=1 / easeInOut=2 (rive-runtime)
export const ELASTIC_EASING_VALUE: Record<string, number> = {
  "elastic-in": 0,
  "elastic-out": 1,
  "elastic-in-out": 2,
};
function elasticKey(easing: string, amplitude: number, period: number): string {
  return `${easing}:${amplitude}:${period}`;
}
function customEasingKey(c: [number, number, number, number]): string {
  return `custom:${c.join(",")}`;
}

const PARAMETRIC_PATHS = { rect: "Rectangle", ellipse: "Ellipse", triangle: "Triangle" } as const;
const LOOP_VALUES = { oneShot: 0, loop: 1, pingPong: 2 } as const;

// rive-runtime include/rive/animation/transition_condition_op.hpp
const CONDITION_OPS = { "==": 0, "!=": 1, "<=": 2, ">=": 3, "<": 4, ">": 5 } as const;
// rive-runtime include/rive/listener_type.hpp
const LISTENER_TYPES = { enter: 0, exit: 1, down: 2, up: 3, move: 4, click: 6 } as const;
// テキスト整列（Text alignValue）
const TEXT_ALIGN = { left: 0, right: 1, center: 2 } as const;

// 表にない綴りは黙って別の値にせず止める（プロトタイプ由来の名前も通さない）
function oneOf(table: Record<string, number>, value: string, label: string): number {
  if (!Object.hasOwn(table, value)) throw new Error(`${label} '${value}' is unknown (use ${Object.keys(table).join(", ")})`);
  return table[value];
}

// ---- ビルダー: SceneSpec → WriterObject[] ---------------------------------
export function buildScene(spec: SceneSpec): { objects: WriterObject[]; warnings: string[] } {
  const warnings: string[] = [];
  const objects: WriterObject[] = [{ type: "Backboard", props: {} }];

  // アートボード一覧に正規化（従来の単一形式をサポート）
  const artboards: ArtboardSpec[] = spec.artboards ?? [
    {
      name: spec.artboard?.name,
      width: spec.artboard?.width ?? 400,
      height: spec.artboard?.height ?? 300,
      backgroundColor: spec.backgroundColor,
      bitmapCache: spec.bitmapCache,
      layouts: spec.layouts,
      groups: spec.groups,
      bones: spec.bones,
      constraints: spec.constraints,
      shapes: spec.shapes,
      images: spec.images,
      audio: spec.audio,
      texts: spec.texts,
      nested: spec.nested,
      events: spec.events,
      animations: spec.animations,
      stateMachine: spec.stateMachine,
      viewModel: spec.viewModel,
      viewModelInstance: spec.viewModelInstance,
    },
  ];
  const artboardIndexByName = new Map<string, number>();
  artboards.forEach((ab, i) => artboardIndexByName.set(ab.name ?? `Artboard ${i + 1}`, i));

  // ---- データバインディング: ViewModel/Instance定義 --------------------------
  // ViewModel/ViewModelInstance関連のId参照はいずれも「ファイル全体でのその型の出現順」という
  // グローバル通し番号（docs/riv-format.md の Data Binding 節参照）なので、Backboard直後・
  // アートボードより前に、まとめて一度だけ出す（Artboard境界を跨いでもストリーム位置は無関係）
  const vmIndexByName = new Map<string, number>(); // ViewModelSpec.name → グローバルVM index
  const vmPropIndexByName = new Map<string, Map<string, number>>(); // VM名 → (プロパティ名 → ローカルindex)
  const vmPropTypeByName = new Map<string, Map<string, ViewModelPropertySpec["type"]>>();
  // VM名 → (プロパティ名 → 参照先VM名)。type: "viewModel" のプロパティのみ持つ（ネストパス解決用）
  const vmPropViewModelRefByName = new Map<string, Map<string, string>>();
  const enumIndexByName = new Map<string, number>();
  const enumValuesByName = new Map<string, string[]>();
  // VMインスタンス名 → {所属VMのグローバルindex, そのVM内でのローカルindex}
  const vmInstanceByName = new Map<string, { vmIndex: number; localIndex: number }>();
  // DataConverter系オブジェクト（DataConverterGroupItem/FormulaToken*を除く）のファイル全体での出現順。
  // Backboard直後のこのブロックだけでなく emitArtboard() 内のバインド配線からも増分するため、
  // アートボードを跨いで共有できる buildScene のスコープに置く（docs/riv-format.md 参照）
  let converterIndex = 0;

  for (const de of spec.dataEnums ?? []) {
    enumIndexByName.set(de.name, enumIndexByName.size);
    enumValuesByName.set(de.name, de.values);
    objects.push({ type: "DataEnumCustom", props: { name: de.name } });
    for (const v of de.values) objects.push({ type: "DataEnumValue", props: { key: v, value: v } });
  }

  const VM_PROPERTY_TYPE_OF: Record<ViewModelPropertySpec["type"], string> = {
    number: "ViewModelPropertyNumber",
    string: "ViewModelPropertyString",
    boolean: "ViewModelPropertyBoolean",
    color: "ViewModelPropertyColor",
    trigger: "ViewModelPropertyTrigger",
    enum: "ViewModelPropertyEnumCustom",
    viewModel: "ViewModelPropertyViewModel",
    list: "ViewModelPropertyList",
  };
  // VM名→グローバルindexを先に全部確定させる（VM同士の前方参照を許すため。ViewModel自体の
  // push順は下のループと同じ spec.viewModels 順で行うので、事前採番したindexとストリーム順は一致する）
  for (const vm of spec.viewModels ?? []) vmIndexByName.set(vm.name, vmIndexByName.size);
  for (const vm of spec.viewModels ?? []) {
    objects.push({ type: "ViewModel", props: { name: vm.name } });
    const propIdx = new Map<string, number>();
    const propType = new Map<string, ViewModelPropertySpec["type"]>();
    const propViewModelRef = new Map<string, string>();
    vm.properties.forEach((p, i) => {
      propIdx.set(p.name, i);
      propType.set(p.name, p.type);
      const props: Record<string, unknown> = { name: p.name };
      if (p.type === "enum") {
        if (!p.enum) throw new Error(`viewModel '${vm.name}' property '${p.name}': type "enum" requires "enum"`);
        const enumIdx = enumIndexByName.get(p.enum);
        if (enumIdx === undefined) {
          throw new Error(`viewModel '${vm.name}' property '${p.name}': unknown enum '${p.enum}' (define it in dataEnums)`);
        }
        props.enumId = enumIdx;
      } else if (p.type === "viewModel") {
        if (!p.viewModel) throw new Error(`viewModel '${vm.name}' property '${p.name}': type "viewModel" requires "viewModel"`);
        const refIdx = vmIndexByName.get(p.viewModel);
        if (refIdx === undefined) {
          throw new Error(`viewModel '${vm.name}' property '${p.name}': unknown viewModel '${p.viewModel}'`);
        }
        props.viewModelReferenceId = refIdx;
        propViewModelRef.set(p.name, p.viewModel);
      }
      objects.push({ type: VM_PROPERTY_TYPE_OF[p.type], props });
    });
    vmPropIndexByName.set(vm.name, propIdx);
    vmPropTypeByName.set(vm.name, propType);
    vmPropViewModelRefByName.set(vm.name, propViewModelRef);
  }

  const VM_INSTANCE_VALUE_TYPE_OF: Record<ViewModelPropertySpec["type"], string> = {
    number: "ViewModelInstanceNumber",
    string: "ViewModelInstanceString",
    boolean: "ViewModelInstanceBoolean",
    color: "ViewModelInstanceColor",
    trigger: "ViewModelInstanceTrigger",
    enum: "ViewModelInstanceEnum",
    viewModel: "ViewModelInstanceViewModel",
    list: "ViewModelInstanceList", // 実際には下の分岐で専用形状(ViewModelInstanceListItem付き)を書く。ここは不使用
  };
  // インスタンス名→{所属VM, ローカルindex}を先に全部確定させる（インスタンス同士の前方参照
  // ——例: リストが後で定義されるインスタンスを含む——を許すため。localIndexは「同じVMに属する
  // インスタンスの、spec.viewModelInstances配列内での出現順」で、下のpushループの実際の出現順と一致する）
  for (const inst of spec.viewModelInstances ?? []) {
    const vmIdx = vmIndexByName.get(inst.viewModel);
    if (vmIdx === undefined) throw new Error(`viewModelInstance '${inst.name}': unknown viewModel '${inst.viewModel}'`);
    const localIndex = [...vmInstanceByName.values()].filter((v) => v.vmIndex === vmIdx).length;
    vmInstanceByName.set(inst.name, { vmIndex: vmIdx, localIndex });
  }
  for (const inst of spec.viewModelInstances ?? []) {
    const { vmIndex: vmIdx } = vmInstanceByName.get(inst.name)!;
    const propIdx = vmPropIndexByName.get(inst.viewModel)!;
    const propType = vmPropTypeByName.get(inst.viewModel)!;
    objects.push({ type: "ViewModelInstance", props: { name: inst.name, viewModelId: vmIdx } });
    for (const [propName, rawValue] of Object.entries(inst.values ?? {})) {
      const localPropIdx = propIdx.get(propName);
      if (localPropIdx === undefined) {
        throw new Error(`viewModelInstance '${inst.name}': viewModel '${inst.viewModel}' has no property '${propName}'`);
      }
      const type = propType.get(propName)!;
      if (type === "list") {
        // ViewModelInstanceList自身には要素の値そのものは持たせず、"listSource"（要素の共通ViewModel、
        // グローバルindex）と、直後に並べる ViewModelInstanceListItem 群（ストリーム帰属。
        // instanceListId/order は runtime:false のため書かない）で表す
        if (!Array.isArray(rawValue) || rawValue.some((v) => typeof v !== "string")) {
          throw new Error(`viewModelInstance '${inst.name}': '${propName}' (type list) needs an array of viewModelInstance names`);
        }
        const itemNames = rawValue as string[];
        const itemRefs = itemNames.map((n) => {
          const r = vmInstanceByName.get(n);
          if (!r) throw new Error(`viewModelInstance '${inst.name}': list '${propName}' references unknown viewModelInstance '${n}'`);
          return r;
        });
        if (itemRefs.length === 0) {
          throw new Error(`viewModelInstance '${inst.name}': list '${propName}' needs at least one item`);
        }
        const listSource = itemRefs[0].vmIndex;
        if (itemRefs.some((r) => r.vmIndex !== listSource)) {
          throw new Error(`viewModelInstance '${inst.name}': list '${propName}' items must all belong to the same viewModel`);
        }
        objects.push({ type: "ViewModelInstanceList", props: { viewModelPropertyId: localPropIdx, listSource } });
        itemNames.forEach((n, i) => {
          objects.push({
            type: "ViewModelInstanceListItem",
            props: { name: `${i}`, viewModelId: itemRefs[i].vmIndex, viewModelInstanceId: itemRefs[i].localIndex },
          });
        });
        continue;
      }
      let propertyValue: unknown;
      if (type === "color") {
        propertyValue = parseColor(String(rawValue));
      } else if (type === "enum") {
        const vmSpec = spec.viewModels!.find((v) => v.name === inst.viewModel)!;
        const propSpec = vmSpec.properties.find((p) => p.name === propName)!;
        const values = enumValuesByName.get(propSpec.enum!) ?? [];
        const idx = values.indexOf(String(rawValue));
        if (idx < 0) {
          throw new Error(`viewModelInstance '${inst.name}': '${rawValue}' is not a value of enum '${propSpec.enum}' (${values.join(", ")})`);
        }
        propertyValue = idx;
      } else if (type === "viewModel") {
        const refName = String(rawValue);
        const refInst = vmInstanceByName.get(refName);
        if (!refInst) {
          throw new Error(`viewModelInstance '${inst.name}': '${propName}' references unknown viewModelInstance '${refName}'`);
        }
        propertyValue = refInst.localIndex;
      } else {
        propertyValue = rawValue;
      }
      // playbackValueはエディタの「実行中の一時値」用フィールドだが、念のためpropertyValueと
      // 同じ値を書いておく（片方しか読まれない/初期化ロジックが違う場合への保険。挙動未確定 — 検証中）。
      // ViewModelInstanceViewModel だけは playbackValue フィールド自体を持たない（defs.json実測）ので除外
      const extraProps = type === "viewModel" ? {} : { playbackValue: propertyValue };
      objects.push({
        type: VM_INSTANCE_VALUE_TYPE_OF[type],
        props: { viewModelPropertyId: localPropIdx, propertyValue, ...extraProps },
      });
    }
  }

  // ---- アセット（フォント → 画像の順。assetId/fontAssetId = 出現順） -------
  const assetIndexOf = new Map<string, number>(); // "font:<id>" / "audio:<id>" → index
  const imageAssetOf = new Map<object, number>();
  let assetCount = 0;
  for (const font of spec.fonts ?? []) {
    if (!font.bytes) throw new Error(`Font '${font.id}' has no bytes (path unresolved?)`);
    let bytes = font.bytes;
    if (font.subset !== false) {
      // このフォントを参照する全テキストランの文字を収集してサブセット
      let used = typeof font.subset === "string" ? font.subset : "";
      const defaultFontId = spec.fonts?.[0]?.id;
      for (const ab of artboards) {
        for (const t of ab.texts ?? []) {
          for (const run of t.runs) {
            if ((run.font ?? defaultFontId) === font.id) used += run.text;
          }
        }
      }
      if (used.length) {
        try {
          const sub = subsetTtf(font.bytes, used);
          if (sub.length < font.bytes.length) bytes = sub;
        } catch (e) {
          warnings.push(`font '${font.id}': subsetting failed (${e instanceof Error ? e.message : e}) — embedding full font`);
        }
      }
    }
    assetIndexOf.set(`font:${font.id}`, assetCount++);
    objects.push({ type: "FontAsset", props: { name: font.id } });
    objects.push({ type: "FileAssetContents", props: { bytes } });
  }
  for (const ab of artboards) {
    for (const img of ab.images ?? []) {
      if (!img.bytes) throw new Error(`Image '${img.id}' has no bytes (pngPath unresolved?)`);
      const dims = pngSize(img.bytes);
      imageAssetOf.set(img, assetCount++);
      objects.push({ type: "ImageAsset", props: { name: img.id, width: dims.width, height: dims.height } });
      objects.push({ type: "FileAssetContents", props: { bytes: img.bytes } });
    }
  }
  const paintAssetOf = new Map<PaintImageSpec, number>();
  const paintAssetByHash = new Map<string, number>();
  const hashOfBytes = new Map<Uint8Array, string>(); // 同じバイト列を図形の数だけハッシュしない
  for (const ab of artboards) {
    for (const img of paintImagesOf(ab.shapes ?? [])) {
      if (!img.bytes) throw new Error(`fill/stroke image needs pngPath (artboard '${ab.name ?? "Artboard"}')`);
      let hash = hashOfBytes.get(img.bytes);
      if (hash === undefined) hashOfBytes.set(img.bytes, (hash = createHash("sha1").update(img.bytes).digest("hex")));
      let index = paintAssetByHash.get(hash);
      if (index === undefined) {
        index = assetCount++;
        paintAssetByHash.set(hash, index);
        const dims = pngSize(img.bytes);
        objects.push({ type: "ImageAsset", props: { name: `paint-${hash.slice(0, 8)}`, width: dims.width, height: dims.height } });
        objects.push({ type: "FileAssetContents", props: { bytes: img.bytes } });
      }
      paintAssetOf.set(img, index);
    }
  }
  for (const ab of artboards) {
    for (const clip of ab.audio ?? []) {
      if (!clip.bytes) throw new Error(`Audio '${clip.id}' has no bytes (path unresolved?)`);
      assetIndexOf.set(`audio:${clip.id}`, assetCount++);
      const props: Record<string, unknown> = { name: clip.id };
      const meta = wavInfo(clip.bytes);
      if (meta) {
        props.sampleRate = meta.sampleRate;
        props.channels = meta.channels;
        props.durationSeconds = meta.durationSeconds;
      }
      objects.push({ type: "AudioAsset", props });
      objects.push({ type: "FileAssetContents", props: { bytes: clip.bytes } });
    }
  }

  // ---- 各アートボードを出力 -------------------------------------------------
  for (const ab of artboards) {
    emitArtboard(ab);
  }
  return { objects, warnings };

  function emitArtboard(ab: ArtboardSpec): void {
    let localIndex = 0;
    const parentOfLocal = new Map<number, number>(); // マスクの循環検査用
    const push = (obj: WriterObject): number => {
      objects.push(obj);
      const id = ++localIndex;
      if (typeof obj.props.parentId === "number") parentOfLocal.set(id, obj.props.parentId);
      return id;
    };
    // DataBind/DataBindContext は Component を継承しない（defs.json: DataBind.extends = null）ため、
    // rive-runtime の ArtboardImporter::addDataBind() は addComponent()（=ID消費経路）を通らない。
    // ここで push() と同じくlocalIndexを進めてしまうと、このDataBindContextより後に出すオブジェクトの
    // parentId が実際の(ランタイム側の)ローカルindexと1つズレて、親子関係が壊れる
    // （2026-09-15判明。数値バインドだけ描画が消えていた真因はこれで、Rive公式ランタイム側の不具合ではなかった）
    const pushNoId = (obj: WriterObject): void => {
      objects.push(obj);
    };

    const artboardVmProps: Record<string, unknown> = {};
    if (ab.viewModel) {
      const vmIdx = vmIndexByName.get(ab.viewModel);
      if (vmIdx === undefined) throw new Error(`artboard '${ab.name}': unknown viewModel '${ab.viewModel}'`);
      let instLocalIndex: number;
      if (ab.viewModelInstance) {
        const inst = vmInstanceByName.get(ab.viewModelInstance);
        if (!inst || inst.vmIndex !== vmIdx) {
          throw new Error(`artboard '${ab.name}': viewModelInstance '${ab.viewModelInstance}' does not belong to viewModel '${ab.viewModel}'`);
        }
        instLocalIndex = inst.localIndex;
      } else {
        const first = [...vmInstanceByName.values()].find((v) => v.vmIndex === vmIdx);
        if (!first) throw new Error(`artboard '${ab.name}': viewModel '${ab.viewModel}' has no instances (define one in viewModelInstances)`);
        instLocalIndex = first.localIndex;
      }
      artboardVmProps.viewModelId = vmIdx;
      artboardVmProps.viewModelInstanceId = instLocalIndex;
    }
    const artboardObject: WriterObject = {
      type: "Artboard",
      props: { name: ab.name ?? "Artboard", width: ab.width, height: ab.height, ...artboardVmProps },
    };
    objects.push(artboardObject);

    // データバインディング: 直前に push したオブジェクトに propKey を配線する。
    // DataBindContext.target は「ストリーム上でこのDataBindContextの直前にある非DataBindオブジェクト」で
    // 決まる（docs/riv-format.md）ため、対象オブジェクトを push した直後、他のオブジェクトを push する前に
    // 呼ぶこと。DataBindContext自身は DataBind系（判定対象から除外）なので複数個連続させてよい
    const BIND_PROP_KEYS: Record<string, { type: string; prop: string }> = {
      x: { type: "Node", prop: "x" },
      y: { type: "Node", prop: "y" },
      rotation: { type: "TransformComponent", prop: "rotation" },
      scaleX: { type: "TransformComponent", prop: "scaleX" },
      scaleY: { type: "TransformComponent", prop: "scaleY" },
      opacity: { type: "WorldTransformComponent", prop: "opacity" },
    };
    // sourcePathIds の意味（DataContext::tryGetViewModelProperty()、docs/riv-format.md参照）:
    // [0]=ルートVMのグローバルindex（検証用）、中間要素=viewModel型プロパティを辿るローカルindex、
    // 末尾=リーフプロパティのローカルindex。"." 区切りのsourceを1要素ずつ辿って組み立てる
    const resolveSourcePath = (rootVm: string, sourcePath: string): number[] => {
      const vmIdx = vmIndexByName.get(rootVm)!;
      const segments = sourcePath.split(".");
      const path: number[] = [vmIdx];
      let curVm = rootVm;
      segments.forEach((seg, i) => {
        const propIdx = vmPropIndexByName.get(curVm)?.get(seg);
        if (propIdx === undefined) {
          throw new Error(`bind source '${sourcePath}': property '${seg}' not found on viewModel '${curVm}'`);
        }
        path.push(propIdx);
        if (i < segments.length - 1) {
          const propType = vmPropTypeByName.get(curVm)?.get(seg);
          if (propType !== "viewModel") {
            throw new Error(`bind source '${sourcePath}': '${seg}' is not a nested viewModel property (needed to continue the path)`);
          }
          curVm = vmPropViewModelRefByName.get(curVm)!.get(seg)!;
        }
      });
      return path;
    };
    // 数値レンジ変換コンバータを必要なら書き出し、DataBind.converterId用のグローバルindexを返す。
    // converterId は「ファイル全体でのDataConverter系オブジェクトの出現順」（runtime:falseな targetId
    // とは異なり実際にファイルへ書かれる数値なので、参照する側より前に必ず出しておく必要がある）。
    // 呼び出し側は配線対象オブジェクトを push する前に呼ぶこと（対象の直前に来るとDataBindContextの
    // target-adjacency解決を壊すため。詳細は docs/riv-format.md）
    const emitConverterIfNeeded = (bind: DataBindSpec): number | undefined => {
      if (!bind.converter) return undefined;
      const idx = converterIndex++;
      const c = bind.converter;
      pushNoId({
        type: "DataConverterRangeMapper",
        props: {
          minInput: c.minInput ?? 0, maxInput: c.maxInput ?? 1,
          minOutput: c.minOutput ?? 0, maxOutput: c.maxOutput ?? 1,
        },
      });
      return idx;
    };
    const emitDataBind = (propKey: { type: string; prop: string }, bind: DataBindSpec, converterId?: number): void => {
      if (!ab.viewModel) throw new Error(`bind on '${propKey.prop}' requires the artboard to declare 'viewModel'`);
      const sourcePathIds = resolveSourcePath(ab.viewModel, bind.source);
      pushNoId({
        type: "DataBindContext",
        props: {
          propertyKey: resolveProp(propKey.type, propKey.prop).key,
          flags: bind.twoWay ? 0b10 : 0,
          sourcePathIds: encodeVaruintList(sourcePathIds),
          ...(converterId !== undefined ? { converterId } : {}),
        },
      });
    };

    // レイアウト指定時のみオブジェクトを増やす。非指定のレガシー出力は一切変更しない。
    const layoutIds = new Map<string, number>();
    if (ab.layouts?.length) {
      // YGUnitPoint=1。7.0 のエディタ書き出しに合わせ、各辺と gap の単位も明示する。
      const pointUnits = {
        marginLeftUnitsValue: 1, marginRightUnitsValue: 1,
        marginTopUnitsValue: 1, marginBottomUnitsValue: 1,
        paddingLeftUnitsValue: 1, paddingRightUnitsValue: 1,
        paddingTopUnitsValue: 1, paddingBottomUnitsValue: 1,
        gapHorizontalUnitsValue: 1, gapVerticalUnitsValue: 1,
      };
      // LayoutScaleType::fixed=0。Artboard自身にも styleId が必要。
      const fixedStyle = {
        ...pointUnits,
        layoutWidthScaleType: 0, layoutHeightScaleType: 0,
        widthUnitsValue: 1, heightUnitsValue: 1,
      };
      artboardObject.props.styleId = push({
        type: "LayoutComponentStyle",
        props: { parentId: 0, ...fixedStyle, flexDirectionValue: 0, layoutAlignmentType: 0 },
      });
      const occupied = new Set([
        ...(ab.groups ?? []), ...(ab.bones ?? []), ...(ab.shapes ?? []),
        ...(ab.images ?? []), ...(ab.texts ?? []), ...(ab.nested ?? []),
      ].map((item) => item.id));
      const alignIndex = { start: 0, center: 1, end: 2 } as const;
      for (const l of ab.layouts) {
        if (!l.id || layoutIds.has(l.id) || occupied.has(l.id)) {
          throw new Error(`Layout id '${l.id}' is empty or duplicated`);
        }
        for (const axis of ["width", "height"] as const) {
          const mode = l[axis === "width" ? "widthMode" : "heightMode"] ?? "fixed";
          const size = l[axis];
          if (size === undefined && (mode === "fixed" || mode === "percent")) {
            throw new Error(`Layout '${l.id}' ${axis} is required for ${mode} sizing`);
          }
          if (size !== undefined && (!Number.isFinite(size) || size < 0)) {
            throw new Error(`Layout '${l.id}' ${axis} must be a non-negative finite number`);
          }
          const weight = l[axis === "width" ? "widthWeight" : "heightWeight"];
          if (weight !== undefined && (!Number.isFinite(weight) || weight <= 0 || mode !== "fill")) {
            throw new Error(`Layout '${l.id}' ${axis}Weight requires fill sizing and a positive finite number`);
          }
        }
        for (const [key, value] of Object.entries({ gap: l.gap, padding: l.padding, margin: l.margin })) {
          const entries = typeof value === "number" ? [[key, value]] : Object.entries(value ?? {});
          for (const [edge, amount] of entries) {
            if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
              throw new Error(`Layout '${l.id}' ${key}.${edge} must be a non-negative finite number`);
            }
          }
        }
        const parentId = l.parent === undefined ? 0 : layoutIds.get(l.parent);
        if (parentId === undefined) {
          throw new Error(`Layout '${l.id}' parent '${l.parent}' must precede its child`);
        }
        const dir = l.direction ?? "column";
        const main = l.justifyContent ?? "start";
        const cross = alignIndex[l.alignItems ?? "start"];
        const alignment = main === "space-between" ? 9 + cross
          : dir === "row" ? cross * 3 + alignIndex[main]
          : alignIndex[main] * 3 + cross;
        const component: WriterObject = {
          type: "LayoutComponent",
          props: {
            name: l.id, parentId, width: l.width ?? 0, height: l.height ?? 0,
            ...(l.widthWeight !== undefined ? { fractionalWidth: l.widthWeight } : {}),
            ...(l.heightWeight !== undefined ? { fractionalHeight: l.heightWeight } : {}),
          },
        };
        const id = push(component);
        layoutIds.set(l.id, id);
        const sizeMode = (mode: "fixed" | "percent" | "auto" | "fill") =>
          mode === "percent" ? { scale: 0, units: 2 } :
          mode === "fill" ? { scale: 1, units: 3 } :
          { scale: 2, units: 3 };
        const widthMode = l.widthMode && l.widthMode !== "fixed" ? sizeMode(l.widthMode) : null;
        const heightMode = l.heightMode && l.heightMode !== "fixed" ? sizeMode(l.heightMode) : null;
        const edgeProps = (
          prefix: "margin" | "padding",
          value?: number | { left?: number; right?: number; top?: number; bottom?: number },
        ): Record<string, number> => {
          if (value === undefined) return {};
          const edges = typeof value === "number"
            ? { left: value, right: value, top: value, bottom: value } : value;
          return Object.fromEntries(Object.entries(edges).map(([side, amount]) =>
            [prefix + side[0].toUpperCase() + side.slice(1), amount as number]));
        };
        component.props.styleId = push({
          type: "LayoutComponentStyle",
          props: {
            parentId: id, ...fixedStyle,
            flexDirectionValue: dir === "row" ? 2 : 0,
            layoutAlignmentType: alignment,
            ...(l.wrap ? { flexWrapValue: 1 } : {}),
            ...(typeof l.gap === "number" ? { gapHorizontal: l.gap, gapVertical: l.gap } :
              l.gap ? {
                ...(l.gap.horizontal !== undefined ? { gapHorizontal: l.gap.horizontal } : {}),
                ...(l.gap.vertical !== undefined ? { gapVertical: l.gap.vertical } : {}),
              } : {}),
            ...edgeProps("padding", l.padding),
            ...edgeProps("margin", l.margin),
            ...(widthMode ? { layoutWidthScaleType: widthMode.scale, widthUnitsValue: widthMode.units } : {}),
            ...(heightMode ? { layoutHeightScaleType: heightMode.scale, heightUnitsValue: heightMode.units } : {}),
          },
        });
        if (l.fillColor !== undefined) {
          const fill = push({ type: "Fill", props: { parentId: id } });
          push({ type: "SolidColor", props: { parentId: fill, colorValue: parseColor(l.fillColor) } });
        }
      }
    }

    // グループ（ボーン親のものはボーン定義後に遅延emit）
    const groupIds = new Map<string, number>();
    const boneIds = new Map<string, number>();
    const worldOf = new Map<string, Mat>();
    // 前方参照の解決を全drawable出力後に行うための遅延リスト
    const soloFixups: Array<{ objIndex: number; active?: string; groupId: string }> = [];
    const pendingClips: Array<{ nodeId: number; source: string; owner: string }> = [];
    const pendingMasks: Array<{ nodeId: number; mask: MaskSpec; owner: string }> = [];
    const emitGroup = (g: GroupSpec): void => {
      let parentLocal = 0;
      let parentWorld = matIdentity;
      if (g.parent !== undefined) {
        const pid = groupIds.get(g.parent) ?? boneIds.get(g.parent);
        if (pid === undefined) {
          throw new Error(`Group '${g.id}' parent '${g.parent}' not found (define groups/bones before use)`);
        }
        parentLocal = pid;
        parentWorld = worldOf.get(g.parent)!;
      }
      const props: Record<string, unknown> = { name: g.id, parentId: parentLocal, x: g.x, y: g.y };
      if (g.rotation) props.rotation = (g.rotation * Math.PI) / 180;
      if (g.opacity !== undefined) props.opacity = g.opacity;
      if (g.scaleX !== undefined) props.scaleX = g.scaleX;
      if (g.scaleY !== undefined) props.scaleY = g.scaleY;
      worldOf.set(g.id, matMul(parentWorld, matTRS(g.x, g.y, ((g.rotation ?? 0) * Math.PI) / 180, g.scaleX ?? 1, g.scaleY ?? 1)));
      const gid = push({ type: g.solo ? "Solo" : "Node", props });
      groupIds.set(g.id, gid);
      if (g.solo) soloFixups.push({ objIndex: objects.length - 1, active: g.active, groupId: g.id });
      if (g.clipBy) pendingClips.push({ nodeId: gid, source: g.clipBy, owner: g.id });
      if (g.mask) pendingMasks.push({ nodeId: gid, mask: g.mask, owner: g.id });
    };
    const boneNames = new Set((ab.bones ?? []).map((b) => b.id));
    const deferredGroups: GroupSpec[] = [];
    for (const g of ab.groups ?? []) {
      if (
        g.parent !== undefined &&
        (boneNames.has(g.parent) || deferredGroups.some((d) => d.id === g.parent))
      ) {
        deferredGroups.push(g);
      } else {
        emitGroup(g);
      }
    }

    // ボーン
    const boneLength = new Map<string, number>();
    for (const b of ab.bones ?? []) {
      const rotRad = ((b.rotation ?? 0) * Math.PI) / 180;
      if (boneIds.has(b.parent)) {
        const props: Record<string, unknown> = { name: b.id, parentId: boneIds.get(b.parent)!, length: b.length };
        if (b.rotation) props.rotation = rotRad;
        const parentWorld = worldOf.get(b.parent)!;
        worldOf.set(b.id, matMul(parentWorld, matMul(matTRS(boneLength.get(b.parent)!, 0, 0), matTRS(0, 0, rotRad))));
        boneIds.set(b.id, push({ type: "Bone", props }));
      } else {
        const parentGroup = groupIds.get(b.parent);
        if (parentGroup === undefined) throw new Error(`Bone '${b.id}' parent group '${b.parent}' not found`);
        const props: Record<string, unknown> = {
          name: b.id, parentId: parentGroup, x: b.x ?? 0, y: b.y ?? 0, length: b.length,
        };
        if (b.rotation) props.rotation = rotRad;
        const parentWorld = worldOf.get(b.parent)!;
        worldOf.set(b.id, matMul(parentWorld, matTRS(b.x ?? 0, b.y ?? 0, rotRad)));
        boneIds.set(b.id, push({ type: "RootBone", props }));
      }
      boneLength.set(b.id, b.length);
    }
    for (const g of deferredGroups) emitGroup(g);

    // コンストレイント（IK。followPath はシェイプ出力後に遅延emit）
    for (const c of ab.constraints ?? []) {
      if (c.type === "followPath") continue;
      if (c.type !== "ik") throw new Error(`Unsupported constraint type '${c.type}'`);
      if (!c.bone || !c.target) throw new Error(`ik constraint needs 'bone' and 'target'`);
      const bone = boneIds.get(c.bone);
      if (bone === undefined) throw new Error(`IK bone '${c.bone}' not found`);
      const target = groupIds.get(c.target);
      if (target === undefined) throw new Error(`IK target group '${c.target}' not found`);
      const props: Record<string, unknown> = {
        parentId: bone,
        targetId: target,
        parentBoneCount: c.parentBoneCount ?? 1,
      };
      if (c.invertDirection) props.invertDirection = true;
      if (c.strength !== undefined) props.strength = c.strength;
      push({ type: "IKConstraint", props });
    }

    const parentOf = (parent?: string): number => {
      if (parent === undefined) return 0;
      const pid = layoutIds.get(parent) ?? groupIds.get(parent) ?? boneIds.get(parent);
      if (pid === undefined) {
        throw new Error(`Parent '${parent}' not found. Groups: ${[...groupIds.keys()].join(", ") || "-"} / Bones: ${[...boneIds.keys()].join(", ") || "-"}`);
      }
      return pid;
    };

    const shapeIds = new Map<string, number>();
    const fillColorIds = new Map<string, number>();
    const strokeIds = new Map<string, number>();
    const strokeColorIds = new Map<string, number>();
    // 頂点の種類は持てるプロパティが違うので、トラックの有無を見てから選ぶ
    const vertexTracks = new Set((ab.animations ?? []).flatMap((a) => a.tracks.map((t) => `${t.target}|${t.property}`)));
    // rect/ellipse/triangleの実体である Rectangle/Ellipse/Triangle（ParametricPath）のid。
    // width/height は Shape 自身ではなくこちらが持つ別プロパティ（ParametricPath.width/height、
    // key=20/21）— Shape 側の LayoutComponent.width/height（key=7/8）を書いても描画サイズには
    // 反映されない。polygon はこの概念が無い（複数PointsPathに分かれる）ため含めない
    const pathIds = new Map<string, number>();
    const trimIds = new Map<string, number>();
    const followIds = new Map<string, number>();
    const imageIds = new Map<string, number>();
    const textIds = new Map<string, number>();
    const nestedIds = new Map<string, number>();
    const eventIds = new Map<string, number>();
    const vertexIds = new Map<string, number>();
    // #p<subpathIndex>_<pointIndex> ターゲットの頂点実タイプ（rotation等のpropertyKey解決に必要。
    // CubicMirroredVertex/CubicAsymmetricVertex/CubicDetachedVertex でキーが異なるため）
    const vertexTypes = new Map<string, string>();

    const emitImage = (img: ImageSpec): void => {
      const imgProps: Record<string, unknown> = {
        name: img.id,
        parentId: parentOf(img.parent),
        x: img.x,
        y: img.y,
        assetId: imageAssetOf.get(img),
      };
      if (img.scale !== undefined) {
        imgProps.scaleX = img.scale;
        imgProps.scaleY = img.scale;
      }
      if (img.rotation) imgProps.rotation = (img.rotation * Math.PI) / 180;
      if (img.opacity !== undefined) imgProps.opacity = img.opacity;
      const image = push({ type: "Image", props: imgProps });
      imageIds.set(img.id, image);
      if (img.clipBy) pendingClips.push({ nodeId: image, source: img.clipBy, owner: img.id });
      if (img.mask) pendingMasks.push({ nodeId: image, mask: img.mask, owner: img.id });

      if (img.mesh) {
        const dims = pngSize(img.bytes!);
        const cols = img.mesh.columns ?? 6;
        const rows = img.mesh.rows ?? 6;
        const tris: number[] = [];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const tl = r * (cols + 1) + c;
            const tr = tl + 1;
            const bl = tl + (cols + 1);
            const br = bl + 1;
            tris.push(tl, bl, tr, tr, bl, br);
          }
        }
        // ランタイム (Mesh::decodeTriangleIndexBytes) は varuint の列として読む。uint16 固定長だと 128 頂点以上で崩れる
        const triWriter = new BinaryWriter();
        for (const t of tris) triWriter.varuint(t);
        const triBytes = triWriter.bytes();
        const mesh = push({ type: "Mesh", props: { parentId: image, triangleIndexBytes: triBytes } });

        const skinBones = img.mesh.bones ?? [];
        let imageWorld: Mat | null = null;
        if (skinBones.length > 0) {
          const parentWorld = img.parent !== undefined ? worldOf.get(img.parent) ?? matIdentity : matIdentity;
          imageWorld = matMul(
            parentWorld,
            matTRS(img.x, img.y, ((img.rotation ?? 0) * Math.PI) / 180, img.scale ?? 1, img.scale ?? 1)
          );
          for (const bid of skinBones) {
            if (!boneIds.has(bid)) throw new Error(`Skin bone '${bid}' not found. Bones: ${[...boneIds.keys()].join(", ")}`);
          }
        }
        // 距離ベース自動ウェイト（最寄り2ボーン、4乗減衰、byteパック、tendonは1-based）
        const weightFor = (lx: number, ly: number): { values: number; indices: number } => {
          const p = matApply(imageWorld!, lx, ly);
          const dists = skinBones.map((bid, i) => {
            const w = worldOf.get(bid)!;
            const o = matApply(w, 0, 0);
            const t = matApply(w, boneLength.get(bid)!, 0);
            const dx = t.x - o.x, dy = t.y - o.y;
            const len2 = dx * dx + dy * dy || 1;
            const s = Math.max(0, Math.min(1, ((p.x - o.x) * dx + (p.y - o.y) * dy) / len2));
            const qx = o.x + s * dx - p.x, qy = o.y + s * dy - p.y;
            return { i, d: Math.hypot(qx, qy) };
          }).sort((a, b) => a.d - b.d);
          if (dists.length === 1) return { values: 255, indices: dists[0].i + 1 };
          const [a, b] = dists;
          const wa = 1 / Math.pow(a.d + 1, 4), wb = 1 / Math.pow(b.d + 1, 4);
          const va = Math.round((255 * wa) / (wa + wb));
          return {
            values: (va & 0xff) | ((255 - va) << 8),
            indices: (a.i + 1) | ((b.i + 1) << 8),
          };
        };

        for (let r = 0; r <= rows; r++) {
          for (let c = 0; c <= cols; c++) {
            const u = c / cols;
            const v = r / rows;
            const lx = (u - 0.5) * dims.width;
            const ly = (v - 0.5) * dims.height;
            const id = push({ type: "MeshVertex", props: { parentId: mesh, x: lx, y: ly, u, v } });
            vertexIds.set(`${img.id}#v${r}_${c}`, id);
            if (skinBones.length > 0) {
              const wv = weightFor(lx, ly);
              push({ type: "Weight", props: { parentId: id, values: wv.values, indices: wv.indices } });
            }
          }
        }
        if (skinBones.length > 0 && imageWorld) {
          // Rive行列プロパティは列ベクトル命名（xx,xy=第1列）— 内部Matとxy↔yxを入れ替えて書く
          const skin = push({
            type: "Skin",
            props: {
              parentId: mesh,
              xx: imageWorld.xx, xy: imageWorld.yx, yx: imageWorld.xy,
              yy: imageWorld.yy, tx: imageWorld.tx, ty: imageWorld.ty,
            },
          });
          for (const bid of skinBones) {
            const w = worldOf.get(bid)!;
            push({
              type: "Tendon",
              props: {
                parentId: skin, boneId: boneIds.get(bid)!,
                xx: w.xx, xy: w.yx, yx: w.xy, yy: w.yy, tx: w.tx, ty: w.ty,
              },
            });
          }
        }
      }
    };

    const emitShape = (s: ShapeSpec): void => {
      const shapeProps: Record<string, unknown> = { name: s.id, parentId: parentOf(s.parent), x: s.x, y: s.y };
      if (s.rotation) shapeProps.rotation = (s.rotation * Math.PI) / 180;
      if (s.scaleX !== undefined && s.scaleX !== 1) shapeProps.scaleX = s.scaleX;
      if (s.scaleY !== undefined && s.scaleY !== 1) shapeProps.scaleY = s.scaleY;
      if (s.opacity !== undefined) shapeProps.opacity = s.opacity;
      if (s.blendMode && s.blendMode !== "srcOver") shapeProps.blendModeValue = BLEND_MODE_VALUE[s.blendMode];
      if (s.additiveAmount !== undefined) {
        if (s.blendMode !== "additive") throw new Error(`shape '${s.id}': additiveAmount needs blendMode "additive"`);
        shapeProps.additiveAmount = Math.round(Math.min(1, Math.max(0, s.additiveAmount)) * 255);
      }
      if (s.blendMode === "additive" && !ab.backgroundColor) {
        warnings.push(`shape '${s.id}': additive blending draws nothing over a transparent artboard — set backgroundColor`);
      }
      // Shape自身が持つプロパティ（Node/TransformComponent/WorldTransformComponent由来）。
      // width/heightはShapeではなく描画サイズを決めるパス側（Rectangle等）のParametricPathが
      // 持つ別プロパティなので、ここでは扱わない（パス側 push 直後で別途扱う）
      const SHAPE_BIND_PROPS = new Set(["opacity", "rotation", "scaleX", "scaleY", "x", "y"]);
      const widthHeightBinds: DataBindSpec[] = [];
      const shapeBinds: Array<{ propKey: { type: string; prop: string }; bind: DataBindSpec; converterId?: number }> = [];
      for (const b of s.binds ?? []) {
        if (!b.property) throw new Error(`shape '${s.id}': binds[] entries need a 'property' (opacity/rotation/scaleX/scaleY/width/height/x/y)`);
        if (b.property === "width" || b.property === "height") {
          widthHeightBinds.push(b);
          continue;
        }
        if (!SHAPE_BIND_PROPS.has(b.property)) throw new Error(`shape '${s.id}': unsupported bind property '${b.property}'`);
        // コンバータはターゲット（Shape自身）より前に出す必要がある（target-adjacency解決を壊さないため）
        const converterId = emitConverterIfNeeded(b);
        shapeBinds.push({ propKey: BIND_PROP_KEYS[b.property], bind: b, converterId });
      }
      const shape = push({ type: "Shape", props: shapeProps });
      shapeIds.set(s.id, shape);
      for (const sb of shapeBinds) emitDataBind(sb.propKey, sb.bind, sb.converterId);

      if (s.clipBy) pendingClips.push({ nodeId: shape, source: s.clipBy, owner: s.id });
      if (s.mask) pendingMasks.push({ nodeId: shape, mask: s.mask, owner: s.id });

      const pathNodeIds = new Map<string, number>();
      for (const n of s.pathNodes ?? []) {
        const id = push({ type: "Node", props: { name: n.id, parentId: n.parent === undefined ? shape : pathNodeIds.get(n.parent)!, x: n.x, y: n.y } });
        pathNodeIds.set(n.id, id);
        groupIds.set(n.id, id);
      }

      if (s.type === "polygon") {
        const subpaths = s.subpaths ?? (s.points ? [{ closed: s.closed, points: s.points }] : []);
        if (!subpaths.length || subpaths.some((sp) => sp.points.length < 2))
          throw new Error(`polygon '${s.id}' needs points (>=2 per subpath)`);
        subpaths.forEach((sp, subpathIndex) => {
          const parentId = "node" in sp && sp.node !== undefined ? pathNodeIds.get(sp.node)! : shape;
          const path = push({ type: "PointsPath", props: { parentId, isClosed: sp.closed ?? s.closed ?? true } });
          const skin = "skin" in sp ? sp.skin : undefined;
          sp.points.forEach((p, pointIndex) => {
            const vertexKey = `${s.id}#p${subpathIndex}_${pointIndex}`;
            let vid: number;
            let vtype: string;
            if (p.cubic) {
              const rotation = (p.cubic.rotation * Math.PI) / 180;
              const inDistance = p.cubic.inDistance ?? p.cubic.distance ?? 0;
              const outDistance = p.cubic.outDistance ?? p.cubic.distance ?? 0;
              const keyed = (...props: string[]) => props.some((q) => vertexTracks.has(`${vertexKey}|${q}`));
              if (p.cubic.inRotation !== undefined || keyed("inRotation", "outRotation")) {
                vtype = "CubicDetachedVertex";
                vid = push({
                  type: vtype,
                  props: {
                    parentId: path, x: p.x, y: p.y,
                    inRotation: p.cubic.inRotation !== undefined ? (p.cubic.inRotation * Math.PI) / 180 : rotation + Math.PI, inDistance,
                    outRotation: rotation, outDistance,
                  },
                });
              } else if (inDistance === outDistance && !keyed("inDistance", "outDistance")) {
                vtype = "CubicMirroredVertex";
                vid = push({
                  type: vtype,
                  props: { parentId: path, x: p.x, y: p.y, rotation, distance: inDistance },
                });
              } else {
                vtype = "CubicAsymmetricVertex";
                vid = push({
                  type: vtype,
                  props: { parentId: path, x: p.x, y: p.y, rotation, inDistance, outDistance },
                });
              }
            } else {
              vtype = "StraightVertex";
              vid = push({
                type: vtype,
                props: { parentId: path, x: p.x, y: p.y, ...(p.radius ? { radius: p.radius } : {}) },
              });
            }
            vertexIds.set(vertexKey, vid);
            vertexTypes.set(vertexKey, vtype);
            if (skin) {
              const [values, indices] = boneBlend(skin.at[pointIndex], skin.bones.length);
              push({ type: "CubicWeight", props: { parentId: vid, values, indices, inValues: values, inIndices: indices, outValues: values, outIndices: indices } });
            }
          });
          if (skin) {
            const world = matMul(s.parent === undefined ? matIdentity : worldOf.get(s.parent)!, matTRS(s.x, s.y, 0));
            const matrix = (m: Mat) => ({ xx: m.xx, xy: m.yx, yx: m.xy, yy: m.yy, tx: m.tx, ty: m.ty });
            const skinId = push({ type: "Skin", props: { parentId: path, ...matrix(world) } });
            for (const bone of skin.bones) push({ type: "Tendon", props: { parentId: skinId, boneId: boneIds.get(bone)!, ...matrix(worldOf.get(bone)!) } });
          }
        });
      } else {
        if (!Object.hasOwn(PARAMETRIC_PATHS, s.type)) throw new Error(`shape '${s.id}': type '${s.type}' is unknown (use rect, ellipse, triangle, polygon)`);
        const typeName = PARAMETRIC_PATHS[s.type as keyof typeof PARAMETRIC_PATHS];
        const props: Record<string, unknown> = {
          parentId: shape,
          width: s.width ?? 100,
          height: s.height ?? 100,
        };
        // パス自身のShape内オフセット (Riveエディタ製ファイルの復元用)
        if (s.pathX) props.x = s.pathX;
        if (s.pathY) props.y = s.pathY;
        if (s.type === "rect" && s.cornerRadius) {
          props.linkCornerRadius = true;
          props.cornerRadiusTL = s.cornerRadius;
        }
        // コンバータはターゲット（Rectangle/Ellipse/Triangle自身）より前に出す
        const whConverterIds = widthHeightBinds.map((b) => emitConverterIfNeeded(b));
        const pathId = push({ type: typeName, props });
        pathIds.set(s.id, pathId);
        widthHeightBinds.forEach((b, i) => {
          emitDataBind({ type: "ParametricPath", prop: b.property! }, b, whConverterIds[i]);
        });
      }
      if (widthHeightBinds.length && s.type === "polygon") {
        throw new Error(`shape '${s.id}': width/height binds are not supported on polygon shapes`);
      }

      const emitFeather = (paintId: number, f: FeatherSpec): void => {
        push({
          type: "Feather",
          props: {
            parentId: paintId,
            strength: f.strength ?? 12,
            ...(f.offsetX ? { offsetX: f.offsetX } : {}),
            ...(f.offsetY ? { offsetY: f.offsetY } : {}),
            ...(f.inner ? { inner: f.inner } : {}),
          },
        });
      };

      const emitGradient = (paintId: number, g: GradientSpec): void => {
        const w2 = (s.width ?? 100) / 2;
        const h2 = (s.height ?? 100) / 2;
        const angular = g.type === "angular";
        const grad = push({
          type: angular ? "AngularGradient" : g.type === "radial" ? "RadialGradient" : "LinearGradient",
          props: {
            parentId: paintId,
            startX: g.start?.x ?? (angular ? 0 : -w2),
            startY: g.start?.y ?? (angular ? 0 : -h2),
            endX: g.end?.x ?? (angular ? (g.start?.x ?? 0) + w2 : w2),
            endY: g.end?.y ?? (angular ? (g.start?.y ?? 0) : h2),
          },
        });
        g.stops.forEach((stop, i) => {
          const converterId = stop.bind ? emitConverterIfNeeded(stop.bind) : undefined;
          push({
            type: "GradientStop",
            props: {
              parentId: grad,
              colorValue: parseColor(stop.color),
              position: stop.position ?? i / Math.max(1, g.stops.length - 1),
            },
          });
          if (stop.bind) emitDataBind({ type: "GradientStop", prop: "colorValue" }, stop.bind, converterId);
        });
      };

      const emitPaintImage = (paintId: number, img: PaintImageSpec): void => {
        const wrap = img.wrap === undefined ? 0 : oneOf({ inherit: 0, clamp: 1, repeat: 2, mirror: 3 }, img.wrap, `shape '${s.id}': image wrap`);
        const sizeMode = img.size === undefined ? 0 : oneOf({ fill: 0, original: 1 }, img.size, `shape '${s.id}': image size`);
        push({
          type: "PaintImage",
          props: {
            parentId: paintId,
            imageAssetId: paintAssetOf.get(img)!,
            ...(img.scaleX !== undefined ? { imageScaleX: img.scaleX } : {}),
            ...(img.scaleY !== undefined ? { imageScaleY: img.scaleY } : {}),
            ...(img.offsetX ? { imageOffsetX: img.offsetX } : {}),
            ...(img.offsetY ? { imageOffsetY: img.offsetY } : {}),
            ...(img.rotation ? { imageRotation: (img.rotation * Math.PI) / 180 } : {}),
            ...(wrap ? { imageSamplerWrapX: wrap, imageSamplerWrapY: wrap } : {}),
            ...(sizeMode ? { imageSizeMode: sizeMode } : {}),
          },
        });
      };

      if (s.fill) {
        // Fill自身のisVisibleに配線するコンバータ/バインドはFillより前/直後に出す（target=Fill自身）
        const visConverterId = s.fill.visibleBind ? emitConverterIfNeeded(s.fill.visibleBind) : undefined;
        const fill = push({ type: "Fill", props: { parentId: shape } });
        if (s.fill.visibleBind) emitDataBind({ type: "ShapePaint", prop: "isVisible" }, s.fill.visibleBind, visConverterId);
        if (s.fill.feather) emitFeather(fill, s.fill.feather);
        if (s.fill.gradient) {
          emitGradient(fill, s.fill.gradient);
        } else {
          const colorConverterId = s.fill.bind ? emitConverterIfNeeded(s.fill.bind) : undefined;
          const sc = push({
            type: "SolidColor",
            props: { parentId: fill, colorValue: parseColor(s.fill.color ?? (s.fill.image ? "#FFFFFF" : "#888888")) },
          });
          fillColorIds.set(s.id, sc);
          if (s.fill.bind) emitDataBind({ type: "SolidColor", prop: "colorValue" }, s.fill.bind, colorConverterId);
        }
        if (s.fill.image) emitPaintImage(fill, s.fill.image);
      }

      if (s.stroke) {
        const strokeProps: Record<string, unknown> = { parentId: shape, thickness: s.stroke.thickness };
        if (s.stroke.cap) strokeProps.cap = { butt: 0, round: 1, square: 2 }[s.stroke.cap];
        if (s.stroke.join) strokeProps.join = { miter: 0, round: 1, bevel: 2 }[s.stroke.join];
        if (s.stroke.position !== undefined && s.stroke.position !== "center") {
          strokeProps.position = oneOf({ inside: 0, outside: 2 }, s.stroke.position, `shape '${s.id}': stroke.position`);
          if ((s.subpaths ?? [s]).some((sp) => (sp.closed ?? s.closed) === false)) warnings.push(`shape '${s.id}': stroke.position "${s.stroke.position}" needs a closed path`);
        }
        const strokeVisConverterId = s.stroke.visibleBind ? emitConverterIfNeeded(s.stroke.visibleBind) : undefined;
        const stroke = push({ type: "Stroke", props: strokeProps });
        if (s.stroke.visibleBind) emitDataBind({ type: "ShapePaint", prop: "isVisible" }, s.stroke.visibleBind, strokeVisConverterId);
        if (s.stroke.feather) emitFeather(stroke, s.stroke.feather);
        strokeIds.set(s.id, stroke);
        if (s.stroke.gradient) emitGradient(stroke, s.stroke.gradient);
        else strokeColorIds.set(s.id, push({ type: "SolidColor", props: { parentId: stroke, colorValue: parseColor(s.stroke.color ?? (s.stroke.image ? "#FFFFFF" : "#888888")) } }));
        if (s.stroke.image) emitPaintImage(stroke, s.stroke.image);
        if (s.stroke.dash) {
          const { pattern, offset, percent } = s.stroke.dash;
          // 合計が極小だと描画側が破線を刻み続けるので下限を置く
          if (!Array.isArray(pattern) || pattern.length > 64 || !pattern.every((n) => Number.isFinite(n) && n >= 0) || !(pattern.reduce((a, b) => a + b, 0) >= 0.001)) {
            throw new Error(`shape '${s.id}': stroke.dash.pattern needs 1-64 non-negative lengths adding up to at least 0.001`);
          }
          if (offset !== undefined && !Number.isFinite(offset)) throw new Error(`shape '${s.id}': stroke.dash.offset must be a finite number`);
          const dashPath = push({
            type: "DashPath",
            props: { parentId: stroke, ...(offset ? { offset } : {}), ...(percent ? { offsetIsPercentage: true } : {}) },
          });
          // 奇数個は SVG の stroke-dasharray と同じく 2 回並べて「線・隙間」の組にする
          for (const length of pattern.length % 2 ? [...pattern, ...pattern] : pattern) {
            push({ type: "Dash", props: { parentId: dashPath, length, ...(percent ? { lengthIsPercentage: true } : {}) } });
          }
        }
        if (s.stroke.trim) {
          const t = s.stroke.trim;
          trimIds.set(s.id, push({
            type: "TrimPath",
            props: {
              parentId: stroke,
              start: t.start ?? 0, end: t.end ?? 1, offset: t.offset ?? 0,
              modeValue: t.mode === "synchronized" ? 2 : 1,
            },
          }));
        }
      }
    };

    const pendingTextPaths: Array<{ textNode: number; spec: TextFollowPathSpec; owner: string }> = [];
    const emitText = (t: TextSpec): void => {
      const props: Record<string, unknown> = {
        name: t.id,
        parentId: parentOf(t.parent),
        x: t.x,
        y: t.y,
        alignValue: TEXT_ALIGN[t.align ?? "left"],
      };
      if (t.width !== undefined) {
        props.sizingValue = 1; // 固定サイズ
        props.width = t.width;
        props.height = t.height ?? 100;
      }
      const text = push({ type: "Text", props });
      textIds.set(t.id, text);
      if (t.followPath) pendingTextPaths.push({ textNode: text, spec: t.followPath, owner: t.id });
      // ラン毎にスタイルを作成（fontSize/color/font の組でデデュープ）
      const styleIds = new Map<string, number>();
      const styleOf = (run: TextRunSpec): number => {
        const fontId = run.font ?? spec.fonts?.[0]?.id;
        if (fontId === undefined) throw new Error(`Text '${t.id}' needs fonts[] at scene level`);
        const fontIndex = assetIndexOf.get(`font:${fontId}`);
        if (fontIndex === undefined) throw new Error(`Font '${fontId}' not found in fonts[]`);
        const key = `${fontId}|${run.fontSize ?? 32}|${run.color ?? "#000000"}`;
        let sid = styleIds.get(key);
        if (sid === undefined) {
          sid = push({
            type: "TextStylePaint",
            props: { parentId: text, fontSize: run.fontSize ?? 32, fontAssetId: fontIndex },
          });
          const fill = push({ type: "Fill", props: { parentId: sid } });
          push({ type: "SolidColor", props: { parentId: fill, colorValue: parseColor(run.color ?? "#000000") } });
          styleIds.set(key, sid);
        }
        return sid;
      };
      for (const run of t.runs) {
        const rp: Record<string, unknown> = { parentId: text, styleId: styleOf(run), text: run.text };
        if (run.name) rp.name = run.name;
        const runConverterId = run.bind ? emitConverterIfNeeded(run.bind) : undefined;
        push({ type: "TextValueRun", props: rp });
        if (run.bind) emitDataBind({ type: "TextValueRun", prop: "text" }, run.bind, runConverterId);
      }
    };

    const emitNested = (n: NestedSpec): void => {
      const targetIndex = artboardIndexByName.get(n.artboard);
      if (targetIndex === undefined) {
        throw new Error(`Nested artboard '${n.artboard}' not found. Artboards: ${[...artboardIndexByName.keys()].join(", ")}`);
      }
      const na = push({
        type: "NestedArtboard",
        props: { name: n.id, parentId: parentOf(n.parent), x: n.x, y: n.y, artboardId: targetIndex },
      });
      nestedIds.set(n.id, na);
      // 対象アートボードのSMをマウントし、入力を自動公開
      const targetAb = artboards[targetIndex];
      const sms = normalizeSMs(targetAb.stateMachine);
      if (sms.length > 0) {
        const smIndex = n.stateMachine ? sms.findIndex((s) => s.name === n.stateMachine) : 0;
        if (smIndex < 0) throw new Error(`Nested SM '${n.stateMachine}' not found in artboard '${n.artboard}'`);
        const nsm = push({ type: "NestedStateMachine", props: { parentId: na, animationId: smIndex } });
        (sms[smIndex].inputs ?? []).forEach((inp, i) => {
          const typeName = inp.type === "bool" ? "NestedBool" : inp.type === "number" ? "NestedNumber" : "NestedTrigger";
          push({ type: typeName, props: { name: inp.name, parentId: nsm, inputId: i } });
        });
      }
    };

    // 統一z順で描画（大きいzが前面 = 先に書く）
    const drawables: Array<{ z: number; emit: () => void }> = [
      ...(ab.shapes ?? []).map((s, i) => ({ z: s.z ?? i, emit: () => emitShape(s) })),
      ...(ab.images ?? []).map((img, i) => ({ z: img.z ?? 1000 + i, emit: () => emitImage(img) })),
      ...(ab.texts ?? []).map((t, i) => ({ z: t.z ?? 2000 + i, emit: () => emitText(t) })),
      ...(ab.nested ?? []).map((n, i) => ({ z: n.z ?? 3000 + i, emit: () => emitNested(n) })),
    ];
    drawables.sort((a, b) => b.z - a.z);
    for (const d of drawables) d.emit();

    if (ab.bitmapCache) {
      const resolution = typeof ab.bitmapCache === "object" ? ab.bitmapCache.resolution : undefined;
      if (resolution !== undefined && !(Number.isFinite(resolution) && resolution > 0 && resolution <= 8)) {
        throw new Error("bitmapCache.resolution must be above 0 and at most 8");
      }
      push({ type: "BitmapCache", props: { parentId: 0, ...(resolution !== undefined ? { resolution } : {}) } });
    }

    // 前方参照の解決: id解決ヘルパ（drawable/グループ/ボーン横断）
    const anyIdOf = (id: string): number | undefined =>
      shapeIds.get(id) ?? imageIds.get(id) ?? groupIds.get(id) ?? boneIds.get(id) ??
      textIds.get(id) ?? nestedIds.get(id);

    // followPath コンストレイント（パスのシェイプ出力後）
    for (const c of ab.constraints ?? []) {
      if (c.type !== "followPath") continue;
      if (!c.item || !c.path) throw new Error(`followPath constraint needs 'item' and 'path'`);
      const item = anyIdOf(c.item);
      if (item === undefined) throw new Error(`followPath item '${c.item}' not found`);
      const target = shapeIds.get(c.path);
      if (target === undefined) throw new Error(`followPath path shape '${c.path}' not found`);
      const props: Record<string, unknown> = {
        parentId: item, targetId: target,
        distance: c.distance ?? 0, orient: c.orient ?? true, offset: false,
      };
      if (c.strength !== undefined) props.strength = c.strength;
      followIds.set(c.item, push({ type: "FollowPathConstraint", props }));
    }

    // text on path（沿わせる先のシェイプの出力後に解決）
    for (const tp of pendingTextPaths) {
      const target = shapeIds.get(tp.spec.path);
      if (target === undefined) throw new Error(`text '${tp.owner}' followPath: path shape '${tp.spec.path}' not found`);
      // TextFollowPathModifier は TextModifierGroup の子で、グループに TextModifierRange（既定=全文）が
      // 無いと何も効かない（実測: Text 直下・Range 無しでは読み込めるが無効果）
      const modParent = push({ type: "TextModifierGroup", props: { parentId: tp.textNode } });
      push({ type: "TextModifierRange", props: { parentId: modParent } });
      push({
        type: "TextFollowPathModifier",
        props: {
          parentId: modParent, targetId: target,
          radial: tp.spec.radial ?? false, orient: tp.spec.orient ?? true,
          start: tp.spec.start ?? 0, end: tp.spec.end ?? 1,
          strength: tp.spec.strength ?? 1, offset: tp.spec.offset ?? 0,
        },
      });
    }

    // クリッピング（クリップ元シェイプの出力後に解決）
    for (const clip of pendingClips) {
      const source = shapeIds.get(clip.source);
      if (source === undefined) throw new Error(`clipBy source shape '${clip.source}' not found (for '${clip.owner}')`);
      push({ type: "ClippingShape", props: { parentId: clip.nodeId, sourceId: source } });
    }

    // レイヤーマスク（マスク元の出力後に解決）
    if (pendingMasks.length) {
      // a の下（a 自身を含む）に b があるか
      const contains = (a: number, b: number): boolean => {
        for (let at: number | undefined = b; at !== undefined && at !== 0; at = parentOfLocal.get(at)) if (at === a) return true;
        return false;
      };
      const resolved = pendingMasks.map(({ nodeId, mask, owner }) => {
        const source = shapeIds.get(mask.source) ?? groupIds.get(mask.source);
        if (source === undefined) throw new Error(`mask source '${mask.source}' is not a shape or group (for '${owner}')`);
        const mode = oneOf({ alpha: 0, invertedAlpha: 1, luminance: 2, invertedLuminance: 3 }, mask.mode ?? "alpha", `mask mode (for '${owner}')`);
        return { nodeId, source, flags: mode | 4 | (mask.sourceVisible ? 8 : 0), owner, name: mask.source };
      });
      // マスク元を描くには、その中と外側にかかっているマスクの元も要る。たどって自分に戻ると描けない
      for (const m of resolved) {
        const seen = new Set<number>();
        const queue = [m.source];
        for (const at of queue) {
          if (contains(at, m.nodeId) || contains(m.nodeId, at)) {
            throw new Error(`mask source '${m.name}' must not contain, be inside, or depend on '${m.owner}'`);
          }
          for (const other of resolved) {
            if (seen.has(other.source) || !(contains(at, other.nodeId) || contains(other.nodeId, at))) continue;
            seen.add(other.source);
            queue.push(other.source);
          }
        }
      }
      for (const m of resolved) push({ type: "LayerMask", props: { parentId: m.nodeId, sourceId: m.source, maskFlags: m.flags } });
    }

    // Solo の activeComponentId 解決
    for (const fix of soloFixups) {
      if (!fix.active) continue;
      const active = anyIdOf(fix.active);
      if (active === undefined) throw new Error(`solo '${fix.groupId}' active child '${fix.active}' not found`);
      objects[fix.objIndex].props.activeComponentId = active;
    }

    // 背景（最後 = 最背面）
    if (ab.backgroundColor) {
      const bg = push({
        type: "Shape",
        props: { name: "__background", parentId: 0, x: ab.width / 2, y: ab.height / 2 },
      });
      push({ type: "Rectangle", props: { parentId: bg, width: ab.width, height: ab.height } });
      const fill = push({ type: "Fill", props: { parentId: bg } });
      push({ type: "SolidColor", props: { parentId: fill, colorValue: parseColor(ab.backgroundColor) } });
    }

    // イベント
    for (const ev of ab.events ?? []) {
      if (ev.type === "openUrl") {
        eventIds.set(ev.id, push({ type: "OpenUrlEvent", props: { name: ev.id, parentId: 0, url: ev.url ?? "" } }));
      } else if (ev.type === "audio") {
        if (!ev.audio) throw new Error(`Event '${ev.id}' (type=audio) needs 'audio' (audio[].id)`);
        const audioAssetId = assetIndexOf.get(`audio:${ev.audio}`);
        if (audioAssetId === undefined) {
          throw new Error(`Event '${ev.id}': audio '${ev.audio}' not found in audio[] (define artboard audio[] entries before events[])`);
        }
        eventIds.set(ev.id, push({ type: "AudioEvent", props: { name: ev.id, parentId: 0, assetId: audioAssetId } }));
      } else {
        eventIds.set(ev.id, push({ type: "Event", props: { name: ev.id, parentId: 0 } }));
      }
    }

    // イージング用インターポレータ
    const interpolatorIds = new Map<string, number>();
    const neededEasings = new Set<string>();
    const neededCustom = new Map<string, [number, number, number, number]>();
    const neededElastics = new Map<string, { easing: string; amplitude: number; period: number }>();
    for (const a of ab.animations ?? []) {
      for (const t of a.tracks) {
        for (const k of t.keyframes) {
          if (!k.easing) continue;
          if (Array.isArray(k.easing)) {
            neededCustom.set(customEasingKey(k.easing), k.easing);
          } else if (EASING_BEZIER[k.easing]) {
            neededEasings.add(k.easing);
          } else if (k.easing in ELASTIC_EASING_VALUE) {
            const amplitude = k.amplitude ?? 1;
            const period = k.period ?? 0.5;
            neededElastics.set(elasticKey(k.easing, amplitude, period), { easing: k.easing, amplitude, period });
          }
        }
      }
    }
    // 遷移の補間（StateTransition.interpolationType/interpolatorId）
    const trEasingNeeds = (tr: { easing?: unknown; amplitude?: number; period?: number }) => {
      const e = tr.easing as EasingName | [number, number, number, number] | undefined;
      if (!e || e === "hold" || e === "linear") return;
      if (Array.isArray(e)) neededCustom.set(customEasingKey(e), e);
      else if (EASING_BEZIER[e]) neededEasings.add(e);
      else if (e in ELASTIC_EASING_VALUE) {
        const amplitude = tr.amplitude ?? 1;
        const period = tr.period ?? 0.5;
        neededElastics.set(elasticKey(e, amplitude, period), { easing: e, amplitude, period });
      }
    };
    for (const sm of normalizeSMs(ab.stateMachine)) {
      for (const layer of sm.layers ?? [{ transitions: sm.transitions ?? [] }]) {
        for (const tr of layer.transitions ?? []) trEasingNeeds(tr);
      }
    }
    for (const name of neededEasings) {
      const [x1, y1, x2, y2] = EASING_BEZIER[name]!;
      interpolatorIds.set(name, push({ type: "CubicEaseInterpolator", props: { x1, y1, x2, y2 } }));
    }
    for (const [key, [x1, y1, x2, y2]] of neededCustom) {
      interpolatorIds.set(key, push({ type: "CubicEaseInterpolator", props: { x1, y1, x2, y2 } }));
    }
    for (const [key, p] of neededElastics) {
      interpolatorIds.set(
        key,
        push({
          type: "ElasticInterpolator",
          props: { easingValue: ELASTIC_EASING_VALUE[p.easing], amplitude: p.amplitude, period: p.period },
        })
      );
    }

    // アニメーション
    const PROP_KEYS: Record<string, { type: string; prop: string }> = {
      x: { type: "Node", prop: "x" },
      y: { type: "Node", prop: "y" },
      rotation: { type: "TransformComponent", prop: "rotation" },
      scaleX: { type: "TransformComponent", prop: "scaleX" },
      scaleY: { type: "TransformComponent", prop: "scaleY" },
      opacity: { type: "WorldTransformComponent", prop: "opacity" },
      width: { type: "LayoutComponent", prop: "width" },
      height: { type: "LayoutComponent", prop: "height" },
      fillColor: { type: "SolidColor", prop: "colorValue" },
    };
    // 頂点タイプごとに許可するプロパティ（x/yは全タイプ共通で別途処理）
    const VERTEX_TYPE_PROPS: Record<string, string[]> = {
      StraightVertex: ["radius"],
      CubicMirroredVertex: ["rotation", "distance"],
      CubicAsymmetricVertex: ["rotation", "inDistance", "outDistance"],
      CubicDetachedVertex: ["inRotation", "inDistance", "outRotation", "outDistance"],
    };
    const animationNames: string[] = [];
    for (const a of ab.animations ?? []) {
      animationNames.push(a.name);
      push({
        type: "LinearAnimation",
        props: {
          name: a.name,
          fps: a.fps ?? 60,
          duration: a.duration,
          loopValue: LOOP_VALUES[a.loop ?? "loop"],
        },
      });
      for (const t of a.tracks) {
        const isColor = t.property === "fillColor" || t.property === "strokeColor";
        const isVertex = t.target.includes("#v");
        const isPathVertex = t.target.includes("#p");
        const isSolo = t.property === "soloActive";
        let targetId: number | undefined;
        let propRef: { type: string; prop: string } | undefined;
        if (t.property.startsWith("trim")) {
          targetId = trimIds.get(t.target);
          if (targetId === undefined) throw new Error(`Track target '${t.target}' has no stroke.trim (needed for ${t.property})`);
          propRef = { type: "TrimPath", prop: t.property === "trimStart" ? "start" : t.property === "trimEnd" ? "end" : "offset" };
        } else if (t.property === "followDistance") {
          targetId = followIds.get(t.target);
          if (targetId === undefined) throw new Error(`Track target '${t.target}' has no followPath constraint`);
          propRef = { type: "FollowPathConstraint", prop: "distance" };
        } else if (isSolo) {
          targetId = groupIds.get(t.target);
          if (targetId === undefined) throw new Error(`soloActive target group '${t.target}' not found`);
          propRef = { type: "Solo", prop: "activeComponentId" };
        } else if (t.property === "strokeThickness") {
          targetId = strokeIds.get(t.target);
          if (targetId === undefined) throw new Error(`Track target '${t.target}' has no stroke (needed for strokeThickness)`);
          propRef = { type: "Stroke", prop: "thickness" };
        } else if (t.property === "strokeColor") {
          targetId = strokeColorIds.get(t.target);
          if (targetId === undefined) throw new Error(`Track target '${t.target}' has no solid stroke color (gradient strokes can't be color-keyed)`);
          propRef = { type: "SolidColor", prop: "colorValue" };
        } else if (isColor) {
          targetId = fillColorIds.get(t.target);
          if (targetId === undefined) {
            throw new Error(`Track target '${t.target}' has no solid fill (gradient fills can't be color-keyed)`);
          }
          propRef = PROP_KEYS.fillColor;
        } else if (isVertex) {
          targetId = vertexIds.get(t.target);
          if (targetId === undefined) {
            throw new Error(`Mesh vertex '${t.target}' not found (format: <imageId>#v<row>_<col>)`);
          }
          if (t.property !== "x" && t.property !== "y") {
            throw new Error(`Mesh vertices only support x/y tracks, got '${t.property}'`);
          }
          propRef = { type: "Vertex", prop: t.property };
        } else if (isPathVertex) {
          targetId = vertexIds.get(t.target);
          if (targetId === undefined) {
            throw new Error(`Path vertex '${t.target}' not found (format: <shapeId>#p<subpathIndex>_<pointIndex>)`);
          }
          const vType = vertexTypes.get(t.target)!;
          if (t.property === "x" || t.property === "y") {
            propRef = { type: "Vertex", prop: t.property };
          } else {
            const allowed = VERTEX_TYPE_PROPS[vType] ?? [];
            if (!allowed.includes(t.property)) {
              throw new Error(
                `Path vertex '${t.target}' (${vType}) does not support property '${t.property}'. Allowed: x, y, ${allowed.join(", ")}`
              );
            }
            propRef = { type: vType, prop: t.property };
          }
        } else if ((t.property === "width" || t.property === "height") && shapeIds.has(t.target)) {
          // Shape自身のwidth/height（LayoutComponent由来）は描画サイズに反映されない。
          // rect/ellipse/triangleの実体（ParametricPath.width/height）を狙う
          targetId = pathIds.get(t.target);
          if (targetId === undefined) {
            throw new Error(`Track target '${t.target}' has no width/height (polygon shapes don't support width/height tracks)`);
          }
          propRef = { type: "ParametricPath", prop: t.property };
        } else {
          targetId =
            shapeIds.get(t.target) ?? imageIds.get(t.target) ?? groupIds.get(t.target) ??
            boneIds.get(t.target) ?? textIds.get(t.target) ?? nestedIds.get(t.target);
          if (targetId === undefined) {
            throw new Error(
              `Track target '${t.target}' not found. Available: ${[...shapeIds.keys(), ...imageIds.keys(), ...groupIds.keys(), ...boneIds.keys(), ...textIds.keys(), ...nestedIds.keys()].join(", ")}`
            );
          }
          propRef = PROP_KEYS[t.property];
          if (!propRef) throw new Error(`Unsupported property '${t.property}'`);
        }
        push({ type: "KeyedObject", props: { objectId: targetId } });
        push({ type: "KeyedProperty", props: { propertyKey: resolveProp(propRef.type, propRef.prop).key } });
        t.keyframes.forEach((k, i) => {
          // rive-runtime の仕様: KeyFrame の interpolationType/interpolatorId は
          // 「このフレームから次のフレームへ向かう区間」の補間に使われる（このフレーム自身への
          // 到達には使われない）。シーン仕様では「このキーフレームへ向かう動き」に easing を
          // 書く方が直感的なので、次要素の easing をこのフレームへシフトして書き込む。
          const next = t.keyframes[i + 1];
          const easing = next?.easing ?? "linear";
          const interpolationType = easing === "hold" ? 0 : easing === "linear" ? 1 : 2;
          const kfProps: Record<string, unknown> = { interpolationType };
          if (k.frame) kfProps.frame = k.frame;
          if (interpolationType === 2) {
            const idKey = Array.isArray(easing)
              ? customEasingKey(easing)
              : easing in ELASTIC_EASING_VALUE
                ? elasticKey(easing, next!.amplitude ?? 1, next!.period ?? 0.5)
                : easing;
            kfProps.interpolatorId = interpolatorIds.get(idKey);
          }
          if (isColor) {
            if (k.color === undefined) throw new Error(`${t.property} keyframe needs 'color'`);
            push({ type: "KeyFrameColor", props: { ...kfProps, value: parseColor(k.color) } });
          } else if (isSolo) {
            if (!k.ref) throw new Error(`soloActive keyframe needs 'ref' (child id)`);
            const child = shapeIds.get(k.ref) ?? imageIds.get(k.ref) ?? groupIds.get(k.ref) ?? textIds.get(k.ref) ?? nestedIds.get(k.ref);
            if (child === undefined) throw new Error(`soloActive ref '${k.ref}' not found`);
            push({ type: "KeyFrameId", props: { ...kfProps, interpolationType: 0, value: child } });
          } else {
            let v = k.value ?? 0;
            // rotation系は度で受けてラジアンに変換して書き込む（.riv内表現はラジアン）
            if (t.property === "rotation" || t.property === "inRotation" || t.property === "outRotation") {
              v = (v * Math.PI) / 180;
            }
            push({ type: "KeyFrameDouble", props: { ...kfProps, value: v } });
          }
        });
      }

      // イベント発火（AudioEvent 等を events[].id で参照し、このアニメーションの指定フレームでトリガー）
      // Event.trigger (callback型プロパティ) を KeyedObject/KeyedProperty/KeyFrameCallback で位置キーする。
      // KeyFrameCallback は animation/keyframe.json 直系（InterpolatingKeyFrame を経由しない）ため
      // interpolationType/interpolatorId は持たない
      if (a.events?.length) {
        const framesByEvent = new Map<string, number[]>();
        for (const e of a.events) {
          if (!framesByEvent.has(e.event)) framesByEvent.set(e.event, []);
          framesByEvent.get(e.event)!.push(e.frame);
        }
        for (const [evName, frames] of framesByEvent) {
          const evId = eventIds.get(evName);
          if (evId === undefined) throw new Error(`Animation '${a.name}': event '${evName}' not found in events[]`);
          push({ type: "KeyedObject", props: { objectId: evId } });
          push({ type: "KeyedProperty", props: { propertyKey: resolveProp("Event", "trigger").key } });
          for (const frame of [...frames].sort((x, y) => x - y)) {
            const kfProps: Record<string, unknown> = {};
            if (frame) kfProps.frame = frame;
            push({ type: "KeyFrameCallback", props: kfProps });
          }
        }
      }
    }

    // ステートマシン（複数対応）
    for (const sm of normalizeSMs(ab.stateMachine)) {
      push({ type: "StateMachine", props: { name: sm.name } });
      const inputIds = new Map<string, number>();
      (sm.inputs ?? []).forEach((inp, i) => {
        inputIds.set(inp.name, i);
        const typeName =
          inp.type === "bool" ? "StateMachineBool" : inp.type === "number" ? "StateMachineNumber" : "StateMachineTrigger";
        const props: Record<string, unknown> = { name: inp.name };
        if (inp.type === "bool" && inp.initial !== undefined) props.value = !!inp.initial;
        if (inp.type === "number" && inp.initial !== undefined) props.value = Number(inp.initial);
        push({ type: typeName, props });
      });

      const layers: SMLayerSpec[] =
        sm.layers ?? [{ name: "Layer 1", states: sm.states ?? [], transitions: sm.transitions ?? [] }];
      for (const [li, layer] of layers.entries()) {
        push({ type: "StateMachineLayer", props: { name: layer.name ?? `Layer ${li + 1}` } });
        const stateIds = new Map<string, number>([["entry", 0], ["any", 1], ["exit", 2]]);
        layer.states.forEach((st, i) => stateIds.set(st.name, 3 + i));

        const emitTransitions = (from: string) => {
          for (const tr of layer.transitions.filter((t) => t.from === from)) {
            const toId = stateIds.get(tr.to);
            if (toId === undefined) throw new Error(`Transition target '${tr.to}' not found in layer`);
            const props: Record<string, unknown> = { stateToId: toId };
            if (tr.durationMs) props.duration = tr.durationMs;
            if (tr.easing && tr.easing !== "hold" && tr.easing !== "linear") {
              const idKey = Array.isArray(tr.easing)
                ? customEasingKey(tr.easing)
                : tr.easing in ELASTIC_EASING_VALUE
                  ? elasticKey(tr.easing, tr.amplitude ?? 1, tr.period ?? 0.5)
                  : tr.easing;
              const ipId = interpolatorIds.get(idKey);
              if (ipId === undefined) throw new Error(`Transition easing '${String(tr.easing)}' is not supported`);
              props.interpolationType = 2;
              props.interpolatorId = ipId;
            }
            if (tr.exitTimeMs !== undefined) {
              props.exitTime = tr.exitTimeMs;
              props.flags = 4;
            }
            if (tr.flags) props.flags = ((props.flags as number | undefined) ?? 0) | tr.flags;
            push({ type: "StateTransition", props });
            if (tr.condition) {
              const inputId = inputIds.get(tr.condition.input);
              if (inputId === undefined) throw new Error(`Condition input '${tr.condition.input}' not found`);
              const inputType = (sm.inputs ?? [])[inputId].type;
              if (inputType === "trigger") {
                push({ type: "TransitionTriggerCondition", props: { inputId } });
              } else if (inputType === "bool") {
                // TransitionBoolCondition に比較値は無い: op が ==(0) なら「入力が true で発火」、
                // !=(1) なら「false で発火」(rive-runtime transition_bool_condition.cpp)。
                // 呼び出し側が condition.value: false と書いた場合は op を反転して意図を保つ
                // （2026-08-31 まで value は黙って無視され、「false になったら」の遷移が
                //  true で発火していた。uiPrototype の hover 解除がこれで壊れていた実績）。
                let op = tr.condition.op ?? "==";
                if (tr.condition.value === false) op = op === "==" ? "!=" : "==";
                push({
                  type: "TransitionBoolCondition",
                  props: { inputId, opValue: CONDITION_OPS[op as "==" | "!="] },
                });
              } else {
                push({
                  type: "TransitionNumberCondition",
                  props: {
                    inputId,
                    opValue: CONDITION_OPS[tr.condition.op ?? "=="],
                    value: Number(tr.condition.value ?? 0),
                  },
                });
              }
            }
          }
        };
        const emitState = (st: SMStateSpec) => {
          if (st.blend1d) {
            const inputId = inputIds.get(st.blend1d.input);
            if (inputId === undefined) throw new Error(`Blend input '${st.blend1d.input}' not found`);
            push({ type: "BlendState1DInput", props: { inputId } });
            for (const ba of st.blend1d.animations) {
              const animationId = animationNames.indexOf(ba.animation);
              if (animationId < 0) throw new Error(`Blend animation '${ba.animation}' not found`);
              push({ type: "BlendAnimation1D", props: { animationId, value: ba.value } });
            }
          } else if (st.blendDirect) {
            push({ type: "BlendStateDirect", props: {} });
            for (const ba of st.blendDirect.animations) {
              const animationId = animationNames.indexOf(ba.animation);
              if (animationId < 0) throw new Error(`Blend animation '${ba.animation}' not found`);
              const inputId = inputIds.get(ba.input);
              if (inputId === undefined) throw new Error(`Blend input '${ba.input}' not found`);
              push({ type: "BlendAnimationDirect", props: { animationId, inputId } });
            }
          } else {
            const animationId = animationNames.indexOf(st.animation ?? "");
            if (animationId < 0) throw new Error(`State '${st.name}' references unknown animation '${st.animation}'`);
            push({ type: "AnimationState", props: { animationId } });
          }
          if (st.fireEvent) {
            const eventId = eventIds.get(st.fireEvent);
            if (eventId === undefined) throw new Error(`fireEvent '${st.fireEvent}' not found in events[]`);
            push({ type: "StateMachineFireEvent", props: { eventId } });
          }
        };

        push({ type: "EntryState", props: {} });
        emitTransitions("entry");
        push({ type: "AnyState", props: {} });
        emitTransitions("any");
        push({ type: "ExitState", props: {} });
        for (const st of layer.states) {
          emitState(st);
          emitTransitions(st.name);
        }
      }

      // リスナー（全レイヤーの後）
      for (const ls of sm.listeners ?? []) {
        const targetId =
          shapeIds.get(ls.target) ?? imageIds.get(ls.target) ?? groupIds.get(ls.target) ??
          textIds.get(ls.target) ?? nestedIds.get(ls.target);
        if (targetId === undefined) throw new Error(`Listener target '${ls.target}' not found`);
        push({
          type: "StateMachineListenerSingle",
          props: { name: ls.target, targetId, listenerTypeValue: LISTENER_TYPES[ls.type ?? "click"] },
        });
        for (const act of ls.actions) {
          const inputId = inputIds.get(act.input);
          if (inputId === undefined) throw new Error(`Listener action input '${act.input}' not found`);
          const inputType = (sm.inputs ?? [])[inputId].type;
          if (inputType === "trigger") {
            push({ type: "ListenerTriggerChange", props: { inputId } });
          } else if (inputType === "bool") {
            // value: 0=false, 1=true, 2=トグル
            const v = act.value === "toggle" ? 2 : act.value ? 1 : 0;
            push({ type: "ListenerBoolChange", props: { inputId, value: v } });
          } else {
            push({ type: "ListenerNumberChange", props: { inputId, value: Number(act.value ?? 0) } });
          }
        }
      }
    }
  }
}

function normalizeSMs(sm: StateMachineSpec | StateMachineSpec[] | undefined): StateMachineSpec[] {
  if (!sm) return [];
  return Array.isArray(sm) ? sm : [sm];
}

export function createRiv(spec: SceneSpec): { bytes: Uint8Array; warnings: string[] } {
  // 便利な書き方（presets/bake/particles/smooth など）を先に展開
  const unknown = unknownKeyWarnings(spec); // 展開で書き換わる前の、利用者が書いたままのキーを調べる
  expandScene(spec);
  const suspicious = checkScene(spec);
  const { objects, warnings } = buildScene(spec);
  warnings.push(...suspicious, ...unknown);
  return { bytes: writeRiv(objects), warnings };
}
