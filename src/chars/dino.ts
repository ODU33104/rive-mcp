// rive-mcp — dino v7
// Original vector character: a sleepy baby dinosaur.
//
// 【第6周の調査結果】
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
// Commit: 85ad9cc
// Path: src/chars/dino.ts
// Blob: 879a654b790411178bb303f23fe97f971d2f4fb8
//
// GitHub接続でブランチ版と指定コミット版を取得。
// 両者のBlob SHAが一致することを確認済み。
//
// 【第6周の自己採点】
//
// (1) 輪郭が滑らか：4 / 5
//     頭・胴体・尻尾の輪郭は安定している。
//     下顎の前端と口角にはまだ硬さが残る。
//     閉口時と開口時で下顎の厚みの印象が異なる。
//
// (2) パーツのずれ・離れがない：4 / 5
//     大きな接続破綻は見られない。
//     ただし、下顎と上顎の重なりが大きすぎる。
//     口角付近で舌・口腔・顎の境界が曖昧。
//
// (3) 外形の高さが画面の55%以上：5 / 5
//     添付PNGを実際にピクセル解析した。
//     画像サイズはすべて384×384px。
//     接地影を除くため、alpha > 128 かつ
//     RGBの最大値 > 55 の画素を抽出。
//     以下は外形バウンディングボックスの高さ。
//
//     t0.3：305px / 384px = 79.43%
//     t1.2：305px / 384px = 79.43%
//     t2.4：294px / 384px = 76.56%
//     t3.6：307px / 384px = 79.95%
//
//     全時点で基準の55%を上回る。
//     面積による評価はしていない。
//
// (4) 表情が生きている：4 / 5
//     第5周より舌が見え、下顎の色も改善した。
//     閉眼線は恐竜の表情として成立している。
//     しかし開口時に舌の輪郭が口腔へ溶け込み、
//     あくびの奥行きが十分に伝わらない。
//     半閉眼から完全閉眼への形状変化にも改善余地。
//
// (5) 動きが自然：3 / 5
//     t0.3とt1.2を比較すると、主に尻尾先端の
//     位置が変化しているが、頭・胴体・足の姿勢は
//     非常に近い。外形高さも305pxで同一。
//     0.9秒離れた2時点としては動きの差が弱い。
//     現行コードでは第一の足踏みが33〜75frame付近。
//     t1.2は72frameなので、足踏みの大半が終了している。
//     足踏み自体が存在しないとは判断できないが、
//     指定フレームでは動作の魅力が十分伝わっていない。
//     動画全体を見ていないため自然さの確定評価は不可。
//
// (6) シルエットの識別性：5 / 5
//     大きな吻、背びれ、太い後脚、長い尻尾によって
//     恐竜として明確に識別できる。
//     他キャラ全種類の最新版との比較は未実施。
//
// 合計：25 / 30
//
// 第5周：4・4・5・4・4・5 = 26 / 30
// 第6周：4・4・5・4・3・5 = 25 / 30
//
// 動きの減点は、今回指定されたフレーム差を重視した結果。
// 第5周より動画全体が悪化したと断定するものではない。
//
// 【第5周から第6周への差分】
// ・下顎が淡いクリーム色から緑系になった。
// ・最大開口角が35度から43度になった。
// ・下顎の厚みが減り、舌の露出量が増えた。
// ・閉眼線が長くなり、目の存在感が改善した。
// ・冗長な実装を整理した。
// ・一方、閉口時の下顎が薄く見える問題が発生した。
//
// 【第7周の修正方針】
// ・下顎下面に適度な膨らみを戻す。
//   第5周のような大きな淡色面には戻さない。
// ・暗い口腔、赤紫の歯肉、桃色の舌、緑の下顎を
//   明度と色相によって分離する。
// ・舌の輪郭線、接触影、明部、根元の暗部を明確にする。
// ・眼裂と閉眼線の終端を共通の弧に近づける。
// ・あくびの予備動作、閉眼、開口、舌の持ち上がり、
//   回復を時間差で連続させる。
// ・第一の足踏みの頂点を72frame付近に変更。
//   0.3秒と1.2秒で異なる姿勢が見える構成にする。
// ・変更対象以外のキャラクター造形は極力維持する。
//
// 新しい足踏みの時刻、顎の厚み、舌の配色は設計判断。
// 以下は第7周の完全置換用コード。
// 第7周のtsc、createRiv、実ランタイム描画は未実施。
// GitHubへの書き込みは行っていない。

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
type PlateSpec = [string, number, number, number, number, number];

type NodeProperty =
  | "x" | "y" | "rotation"
  | "scaleX" | "scaleY" | "opacity";

type VertexProperty =
  | "x" | "y" | "rotation"
  | "inDistance" | "outDistance";

const END = 288;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const MAX_JAW = 45;
const EPS = 0.0001;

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

function rotate(x: number, y: number, angle: number): Vec {
  const a = angle * DEG;
  return {
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a)
  };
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
  return vertices.map(([x, y, r, a, b]) => curve(x, y, r, a, b));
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
    throw new Error("dino: expected attached cubic vertex");
  }

  let [a, b] = distances(p);

  if (![p.x, p.y, p.cubic.rotation, a, b].every(Number.isFinite) ||
      a < 0 || b < 0) {
    throw new Error("dino: invalid cubic geometry");
  }

  // Force the initial serialized vertex to be asymmetric.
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

