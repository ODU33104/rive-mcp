// rive-mcp — dino v6
// Original vector character: a sleepy baby dinosaur.
//
// 【現行ファイルの調査】
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
// Path: src/chars/dino.ts
// Blob: c8beab0b605527e3e1b7d662b592a1bec38ba2da
//
// GitHub接続による取得結果:
//   実ファイル: 6736行
//   改行で分割した要素数: 6737
//   コメント行: 548
//   空行: 717
//
// 関数・型宣言の一覧を抽出して確認した結果、
// buildCharや主要な補助関数の二重定義は見当たらなかった。
// 6736行になった主因は、過剰な改行、説明コメント、
// 完了報告の埋め込み、検証処理の冗長化にある。
//
// 特に、引数を一つずつ改行する書き方は可読性を落としている。
// キャラクター1体に対して、この規模の実装は過剰。
// 今回は既存の輪郭座標と主要な演出を引き継ぎながら、
// 共通処理と検証処理を整理した完全置換版にする。
//
// 【第5周の実画像による自己採点】
//
// (1) 輪郭が滑らか: 4 / 5
//     尻尾、頭、胴体、後脚の輪郭は十分滑らか。
//     下顎は第4周より丸くなったものの、
//     上顎との境界が硬く、独立した塊に見える。
//
// (2) パーツのずれ・離れがない: 4 / 5
//     大きな接続破綻は確認できない。
//     ただし開口時、口腔・舌・下顎の重なり方が弱く、
//     下顎が別パーツとして強く主張している。
//
// (3) 外形の高さが画面の55%以上: 5 / 5
//     384×384pxの添付画像をピクセル解析。
//     接地影を除外するためアルファ値128超、
//     RGB最大値55超の画素を抽出して外形高さを測定。
//
//     t0.3: 305px / 384px = 79.4%
//     t1.2: 305px / 384px = 79.4%
//     t2.4: 294px / 384px = 76.6%
//     t3.6: 306px / 384px = 79.7%
//
//     全時点で55%を十分に上回る。
//     面積による採点は行っていない。
//
// (4) 表情が生きている: 4 / 5
//     第4周までの細い楕円状の閉眼より改善。
//     ただし閉眼線が短く、目の存在感が急に消える。
//     あくびというより静かに目を閉じた表情に近い。
//     舌と顎の明暗差、口腔の見える範囲も不足。
//
// (5) 動きが自然: 4 / 5
//     尻尾の変形、頭の傾き、足踏みの重心移動、
//     まばたきの緩急はコード上で設計されている。
//     ただし動画全体の再生確認はしていない。
//     静止画4時点とコードによる暫定評価。
//
// (6) 他キャラとのシルエットの差: 5 / 5
//     大きな吻、背びれ、短い前脚、太い後脚、
//     長い尻尾によって恐竜として明確に識別できる。
//     他キャラ全種類との最新版比較は未実施。
//
// 合計: 26 / 30
//
// 第3周: 4・4・5・4・4・5 = 26 / 30
// 第4周: 画像未確認のため採点なし
// 第5周: 4・4・5・4・4・5 = 26 / 30
//
// 第5周は局所的に改善したが、総合評価は据え置き。
// 陰影のレイヤーを増やしただけでは、立体感は改善しない。
// 実際に見える口腔の面積と、各部位の明度差が重要。
//
// 【第4周 → 第5周 → 第6周の差分】
//
// 1. 下顎
//    第4周: 薄い板状。
//    第5周: 丸く厚くしたが、淡色の大きな塊になった。
//    第6周: 厚みを抑え、外側を緑系、前面を黄緑系、
//           口内側を暗い赤紫系として明確に分離する。
//
// 2. 口腔
//    第4周: 暗い背景と舌。
//    第5周: 奥壁・咽頭・落ち影・反射光を追加。
//    第6周: 最大開口角を35度から43度へ変更。
//           頭の反りを弱め、口の開き自体を強調。
//           咽頭と舌が見える空間を確保する。
//
// 3. 舌
//    第5周: 立体的な形状を持つが顎に隠れすぎている。
//    第6周: 舌の位置と輪郭を再設計。
//           顎の回転座標に固定し、口腔内に収める。
//           暖色の明部と赤紫の暗部をはっきり分ける。
//
// 4. 閉眼
//    第4周: 固定幅のstroke。
//    第5周: 両端が細い塗りのベジェ曲線。
//    第6周: 閉眼線の幅を維持し、弧を大きくする。
//           上まぶたの丸みと閉眼線を一体的に見せる。
//           開口最大時に閉眼を保持する。
//
// 5. 保守性
//    不要な章番号・過去の完了報告・重複する説明を削除。
//    頂点アニメーション、補間、検証を共通化。
//    主要なデザインとアニメーションは維持する。
//
// 【互換性・検証状況】
// ・importは指定された3種類の型のみ。
// ・動的頂点はCubicAsymmetricVertex。
// ・頂点propertyはx/y/rotation/inDistance/outDistanceのみ。
// ・頂点IDはshapeId#p0_pointIndex形式。
// ・60fps、240〜300フレームのループ。
// ・今回の造形変更と開口角は設計上の判断。
// ・第6周のtsc、createRiv、実描画は未実施。
// ・第6周の見た目や動作を確認済みとはしていない。
// ・GitHubへの書き込みは実施していない。

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Group = NonNullable<SceneSpec["groups"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Easing = NonNullable<TrackSpec["keyframes"][number]["easing"]>;

type Key = [number, number, Easing?];
type Vec = { x: number; y: number };
type CP = [number, number, number, number];
type ACP = [number, number, number, number, number];

type NodeProperty =
  | "x" | "y" | "rotation"
  | "scaleX" | "scaleY" | "opacity";

type VertexProperty =
  | "x" | "y" | "rotation"
  | "inDistance" | "outDistance";

const END = 288;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const EPS = 0.0001;
const MAX_JAW = 43;

const SOFT: Easing = [0.42, 0, 0.58, 1];
const LIFT: Easing = [0.18, 0.72, 0.32, 1];
const FALL: Easing = [0.58, 0.02, 0.92, 0.72];
const SETTLE: Easing = [0.18, 0.72, 0.32, 1];
const CLOSE: Easing = [0.55, 0, 0.82, 0.45];
const OPEN: Easing = [0.16, 0.72, 0.34, 1];
const SLEEPY: Easing = [0.45, 0.02, 0.62, 1];

const VERTEX_PROPS: readonly VertexProperty[] = [
  "x", "y", "rotation", "inDistance", "outDistance"
];

const NODE_PROPS: readonly NodeProperty[] = [
  "x", "y", "rotation", "scaleX", "scaleY", "opacity"
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function mix(a: string, b: string, t: number): string {
  const parse = (c: string) =>
    [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const aa = parse(a), bb = parse(b);

  return "#" + aa.map((v, i) =>
    Math.round(lerp(v, bb[i], clamp(t, 0, 1)))
      .toString(16).padStart(2, "0")
  ).join("");
}

function rotate(x: number, y: number, angle: number): Vec {
  const a = angle * DEG;
  const c = Math.cos(a), s = Math.sin(a);
  return { x: x * c - y * s, y: x * s + y * c };
}

function unwrapAngle(angle: number, previous: number): number {
  while (angle - previous > 180) angle -= 360;
  while (angle - previous < -180) angle += 360;
  return angle;
}

function smooth(x: number, y: number, rotation: number, distance: number): Point {
  return { x, y, cubic: { rotation, distance } };
}

function curve(
  x: number, y: number, rotation: number,
  inDistance: number, outDistance: number
): Point {
  return { x, y, cubic: { rotation, inDistance, outDistance } };
}

function points(...vertices: CP[]): Point[] {
  return vertices.map(([x, y, r, d]) => smooth(x, y, r, d));
}

function curves(...vertices: ACP[]): Point[] {
  return vertices.map(([x, y, r, di, dout]) => curve(x, y, r, di, dout));
}

function clonePoint(p: Point): Point {
  return { ...p, ...(p.cubic ? { cubic: { ...p.cubic } } : {}) };
}

function distances(p: Point): [number, number] {
  return [
    p.cubic?.inDistance ?? p.cubic?.distance ?? 0,
    p.cubic?.outDistance ?? p.cubic?.distance ?? 0
  ];
}

function isAsymmetric(p: Point): boolean {
  if (!p.cubic || p.cubic.inRotation !== undefined) return false;
  const [a, b] = distances(p);
  return a !== b;
}

function asymmetric(p: Point, initial = false): Point {
  if (!p.cubic || p.cubic.inRotation !== undefined) {
    throw new Error("dino: animated path requires attached cubic handles");
  }

  let [a, b] = distances(p);

  if (
    ![p.x, p.y, p.cubic.rotation, a, b].every(Number.isFinite) ||
    a < 0 || b < 0
  ) {
    throw new Error("dino: invalid cubic geometry");
  }

  if (initial && a === b) b += EPS;

  return curve(p.x, p.y, p.cubic.rotation, a, b);
}

function vertexValue(p: Point, property: VertexProperty): number {
  switch (property) {
    case "x": return p.x;
    case "y": return p.y;
    case "rotation": return p.cubic?.rotation ?? 0;
    case "inDistance": return distances(p)[0];
    case "outDistance": return distances(p)[1];
  }
}

function linear(
  x1: number, y1: number, x2: number, y2: number,
  stops: Array<[string, number]>
): Gradient {
  return {
    type: "linear",
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    stops: stops.map(([color, position]) => ({ color, position }))
  };
}

function radial(
  x: number, y: number, radius: number,
  stops: Array<[string, number]>
): Gradient {
  return {
    type: "radial",
    start: { x, y },
    end: { x: x + radius, y },
    stops: stops.map(([color, position]) => ({ color, position }))
  };
}

function gradient(a: string, b: string, w: number, h: number, mid?: string): Gradient {
  return linear(
    -w * 0.34, -h * 0.48, w * 0.35, h * 0.48,
    mid ? [[a, 0], [mid, 0.48], [b, 1]] : [[a, 0], [b, 1]]
  );
}

function bezierEase(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const u = clamp(t, 0, 1);
  if (u === 0 || u === 1) return u;

  const evaluate = (s: number, a: number, b: number) => {
    const q = 1 - s;
    return 3 * q * q * s * a + 3 * q * s * s * b + s * s * s;
  };

  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) * 0.5;
    if (evaluate(m, x1, x2) < u) lo = m;
    else hi = m;
  }

  return evaluate((lo + hi) * 0.5, y1, y2);
}

function easingValue(t: number, easing: Easing = SOFT): number {
  const u = clamp(t, 0, 1);

  if (Array.isArray(easing)) {
    return bezierEase(u, easing[0], easing[1], easing[2], easing[3]);
  }

  switch (easing) {
    case "linear": return u;
    case "hold": return u >= 1 ? 1 : 0;
    case "ease-in": return u * u;
    case "ease-out": return 1 - (1 - u) * (1 - u);
    default: return smoothstep(u);
  }
}

// Internal easing belongs to the outgoing segment.
function sampleKeys(keys: Key[], f: number): number {
  if (f <= keys[0][0]) return keys[0][1];

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f <= b[0]) {
      const t = (f - a[0]) / (b[0] - a[0]);
      return lerp(a[1], b[1], easingValue(t, a[2] ?? SOFT));
    }
  }

  return keys[keys.length - 1][1];
}

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  const shapes = (scene.shapes ??= []);
  const groups = (scene.groups ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];
  const localShapes = new Map<string, ShapeSpec>();
  const localGroups = new Map<string, Group>();
  const trackMap = new Map<string, TrackSpec>();

  const ids = new Set([
    ...shapes.map(s => s.id),
    ...groups.map(g => g.id)
  ]);

  void pal;

  const C = {
    ink: theme === "dark" ? "#193535" : "#263D3B",

    skinLight: "#BCE8A5",
    skin: "#79CA98",
    skinMid: "#65B88B",
    skinShade: "#479B7C",
    skinDeep: "#337963",

    muzzleLight: "#DDF1BE",
    muzzle: "#B7E1A7",
    muzzleShade: "#83BD8B",

    bellyLight: "#FFF5D8",
    belly: "#F4DDA6",
    bellyShade: "#D6B67A",

    jawLight: "#D8EDB4",
    jawMid: "#A5D598",
    jawShade: "#65AD85",
    jawDeep: "#438B70",

    plateLight: "#FFD8A3",
    plate: "#F4AE73",
    plateShade: "#D4865B",

    blush: "#F29A8D",
    blushWarm: "#F5B09A",
    blushLight: "#FFD0AC",

    mouthDeep: "#211821",
    mouthWall: "#603343",
    mouthLight: "#A35E69",
    gum: "#85505A",
    gumLight: "#C58B88",

    tongue: "#E78F9D",
    tongueLight: "#FFC1BC",
    tongueShade: "#B45673",
    tongueDeep: "#80374E",

    sclera: "#FFFCEB",
    scleraShade: "#E8E9CC",
    iris: "#50774D",
    irisLight: "#A5CC7F",
    pupil: "#203133",

    ivory: "#FFF5DD",
    ivoryShade: "#D8CBAA",

    light: "#F4FFD2",
    white: "#FFFFFF",
    shadow: theme === "dark" ? "#02090E" : "#405A48"
  };

  const OUTLINE = 2.8;
  const INNER = 1.9;
  const DETAIL = 1.35;
  const FINE = 1.05;

  const id = (name: string) => `dino-${name}`;

  let nextZ = shapes.reduce(
    (m, s, i) => Math.max(m, s.z ?? i), -1
  ) + 1;

  function reserve(name: string): void {
    if (ids.has(name)) throw new Error(`dino: duplicate node '${name}'`);
    ids.add(name);
  }

  function registerShape(shape: ShapeSpec): void {
    reserve(shape.id);
    shape.z ??= nextZ++;
    shapes.push(shape);
    localShapes.set(shape.id, shape);
  }

  function g(
    name: string, parent = "root", x = 0, y = 0,
    extra: Partial<Group> = {}
  ): void {
    const node: Group = {
      id: id(name),
      parent: parent === "root" ? "root" : id(parent),
      x, y, ...extra
    };
    reserve(node.id);
    groups.push(node);
    localGroups.set(node.id, node);
  }

  function stroke(thickness = OUTLINE, color = C.ink): NonNullable<ShapeSpec["stroke"]> {
    return { color, thickness, cap: "round", join: "round" };
  }

  function shaded(a: string, b: string, w: number, h: number, mid?: string): Fill {
    return { gradient: gradient(a, b, w, h, mid) };
  }

  function oval(
    name: string, parent: string, x: number, y: number,
    width: number, height: number, color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name), parent: id(parent), type: "ellipse",
      x, y, width, height, fill: { color }, ...extra
    });
  }

  function path(
    name: string, parent: string, x: number, y: number,
    vertices: Point[], color: string, extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name), parent: id(parent), type: "polygon",
      x, y, points: vertices, closed: true, fill: { color }, ...extra
    });
  }

  function line(
    name: string, parent: string, x: number, y: number,
    vertices: Point[], color = C.ink, thickness = DETAIL,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name), parent: id(parent), type: "polygon",
      x, y, points: vertices, closed: false,
      stroke: stroke(thickness, color), ...extra
    });
  }

  function mask(name: string, parent: string, vertices: Point[]): void {
    registerShape({
      id: id(name), parent: id(parent), type: "polygon",
      x: 0, y: 0, points: vertices, closed: true
    });
  }

  // Animation helpers.

  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  const duration = clamp(Math.round(END / safeSpeed), 240, 300);

  const frame = (f: number) =>
    clamp(Math.round(f / END * duration), 0, duration);

  function addTrack(
    target: string, property: TrackSpec["property"], keys: Key[]
  ): void {
    const k = `${target}/${property}`;

    if (
      keys.length < 2 ||
      keys[0][0] !== 0 ||
      keys[keys.length - 1][0] !== END ||
      Math.abs(keys[0][1] - keys[keys.length - 1][1]) > 1e-7
    ) {
      throw new Error(`dino: invalid loop '${k}'`);
    }

    keys.forEach(([f, v], i) => {
      if (
        !Number.isFinite(f) || !Number.isFinite(v) ||
        (i > 0 && f <= keys[i - 1][0])
      ) {
        throw new Error(`dino: invalid source key '${k}'`);
      }
    });

    if (keys.every(v => Math.abs(v[1] - keys[0][1]) < 1e-9)) return;
    if (trackMap.has(k)) throw new Error(`dino: duplicate track '${k}'`);

    const keyframes: TrackSpec["keyframes"] = [];

    keys.forEach(([f, value], i) => {
      const entry: TrackSpec["keyframes"][number] = {
        frame: frame(f), value,
        ...(i > 0 ? { easing: keys[i - 1][2] ?? SOFT } : {})
      };

      const last = keyframes[keyframes.length - 1];

      if (last && last.frame === entry.frame) {
        keyframes[keyframes.length - 1] = { ...entry, easing: last.easing };
      } else {
        keyframes.push(entry);
      }
    });

    keyframes[0].value = keys[0][1];
    keyframes[keyframes.length - 1].value = keys[0][1];

    const track: TrackSpec = { target, property, keyframes };
    tracks.push(track);
    trackMap.set(k, track);
  }

  function tr(name: string, property: NodeProperty, keys: Key[]): void {
    const target = id(name);
    const node = localGroups.get(target) ?? localShapes.get(target);

    if (!node) throw new Error(`dino: missing target '${target}'`);

    node[property] = keys[0][1];
    addTrack(target, property, keys);
  }

  function sampleFrames(step = 1): number[] {
    const result: number[] = [];
    for (let f = 0; f < duration; f += step) {
      result.push(f / duration * END);
    }
    result.push(END);
    return result;
  }

  function sampled(
    name: string, property: NodeProperty,
    fn: (f: number) => number, step = 1
  ): void {
    tr(name, property, sampleFrames(step).map(
      f => [f, fn(f === END ? 0 : f), "linear"]
    ));
  }

  function animatePath(
    name: string,
    base: Point[],
    transform: (p: Point, index: number, f: number) => Point,
    step = 1
  ): void {
    const target = id(name);
    const shape = localShapes.get(target);

    if (!shape?.points || shape.points.length !== base.length) {
      throw new Error(`dino: invalid animated polygon '${target}'`);
    }

    const original = base.map(clonePoint);
    const frames = sampleFrames(step);

    original.forEach((p, index) => {
      const samples = frames.map((f, i) =>
        asymmetric(
          transform(clonePoint(p), index, f === END ? 0 : f),
          i === 0 || i === frames.length - 1
        )
      );

      const first = samples[0];
      shape.points![index] = clonePoint(first);

      if (!isAsymmetric(first)) {
        throw new Error(`dino: incompatible cubic '${target}#p0_${index}'`);
      }

      for (const property of VERTEX_PROPS) {
        let previous = vertexValue(first, property);

        const keys: Key[] = samples.map((q, i) => {
          let v = vertexValue(q, property);
          if (property === "rotation" && i > 0) {
            v = unwrapAngle(v, previous);
          }
          previous = v;
          return [frames[i], v, "linear"];
        });

        keys[keys.length - 1][1] = keys[0][1];

        addTrack(`${target}#p0_${index}`, property, keys);
      }
    });
  }

  // Shared performance timing.

  const jawAngle: Key[] = [
    [0, 0], [128, 0], [140, 0.7, LIFT],
    [147, -4], [157, -15], [170, -30],
    [183, -40], [193, -MAX_JAW], [202, -42],
    [211, -34], [221, -18], [231, -3, SETTLE],
    [239, 0], [END, 0]
  ];

  const closure: Key[] = [
    [0, 0],
    [20, 0, CLOSE], [24, 1, "hold"], [26, 1, OPEN], [34, 0],
    [58, 0, CLOSE], [62, 0.58, OPEN], [70, 0],
    [101, 0, CLOSE], [105, 0.68, OPEN], [114, 0],
    [125, 0, SLEEPY], [136, 0.22, SLEEPY],
    [146, 0.46, SLEEPY], [155, 0.78, CLOSE],
    [165, 1, "hold"], [224, 1, OPEN],
    [234, 0.72, SLEEPY], [244, 0.28, OPEN], [254, 0],
    [264, 0, CLOSE], [268, 1, "hold"],
    [270, 1, OPEN], [278, 0], [END, 0]
  ];

  const jawAt = (f: number) => sampleKeys(jawAngle, f);
  const mouthAmount = (f: number) => clamp(-jawAt(f) / MAX_JAW, 0, 1);
  const mouthVisibility = (f: number) => smoothstep(mouthAmount(f) / 0.08);
  const yawn = (f: number) => smoothstep(mouthAmount(f));

  // Hierarchy.

  g("shadow", "root", 0, 98);
  g("ground-near", "shadow", -31, 0);
  g("ground-far", "shadow", 15, 0);

  g("actor", "root", -3, 0);
  g("tail", "actor", 33, 48);
  g("foot-far", "actor", 32, 96);
  g("foot-near", "actor", -14, 96);
  g("upper", "actor", 0, 57);

  g("arm-far", "upper", -31, -37);
  g("body", "upper", 12, 10);
  g("back-plates", "body");

  g("head-pivot", "upper", -8, -65);
  g("head", "head-pivot", -15, -10);
  g("crest", "head");

  g("mouth", "head");
  g("mouth-interior", "mouth", 0, 0, {
    clipBy: id("mouth-clip")
  });

  g("mouth-floor", "mouth-interior");
  g("tongue", "mouth-interior");
  g("jaw", "head", 6, 24);

  g("eye-far", "head", -46, -17);
  g("eye-near", "head", 10, -17);
  g("brow-far", "head", -46, -40);
  g("brow-near", "head", 10, -43);
  g("arm-near", "upper", -6, -38);

  // Ground shadows.

  const shadowOpacity = theme === "dark" ? 1.25 : 1;

  oval("shadow-outer", "shadow", 2, 0, 194, 26, C.shadow, {
    opacity: 0.045 * shadowOpacity
  });

  oval("shadow-middle", "shadow", -2, 0, 157, 17, C.shadow, {
    opacity: 0.09 * shadowOpacity
  });

  oval("shadow-tail", "shadow", 61, -3, 65, 9, C.shadow, {
    opacity: 0.045 * shadowOpacity
  });

  for (const name of ["ground-near", "ground-far"]) {
    oval(`${name}-soft`, name, 0, 0, 60, 11, C.shadow, {
      opacity: 0.13 * shadowOpacity
    });
    oval(`${name}-contact`, name, 0, -1, 43, 5, C.shadow, {
      opacity: 0.21 * shadowOpacity
    });
  }

  // Tail.

  const tailPoints = points(
    [-27, -18, -24, 14], [3, -14, 8, 14],
    [29, -11, -5, 12], [51, -19, -35, 11],
    [65, -37, -65, 9], [69, -53, -88, 6],
    [76, -56, 26, 5], [83, -40, 85, 9],
    [77, -15, 121, 11], [57, 8, 151, 14],
    [29, 20, 169, 15], [-3, 26, 180, 15],
    [-28, 14, -130, 12]
  );

  path("tail-main", "tail", 0, 0, tailPoints, C.skin, {
    fill: shaded(C.skinLight, C.skinShade, 120, 91, C.skinMid),
    stroke: stroke()
  });

  const tailShadePoints = points(
    [-13, 13, 5, 9], [14, 12, -6, 12],
    [41, 3, -25, 10], [59, -13, -49, 9],
    [70, -32, -73, 7], [75, -30, 78, 5],
    [67, -8, 127, 10], [47, 10, 151, 10],
    [20, 18, 172, 11], [-10, 20, -170, 8]
  );

  path("tail-form-shadow", "tail", 0, 0, tailShadePoints, C.skinDeep, {
    opacity: 0.18, clipBy: id("tail-main")
  });

  const tailLightPoints = [
    curve(24, -2, -3, 0, 8),
    smooth(41, -8, -27, 8),
    smooth(55, -19, -51, 7),
    curve(65, -35, -73, 6, 0)
  ];

  line("tail-highlight", "tail", 0, 0, tailLightPoints, C.light, 2.6, {
    opacity: 0.49, clipBy: id("tail-main")
  });

  // Dorsal plates.

  function plate(
    name: string, parent: string, x: number, y: number,
    w: number, h: number, rotation: number
  ): void {
    g(name, parent, x, y, { rotation });

    path(`${name}-outline`, name, 0, 0, [
      curve(-w * 0.48, 4, -78, 4, h * 0.25),
      smooth(-w * 0.25, -h * 0.59, -54, h * 0.17),
      smooth(w * 0.04, -h, 0, w * 0.14),
      smooth(w * 0.32, -h * 0.56, 52, h * 0.19),
      curve(w * 0.49, 4, 111, h * 0.22, 4),
      smooth(0, 10, 180, w * 0.22)
    ], C.plate, {
      fill: shaded(C.plateLight, C.plateShade, w, h * 1.5, C.plate),
      stroke: stroke()
    });

    path(`${name}-light`, name, 0, 0, points(
      [-w * 0.25, -h * 0.29, -68, h * 0.10],
      [-w * 0.08, -h * 0.69, -56, h * 0.10],
      [w * 0.04, -h * 0.83, 12, w * 0.08],
      [w * 0.01, -h * 0.48, 113, h * 0.11],
      [-w * 0.17, -h * 0.19, 157, w * 0.08]
    ), "#FFF0C9", { opacity: 0.50 });
  }

  plate("tail-plate", "tail", 12, -14, 21, 18, 20);

  // Feet and claws.

  function makeFoot(parent: string, near: boolean): void {
    const base = near ? C.skin : C.skinMid;
    const dark = near ? C.skinShade : C.skinDeep;

    path(`${parent}-outline`, parent, 0, 0, points(
      [-17, -57, -43, 10], [7, -63, 9, 13],
      [24, -47, 73, 11], [24, -22, 101, 11],
      [12, -3, 156, 9], [-10, 0, 180, 9],
      [-27, -1, -174, 7], [-36, -10, -103, 6],
      [-32, -22, -44, 6], [-22, -34, -65, 8]
    ), base, {
      fill: shaded(near ? C.skinLight : C.skin, dark, 69, 81, base),
      stroke: stroke()
    });

    path(`${parent}-sole-shade`, parent, 0, 0, points(
      [-32, -10, 5, 8], [-8, -8, 0, 12],
      [18, -13, -21, 7], [15, -5, 154, 5],
      [-8, -3, 180, 10], [-29, -5, -145, 5]
    ), C.skinDeep, { opacity: 0.23 });

    oval(`${parent}-haunch-light`, parent, -1, -43, 25, 13, C.light, {
      opacity: near ? 0.31 : 0.15, rotation: -24
    });

    oval(`${parent}-haunch-pin-light`, parent, -8, -46, 9, 4, C.white, {
      opacity: near ? 0.20 : 0.08, rotation: -24
    });

    for (let i = 0; i < 3; i++) {
      path(`${parent}-claw-${i}`, parent,
        -26 + i * 12, -9 - (i === 1 ? 0 : 1), points(
          [-5, 1, -80, 3], [-1, -8, -8, 3],
          [4, -3, 60, 3], [5, 5, 145, 3],
          [-3, 6, -153, 3]
        ), C.ivory, {
          fill: shaded(C.ivory, C.ivoryShade, 12, 16),
          stroke: stroke(DETAIL), rotation: -5 + i * 3
        }
      );
    }

    for (let i = 0; i < 2; i++) {
      line(`${parent}-toe-fold-${i}`, parent, -20 + i * 12, -23, [
        curve(-1, 0, 75, 0, 3),
        curve(1, 7, 90, 3, 0)
      ], C.skinDeep, DETAIL, { opacity: 0.63 });
    }
  }

  makeFoot("foot-far", false);

  function makeArm(parent: string, near: boolean): void {
    path(`${parent}-outline`, parent, 0, 0, points(
      [-8, -13, -36, 6], [7, -12, 40, 7],
      [14, 2, 99, 7], [6, 16, 143, 7],
      [-9, 23, 170, 7], [-18, 17, -100, 5],
      [-16, 7, -64, 5]
    ), C.skin, {
      fill: shaded(
        near ? C.skinLight : C.skinMid,
        near ? C.skinShade : C.skinDeep, 37, 41, C.skin
      ),
      stroke: stroke(INNER)
    });

    oval(`${parent}-light`, parent, 0, -4, 12, 16, C.light, {
      opacity: near ? 0.31 : 0.13, rotation: 22
    });

    for (let i = 0; i < 2; i++) {
      path(`${parent}-claw-${i}`, parent, -12 + i * 7, 17 + i, points(
        [-3, 0, -83, 2], [0, -5, 0, 2], [3, 0, 80, 2],
        [3, 5, 170, 2], [-3, 5, -100, 2]
      ), C.ivory, {
        fill: shaded(C.ivory, C.ivoryShade, 7, 11),
        stroke: stroke(FINE)
      });
    }
  }

  makeArm("arm-far", false);

  // Body.

  type PlateSpec = [string, number, number, number, number, number];

  const backPlates: PlateSpec[] = [
    ["back-plate-1", 27, -98, 28, 30, 26],
    ["back-plate-2", 42, -73, 29, 32, 46],
    ["back-plate-3", 49, -46, 25, 27, 65],
    ["back-plate-4", 42, -21, 21, 22, 78]
  ];

  for (const [name, x, y, w, h, r] of backPlates) {
    plate(name, "back-plates", x, y, w, h, r);
  }

  path("body-outline", "body", 0, 0, points(
    [-30, -97, -42, 14], [4, -108, 8, 18],
    [36, -89, 47, 16], [51, -54, 86, 17],
    [41, -15, 126, 17], [8, 7, 176, 17],
    [-29, 1, -151, 16], [-49, -31, -98, 16],
    [-47, -67, -68, 15]
  ), C.skin, {
    fill: shaded(C.skinLight, C.skinShade, 105, 125, C.skin),
    stroke: stroke()
  });

  path("body-form-shadow", "body", 0, 0, points(
    [24, -95, 46, 12], [43, -64, 82, 13],
    [42, -29, 113, 13], [23, -5, 150, 12],
    [-1, -1, 195, 9], [16, -25, -67, 12],
    [25, -61, -94, 12]
  ), C.skinDeep, { opacity: 0.16 });

  path("belly", "body", 0, 0, points(
    [-32, -75, -40, 10], [-9, -83, 21, 11],
    [12, -63, 65, 12], [21, -34, 99, 13],
    [8, -7, 151, 10], [-18, -2, -166, 12],
    [-39, -20, -115, 10], [-42, -47, -79, 12]
  ), C.belly, {
    fill: shaded(C.bellyLight, C.bellyShade, 73, 91, C.belly)
  });

  for (let i = 0; i < 3; i++) {
    line(`belly-fold-${i}`, "body", -11, -56 + i * 15, [
      curve(-22 + i, -3, 19, 0, 8),
      smooth(-5, 2, 4, 9),
      curve(15 + i, -2, -22, 8, 0)
    ], C.bellyShade, 1.6, { opacity: 0.62 });
  }

  path("belly-light", "body", 0, 0, points(
    [-32, -65, -32, 8], [-20, -69, 75, 5],
    [-19, -47, 100, 8], [-27, -31, 163, 5],
    [-35, -43, -90, 8]
  ), C.white, { opacity: 0.20 });

  const bodySpots = [
    [29, -77, 14, 9, 32], [37, -61, 10, 7, 58],
    [29, -48, 8, 6, -18], [41, -43, 6, 5, 20],
    [31, -27, 12, 8, -28]
  ];

  bodySpots.forEach(([x, y, w, h, r], i) => {
    oval(`body-scale-${i}`, "body", x, y, w, h, C.skinDeep, {
      opacity: 0.24, rotation: r
    });
  });

  makeFoot("foot-near", true);

  const crestPlates: PlateSpec[] = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  for (const [name, x, y, w, h, r] of crestPlates) {
    plate(name, "crest", x, y, w, h, r);
  }

  // Mouth and lower jaw.
  //
  // The jaw is no longer a pale solid capsule.
  // Its upper edge is an internal lip, its exterior is green,
  // and the lower surface has a shallow convex cross-section.

  const JAW_X = 6;
  const JAW_Y = 24;

  const jawPoints = curves(
    [-71, 0, -34, 4.2, 6.8],
    [-53, -5, -3, 8, 11],
    [-29, -5.5, 2, 11, 10],
    [-7, -7, -8, 8, 6],
    [10, 2, 84, 7, 8],
    [4, 15, 132, 6, 8],
    [-18, 21, 174, 11, 12],
    [-43, 22.5, 188, 12, 10],
    [-64, 16.5, -148, 9, 7],
    [-75, 7.5, -90, 5.5, 4.2]
  );

  function jawWorld(x: number, y: number, angle: number): Vec {
    const q = rotate(x, y, angle);
    return { x: JAW_X + q.x, y: JAW_Y + q.y };
  }

  function reversedJawVertex(index: number, angle: number, inset = 2.2): Point {
    const p = jawPoints[index];
    const [di, dout] = distances(p);
    const q = jawWorld(p.x, p.y + inset, angle);

    return curve(
      q.x, q.y, (p.cubic?.rotation ?? 0) + angle + 180,
      dout, di
    );
  }

  // The cavity joins the upper lip and the rotating lower lip.
  // Its lower boundary uses the actual jaw control points.

  function cavityAt(angle: number): Point[] {
    const a = clamp(-angle / MAX_JAW, 0, 1);
    const front = jawWorld(jawPoints[0].x, jawPoints[0].y + 2, angle);

    return [
      curve(-73, 21, -6, 4, 10),
      curve(-50, 19.5, 0, 11, 12),
      curve(-24, 20, -3, 12, 11),
      curve(-2, 19, 8, 8, 7),
      curve(13, 28, 92, 7 + 3 * a, 8 + 3 * a),

      reversedJawVertex(3, angle),
      reversedJawVertex(2, angle),
      reversedJawVertex(1, angle),
      reversedJawVertex(0, angle),

      curve(
        lerp(-74, front.x - 6.5, 0.45 + a * 0.20),
        lerp(23.5, front.y, 0.53),
        -104, 3 + a * 8, 3 + a * 8
      )
    ];
  }

  const cavityPoints = cavityAt(0);
  const mouthClipPoints = cavityAt(0);

  path("mouth-cavity", "mouth", 0, 0, cavityPoints, C.mouthDeep, {
    fill: {
      gradient: linear(-13, 18, -43, 72, [
        ["#19131E", 0],
        ["#30202D", 0.38],
        ["#53303F", 0.73],
        ["#75434E", 1]
      ])
    },
    stroke: stroke(INNER),
    opacity: 0
  });

  mask("mouth-clip", "mouth", mouthClipPoints);

  // Recessed inner wall, warm near the lower mouth opening.

  path("mouth-inner-wall", "mouth-interior", 0, 0, curves(
    [-70, 30, -28, 7, 11],
    [-43, 25, -2, 12, 13],
    [-12, 26, 12, 10, 10],
    [8, 38, 85, 7, 10],
    [-7, 62, 146, 11, 12],
    [-34, 70, 179, 13, 13],
    [-58, 58, -138, 11, 9],
    [-72, 43, -92, 6, 5]
  ), C.mouthWall, {
    fill: {
      gradient: radial(-41, 49, 50, [
        ["#9B5866", 0],
        ["#75404E", 0.40],
        ["#482738", 0.76],
        ["#281C29", 1]
      ])
    },
    opacity: 0.9
  });

  // The dark recess is behind the tongue, not a dark outline
  // placed over an otherwise flat pink cavity.

  oval("throat-rim", "mouth-interior", -4, 35, 42, 37, C.mouthWall, {
    rotation: 12,
    fill: {
      gradient: radial(5, -3, 25, [
        ["#211821", 0],
        ["#35222F", 0.56],
        ["#734051", 1]
      ])
    }
  });

  path("throat-depth", "mouth-interior", -2, 34, curves(
    [-14, -7, -48, 5, 6],
    [-1, -13, 0, 6, 6],
    [12, -6, 67, 5, 6],
    [12, 8, 114, 6, 6],
    [0, 16, 178, 6, 7],
    [-13, 9, -134, 6, 5],
    [-17, 1, -86, 4, 4]
  ), "#1D1621", {
    fill: {
      gradient: radial(2, -3, 19, [
        ["#15111B", 0],
        ["#211722", 0.66],
        ["#382431", 1]
      ])
    }
  });

  // A narrow palatal surface leaves the rest of the cavity
  // dark instead of filling the opening with pale color.

  path("mouth-palate", "mouth-interior", 0, 0, curves(
    [-72, 21, -5, 4, 12],
    [-44, 20, 0, 13, 13],
    [-12, 21, 11, 11, 9],
    [5, 27, 98, 5, 5],
    [-8, 32, 175, 7, 11],
    [-39, 28, 183, 12, 11],
    [-65, 28, -156, 7, 4]
  ), C.gum, {
    fill: {
      gradient: linear(0, 20, 0, 33, [
        ["#3A2634", 0],
        ["#754251", 0.5],
        ["#4A2B3C", 1]
      ])
    },
    opacity: 0.76
  });

  // Jaw-local floor and lip. These are transformed using the
  // same angle and origin as the lower jaw.

  path("mouth-floor-shadow", "mouth-floor", 0, 0, curves(
    [-70, -1, -32, 4, 8],
    [-51, -13, -8, 10, 12],
    [-23, -14, 9, 12, 10],
    [-3, -8, 75, 7, 6],
    [-11, 2, 153, 6, 8],
    [-36, 6, 180, 12, 12],
    [-62, 5, -166, 8, 6]
  ), "#59303E", {
    fill: {
      gradient: linear(-30, -15, -30, 6, [
        ["#4A2636", 0],
        ["#75404F", 0.5],
        ["#A96370", 1]
      ])
    }
  });

  path("mouth-floor-gum", "mouth-floor", 0, 0, curves(
    [-70, -1, -30, 3, 7],
    [-52, -7, -5, 9, 11],
    [-28, -8.5, 0, 10, 10],
    [-7, -9, -5, 7, 4],
    [2, -4, 92, 4, 4],
    [-14, 1, 173, 8, 9],
    [-42, 2, 180, 12, 10],
    [-66, 3, -155, 6, 3]
  ), C.gum, {
    fill: {
      gradient: linear(-40, -9, -40, 4, [
        ["#633340", 0],
        ["#B37579", 0.50],
        ["#824A58", 1]
      ])
    }
  });

  // Tongue.
  //
  // A smaller, thicker, saturated organic volume.
  // Its silhouette is distinct from the green lower jaw.
  // The tongue follows the oral floor, with a slight lift
  // during peak opening. Only its bottom is occluded.

  oval("tongue-contact-shadow", "tongue", 1, 7, 42, 14, "#2C1A26", {
    opacity: 0.66
  });

  const tonguePoints = curves(
    [-20, 1, -91, 5, 5.5],
    [-14, -10.5, -30, 5.5, 6],
    [-5, -12.5, 8, 4, 4],
    [3, -10.8, 4, 3.5, 4.5],
    [13, -11.2, 22, 5, 5.5],
    [21, -3, 77, 5, 5],
    [17, 8, 139, 5, 6],
    [4, 12, 180, 7, 7],
    [-10, 10, -161, 6, 5.5],
    [-18, 6, -124, 4, 3.5]
  );

  path("tongue-shape", "tongue", 0, 0, tonguePoints, C.tongue, {
    fill: {
      gradient: radial(-10, -8, 33, [
        ["#FFC9C2", 0],
        ["#F3A3AA", 0.31],
        ["#DF7D91", 0.57],
        ["#B65773", 0.83],
        ["#87384F", 1]
      ])
    },
    stroke: stroke(1.2, "#713545")
  });

  path("tongue-root-shadow", "tongue", 0, 0, curves(
    [10, -10, 17, 4, 4],
    [19, -5, 71, 4, 4],
    [17, 7, 140, 5, 5],
    [4, 11, 180, 5, 5],
    [4, 4, -62, 4, 4],
    [12, -3, -80, 4, 3]
  ), C.tongueDeep, {
    fill: {
      gradient: linear(4, -6, 21, 8, [
        ["#CF7A8B", 0],
        ["#A34C68", 0.55],
        ["#793449", 1]
      ])
    },
    opacity: 0.58,
    clipBy: id("tongue-shape")
  });

  path("tongue-underside", "tongue", 0, 0, curves(
    [-19, 3, 23, 3, 6],
    [-9, 6.5, 4, 6, 7],
    [8, 5, -13, 7, 5],
    [18, 1, 85, 3.5, 4],
    [14, 9, 151, 5, 6],
    [0, 11.5, 180, 7, 7],
    [-13, 9, -151, 5, 5]
  ), C.tongueShade, {
    opacity: 0.38,
    clipBy: id("tongue-shape")
  });

  path("tongue-form-light", "tongue", 0, 0, curves(
    [-17, -2, -79, 3, 4],
    [-12, -8.5, -24, 4, 5],
    [-3, -8, 20, 4, 3.5],
    [0, -2, 91, 3, 3.5],
    [-8, 2, 168, 5, 4],
    [-15, 1, -144, 3, 3]
  ), C.tongueLight, {
    fill: {
      gradient: radial(-11, -6, 15, [
        ["#FFD4CB", 0],
        ["#F8B2B4", 0.48],
        ["#E38D9D", 1]
      ])
    },
    opacity: 0.70,
    clipBy: id("tongue-shape")
  });

  path("tongue-fold", "tongue", 0, 0, curves(
    [2, -10, 100, 0, 3],
    [0.6, -4, 92, 3, 3],
    [1.5, 3, 78, 3, 0],
    [-1.2, -3.5, -95, 3, 3],
    [0.2, -8, -82, 2, 2]
  ), C.tongueDeep, {
    opacity: 0.52,
    clipBy: id("tongue-shape")
  });

  oval("tongue-shine", "tongue", -11, -6.5, 10, 3.4, "#FFE0D5", {
    opacity: 0.68, rotation: -18,
    clipBy: id("tongue-shape")
  });

  // External lower jaw.
  //
  // The local y coordinate increases toward the darker underside.
  // A continuous green gradient replaces the large ivory patch.

  path("jaw-outline", "jaw", 0, 0, jawPoints, C.jawMid, {
    fill: {
      gradient: linear(-44, -5, -24, 25, [
        ["#D5EAB1", 0],
        ["#B8DB9F", 0.24],
        ["#96CC93", 0.52],
        ["#67AF86", 0.81],
        ["#458B70", 1]
      ])
    },
    stroke: stroke()
  });

  // The pale chin is now an inset, curved highlight,
  // occupying only a small part of the external jaw.

  path("jaw-light", "jaw", 0, 0, curves(
    [-68, 4, -65, 3, 4],
    [-56, 1, -4, 6, 8],
    [-36, 2.5, 7, 8, 7],
    [-16, 2, -8, 6, 4],
    [-17, 9, 145, 4, 6],
    [-36, 13, 179, 9, 9],
    [-56, 11, -163, 7, 5],
    [-66, 8, -130, 4, 3]
  ), C.jawLight, {
    fill: {
      gradient: radial(-54, 3, 36, [
        ["#EAF4CA", 0],
        ["#D2E8B2", 0.46],
        ["#A1CE99", 1]
      ])
    },
    opacity: 0.64,
    clipBy: id("jaw-outline")
  });

  path("jaw-cheek-form", "jaw", 0, 0, curves(
    [-4, -3, 11, 4, 4],
    [8, 2, 81, 5, 5],
    [1, 14, 138, 6, 7],
    [-18, 20, 173, 8, 8],
    [-32, 20, -163, 5, 5],
    [-18, 12, -35, 6, 6],
    [-9, 3, -60, 4, 4]
  ), C.jawDeep, {
    fill: {
      gradient: linear(-26, 4, 8, 18, [
        ["#A4CE98", 0],
        ["#73B38A", 0.48],
        ["#438B70", 1]
      ])
    },
    opacity: 0.48,
    clipBy: id("jaw-outline")
  });

  path("jaw-lower-shade", "jaw", 0, 0, curves(
    [-69, 10, 43, 4, 5],
    [-54, 16, 13, 6, 8],
    [-31, 17.5, -4, 9, 8],
    [-9, 11, -29, 7, 5],
    [0, 11, 108, 3, 4],
    [-13, 19, 151, 6, 7],
    [-35, 22, 180, 9, 9],
    [-57, 19, -157, 8, 6],
    [-69, 14, -128, 4, 4]
  ), C.jawDeep, {
    opacity: 0.33,
    clipBy: id("jaw-outline")
  });

  oval("jaw-chin-glow", "jaw", -61, 4, 11, 4.5, "#F1F7D7", {
    opacity: 0.45, rotation: 12,
    clipBy: id("jaw-outline")
  });

  // This narrow inner lip separates the green exterior
  // from the pink mouth interior. It is not cream-colored.

  path("jaw-inner-rim", "jaw", 0, 0, curves(
    [-70, 0.2, -29, 0, 6],
    [-53, -4.1, -3, 8, 10],
    [-29, -4.6, 1, 10, 9],
    [-8, -6.0, -5, 7, 0],
    [-27, -0.5, 175, 8, 9],
    [-51, 0.2, 180, 10, 8],
    [-66, 2.6, -160, 5, 2]
  ), "#69414B", {
    fill: {
      gradient: linear(-40, -5, -40, 3, [
        ["#653744", 0],
        ["#A87575", 0.38],
        ["#7E9F78", 1]
      ])
    },
    opacity: 0,
    clipBy: id("jaw-outline")
  });

  // Main upper head.

  path("head-outline", "head", 0, 0, [
    smooth(-49, -49, -38, 16),
    smooth(-13, -66, -3, 19),
    smooth(25, -59, 29, 18),
    smooth(49, -32, 67, 17),
    smooth(54, 1, 98, 15),
    smooth(40, 25, 143, 14),
    smooth(15, 31, 179, 10),
    smooth(-1, 22, -166, 8),
    smooth(-27, 24, 179, 13),
    smooth(-54, 24, -177, 13),
    curve(-73, 22, -134, 6, 9),
    smooth(-82, 1, -94, 11),
    smooth(-70, -23, -42, 13)
  ], C.skin, {
    fill: shaded(C.skinLight, C.skinShade, 140, 115, C.skin),
    stroke: stroke()
  });

  path("head-rim-shadow", "head", 0, 0, points(
    [30, -49, 40, 10], [47, -21, 79, 13],
    [45, 10, 112, 12], [24, 25, 154, 11],
    [13, 25, 196, 5], [23, 13, -58, 10],
    [29, -17, -96, 12]
  ), C.skinDeep, { opacity: 0.17 });

  path("forehead-light", "head", 0, 0, points(
    [-43, -45, -35, 10], [-19, -56, -5, 10],
    [5, -52, 24, 8], [10, -44, 131, 5],
    [-15, -43, 169, 10], [-36, -35, 162, 8],
    [-47, -37, -90, 4]
  ), C.light, { opacity: 0.40 });

  oval("forehead-pin-light", "head", -34, -45, 12, 5, C.white, {
    opacity: 0.46, rotation: -24
  });

  path("muzzle", "head", 0, 0, points(
    [-67, -12, -29, 12], [-42, -17, 3, 13],
    [-15, -10, 26, 12], [2, 8, 72, 9],
    [-5, 18, 154, 8], [-29, 20, 178, 13],
    [-60, 20, -167, 12], [-76, 11, -106, 8],
    [-75, -3, -64, 7]
  ), C.muzzle, {
    fill: shaded(C.muzzleLight, C.muzzleShade, 95, 49, C.muzzle)
  });

  oval("muzzle-highlight", "head", -56, -5, 34, 11, C.light, {
    opacity: 0.38, rotation: -8
  });

  oval("nostril-far", "head", -67, 4, 6, 8, C.skinDeep, {
    rotation: -27
  });

  oval("nostril-near", "head", -49, 3, 8, 10, C.ink, {
    rotation: -23
  });

  oval("nostril-light", "head", -50, 0, 2.7, 2.2, C.muzzleLight, {
    opacity: 0.52
  });

  const headSpots = [
    [26, -42, 13, 8, 27], [37, -28, 10, 7, 48],
    [18, -51, 7, 5, -5], [39, -13, 6, 5, 18]
  ];

  headSpots.forEach(([x, y, w, h, r], i) => {
    oval(`head-scale-${i}`, "head", x, y, w, h, C.skinDeep, {
      opacity: 0.24, rotation: r
    });
  });

  // Teeth.

  function tooth(
    name: string, x: number, y: number,
    size = 1, rotation = 0, opacity = 1
  ): void {
    g(name, "head", x, y, { rotation, opacity });

    path(`${name}-shape`, name, 0, 0, curves(
      [-5 * size, -2 * size, -18, 2.5 * size, 3 * size],
      [5 * size, -2 * size, 18, 3 * size, 2.4 * size],
      [5 * size, 3 * size, 110, 2.5 * size, 2.3 * size],
      [0, 9 * size, 180, 2.3 * size, 2.3 * size],
      [-5 * size, 3 * size, -105, 2.5 * size, 2.5 * size]
    ), C.ivory, {
      fill: shaded(C.ivory, C.ivoryShade, 12 * size, 14 * size),
      stroke: stroke(FINE)
    });

    oval(`${name}-light`, name, -1.5 * size, 0.8 * size,
      2.5 * size, 3.3 * size, C.white, { opacity: 0.38 });
  }

  tooth("upper-tooth-main", -46, 23, 0.96, -6);
  tooth("upper-tooth-secondary", -17, 23, 0.66, 5, 0);

  path("upper-lip-light", "head", 0, 0, curves(
    [-69, 19, -9, 0, 6], [-49, 18.2, 2, 8, 9],
    [-25, 18.7, -5, 9, 7], [-8, 17.5, -14, 5, 0],
    [-25, 21.3, 177, 7, 9], [-49, 21, 183, 9, 8]
  ), C.muzzleLight, { opacity: 0.24 });

  line("smile-dimple", "head", -1, 21, [
    curve(-5, -5, 12, 0, 3),
    smooth(0, -2, 48, 3),
    curve(2, 3, 91, 3, 0)
  ], C.skinDeep, INNER);

  path("satisfied-smile", "head", -29, 23, curves(
    [-23, 0, 7, 0, 7], [0, 2, 0, 9, 9],
    [22, -3, -25, 7, 0], [0, 3.5, 179, 9, 9]
  ), C.ink, { opacity: 0 });

  // Eyes.
  //
  // An animated aperture clips the rigid eyeball.
  // The fully closed expression uses a broad tapered arc,
  // with its endpoints aligned to the closing aperture.

  function aperture(w: number, h: number, c: number): Point[] {
    c = clamp(c, 0, 1);

    const rx = w / 2;
    const ry = h / 2;
    const late = smoothstep((c - 0.4) / 0.6);

    const sx = rx * (1 - 0.035 * c);
    const sy = 0.3 * c;
    const seamY = h * 0.16;

    const top = lerp(-ry, seamY - 0.15, c);
    const bottom = lerp(ry, seamY + 0.15, late);

    const upperHandle = Math.max(0.12, Math.abs(sy - top) * 0.5523);
    const lowerHandle = Math.max(0.12, Math.abs(bottom - sy) * 0.5523);
    const sideRotation = lerp(90, 90, late);

    return curves(
      [0, top, 0, sx * 0.5523, sx * 0.5523],
      [sx, sy, sideRotation, upperHandle, lowerHandle],
      [0, bottom, 180, sx * 0.5523, sx * 0.5523],
      [-sx, sy, -sideRotation, lowerHandle, upperHandle]
    );
  }

  // A filled ribbon allows continuous variation in thickness.
  // The endpoint tangent follows the arc, not a round line cap.

  function closedLidAt(w: number, h: number, amount: number): Point[] {
    const a = smoothstep(amount);
    const rx = w * lerp(0.48, 0.49, a);
    const edge = 0.3;
    const bend = h * lerp(0.16, 0.23, a);
    const thick = w * lerp(0.087, 0.115, a);
    const center = edge + bend;

    return curves(
      [-rx, edge, 28, 0, rx * 0.25],

      [-rx * 0.53, edge + bend * 0.68 - thick * 0.30,
        24, rx * 0.20, rx * 0.22],

      [0, center - thick * 0.50,
        0, rx * 0.23, rx * 0.23],

      [rx * 0.53, edge + bend * 0.68 - thick * 0.30,
        -24, rx * 0.22, rx * 0.20],

      [rx, edge, -28, rx * 0.25, 0],

      [rx * 0.53, edge + bend * 0.80 + thick * 0.32,
        157, rx * 0.20, rx * 0.22],

      [0, center + thick * 0.50,
        180, rx * 0.23, rx * 0.23],

      [-rx * 0.53, edge + bend * 0.80 + thick * 0.32,
        -157, rx * 0.22, rx * 0.20]
    );
  }

  // The closed eyelid is an actual convex lid surface,
  // sharing its lower region with the closed seam.

  function lidVolumeAt(w: number, h: number, amount: number): Point[] {
    const a = smoothstep(amount);
    const rx = w * 0.47;
    const bend = h * lerp(0.16, 0.23, a);

    return curves(
      [-rx, 0.3, -24, 0, rx * 0.25],
      [-rx * 0.55, -h * 0.18, -23, rx * 0.22, rx * 0.22],
      [0, -h * 0.25, 0, rx * 0.26, rx * 0.26],
      [rx * 0.55, -h * 0.18, 23, rx * 0.22, rx * 0.22],
      [rx, 0.3, 24, rx * 0.25, 0],
      [rx * 0.52, bend * 0.73, 157, rx * 0.20, rx * 0.22],
      [0, bend, 180, rx * 0.25, rx * 0.25],
      [-rx * 0.52, bend * 0.73, -157, rx * 0.22, rx * 0.20]
    );
  }

  function makeEye(parent: string, near: boolean): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;
    const gazeX = near ? -3 : -2.5;
    const delay = near ? 0 : 1;

    const closedAt = (f: number) =>
      sampleKeys(closure, Math.max(0, f - delay));

    const openVisible = (f: number) =>
      1 - smoothstep((closedAt(f) - 0.86) / 0.12);

    g(`${parent}-open`, parent);

    oval(`${parent}-socket`, `${parent}-open`, 0, 0,
      w + 6, h + 5, C.skinDeep, { opacity: 0.12 });

    const clipPoints = aperture(w, h, 0);
    mask(`${parent}-clip`, `${parent}-open`, clipPoints);

    g(`${parent}-visible`, `${parent}-open`, 0, 0, {
      clipBy: id(`${parent}-clip`)
    });

    oval(`${parent}-sclera`, `${parent}-visible`, 0, 0,
      w + 1, h + 1, C.sclera, {
        fill: shaded(C.white, C.scleraShade, w, h)
      });

    g(`${parent}-gaze`, `${parent}-visible`, gazeX, 1.5);

    oval(`${parent}-iris`, `${parent}-gaze`, 0, 0,
      near ? 18 : 14.5, near ? 25 : 20.5, C.iris, {
        fill: shaded(C.iris, C.irisLight, 18, 25)
      });

    oval(`${parent}-iris-rim`, `${parent}-gaze`, 0, 1,
      near ? 14 : 11, near ? 21 : 17, C.irisLight, {
        opacity: 0.20
      });

    oval(`${parent}-pupil`, `${parent}-gaze`, -0.8, -0.7,
      near ? 12.5 : 10, near ? 20 : 16.5, C.pupil);

    oval(`${parent}-shine-large`, `${parent}-gaze`, -3.6, -6.5,
      near ? 6.4 : 5.2, near ? 7.4 : 6, C.white);

    oval(`${parent}-shine-small`, `${parent}-gaze`, 3.1, 5.4,
      2.6, 2.6, C.white, { opacity: 0.86 });

    line(`${parent}-reflection`, `${parent}-gaze`, 0, 0, [
      curve(-4.5, 7.2, 32, 0, 2.8),
      smooth(0, 9.1, 0, 2.1),
      curve(4.5, 7, -35, 2.8, 0)
    ], C.irisLight, FINE, { opacity: 0.79 });

    const outlinePoints = aperture(w, h, 0);

    registerShape({
      id: id(`${parent}-outline`),
      parent: id(`${parent}-open`),
      type: "polygon", x: 0, y: 0,
      points: outlinePoints, closed: true,
      stroke: stroke(INNER)
    });

    // Crease above a partially closed eye.

    g(`${parent}-lid-fold`, parent, 0, -h / 2 - 3, { opacity: 0 });

    path(`${parent}-lid-fold-line`, `${parent}-lid-fold`, 0, 0, curves(
      [-w * 0.37, 1.5, -17, 0, w * 0.15],
      [0, -0.9, 0, w * 0.22, w * 0.22],
      [w * 0.37, 1, 17, w * 0.15, 0],
      [0, 0.25, 180, w * 0.22, w * 0.22]
    ), C.skinDeep, { opacity: 0.58 });

    // Full closed expression.

    g(`${parent}-closed`, parent, 0, 0, { opacity: 0 });

    const lidVolume = lidVolumeAt(w, h, 0);

    path(`${parent}-closed-volume`, `${parent}-closed`, 0, 0,
      lidVolume, C.skin, {
        fill: {
          gradient: linear(0, -h * 0.25, 0, h * 0.25, [
            [C.skinLight, 0],
            [C.skin, 0.48],
            [C.skinShade, 1]
          ])
        },
        opacity: 0.52
      });

    path(`${parent}-closed-light`, `${parent}-closed`, 0, 0, curves(
      [-w * 0.32, -h * 0.07, -23, 0, w * 0.12],
      [0, -h * 0.17, 0, w * 0.17, w * 0.17],
      [w * 0.32, -h * 0.07, 23, w * 0.12, 0],
      [0, -h * 0.105, 180, w * 0.17, w * 0.17]
    ), C.skinLight, { opacity: 0.38 });

    const closedPoints = closedLidAt(w, h, 0);

    path(`${parent}-closed-line`, `${parent}-closed`, 0, 0,
      closedPoints, C.ink);

    path(`${parent}-closed-fold`, `${parent}-closed`, 0, 0, curves(
      [-w * 0.28, h * 0.21, 19, 0, w * 0.10],
      [0, h * 0.27, 0, w * 0.16, w * 0.16],
      [w * 0.28, h * 0.21, -19, w * 0.10, 0],
      [0, h * 0.30, 180, w * 0.16, w * 0.16]
    ), C.skinDeep, { opacity: 0.31 });

    // Paired geometry is generated from the same functions.

    animatePath(`${parent}-clip`, clipPoints,
      (_p, i, f) => aperture(w, h, closedAt(f))[i]);

    animatePath(`${parent}-outline`, outlinePoints,
      (_p, i, f) => aperture(w, h, closedAt(f))[i]);

    animatePath(`${parent}-closed-line`, closedPoints,
      (_p, i, f) => closedLidAt(w, h, mouthAmount(f))[i]);

    animatePath(`${parent}-closed-volume`, lidVolume,
      (_p, i, f) => lidVolumeAt(w, h, mouthAmount(f))[i]);

    sampled(`${parent}-open`, "opacity", openVisible);
    sampled(`${parent}-closed`, "opacity", f => 1 - openVisible(f));

    sampled(`${parent}-socket`, "opacity",
      f => 0.12 * Math.pow(1 - closedAt(f), 1.8), 2);

    sampled(`${parent}-lid-fold`, "y",
      f => lerp(-h / 2 - 3, -1.8, closedAt(f)));

    sampled(`${parent}-lid-fold`, "opacity", f => {
      const c = closedAt(f);
      return smoothstep(c / 0.2) *
        (1 - smoothstep((c - 0.72) / 0.28));
    });

    sampled(`${parent}-closed`, "rotation",
      f => (near ? -1 : 1) * 2.5 * yawn(f), 2);

    sampled(`${parent}-closed-volume`, "opacity",
      f => 0.44 + 0.14 * yawn(f));

    sampled(`${parent}-closed-fold`, "y",
      f => h * 0.075 * yawn(f));

    sampled(`${parent}-closed-fold`, "opacity",
      f => 0.24 + 0.10 * yawn(f));

    tr(`${parent}-gaze`, "x", [
      [0, gazeX], [16, gazeX - 1], [35, gazeX],
      [47, gazeX + 1.9], [64, gazeX + 1.1],
      [80, gazeX], [93, gazeX + 2], [111, gazeX + 0.8],
      [128, gazeX], [145, gazeX - 0.5],
      [165, gazeX], [224, gazeX], [238, gazeX + 0.5],
      [254, gazeX - 0.6], [264, gazeX], [END, gazeX]
    ]);

    const gazeYKeys: Key[] = [
      [0, 1.5], [35, 1.5], [48, 3.7],
      [62, 3.5], [80, 1.5], [93, 3.8],
      [108, 3.2], [125, 1.5], [145, 2.3],
      [165, 2.8], [224, 2.8], [238, 2.4],
      [254, 1.5], [END, 1.5]
    ];

    sampled(`${parent}-gaze`, "y",
      f => sampleKeys(gazeYKeys, f) +
        2.4 * Math.sin(Math.PI * closedAt(f)));
  }

  makeEye("eye-far", false);
  makeEye("eye-near", true);

  // Brows.

  line("brow-far-shape", "brow-far", 0, 0, [
    curve(-8, 2, -33, 0, 4),
    smooth(0, -2, 0, 4),
    curve(8, 1, 29, 4, 0)
  ], C.skinDeep, 3);

  line("brow-near-shape", "brow-near", 0, 0, [
    curve(-11, 2, -28, 0, 5),
    smooth(0, -3, 0, 5),
    curve(11, 0, 29, 5, 0)
  ], C.skinDeep, 3.2);

  // Cheeks and freckles.

  oval("cheek-near-soft", "head", 29, 13, 27, 17, C.blushWarm, {
    opacity: 0.27, rotation: -15
  });

  oval("cheek-near-core", "head", 28, 13, 19, 10, C.blush, {
    opacity: 0.44, rotation: -15
  });

  oval("cheek-near-light", "head", 25, 10, 10, 4, C.blushLight, {
    opacity: 0.54, rotation: -15
  });

  oval("cheek-far", "head", -66, 16, 14, 7, C.blushWarm, {
    opacity: 0.45, rotation: 13
  });

  const freckles = [
    [20, 10, 2.5], [26, 15, 2.1], [32, 10, 2.7],
    [-63, 13, 2], [-57, 16, 1.8]
  ];

  freckles.forEach(([x, y, size], i) => {
    oval(`freckle-${i}`, "head", x, y, size, size,
      mix(C.skinDeep, C.blush, 0.18), { opacity: 0.54 });
  });

  makeArm("arm-near", true);

  // Continuous tail deformation.
  // A shared deformation field preserves the shading registration.

  function tailField(x: number, y: number, f: number): Vec {
    const u = clamp((x + 12) / 94, 0, 1);
    const phase = TAU * 3 * f / END - u * 1.08;
    const bend = u * u;
    const amplitude = 11.4 - 2.2 * mouthAmount(f);

    const dy = Math.sin(phase) * amplitude * bend +
      Math.sin(phase * 2 + 0.3) * bend;

    const dx = -Math.cos(phase) * 2.8 * bend +
      dy * 0.08 + (y + 12) * Math.sin(phase) * 0.020 * u;

    return { x: x + dx, y: y + dy };
  }

  function deformTailVertex(p: Point, f: number): Point {
    if (!p.cubic) throw new Error("dino: missing tail cubic handles");

    const q = tailField(p.x, p.y, f);
    const a = p.cubic.rotation * DEG;
    const tx = Math.cos(a), ty = Math.sin(a);
    const epsilon = 0.25;

    const start = tailField(p.x - tx * epsilon, p.y - ty * epsilon, f);
    const end = tailField(p.x + tx * epsilon, p.y + ty * epsilon, f);

    const vx = (end.x - start.x) / (2 * epsilon);
    const vy = (end.y - start.y) / (2 * epsilon);

    const r = unwrapAngle(Math.atan2(vy, vx) / DEG, p.cubic.rotation);
    const scale = clamp(Math.hypot(vx, vy), 0.7, 1.35);
    const [di, dout] = distances(p);

    return curve(q.x, q.y, r, di * scale, dout * scale);
  }

  const tailPaths: Array<[string, Point[]]> = [
    ["tail-main", tailPoints],
    ["tail-form-shadow", tailShadePoints],
    ["tail-highlight", tailLightPoints]
  ];

  for (const [name, vertices] of tailPaths) {
    animatePath(name, vertices, (p, _i, f) => deformTailVertex(p, f), 3);
  }

  sampled("tail-plate", "x", f => tailField(12, -14, f).x, 3);
  sampled("tail-plate", "y", f => tailField(12, -14, f).y, 3);

  tr("tail", "rotation", [
    [0, 0], [27, -3], [48, 2], [62, 5, SETTLE],
    [73, -2], [84, -3], [100, 2], [106, 5, SETTLE],
    [118, -2], [140, 0], [163, -3], [188, 2],
    [203, 3], [224, -2], [248, 1], [270, -2], [END, 0]
  ]);

  tr("tail", "y", [
    [0, 48], [41, 48], [55, 46], [64, 50, SETTLE],
    [79, 48], [98, 46], [108, 50, SETTLE], [124, 48],
    [165, 46], [190, 45], [220, 49], [241, 48], [END, 48]
  ]);

  // Foot stomps.

  function stomp(name: string, shadowName: string, s: number, lift: number): void {
    const floor = 96;

    tr(name, "y", [
      [0, floor], [s, floor], [s + 8, floor, LIFT],
      [s + 18, floor - lift], [s + 22, floor - lift * 1.035, FALL],
      [s + 29, floor, "hold"], [s + 42, floor], [END, floor]
    ]);

    tr(name, "rotation", [
      [0, 0], [s + 8, 0, LIFT], [s + 16, -7],
      [s + 22, -9, FALL], [s + 29, 0], [END, 0]
    ]);

    tr(name, "scaleY", [
      [0, 1], [s, 1], [s + 6, 0.975, LIFT],
      [s + 18, 1.025], [s + 22, 1.055, FALL],
      [s + 29, 0.87, SETTLE], [s + 35, 1.025],
      [s + 43, 1], [END, 1]
    ]);

    tr(name, "scaleX", [
      [0, 1], [s, 1], [s + 6, 1.025, LIFT],
      [s + 18, 0.985], [s + 22, 0.96, FALL],
      [s + 29, 1.105, SETTLE], [s + 35, 0.985],
      [s + 43, 1], [END, 1]
    ]);

    tr(shadowName, "opacity", [
      [0, 1], [s + 8, 1], [s + 18, 0.32],
      [s + 22, 0.27, FALL], [s + 29, 1, SETTLE],
      [s + 42, 1], [END, 1]
    ]);

    tr(shadowName, "scaleX", [
      [0, 1], [s + 8, 1], [s + 18, 0.87],
      [s + 22, 0.82, FALL], [s + 29, 1.12, SETTLE],
      [s + 42, 1], [END, 1]
    ]);

    const base = 0.21 * shadowOpacity;

    tr(`${shadowName}-contact`, "opacity", [
      [0, base], [s + 8, base], [s + 18, 0.02 * shadowOpacity],
      [s + 22, 0.01 * shadowOpacity, FALL],
      [s + 29, 0.29 * shadowOpacity, SETTLE],
      [s + 42, base], [END, base]
    ]);
  }

  stomp("foot-near", "ground-near", 33, 21);
  stomp("foot-far", "ground-far", 76, 18);

  // Weight transfer.

  tr("upper", "x", [
    [0, 0], [27, 0], [36, 3.5, LIFT],
    [43, 7.5], [53, 8, FALL], [62, 2, SETTLE],
    [70, -1], [76, 0], [83, -3.5, LIFT],
    [91, -7.5], [98, -8, FALL], [105, -2, SETTLE],
    [114, 1], [125, 0], [144, -0.5],
    [181, 1.5], [199, 1.8], [232, -0.8],
    [250, 0], [END, 0]
  ]);

  tr("upper", "y", [
    [0, 57], [24, 56], [33, 57], [41, 60, LIFT],
    [51, 53], [55, 52.5, FALL], [62, 62, SETTLE],
    [70, 55.2], [80, 57], [84, 60, LIFT],
    [94, 53], [98, 52.5, FALL], [105, 62, SETTLE],
    [113, 55.2], [124, 57], [144, 59],
    [166, 55], [190, 53.5], [202, 54],
    [221, 57], [237, 59, SETTLE], [254, 57],
    [267, 56], [END, 57]
  ]);

  tr("upper", "rotation", [
    [0, 0], [30, 0], [44, 3.6], [53, 4, FALL],
    [63, -1.6, SETTLE], [73, 0.7], [80, 0],
    [93, -3.6], [98, -4, FALL], [106, 1.6, SETTLE],
    [116, -0.6], [127, 0], [145, -1.4], [171, 2],
    [193, 2.4], [208, 1.4], [237, -1.2],
    [254, 0], [END, 0]
  ]);

  tr("body", "scaleY", [
    [0, 1], [24, 1.025], [33, 1], [41, 0.96, LIFT],
    [53, 1.05, FALL], [62, 0.91, SETTLE], [70, 1.035],
    [80, 1], [84, 0.96, LIFT], [97, 1.05, FALL],
    [105, 0.91, SETTLE], [113, 1.035], [126, 1],
    [145, 0.973, LIFT], [170, 1.045], [193, 1.07],
    [202, 1.06], [221, 1.025], [237, 0.955, SETTLE],
    [254, 1], [267, 1.022], [END, 1]
  ]);

  tr("body", "scaleX", [
    [0, 1], [24, 1.012], [33, 1], [41, 1.032, LIFT],
    [53, 0.975, FALL], [62, 1.085, SETTLE], [70, 0.982],
    [80, 1], [84, 1.032, LIFT], [97, 0.975, FALL],
    [105, 1.085, SETTLE], [113, 0.982], [126, 1],
    [145, 1.016], [170, 1.018], [193, 1.044],
    [202, 1.04], [221, 1.025], [237, 1.05, SETTLE],
    [254, 1], [267, 1.012], [END, 1]
  ]);

  // Head overlap.
  //
  // During the yawn the head tilts back less than v5.
  // The wider lower-jaw rotation supplies the opening.

  tr("head-pivot", "y", [
    [0, -65], [25, -66.2], [36, -65],
    [54, -67, FALL], [66, -60.8, SETTLE],
    [75, -66.2], [83, -65], [98, -67, FALL],
    [109, -60.8, SETTLE], [118, -66.2], [130, -65],
    [145, -62, LIFT], [164, -67], [185, -70],
    [198, -71], [212, -69], [238, -62, SETTLE],
    [254, -65], [267, -66.1], [END, -65]
  ]);

  tr("head-pivot", "rotation", [
    [0, 0], [27, -1.3], [38, 0],
    [53, -3.4, FALL], [67, 4.6, SETTLE],
    [76, -1.1], [84, 0], [97, -3.2, FALL],
    [110, 4.5, SETTLE], [119, -1], [132, 0],
    [145, -4, LIFT], [160, 1.8],
    [177, 6.4], [193, 8.8], [202, 8.5],
    [212, 5.5], [238, -2.6, SETTLE],
    [250, 0.8], [260, -0.7], [END, 0]
  ]);

  tr("head", "scaleX", [
    [0, 1], [55, 0.985, FALL], [67, 1.035, SETTLE],
    [79, 1], [98, 0.985, FALL], [110, 1.035, SETTLE],
    [124, 1], [145, 1.018], [180, 0.984],
    [199, 0.98], [216, 0.99], [238, 1.025, SETTLE],
    [254, 1], [END, 1]
  ]);

  tr("head", "scaleY", [
    [0, 1], [55, 1.018, FALL], [67, 0.964, SETTLE],
    [79, 1], [98, 1.018, FALL], [110, 0.964, SETTLE],
    [124, 1], [145, 0.982], [180, 1.028],
    [199, 1.032], [216, 1.012], [238, 0.976, SETTLE],
    [254, 1], [END, 1]
  ]);

  // Dorsal plate overlap, shared for the back and crest.

  function animatePlates(specs: PlateSpec[], crest: boolean): void {
    specs.forEach(([name, , , , , r], i) => {
      const lag = i * 2;
      const amplitude = crest ? 3 : 3 + i * 0.45;

      tr(name, "rotation", [
        [0, r],
        [27 + lag, r + (crest ? 1.1 : -1.4)],
        [43 + lag, r],
        [(crest ? 63 : 59) + lag, r - amplitude],
        [(crest ? 72 : 68) + lag, r + amplitude * 0.88, SETTLE],
        [(crest ? 85 : 79) + lag, r],
        [(crest ? 106 : 102) + lag, r - amplitude],
        [(crest ? 115 : 111) + lag, r + amplitude * 0.88, SETTLE],
        [132 + lag, r],
        [150 + lag, r - 1.5],
        [187 + lag, r + 2.4],
        [204 + lag, r + 1.7],
        [240 + lag, r - 2.1],
        [258 + lag, r],
        [END, r]
      ]);
    });
  }

  animatePlates(backPlates, false);
  animatePlates(crestPlates, true);

  // Forearm overlap.

  tr("arm-near", "rotation", [
    [0, 0], [25, 2], [40, -4], [54, -10],
    [66, 10, SETTLE], [77, -2], [89, 5],
    [99, 9], [110, -8, SETTLE], [126, 0],
    [140, 5], [154, -4], [174, -14],
    [193, -20], [202, -21], [218, -12],
    [240, 7, SETTLE], [254, -2], [267, 2], [END, 0]
  ]);

  tr("arm-far", "rotation", [
    [0, 0], [29, -2], [49, 5], [64, -6],
    [80, 0], [94, -9], [108, 8, SETTLE],
    [125, 0], [145, 4], [174, 11],
    [193, 18], [202, 19], [218, 12],
    [240, -5, SETTLE], [254, 0], [END, 0]
  ]);

  tr("arm-near", "y", [
    [0, -38], [54, -40], [67, -36], [80, -38],
    [98, -40], [111, -36], [128, -38], [145, -37],
    [175, -41], [195, -42], [205, -42],
    [222, -39], [240, -36], [254, -38], [END, -38]
  ]);

  // Eyebrows follow fatigue, effort and recovery.

  for (const near of [false, true]) {
    const name = near ? "brow-near" : "brow-far";
    const baseY = near ? -43 : -40;
    const side = near ? 1 : -1;

    const yKeys: Key[] = [
      [0, 0], [35, 0], [49, -2.7], [67, 1.8],
      [80, 0], [94, -2.5], [110, 1.8], [125, 0],
      [140, 2.7], [155, 1.8], [174, 2.5],
      [193, 3.2], [202, 3.2], [224, 2],
      [240, 1], [252, -1], [262, 0], [END, 0]
    ];

    tr(name, "y", yKeys.map(([f, v, e]) => [f, baseY + v, e]));

    const rKeys: Key[] = [
      [0, 0], [35, 0], [48, -5], [67, 3],
      [81, 0], [94, -4], [111, 3], [128, 0],
      [143, 7], [158, 5], [176, 2],
      [193, 5], [202, 5], [224, 3],
      [240, 2], [254, -2], [262, 0], [END, 0]
    ];

    tr(name, "rotation", rKeys.map(([f, v, e]) => [f, v * side, e]));
  }

  // Synchronized mouth performance.

  sampled("jaw", "rotation", jawAt);

  animatePath("mouth-cavity", cavityPoints,
    (_p, i, f) => cavityAt(jawAt(f))[i]);

  animatePath("mouth-clip", mouthClipPoints,
    (_p, i, f) => cavityAt(jawAt(f))[i]);

  sampled("mouth-cavity", "opacity", mouthVisibility);
  sampled("mouth-interior", "opacity", mouthVisibility);

  sampled("mouth-inner-wall", "opacity",
    f => lerp(0.55, 0.90, yawn(f)));

  sampled("throat-rim", "opacity",
    f => 0.95 * smoothstep((mouthAmount(f) - 0.1) / 0.28));

  sampled("throat-depth", "opacity",
    f => smoothstep((mouthAmount(f) - 0.08) / 0.26));

  sampled("mouth-palate", "opacity",
    f => lerp(0.58, 0.82, yawn(f)));

  // The oral floor uses the exact lower jaw pivot.
  // No independent scaling is applied to this boundary.

  sampled("mouth-floor", "x", () => JAW_X);
  sampled("mouth-floor", "y", () => JAW_Y);
  sampled("mouth-floor", "rotation", jawAt);

  // Keep the tongue clearly above the lip in jaw-local space.
  // A wider mouth and the darker external jaw expose its
  // three-dimensional form without making the tongue enormous.

  function tonguePosition(f: number): Vec {
    const a = yawn(f);
    const x = lerp(-44, -42, a);
    const y = lerp(-8, -15.5, a);
    return jawWorld(x, y, jawAt(f));
  }

  sampled("tongue", "x", f => tonguePosition(f).x);
  sampled("tongue", "y", f => tonguePosition(f).y);

  sampled("tongue", "rotation",
    f => jawAt(f) * 0.86 + 3.5 * yawn(f));

  sampled("tongue", "scaleX",
    f => lerp(0.76, 1.0, yawn(f)));

  sampled("tongue", "scaleY",
    f => lerp(0.24, 1.03, yawn(f)));

  sampled("tongue", "opacity",
    f => smoothstep((mouthAmount(f) - 0.10) / 0.26));

  sampled("tongue-contact-shadow", "opacity",
    f => lerp(0.35, 0.66, yawn(f)));

  sampled("tongue-form-light", "opacity",
    f => lerp(0.50, 0.72, yawn(f)));

  sampled("tongue-shine", "opacity",
    f => lerp(0.40, 0.68, yawn(f)));

  sampled("jaw-inner-rim", "opacity",
    f => 0.92 * smoothstep((mouthAmount(f) - 0.06) / 0.28));

  // Suppress the pale chin highlight as the mouth opens.
  // This ensures the warm tongue becomes the focal point.

  sampled("jaw-light", "opacity",
    f => lerp(0.64, 0.35, yawn(f)));

  sampled("jaw-cheek-form", "opacity",
    f => lerp(0.48, 0.58, yawn(f)));

  sampled("jaw-lower-shade", "opacity",
    f => lerp(0.33, 0.46, yawn(f)));

  sampled("jaw-chin-glow", "opacity",
    f => lerp(0.45, 0.24, yawn(f)));

  sampled("upper-tooth-secondary", "opacity",
    f => 0.95 * smoothstep((mouthAmount(f) - 0.08) / 0.28));

  sampled("upper-lip-light", "opacity",
    f => lerp(0.24, 0.34, yawn(f)));

  sampled("smile-dimple", "opacity",
    f => 1 - 0.45 * mouthAmount(f), 2);

  tr("satisfied-smile", "opacity", [
    [0, 0], [239, 0], [249, 0.65], [258, 0.55],
    [270, 0], [END, 0]
  ]);

  sampled("cheek-near-core", "opacity",
    f => 0.44 + 0.17 * yawn(f), 2);

  sampled("cheek-far", "opacity",
    f => 0.45 + 0.13 * yawn(f), 2);

  sampled("cheek-near-soft", "scaleX",
    f => 1 + 0.07 * yawn(f), 2);

  sampled("cheek-near-soft", "scaleY",
    f => 1 + 0.055 * yawn(f), 2);

  // Ground-shadow response.

  tr("shadow-middle", "scaleX", [
    [0, 1], [30, 1], [49, 0.98], [55, 0.965, FALL],
    [62, 1.065, SETTLE], [79, 1], [93, 0.98],
    [98, 0.965, FALL], [105, 1.065, SETTLE], [124, 1],
    [145, 1.018], [193, 0.97], [202, 0.975],
    [237, 1.035], [254, 1], [END, 1]
  ]);

  const shadowKeys: Key[] = [
    [0, 0.09], [41, 0.09], [55, 0.075, FALL],
    [62, 0.135, SETTLE], [78, 0.09], [98, 0.075, FALL],
    [105, 0.135, SETTLE], [124, 0.09], [193, 0.08],
    [237, 0.105], [254, 0.09], [END, 0.09]
  ];

  tr("shadow-middle", "opacity",
    shadowKeys.map(([f, v, e]) => [f, v * shadowOpacity, e]));

  sampled("shadow-tail", "x",
    f => 61 + Math.sin(TAU * 3 * f / END - 1.08) * 4.5, 3);

  // Compact consistency validation.
  //
  // These checks enforce structural invariants. They are not
  // a replacement for TypeScript compilation or Rive rendering.

  const finalVertices = new Map<string, Point>();

  function assert(condition: boolean, message: string): void {
    if (!condition) throw new Error(`dino: ${message}`);
  }

  for (const node of localGroups.values()) {
    assert(
      !node.parent || node.parent === "root" || localGroups.has(node.parent),
      `missing group parent '${node.id}'`
    );

    assert(
      !node.clipBy || localShapes.has(node.clipBy),
      `missing group clip '${node.id}'`
    );

    assert(
      Number.isFinite(node.x) && Number.isFinite(node.y),
      `invalid group transform '${node.id}'`
    );

    const visited = new Set<string>();
    let current: Group | undefined = node;

    while (current) {
      assert(!visited.has(current.id), `group cycle '${current.id}'`);
      visited.add(current.id);

      if (!current.parent || current.parent === "root") break;
      current = localGroups.get(current.parent);
    }
  }

  for (const shape of localShapes.values()) {
    assert(
      !shape.parent || localGroups.has(shape.parent),
      `missing shape parent '${shape.id}'`
    );

    assert(
      !shape.clipBy ||
        (shape.clipBy !== shape.id && localShapes.has(shape.clipBy)),
      `invalid shape clip '${shape.id}'`
    );

    assert(
      Number.isFinite(shape.x) && Number.isFinite(shape.y),
      `invalid shape transform '${shape.id}'`
    );

    if (shape.type === "ellipse") {
      assert(
        typeof shape.width === "number" &&
        typeof shape.height === "number" &&
        Number.isFinite(shape.width) &&
        Number.isFinite(shape.height) &&
        shape.width > 0 && shape.height > 0,
        `invalid ellipse '${shape.id}'`
      );
    }

    if (shape.fill?.gradient) {
      let previous = -1;

      for (const stop of shape.fill.gradient.stops) {
        const p = stop.position;

        assert(
          typeof p === "number" && Number.isFinite(p) &&
          p >= 0 && p <= 1 && p >= previous,
          `invalid gradient '${shape.id}'`
        );

        previous = p!;
      }
    }

    if (shape.type !== "polygon") continue;

    const subpaths = shape.subpaths ?? (
      shape.points ? [{ points: shape.points, closed: shape.closed }] : []
    );

    assert(subpaths.length > 0, `empty path '${shape.id}'`);

    subpaths.forEach((subpath, si) => {
      assert(
        subpath.points.length >= (subpath.closed === false ? 2 : 3),
        `insufficient vertices '${shape.id}'`
      );

      subpath.points.forEach((p, pi) => {
        const target = `${shape.id}#p${si}_${pi}`;

        assert(
          Number.isFinite(p.x) && Number.isFinite(p.y),
          `invalid vertex '${target}'`
        );

        if (p.cubic) {
          const [di, dout] = distances(p);

          assert(
            p.radius === undefined &&
            [p.cubic.rotation, di, dout].every(Number.isFinite) &&
            di >= 0 && dout >= 0,
            `invalid cubic '${target}'`
          );
        }

        finalVertices.set(target, p);
      });
    });
  }

  for (const track of tracks) {
    const name = `${track.target}/${track.property}`;
    const keys = track.keyframes;
    const first = keys[0];
    const last = keys[keys.length - 1];

    assert(
      keys.length >= 2 &&
      first.frame === 0 &&
      last.frame === duration &&
      typeof first.value === "number" &&
      typeof last.value === "number" &&
      Math.abs(first.value - last.value) < 1e-7,
      `invalid loop '${name}'`
    );

    keys.forEach((key, i) => {
      const value = key.value;

      assert(
        typeof value === "number" && Number.isFinite(value) &&
        Number.isInteger(key.frame) &&
        key.frame >= 0 && key.frame <= duration &&
        (i === 0 || key.frame > keys[i - 1].frame),
        `invalid keyframe '${name}'`
      );

      if (track.property === "opacity") {
        assert(value! >= 0 && value! <= 1, `invalid opacity '${name}'`);
      }

      if (
        track.property === "inDistance" ||
        track.property === "outDistance"
      ) {
        assert(value! >= 0, `negative handle '${name}'`);
      }
    });

    if (track.target.includes("#p")) {
      const p = finalVertices.get(track.target);

      assert(
        /^(.+)#p(\d+)_(\d+)$/.test(track.target) && !!p,
        `missing vertex '${track.target}'`
      );

      assert(
        !!p && isAsymmetric(p),
        `expected CubicAsymmetricVertex '${track.target}'`
      );

      assert(
        (VERTEX_PROPS as readonly string[]).includes(track.property),
        `unsupported vertex property '${name}'`
      );

      assert(
        Math.abs(
          vertexValue(p!, track.property as VertexProperty) - first.value!
        ) < 1e-7,
        `vertex frame-zero mismatch '${name}'`
      );
    } else {
      const node = localGroups.get(track.target) ?? localShapes.get(track.target);

      assert(!!node, `missing animation target '${track.target}'`);

      assert(
        (NODE_PROPS as readonly string[]).includes(track.property),
        `unsupported node property '${name}'`
      );

      const property = track.property as NodeProperty;
      const initial = node![property] ??
        (property === "scaleX" ||
          property === "scaleY" ||
          property === "opacity" ? 1 : 0);

      assert(
        Math.abs(initial - first.value!) < 1e-7,
        `node frame-zero mismatch '${name}'`
      );
    }
  }

  // Clipping paths and visible boundaries must agree.

  function assertPairedPaths(aName: string, bName: string): void {
    const a = localShapes.get(id(aName))?.points;
    const b = localShapes.get(id(bName))?.points;

    assert(
      !!a && !!b && a.length === b.length,
      `paired path mismatch '${aName}/${bName}'`
    );

    a!.forEach((p, i) => {
      const q = b![i];

      assert(
        isAsymmetric(p) && isAsymmetric(q),
        `paired cubic type mismatch '${aName}/${bName}'`
      );

      for (const property of VERTEX_PROPS) {
        assert(
          Math.abs(vertexValue(p, property) - vertexValue(q, property)) < 1e-7,
          `paired geometry mismatch '${aName}/${bName}/${i}/${property}'`
        );

        const at = trackMap.get(`${id(aName)}#p0_${i}/${property}`);
        const bt = trackMap.get(`${id(bName)}#p0_${i}/${property}`);

        assert(
          Boolean(at) === Boolean(bt),
          `paired track mismatch '${aName}/${bName}'`
        );

        if (!at || !bt) continue;

        assert(
          at.keyframes.length === bt.keyframes.length,
          `paired track length mismatch '${aName}/${bName}'`
        );

        at.keyframes.forEach((k, index) => {
          const other = bt.keyframes[index];

          assert(
            k.frame === other.frame &&
            typeof k.value === "number" &&
            typeof other.value === "number" &&
            Math.abs(k.value - other.value) < 1e-7,
            `paired key mismatch '${aName}/${bName}'`
          );
        });
      }
    });
  }

  assertPairedPaths("mouth-cavity", "mouth-clip");
  assertPairedPaths("eye-near-clip", "eye-near-outline");
  assertPairedPaths("eye-far-clip", "eye-far-outline");

  // Painter order: cavity -> throat -> tongue -> jaw -> head.

  const z = (name: string): number => {
    const value = localShapes.get(id(name))?.z;
    assert(typeof value === "number", `missing layer '${name}'`);
    return value!;
  };

  const mouthOrder = [
    "mouth-cavity",
    "mouth-inner-wall",
    "throat-depth",
    "mouth-floor-gum",
    "tongue-contact-shadow",
    "tongue-shape",
    "tongue-shine",
    "jaw-outline",
    "head-outline",
    "upper-tooth-main-shape"
  ];

  for (let i = 1; i < mouthOrder.length; i++) {
    assert(
      z(mouthOrder[i - 1]) < z(mouthOrder[i]),
      `invalid painter order '${mouthOrder[i]}'`
    );
  }

  for (const eye of ["eye-near", "eye-far"]) {
    const lid = localShapes.get(id(`${eye}-closed-line`));

    assert(
      !!lid && lid.closed === true &&
      !!lid.fill && !lid.stroke &&
      lid.points?.length === 8 &&
      lid.points.every(isAsymmetric),
      `invalid tapered eyelid '${eye}'`
    );
  }

  for (const f of [183, 193, 202]) {
    assert(
      sampleKeys(closure, f) > 0.999 &&
      sampleKeys(closure, f - 1) > 0.999,
      `eyes open during peak yawn at frame ${f}`
    );
  }

  assert(mouthAmount(193) > 0.999, "maximum yawn not reached");
  assert(mouthAmount(0) === 0 && mouthAmount(END) === 0, "mouth loop");
  assert(duration >= 240 && duration <= 300, "invalid duration");
  assert(tracks.length > 0, "empty animation");

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}

// END OF FILE — dino v6
//
// 完了報告:
// ・GitHub上の第5周版を取得して構造を確認した。
// ・添付画像4時点の外形高さを計測し、6項目を採点した。
// ・下顎の淡色面積、口腔の開口量、舌の視認性、
//   閉眼時の目の存在感を優先して変更した。
// ・冗長なコメント、改行、反復処理を整理した。
// ・補助関数と検証処理をファイル内に収めた。
// ・指定の頂点型と5種類のpropertyを維持した。
// ・このコードブロック単体でdino.tsの置換用となる。
// ・前回までのコードとの結合は不要。
// ・画像による第6周の採点は未実施。
// ・コンパイル、Rive生成、実ランタイム検証は未実施。
// ・コミットおよびpushは行っていない。