function sampleKeys(keys: Key[], f: number): number {
  if (f <= keys[0][0]) return keys[0][1];

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f <= b[0]) {
      return lerp(
        a[1], b[1],
        easingValue((f - a[0]) / (b[0] - a[0]), a[2] ?? SOFT)
      );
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

    jawLight: "#C7E6AA",
    jawMid: "#93CD94",
    jawShade: "#65AD85",
    jawDeep: "#438B70",

    plateLight: "#FFD8A3",
    plate: "#F4AE73",
    plateShade: "#D4865B",

    blush: "#F29A8D",
    blushWarm: "#F5B09A",
    blushLight: "#FFD0AC",

    mouthDeep: "#211522",
    mouthWall: "#593043",
    mouthFloor: "#804455",
    gum: "#A66370",
    gumShade: "#683644",

    tongueLight: "#FFD0C8",
    tongue: "#EF929F",
    tongueShade: "#C15976",
    tongueDeep: "#85374F",
    tongueInk: "#572638",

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

  function assert(condition: boolean, message: string): void {
    if (!condition) throw new Error(`dino: ${message}`);
  }

  function reserve(name: string): void {
    assert(!ids.has(name), `duplicate node '${name}'`);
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
    vertices: Point[], color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name), parent: id(parent), type: "polygon",
      x, y, points: vertices, closed: true,
      fill: { color }, ...extra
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

  // Animation infrastructure.

  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  const duration = clamp(Math.round(END / safeSpeed), 240, 300);
  const frame = (f: number) => clamp(Math.round(f / END * duration), 0, duration);

  function addTrack(
    target: string, property: TrackSpec["property"], keys: Key[]
  ): void {
    const k = `${target}/${property}`;

    assert(
      keys.length >= 2 &&
      keys[0][0] === 0 &&
      keys[keys.length - 1][0] === END &&
      Math.abs(keys[0][1] - keys[keys.length - 1][1]) < 1e-7,
      `invalid loop '${k}'`
    );

    keys.forEach(([f, v], i) => {
      assert(
        Number.isFinite(f) && Number.isFinite(v) &&
        (i === 0 || f > keys[i - 1][0]),
        `invalid source key '${k}'`
      );
    });

    if (keys.every(v => Math.abs(v[1] - keys[0][1]) < 1e-9)) return;

    assert(!trackMap.has(k), `duplicate track '${k}'`);

    const keyframes: TrackSpec["keyframes"] = [];

    keys.forEach(([f, value], i) => {
      const entry: TrackSpec["keyframes"][number] = {
        frame: frame(f), value,
        ...(i > 0 ? { easing: keys[i - 1][2] ?? SOFT } : {})
      };

      const previous = keyframes[keyframes.length - 1];

      if (previous && previous.frame === entry.frame) {
        keyframes[keyframes.length - 1] = {
          ...entry, easing: previous.easing
        };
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
    transform: (p: Point, i: number, f: number) => Point,
    step = 1
  ): void {
    const target = id(name);
    const shape = localShapes.get(target);

    if (!shape?.points || shape.points.length !== base.length) {
      throw new Error(`dino: invalid animated path '${target}'`);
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
      assert(isAsymmetric(first), `invalid vertex '${target}#p0_${index}'`);

      for (const property of VERTEX_PROPS) {
        let previous = vertexValue(first, property);

        const keys: Key[] = samples.map((q, i) => {
          let value = vertexValue(q, property);

          if (property === "rotation" && i > 0) {
            value = unwrapAngle(value, previous);
          }

          previous = value;
          return [frames[i], value, "linear"];
        });

        keys[keys.length - 1][1] = keys[0][1];
        addTrack(`${target}#p0_${index}`, property, keys);
      }
    });
  }

  // Performance timing.
  //
  // Sleepiness begins before the mouth opens.
  // Full closure arrives during opening, not as a sudden
  // expression swap. Tongue movement follows with a short lag.

  const jawAngle: Key[] = [
    [0, 0],
    [124, 0], [136, 0.4, LIFT],
    [145, -2.5], [155, -8],
    [167, -21], [180, -36],
    [194, -MAX_JAW],
    [202, -44.5], [210, -41],
    [221, -29], [233, -12],
    [244, -2], [250, 0],
    [END, 0]
  ];

  const closure: Key[] = [
    [0, 0],
    [20, 0, CLOSE], [24, 1, "hold"],
    [26, 1, OPEN], [34, 0],

    [48, 0, CLOSE], [53, 0.76, OPEN], [61, 0],

    [105, 0, CLOSE], [110, 0.82, OPEN], [119, 0],

    [123, 0, SLEEPY],
    [133, 0.16, SLEEPY],
    [145, 0.38, SLEEPY],
    [155, 0.60],
    [167, 0.83],
    [178, 0.97],
    [184, 1, "hold"],

    [219, 1, OPEN],
    [230, 0.91],
    [241, 0.60],
    [252, 0.18],
    [260, 0],

    [271, 0, CLOSE],
    [275, 1, OPEN],
    [283, 0],
    [END, 0]
  ];

  const tongueLift: Key[] = [
    [0, 0], [147, 0], [158, 0.16],
    [172, 0.53], [185, 0.90],
    [199, 1], [207, 0.98],
    [219, 0.74], [232, 0.25],
    [242, 0], [END, 0]
  ];

  const jawAt = (f: number) => sampleKeys(jawAngle, f);
  const amount = (f: number) => clamp(-jawAt(f) / MAX_JAW, 0, 1);
  const yawn = (f: number) => smoothstep(amount(f));

  const mouthVisibility = (f: number) =>
    smoothstep((amount(f) - 0.015) / 0.14);

  const tongueAt = (f: number) =>
    sampleKeys(tongueLift, f);

  const JAW_X = 6;
  const JAW_Y = 26;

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

  // Both floor and tongue share the lower jaw transform.
  g("oral-floor", "mouth-interior", JAW_X, JAW_Y);
  g("tongue", "oral-floor", -43, -13, { opacity: 0 });
  g("jaw", "head", JAW_X, JAW_Y);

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

  // Feet and arms.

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
        [-3, 0, -83, 2], [0, -5, 0, 2],
        [3, 0, 80, 2], [3, 5, 170, 2], [-3, 5, -100, 2]
      ), C.ivory, {
        fill: shaded(C.ivory, C.ivoryShade, 7, 11),
        stroke: stroke(FINE)
      });
    }
  }

  makeFoot("foot-far", false);
  makeArm("arm-far", false);

  // Body.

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

  // Head crest.

  const crestPlates: PlateSpec[] = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  for (const [name, x, y, w, h, r] of crestPlates) {
    plate(name, "crest", x, y, w, h, r);
  }

  // Lower jaw geometry.
  //
  // Restore a readable chin at rest without restoring v5's
  // oversized pale capsule. The front reaches farther down,
  // while the hinge remains underneath the upper cheek.

  const jawPoints = curves(
    [-72, 0, -40, 5, 7],
    [-53, -4, -3, 9, 11],
    [-29, -5, 0, 11, 10],
    [-7, -7, -8, 8, 6],
    [10, 2, 84, 7, 8],

    [4, 18, 132, 7, 8],
    [-18, 25, 174, 11, 12],
    [-43, 26.5, 188, 12, 10],
    [-65, 20.5, -146, 9, 7],
    [-76, 9.5, -90, 6, 5]
  );

  function jawWorld(x: number, y: number, angle: number): Vec {
    const q = rotate(x, y, angle);
    return { x: JAW_X + q.x, y: JAW_Y + q.y };
  }

  function reversedJawVertex(index: number, angle: number, inset = 2.0): Point {
    const p = jawPoints[index];
    const [di, dout] = distances(p);
    const q = jawWorld(p.x, p.y + inset, angle);

    return curve(
      q.x, q.y, (p.cubic?.rotation ?? 0) + angle + 180,
      dout, di
    );
  }

  // Dynamic cavity. Its lower boundary follows the actual jaw
  // rather than approximating its rotation with separate keys.

  function cavityAt(angle: number): Point[] {
    const a = clamp(-angle / MAX_JAW, 0, 1);
    const front = jawWorld(jawPoints[0].x, jawPoints[0].y + 2, angle);

    return [
      curve(-74, 20.5, -6, 4, 10),
      curve(-50, 19, 0, 11, 12),
      curve(-24, 19.5, -3, 12, 11),
      curve(-2, 19, 8, 8, 7),
      curve(14, 28, 92, 7 + 3 * a, 8 + 3 * a),

      reversedJawVertex(3, angle),
      reversedJawVertex(2, angle),
      reversedJawVertex(1, angle),
      reversedJawVertex(0, angle),

      curve(
        lerp(-75, front.x - 5, 0.46 + a * 0.12),
        lerp(23, front.y, 0.54),
        -104, 3 + 7 * a, 3 + 7 * a
      )
    ];
  }

  const cavityPoints = cavityAt(0);
  const mouthClipPoints = cavityAt(0);

  path("mouth-cavity", "mouth", 0, 0, cavityPoints, C.mouthDeep, {
    fill: {
      gradient: linear(-5, 22, -64, 71, [
        ["#17111B", 0],
        ["#281B2A", 0.40],
        ["#492638", 0.76],
        ["#67374B", 1]
      ])
    },
    stroke: stroke(INNER),
    opacity: 0
  });

  mask("mouth-clip", "mouth", mouthClipPoints);

  // A dark oral chamber remains visible above and behind the
  // tongue. Brighter colors are restricted to the lower floor.

  path("mouth-inner-wall", "mouth-interior", 0, 0, curves(
    [-72, 31, -28, 7, 11],
    [-44, 26, -2, 12, 13],
    [-12, 27, 12, 10, 10],
    [9, 38, 85, 7, 10],
    [-6, 65, 146, 11, 12],
    [-35, 73, 179, 13, 13],
    [-61, 61, -138, 11, 9],
    [-74, 43, -92, 6, 5]
  ), C.mouthWall, {
    fill: {
      gradient: radial(-56, 58, 55, [
        ["#814559", 0],
        ["#633447", 0.42],
        ["#3E2435", 0.76],
        ["#241827", 1]
      ])
    },
    opacity: 0.92
  });

  oval("throat-rim", "mouth-interior", -3, 35, 43, 36, C.mouthWall, {
    rotation: 14,
    fill: {
      gradient: radial(4, -2, 25, [
        ["#1A1420", 0],
        ["#30202E", 0.65],
        ["#66364B", 1]
      ])
    }
  });

  path("throat-depth", "mouth-interior", -2, 35, curves(
    [-15, -7, -43, 5, 6],
    [-1, -13, 0, 6, 6],
    [12, -6, 67, 5, 6],
    [13, 8, 114, 6, 6],
    [0, 16, 178, 6, 7],
    [-13, 9, -134, 6, 5],
    [-17, 1, -86, 4, 4]
  ), "#18121D", {
    fill: {
      gradient: radial(1, -3, 20, [
        ["#130F18", 0],
        ["#201522", 0.70],
        ["#362234", 1]
      ])
    }
  });

  path("mouth-palate", "mouth-interior", 0, 0, curves(
    [-74, 20, -5, 4, 12],
    [-45, 19, 0, 13, 13],
    [-12, 20, 11, 11, 9],
    [5, 27, 98, 5, 5],
    [-9, 35, 175, 8, 11],
    [-40, 30, 183, 12, 11],
    [-65, 29, -156, 7, 4]
  ), "#392334", {
    fill: {
      gradient: linear(0, 19, 0, 35, [
        ["#211724", 0],
        ["#3F2839", 0.55],
        ["#67384B", 1]
      ])
    },
    opacity: 0.95
  });

  // Lower gum and oral floor rotate with the jaw.

  path("oral-floor-shadow", "oral-floor", 0, 0, curves(
    [-72, 0, -32, 4, 8],
    [-54, -15, -8, 10, 12],
    [-24, -16, 9, 12, 10],
    [-3, -9, 75, 7, 6],
    [-11, 3, 153, 6, 8],
    [-36, 6, 180, 12, 12],
    [-62, 5, -166, 8, 6]
  ), C.mouthFloor, {
    fill: {
      gradient: linear(-30, -16, -30, 6, [
        ["#3B2030", 0],
        ["#663345", 0.44],
        ["#A45C6B", 1]
      ])
    }
  });

  path("oral-gum", "oral-floor", 0, 0, curves(
    [-71, 0, -29, 3, 7],
    [-53, -7, -5, 9, 11],
    [-28, -8, 0, 10, 10],
    [-7, -9, -5, 7, 4],
    [2, -4, 92, 4, 4],
    [-14, 1, 173, 8, 9],
    [-42, 2, 180, 12, 10],
    [-66, 3, -155, 6, 3]
  ), C.gum, {
    fill: {
      gradient: linear(-40, -9, -40, 4, [
        [C.gumShade, 0],
        [C.gum, 0.60],
        ["#895060", 1]
      ])
    }
  });

  // Tongue contact shadow. This layer is darker than both the
  // tongue and gum, visually lifting the tongue off the floor.

  oval("tongue-contact-shadow", "tongue", 1, 8, 48, 17, "#281724", {
    opacity: 0.86, rotation: -5
  });

  const tonguePoints = curves(
    [-22, 1, -91, 5.5, 6],
    [-17, -10, -40, 5.5, 6],
    [-7, -14, 0, 5, 4],
    [2, -11.5, 0, 3.5, 4],
    [13, -12.5, 20, 5, 5.5],
    [22, -3, 77, 5, 5.5],
    [18, 9, 139, 5, 6],
    [5, 14, 180, 7, 7],
    [-11, 12, -161, 6, 5.5],
    [-20, 7, -124, 4.5, 4]
  );

  path("tongue-shape", "tongue", 0, 0, tonguePoints, C.tongue, {
    fill: {
      gradient: radial(-12, -8, 35, [
        ["#FFD0C8", 0],
        ["#F8AAB0", 0.27],
        ["#EE8399", 0.52],
        ["#C15976", 0.78],
        ["#88364F", 1]
      ])
    },
    stroke: stroke(1.65, C.tongueInk)
  });

  path("tongue-root-shadow", "tongue", 0, 0, curves(
    [10, -12, 17, 4, 5],
    [20, -5, 71, 4, 5],
    [17, 8, 140, 5, 5],
    [4, 13, 180, 5, 5],
    [4, 5, -62, 4, 4],
    [12, -3, -80, 4, 3]
  ), C.tongueDeep, {
    fill: {
      gradient: linear(4, -7, 22, 10, [
        ["#D77890", 0],
        ["#A74465", 0.56],
        ["#703047", 1]
      ])
    },
    opacity: 0.68,
    clipBy: id("tongue-shape")
  });

  path("tongue-underside", "tongue", 0, 0, curves(
    [-21, 3, 23, 4, 6],
    [-10, 7.5, 4, 6, 7],
    [8, 6.5, -13, 7, 5],
    [19, 1, 85, 3.5, 4],
    [15, 10, 151, 5, 6],
    [0, 13.5, 180, 7, 7],
    [-14, 10, -151, 5, 5]
  ), C.tongueDeep, {
    opacity: 0.34,
    clipBy: id("tongue-shape")
  });

  path("tongue-form-light", "tongue", 0, 0, curves(
    [-19, -2, -79, 3, 4],
    [-13, -9.5, -24, 4, 5],
    [-5, -10, 20, 4, 3.5],
    [0, -3, 91, 3, 3.5],
    [-8, 3, 168, 5, 4],
    [-16, 2, -144, 3, 3]
  ), C.tongueLight, {
    fill: {
      gradient: radial(-12, -7, 17, [
        ["#FFDBD1", 0],
        ["#FFC2C0", 0.48],
        ["#F08FA3", 1]
      ])
    },
    opacity: 0.72,
    clipBy: id("tongue-shape")
  });

  oval("tongue-rear-light", "tongue", 10, -6, 12, 7, "#F4A2AE", {
    opacity: 0.30, rotation: 16,
    clipBy: id("tongue-shape")
  });

  path("tongue-fold", "tongue", 0, 0, curves(
    [2, -11, 100, 0, 3],
    [0.2, -4, 91, 3, 3],
    [1.7, 4, 77, 3, 0],
    [-1.8, -3.5, -95, 3, 3],
    [0.1, -9, -82, 2, 2]
  ), C.tongueDeep, {
    opacity: 0.62,
    clipBy: id("tongue-shape")
  });

  oval("tongue-shine", "tongue", -12, -7, 9.5, 3.6, "#FFE5DB", {
    opacity: 0.78, rotation: -20,
    clipBy: id("tongue-shape")
  });

  oval("tongue-shine-pin", "tongue", -17, -3, 3, 2, "#FFEDE4", {
    opacity: 0.50,
    clipBy: id("tongue-shape")
  });

  // External jaw. A green cylindrical form with a smaller,
  // warm yellow-green inset gives a readable closed mouth.

  path("jaw-outline", "jaw", 0, 0, jawPoints, C.jawMid, {
    fill: {
      gradient: linear(-45, -5, -25, 29, [
        ["#D2E9B0", 0],
        ["#B6DDA3", 0.23],
        ["#94CD93", 0.51],
        ["#67AD83", 0.80],
        ["#44896F", 1]
      ])
    },
    stroke: stroke()
  });

  path("jaw-light", "jaw", 0, 0, curves(
    [-69, 5, -65, 3, 5],
    [-57, 1.5, -4, 6, 8],
    [-36, 3, 7, 8, 7],
    [-16, 2.5, -8, 6, 4],
    [-17, 12, 145, 4, 6],
    [-37, 17, 179, 9, 9],
    [-57, 14, -163, 7, 5],
    [-67, 10, -130, 4, 3]
  ), C.jawLight, {
    fill: {
      gradient: radial(-54, 5, 35, [
        ["#F1F5CE", 0],
        ["#DCECB9", 0.46],
        ["#ABD59B", 1]
      ])
    },
    opacity: 0.76,
    clipBy: id("jaw-outline")
  });

  path("jaw-cheek-form", "jaw", 0, 0, curves(
    [-4, -3, 11, 4, 4],
    [8, 2, 81, 5, 5],
    [1, 17, 138, 6, 7],
    [-18, 24, 173, 8, 8],
    [-32, 24, -163, 5, 5],
    [-18, 15, -35, 6, 6],
    [-9, 3, -60, 4, 4]
  ), C.jawDeep, {
    fill: {
      gradient: linear(-26, 4, 8, 21, [
        ["#A4CE98", 0],
        ["#73B38A", 0.48],
        ["#438B70", 1]
      ])
    },
    opacity: 0.46,
    clipBy: id("jaw-outline")
  });

  path("jaw-lower-shade", "jaw", 0, 0, curves(
    [-70, 13, 43, 4, 6],
    [-55, 20, 13, 6, 8],
    [-31, 21.5, -4, 9, 8],
    [-9, 14, -29, 7, 5],
    [0, 13, 108, 3, 4],
    [-13, 23, 151, 6, 7],
    [-35, 26, 180, 9, 9],
    [-57, 23, -157, 8, 6],
    [-70, 17, -128, 4, 4]
  ), C.jawDeep, {
    opacity: 0.34,
    clipBy: id("jaw-outline")
  });

  // Small reflected light along the convex underside.

  path("jaw-bounce", "jaw", 0, 0, curves(
    [-62, 20, 24, 0, 6],
    [-43, 23.5, 0, 8, 8],
    [-23, 22.5, -14, 7, 0],
    [-43, 25, 180, 8, 8]
  ), "#C0DDA4", {
    opacity: 0.32,
    clipBy: id("jaw-outline")
  });

  oval("jaw-chin-glow", "jaw", -61, 6, 13, 5, "#F1F7D7", {
    opacity: 0.53, rotation: 12,
    clipBy: id("jaw-outline")
  });

  // Inner lip: red-brown above, green below.
  // It separates the exposed oral floor from external skin.

  path("jaw-inner-rim", "jaw", 0, 0, curves(
    [-71, 0.1, -29, 0, 6],
    [-53, -3.3, -3, 8, 10],
    [-29, -4.2, 1, 10, 9],
    [-8, -6.0, -5, 7, 0],
    [-27, 1.5, 175, 8, 9],
    [-51, 2.1, 180, 10, 8],
    [-67, 4, -160, 5, 2]
  ), C.gumShade, {
    fill: {
      gradient: linear(-40, -5, -40, 5, [
        ["#613341", 0],
        ["#A66A73", 0.40],
        ["#74936D", 1]
      ])
    },
    opacity: 0,
    clipBy: id("jaw-outline")
  });

  // Upper head.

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

  path("satisfied-smile", "head", -29, 24, curves(
    [-23, 0, 7, 0, 7],
    [0, 2, 0, 9, 9],
    [22, -3, -25, 7, 0],
    [0, 3.5, 179, 9, 9]
  ), C.ink, { opacity: 0 });

  // Eye aperture and closed eyelid.
  //
  // The iris and pupil remain rigid.
  // At closure, the aperture approaches the same bowed seam
  // that defines the tapered filled eyelid.
  //
  // Intermediate closure uses separate incoming/outgoing
  // handle lengths rather than vertically squashing an eye.

  function lidBend(h: number, effort: number): number {
    return h * lerp(0.15, 0.22, smoothstep(effort));
  }

  function aperture(
    w: number, h: number, c: number, effort: number
  ): Point[] {
    c = clamp(c, 0, 1);

    const rx = w / 2;
    const ry = h / 2;
    const sx = rx * (1 - 0.035 * c);
    const sy = 0.3 * c;
    const bend = lidBend(h, effort);
    const seamY = 0.3 + bend;

    const late = smoothstep((c - 0.18) / 0.82);
    const upperY = lerp(-ry, seamY - 0.10, c);
    const lowerY = lerp(ry, seamY + 0.10, late);

    // The side tangents become shallow near closure,
    // causing the two eye boundaries to approach the same arc.

    const sideAngle = lerp(90, -30, smoothstep((c - 0.25) / 0.75));
    const lowerAngle = lerp(90, 150, smoothstep((c - 0.25) / 0.75));

    // Attached cubic handles cannot have independent rotations.
    // Use an intermediate angle near the side and reduce handle
    // lengths during the final collapse to avoid a crossed loop.

    const angle = lerp(sideAngle, lowerAngle, 0.5);
    const collapse = smoothstep((c - 0.70) / 0.30);

    const topHandle = lerp(
      Math.max(0.12, Math.abs(sy - upperY) * 0.5523),
      0.08, collapse
    );

    const bottomHandle = lerp(
      Math.max(0.12, Math.abs(lowerY - sy) * 0.5523),
      0.08, collapse
    );

    return curves(
      [0, upperY, 0, sx * 0.5523, sx * 0.5523],
      [sx, sy, angle, topHandle, bottomHandle],
      [0, lowerY, 180, sx * 0.5523, sx * 0.5523],
      [-sx, sy, -angle, bottomHandle, topHandle]
    );
  }

  function closedLidAt(w: number, h: number, effort: number): Point[] {
    const a = smoothstep(effort);
    const rx = w * 0.4825;
    const edge = 0.3;
    const bend = lidBend(h, effort);
    const thick = w * lerp(0.075, 0.102, a);
    const center = edge + bend;

    return curves(
      [-rx, edge, 28, 0, rx * 0.24],

      [-rx * 0.53, edge + bend * 0.69 - thick * 0.30,
        24, rx * 0.19, rx * 0.22],

      [0, center - thick * 0.50,
        0, rx * 0.23, rx * 0.23],

      [rx * 0.53, edge + bend * 0.69 - thick * 0.30,
        -24, rx * 0.22, rx * 0.19],

      [rx, edge, -28, rx * 0.24, 0],

      [rx * 0.53, edge + bend * 0.79 + thick * 0.34,
        157, rx * 0.19, rx * 0.22],

      [0, center + thick * 0.50,
        180, rx * 0.23, rx * 0.23],

      [-rx * 0.53, edge + bend * 0.79 + thick * 0.34,
        -157, rx * 0.22, rx * 0.19]
    );
  }

  function lidVolumeAt(
    w: number, h: number, closureAmount: number, effort: number
  ): Point[] {
    const c = clamp(closureAmount, 0, 1);
    const rx = w * 0.47;
    const bend = lidBend(h, effort);
    const topY = lerp(-h * 0.48, -h * 0.31, c);
    const lowerY = lerp(-h * 0.40, bend, c);

    return curves(
      [-rx, 0.3, -26, 0, rx * 0.24],

      [-rx * 0.55, topY * 0.72,
        -28, rx * 0.22, rx * 0.22],

      [0, topY, 0, rx * 0.26, rx * 0.26],

      [rx * 0.55, topY * 0.72,
        28, rx * 0.22, rx * 0.22],

      [rx, 0.3, 26, rx * 0.24, 0],

      [rx * 0.52, lowerY * 0.73,
        157, rx * 0.20, rx * 0.22],

      [0, lowerY, 180, rx * 0.25, rx * 0.25],

      [-rx * 0.52, lowerY * 0.73,
        -157, rx * 0.22, rx * 0.20]
    );
  }

  function makeEye(parent: string, near: boolean): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;
    const gazeX = near ? -3 : -2.5;
    const delay = near ? 0 : 1;

    const closedAt = (f: number) =>
      sampleKeys(closure, Math.max(0, f - delay));

    // Broader crossfade than v6:
    // begins while the eye still has a narrow visible aperture.

    const closedWeight = (f: number) =>
      smoothstep((closedAt(f) - 0.72) / 0.28);

    const openVisible = (f: number) =>
      1 - closedWeight(f);

    g(`${parent}-open`, parent);

    oval(`${parent}-socket`, `${parent}-open`, 0, 0,
      w + 6, h + 5, C.skinDeep, { opacity: 0.12 });

    const clipPoints = aperture(w, h, 0, 0);
    mask(`${parent}-clip`, `${parent}-open`, clipPoints);

    g(`${parent}-visible`, `${parent}-open`, 0, 0, {
      clipBy: id(`${parent}-clip`)
    });

    // The sclera and iris retain their uncompressed dimensions.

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

    const outlinePoints = aperture(w, h, 0, 0);

    registerShape({
      id: id(`${parent}-outline`),
      parent: id(`${parent}-open`),
      type: "polygon", x: 0, y: 0,
      points: outlinePoints, closed: true,
      stroke: stroke(INNER)
    });

    // The eyelid volume appears progressively, before the
    // closed-line overlay becomes dominant.

    const lidVolume = lidVolumeAt(w, h, 0, 0);

    path(`${parent}-lid-volume`, parent, 0, 0, lidVolume, C.skin, {
      fill: {
        gradient: linear(0, -h * 0.45, 0, h * 0.28, [
          [C.skinLight, 0],
          [C.skin, 0.58],
          [C.skinShade, 1]
        ])
      },
      opacity: 0
    });

    g(`${parent}-crease`, parent, 0, -h / 2 - 3, { opacity: 0 });

    path(`${parent}-crease-line`, `${parent}-crease`, 0, 0, curves(
      [-w * 0.38, 1.5, -17, 0, w * 0.15],
      [0, -0.9, 0, w * 0.22, w * 0.22],
      [w * 0.38, 1, 17, w * 0.15, 0],
      [0, 0.25, 180, w * 0.22, w * 0.22]
    ), C.skinDeep, { opacity: 0.60 });

    g(`${parent}-closed`, parent, 0, 0, { opacity: 0 });

    path(`${parent}-closed-light`, `${parent}-closed`, 0, 0, curves(
      [-w * 0.32, -h * 0.08, -23, 0, w * 0.12],
      [0, -h * 0.19, 0, w * 0.17, w * 0.17],
      [w * 0.32, -h * 0.08, 23, w * 0.12, 0],
      [0, -h * 0.12, 180, w * 0.17, w * 0.17]
    ), C.skinLight, { opacity: 0.40 });

    const closedPoints = closedLidAt(w, h, 0);

    path(`${parent}-closed-line`, `${parent}-closed`, 0, 0,
      closedPoints, C.ink);

    // Delicate secondary fold, not a second dark eyelash.

    path(`${parent}-closed-fold`, `${parent}-closed`, 0, 0, curves(
      [-w * 0.26, h * 0.22, 19, 0, w * 0.10],
      [0, h * 0.28, 0, w * 0.16, w * 0.16],
      [w * 0.26, h * 0.22, -19, w * 0.10, 0],
      [0, h * 0.305, 180, w * 0.16, w * 0.16]
    ), C.skinDeep, { opacity: 0.20 });

    animatePath(`${parent}-clip`, clipPoints,
      (_p, i, f) => aperture(w, h, closedAt(f), amount(f))[i]);

    animatePath(`${parent}-outline`, outlinePoints,
      (_p, i, f) => aperture(w, h, closedAt(f), amount(f))[i]);

    animatePath(`${parent}-closed-line`, closedPoints,
      (_p, i, f) => closedLidAt(w, h, amount(f))[i]);

    animatePath(`${parent}-lid-volume`, lidVolume,
      (_p, i, f) => lidVolumeAt(w, h, closedAt(f), amount(f))[i]);

    sampled(`${parent}-open`, "opacity", openVisible);
    sampled(`${parent}-closed`, "opacity", closedWeight);

    sampled(`${parent}-socket`, "opacity",
      f => 0.12 * Math.pow(1 - closedAt(f), 1.8));

    sampled(`${parent}-lid-volume`, "opacity",
      f => 0.62 * smoothstep((closedAt(f) - 0.45) / 0.55));

    sampled(`${parent}-crease`, "y",
      f => lerp(-h / 2 - 3, -h * 0.23, closedAt(f)));

    sampled(`${parent}-crease`, "opacity", f => {
      const c = closedAt(f);
      return smoothstep(c / 0.25) *
        (1 - 0.5 * smoothstep((c - 0.65) / 0.35));
    });

    sampled(`${parent}-closed-fold`, "y",
      f => h * 0.065 * yawn(f));

    sampled(`${parent}-closed-fold`, "opacity",
      f => 0.20 + 0.10 * yawn(f));

    tr(`${parent}-gaze`, "x", [
      [0, gazeX], [16, gazeX - 1],
      [35, gazeX], [56, gazeX + 2.3],
      [72, gazeX + 2.6], [89, gazeX],
      [106, gazeX + 1.8], [119, gazeX],
      [135, gazeX - 0.6], [160, gazeX],
      [184, gazeX], [225, gazeX],
      [245, gazeX + 0.8], [260, gazeX],
      [END, gazeX]
    ]);

    const gazeY: Key[] = [
      [0, 1.5], [35, 1.5],
      [56, 3.6], [72, 4.5], [89, 1.5],
      [106, 3.5], [119, 1.5],
      [145, 2.8], [170, 3.0],
      [225, 3.0], [245, 2.1],
      [260, 1.5], [END, 1.5]
    ];

    sampled(`${parent}-gaze`, "y", f =>
      sampleKeys(gazeY, f) +
      1.5 * Math.sin(Math.PI * closedAt(f))
    );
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
    oval(`freckle-${i}`, "head", x, y, size, size, "#648778", {
      opacity: 0.54
    });
  });

  makeArm("arm-near", true);

  // Continuous tail animation.
  //
  // Two full cycles plus a secondary harmonic make the
  // t0.3 and t1.2 poses more distinct than the previous
  // three-cycle timing. Deformation increases toward the tip.

  function tailField(x: number, y: number, f: number): Vec {
    const u = clamp((x + 12) / 94, 0, 1);
    const phase = TAU * 2 * f / END - u * 1.10;
    const bend = u * u;
    const amplitude = 13.2 - 3.0 * amount(f);

    const dy =
      Math.sin(phase) * amplitude * bend +
      Math.sin(phase * 2 + 0.3) * 1.8 * bend;

    const dx =
      -Math.cos(phase) * 3.2 * bend +
      dy * 0.08 +
      (y + 12) * Math.sin(phase) * 0.020 * u;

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
    animatePath(name, vertices, (p, _i, f) => deformTailVertex(p, f), 2);
  }

  sampled("tail-plate", "x", f => tailField(12, -14, f).x, 2);
  sampled("tail-plate", "y", f => tailField(12, -14, f).y, 2);

  tr("tail", "rotation", [
    [0, 0], [27, -3], [48, -1],
    [62, 4], [72, 6],
    [86, -3, SETTLE], [98, 1],
    [113, 5], [127, -3],
    [140, 0], [163, -3],
    [188, 2], [203, 3],
    [224, -2], [248, 1], [270, -2],
    [END, 0]
  ]);

  tr("tail", "y", [
    [0, 48], [41, 48], [58, 45],
    [72, 44], [80, 51, SETTLE],
    [91, 48], [110, 45],
    [120, 50, SETTLE], [137, 48],
    [165, 46], [194, 45],
    [225, 49], [250, 48], [END, 48]
  ]);

  // Foot stomps.
  //
  // First lift apex: frame 72 (1.2s at speed=1).
  // Second lift apex: frame 110.
  // A grounded leg supports the upper-body weight transfer.

  function stomp(name: string, shadowName: string, s: number, lift: number): void {
    const floor = 96;

    tr(name, "y", [
      [0, floor], [s, floor],
      [s + 8, floor, LIFT],
      [s + 18, floor - lift * 0.88],
      [s + 22, floor - lift, FALL],
      [s + 30, floor, "hold"],
      [s + 43, floor], [END, floor]
    ]);

    tr(name, "rotation", [
      [0, 0], [s + 8, 0, LIFT],
      [s + 18, -8], [s + 22, -10, FALL],
      [s + 30, 0], [END, 0]
    ]);

    tr(name, "scaleY", [
      [0, 1], [s, 1], [s + 6, 0.975, LIFT],
      [s + 18, 1.025], [s + 22, 1.035, FALL],
      [s + 30, 0.87, SETTLE],
      [s + 36, 1.025], [s + 44, 1], [END, 1]
    ]);

    tr(name, "scaleX", [
      [0, 1], [s, 1], [s + 6, 1.025, LIFT],
      [s + 18, 0.985], [s + 22, 0.97, FALL],
      [s + 30, 1.105, SETTLE],
      [s + 36, 0.985], [s + 44, 1], [END, 1]
    ]);

    tr(shadowName, "opacity", [
      [0, 1], [s + 8, 1], [s + 18, 0.32],
      [s + 22, 0.25, FALL],
      [s + 30, 1, SETTLE], [s + 43, 1], [END, 1]
    ]);

    tr(shadowName, "scaleX", [
      [0, 1], [s + 8, 1], [s + 18, 0.87],
      [s + 22, 0.82, FALL],
      [s + 30, 1.12, SETTLE],
      [s + 43, 1], [END, 1]
    ]);

    const base = 0.21 * shadowOpacity;

    tr(`${shadowName}-contact`, "opacity", [
      [0, base], [s + 8, base],
      [s + 18, 0.02 * shadowOpacity],
      [s + 22, 0.01 * shadowOpacity, FALL],
      [s + 30, 0.29 * shadowOpacity, SETTLE],
      [s + 43, base], [END, base]
    ]);
  }

  stomp("foot-near", "ground-near", 50, 19);
  stomp("foot-far", "ground-far", 88, 16);

  // Coordinated weight transfer. The upper-body pose leads
  // the lift, and head rebound follows the foot impact.

  tr("upper", "x", [
    [0, 0], [24, 0], [43, 1],
    [50, 3, LIFT], [61, 7.0],
    [72, 9.0, FALL],
    [80, 2.5, SETTLE], [87, -1],
    [94, -3.0, LIFT], [104, -7.0],
    [110, -8.0, FALL],
    [118, -2.0, SETTLE], [126, 1],
    [137, 0], [154, -0.5],
    [194, 1.8], [210, 1.5],
    [245, -0.7], [262, 0], [END, 0]
  ]);

  tr("upper", "y", [
    [0, 57], [24, 56], [43, 57],
    [53, 60, LIFT], [64, 54],
    [72, 52.5, FALL], [80, 62, SETTLE],
    [88, 55.5],
    [96, 60, LIFT], [106, 54],
    [110, 53, FALL], [118, 62, SETTLE],
    [127, 55.5], [137, 57],
    [154, 59], [176, 55.5],
    [194, 53.5], [210, 54],
    [230, 57], [247, 59, SETTLE],
    [262, 57], [END, 57]
  ]);

  tr("upper", "rotation", [
    [0, 0], [35, 0],
    [53, 1.4], [64, 3.8], [72, 4.5, FALL],
    [81, -1.6, SETTLE], [90, 0.7],
    [100, -2.7], [110, -4.0, FALL],
    [119, 1.6, SETTLE], [128, -0.6],
    [138, 0], [154, -1.4],
    [180, 2], [194, 2.4], [210, 1.4],
    [247, -1.2], [262, 0], [END, 0]
  ]);

  tr("body", "scaleY", [
    [0, 1], [24, 1.025], [43, 1],
    [54, 0.96, LIFT], [72, 1.05, FALL],
    [80, 0.91, SETTLE], [88, 1.035],
    [97, 0.96, LIFT], [110, 1.05, FALL],
    [118, 0.91, SETTLE], [127, 1.035],
    [139, 1], [154, 0.973, LIFT],
    [180, 1.045], [194, 1.07],
    [210, 1.06], [230, 1.025],
    [247, 0.955, SETTLE], [262, 1],
    [END, 1]
  ]);

  tr("body", "scaleX", [
    [0, 1], [24, 1.012], [43, 1],
    [54, 1.032, LIFT], [72, 0.975, FALL],
    [80, 1.085, SETTLE], [88, 0.982],
    [97, 1.032, LIFT], [110, 0.975, FALL],
    [118, 1.085, SETTLE], [127, 0.982],
    [139, 1], [154, 1.016],
    [180, 1.018], [194, 1.044],
    [210, 1.040], [230, 1.025],
    [247, 1.05, SETTLE], [262, 1],
    [END, 1]
  ]);

  // Head follows the torso with a delayed, softer response.

  tr("head-pivot", "y", [
    [0, -65], [25, -66.2], [44, -65],
    [58, -64], [74, -67, FALL],
    [84, -60.8, SETTLE], [94, -66.2],
    [112, -67, FALL], [123, -60.8, SETTLE],
    [133, -66], [141, -65],
    [154, -62, LIFT], [176, -67],
    [194, -70.5], [206, -71],
    [222, -68], [249, -62, SETTLE],
    [263, -65], [END, -65]
  ]);

  tr("head-pivot", "rotation", [
    [0, 0], [27, -1.3], [45, 0],
    [58, -1.6], [74, -4.2, FALL],
    [85, 4.6, SETTLE], [95, -1.1],
    [112, -3.2, FALL], [124, 4.5, SETTLE],
    [134, -1], [142, 0],
    [154, -3.5, LIFT],
    [168, 1.5], [182, 5.8],
    [194, 8.2], [206, 8.0],
    [222, 4.5], [249, -2.3, SETTLE],
    [262, 0.7], [274, -0.5], [END, 0]
  ]);

  tr("head", "scaleX", [
    [0, 1], [74, 0.985, FALL],
    [85, 1.035, SETTLE], [96, 1],
    [112, 0.985, FALL],
    [124, 1.035, SETTLE], [139, 1],
    [154, 1.018], [184, 0.984],
    [202, 0.980], [225, 0.99],
    [249, 1.025, SETTLE], [263, 1], [END, 1]
  ]);

  tr("head", "scaleY", [
    [0, 1], [74, 1.018, FALL],
    [85, 0.964, SETTLE], [96, 1],
    [112, 1.018, FALL],
    [124, 0.964, SETTLE], [139, 1],
    [154, 0.982], [184, 1.028],
    [202, 1.032], [225, 1.012],
    [249, 0.976, SETTLE], [263, 1], [END, 1]
  ]);

  // Delayed plate motion.

  function animatePlates(specs: PlateSpec[], crest: boolean): void {
    specs.forEach(([name, , , , , r], i) => {
      const lag = i * 2;
      const amplitude = crest ? 3 : 3 + i * 0.45;
      const extra = crest ? 3 : 0;

      tr(name, "rotation", [
        [0, r],
        [27 + lag, r + (crest ? 1.1 : -1.4)],
        [49 + lag, r],
        [74 + lag + extra, r - amplitude],
        [84 + lag + extra, r + amplitude * 0.88, SETTLE],
        [95 + lag, r],
        [112 + lag + extra, r - amplitude],
        [122 + lag + extra, r + amplitude * 0.88, SETTLE],
        [138 + lag, r],
        [157 + lag, r - 1.5],
        [194 + lag, r + 2.4],
        [210 + lag, r + 1.7],
        [249 + lag, r - 2.1],
        [268 + lag, r],
        [END, r]
      ]);
    });
  }

  animatePlates(backPlates, false);
  animatePlates(crestPlates, true);

  // Forearms counterbalance the raised hind foot.

  tr("arm-near", "rotation", [
    [0, 0], [25, 2], [46, 0],
    [60, -5], [72, -13],
    [85, 10, SETTLE], [96, -2],
    [110, 9], [124, -8, SETTLE],
    [139, 0], [154, 4],
    [180, -10], [194, -17],
    [210, -18], [230, -9],
    [249, 6, SETTLE], [263, -2], [END, 0]
  ]);

  tr("arm-far", "rotation", [
    [0, 0], [29, -2], [46, 0],
    [60, 3], [72, 8],
    [84, -6, SETTLE], [97, 0],
    [110, -9], [123, 8, SETTLE],
    [139, 0], [154, 4],
    [180, 11], [194, 17],
    [210, 18], [230, 10],
    [249, -5, SETTLE], [263, 0], [END, 0]
  ]);

  tr("arm-near", "y", [
    [0, -38], [46, -38], [72, -41],
    [85, -36], [97, -38],
    [110, -40], [124, -36],
    [139, -38], [154, -37],
    [180, -40], [194, -42],
    [210, -42], [230, -39],
    [249, -36], [263, -38], [END, -38]
  ]);

  // Brows anticipate fatigue before the jaw opens.

  for (const near of [false, true]) {
    const name = near ? "brow-near" : "brow-far";
    const baseY = near ? -43 : -40;
    const side = near ? 1 : -1;

    const yKeys: Key[] = [
      [0, 0], [35, 0],
      [56, -1.8], [72, -3.0],
      [85, 1.5], [97, 0],
      [110, -2.5], [124, 1.8],
      [133, 0.8], [145, 2.5],
      [155, 3.5], [170, 3.9],
      [194, 4.2], [210, 4.0],
      [230, 3.0], [245, 1.6],
      [260, -0.8], [272, 0],
      [END, 0]
    ];

    const rKeys: Key[] = [
      [0, 0], [35, 0],
      [56, -3], [72, -6],
      [85, 3], [97, 0],
      [110, -4], [124, 3],
      [133, 0], [145, 4],
      [155, 6], [170, 5],
      [194, 3], [210, 3],
      [230, 4], [245, 2],
      [260, -2], [272, 0],
      [END, 0]
    ];

    tr(name, "y", yKeys.map(([f, v, e]) => [f, baseY + v, e]));
    tr(name, "rotation", rKeys.map(([f, v, e]) => [f, v * side, e]));
  }

  // Synchronized jaw and cavity.

  sampled("jaw", "rotation", jawAt);
  sampled("oral-floor", "rotation", jawAt);

  animatePath("mouth-cavity", cavityPoints,
    (_p, i, f) => cavityAt(jawAt(f))[i]);

  animatePath("mouth-clip", mouthClipPoints,
    (_p, i, f) => cavityAt(jawAt(f))[i]);

  sampled("mouth-cavity", "opacity", mouthVisibility);
  sampled("mouth-interior", "opacity", mouthVisibility);

  sampled("mouth-inner-wall", "opacity",
    f => lerp(0.55, 0.92, yawn(f)));

  sampled("throat-rim", "opacity",
    f => 0.95 * smoothstep((amount(f) - 0.06) / 0.29));

  sampled("throat-depth", "opacity",
    f => smoothstep((amount(f) - 0.08) / 0.28));

  sampled("mouth-palate", "opacity",
    f => lerp(0.66, 0.95, yawn(f)));

  // Tongue is parented to oral-floor, which already carries
  // the jaw transform. Do not rotate its position a second time.
  //
  // Local motion gives the tongue a small delayed rise.
  // The tongue remains behind the lower jaw's inner rim.

  sampled("tongue", "x",
    f => lerp(-44, -43, tongueAt(f)));

  sampled("tongue", "y",
    f => lerp(-9.5, -16.5, tongueAt(f)));

  sampled("tongue", "rotation",
    f => 8.0 * tongueAt(f));

  sampled("tongue", "scaleX",
    f => lerp(0.72, 0.97, tongueAt(f)));

  sampled("tongue", "scaleY",
    f => lerp(0.18, 0.94, tongueAt(f)));

  sampled("tongue", "opacity",
    f => smoothstep((amount(f) - 0.06) / 0.24) *
      smoothstep(tongueAt(f) / 0.26));

  sampled("tongue-contact-shadow", "opacity",
    f => lerp(0.35, 0.86, tongueAt(f)));

  sampled("tongue-form-light", "opacity",
    f => lerp(0.54, 0.76, tongueAt(f)));

  sampled("tongue-shine", "opacity",
    f => lerp(0.38, 0.78, tongueAt(f)));

  // Preserve the chin volume during closure, but shift the
  // highlight emphasis toward the tongue during opening.

  sampled("jaw-inner-rim", "opacity",
    f => 0.96 * smoothstep((amount(f) - 0.035) / 0.25));

  sampled("jaw-light", "opacity",
    f => lerp(0.76, 0.44, yawn(f)));

  sampled("jaw-cheek-form", "opacity",
    f => lerp(0.46, 0.56, yawn(f)));

  sampled("jaw-lower-shade", "opacity",
    f => lerp(0.34, 0.44, yawn(f)));

  sampled("jaw-bounce", "opacity",
    f => lerp(0.32, 0.23, yawn(f)));

  sampled("jaw-chin-glow", "opacity",
    f => lerp(0.53, 0.27, yawn(f)));

  sampled("upper-tooth-secondary", "opacity",
    f => 0.95 * smoothstep((amount(f) - 0.055) / 0.30));

  sampled("upper-lip-light", "opacity",
    f => lerp(0.24, 0.34, yawn(f)));

  sampled("smile-dimple", "opacity",
    f => 1 - 0.42 * yawn(f));

  tr("satisfied-smile", "opacity", [
    [0, 0], [250, 0],
    [258, 0.55], [268, 0.48],
    [281, 0], [END, 0]
  ]);

  // Cheek volume reacts softly to the yawn.

  sampled("cheek-near-core", "opacity",
    f => 0.44 + 0.17 * yawn(f), 2);

  sampled("cheek-far", "opacity",
    f => 0.45 + 0.13 * yawn(f), 2);

  sampled("cheek-near-soft", "scaleX",
    f => 1 + 0.07 * yawn(f), 2);

  sampled("cheek-near-soft", "scaleY",
    f => 1 + 0.055 * yawn(f), 2);

  // Ground-shadow response synchronized to the stomps.

  tr("shadow-middle", "scaleX", [
    [0, 1], [43, 1],
    [64, 0.985], [72, 0.96, FALL],
    [80, 1.065, SETTLE], [90, 1],
    [104, 0.985], [110, 0.965, FALL],
    [118, 1.065, SETTLE], [137, 1],
    [154, 1.018], [194, 0.97],
    [210, 0.975], [249, 1.035],
    [263, 1], [END, 1]
  ]);

  const shadowKeys: Key[] = [
    [0, 0.09], [50, 0.09],
    [72, 0.075, FALL],
    [80, 0.135, SETTLE], [90, 0.09],
    [110, 0.075, FALL],
    [118, 0.135, SETTLE], [137, 0.09],
    [194, 0.08], [249, 0.105],
    [263, 0.09], [END, 0.09]
  ];

  tr("shadow-middle", "opacity",
    shadowKeys.map(([f, v, e]) => [f, v * shadowOpacity, e]));

  sampled("shadow-tail", "x",
    f => 61 + Math.sin(TAU * 2 * f / END - 1.10) * 4.5, 2);

  // Structural validation.
  //
  // Verify actual targets, cubic vertex types, frame ordering,
  // loop endpoints, and clipping path synchronization.

  const finalVertices = new Map<string, Point>();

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
          typeof p === "number" &&
          Number.isFinite(p) &&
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

  const allowedNodes: readonly string[] = [
    "x", "y", "rotation", "scaleX", "scaleY", "opacity"
  ];

  for (const track of tracks) {
    const name = `${track.target}/${track.property}`;
    const keys = track.keyframes;
    const first = keys[0], last = keys[keys.length - 1];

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
        typeof value === "number" &&
        Number.isFinite(value) &&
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
        assert(value! >= 0, `negative cubic handle '${name}'`);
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
      const node =
        localGroups.get(track.target) ?? localShapes.get(track.target);

      assert(!!node, `missing animation target '${track.target}'`);

      assert(
        allowedNodes.includes(track.property),
        `unsupported node property '${name}'`
      );

      const property = track.property as NodeProperty;
      const initial = node![property] ??
        (
          property === "scaleX" ||
          property === "scaleY" ||
          property === "opacity" ? 1 : 0
        );

      assert(
        Math.abs(initial - first.value!) < 1e-7,
        `node frame-zero mismatch '${name}'`
      );
    }
  }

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
            Math.abs(k.value - other.value) < 1e-7 &&
            JSON.stringify(k.easing) === JSON.stringify(other.easing),
            `paired key mismatch '${aName}/${bName}'`
          );
        });
      }
    });
  }

  assertPairedPaths("mouth-cavity", "mouth-clip");
  assertPairedPaths("eye-near-clip", "eye-near-outline");
  assertPairedPaths("eye-far-clip", "eye-far-outline");

  // Validate intended mouth painter order.

  const z = (name: string): number => {
    const value = localShapes.get(id(name))?.z;
    assert(typeof value === "number", `missing layer '${name}'`);
    return value!;
  };

  const mouthOrder = [
    "mouth-cavity",
    "mouth-inner-wall",
    "throat-depth",
    "mouth-palate",
    "oral-floor-shadow",
    "oral-gum",
    "tongue-contact-shadow",
    "tongue-shape",
    "tongue-shine",
    "jaw-outline",
    "jaw-inner-rim",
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

  // Peak yawn must have closed eyes on both sides.

  for (const f of [194, 202, 210]) {
    assert(
      sampleKeys(closure, f) > 0.999 &&
      sampleKeys(closure, f - 1) > 0.999,
      `eyes open during peak yawn at frame ${f}`
    );
  }

  assert(amount(194) > 0.999, "maximum yawn not reached");
  assert(amount(0) === 0 && amount(END) === 0, "mouth loop mismatch");

  assert(
    sampleKeys(closure, 0) === 0 &&
    sampleKeys(closure, END) === 0,
    "eye loop mismatch"
  );

  // Verify that the explicitly requested 1.2-second pose
  // corresponds to a lifted near foot at nominal speed.

  const nearFootY = trackMap.get(`${id("foot-near")}/y`);

  assert(
    !!nearFootY &&
    nearFootY.keyframes.some(k =>
      k.frame === frame(72) &&
      typeof k.value === "number" &&
      k.value <= 96 - 18
    ),
    "near foot does not reach the intended lift apex"
  );

  assert(
    Number.isInteger(duration) &&
    duration >= 240 && duration <= 300,
    "invalid animation duration"
  );

  assert(tracks.length > 0, "empty animation");

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}

// END OF FILE — dino v7
//
// 【完了報告】
//
// 修正元:
//   chars-wip / 85ad9cc
//   Blob: 879a654b790411178bb303f23fe97f971d2f4fb8
//
// 第6周の採点:
//   4・4・5・4・3・5 = 25 / 30
//
// 第7周で実装した変更:
//   ・閉口時の下顎の厚みを回復。
//   ・下顎の位置を2座標単位下げ、上顎との重なりを調整。
//   ・顎下面の最大y座標を22.5から26.5へ変更。
//   ・淡色面を局所的なハイライトに限定。
//   ・口腔奥の暗さ、歯肉の中間色、舌の明部を分離。
//   ・舌の輪郭線を1.2から1.65へ強化。
//   ・舌の接触影と根元の陰影を強化。
//   ・舌を下顎と同じ回転座標系に配置。
//   ・舌の持ち上がりを開口から遅らせた。
//   ・閉眼時の眼裂と閉眼線の形を近づけた。
//   ・閉眼のクロスフェード区間を拡大。
//   ・最大開口角を43度から45度へ変更。
//   ・閉眼、開口、回復のタイミングを再構成。
//   ・第一の足踏みの頂点を72frameへ移動。
//   ・頭、胴体、前脚、背びれ、接地影も同期して変更。
//   ・尻尾の基本周期を3周期から2周期へ変更。
//
// 維持した契約:
//   import typeは指定の3型のみ。
//   buildCharのシグネチャを維持。
//   補助関数はファイル内に自己完結。
//   60fps、240〜300frame、ループ。
//   頂点参照はshapeId#p0_pointIndex。
//   頂点アニメーションはCubicAsymmetricVertex。
//   propertyはx/y/rotation/inDistance/outDistanceのみ。
//
// 検証状況:
//   ・指定コミットとブランチの取得・照合済み。
//   ・第6周PNGの外形高さを実測済み。
//   ・第7周の完全置換用コードを作成。
//   ・構造検証処理を実装したが、実行は未確認。
//   ・tsc、createRiv、Riveランタイム描画は未実施。
//   ・第7周の実画像による改善確認は未実施。
//   ・連続動画によるイージングや閉眼切替の確認も未実施。
//   ・舌のクリッピングと前脚による遮蔽は要描画確認。
//   ・GitHubへのコミットおよびpushは行っていない。
//
// 前バージョンとの結合は不要。
// このコード全体でsrc/chars/dino.tsを置き換える。
