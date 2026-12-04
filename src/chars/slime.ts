// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime r2 — Soft Mint Jelly
//
// 改修元:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   第1周: 60d7e7a（依頼時指定）
//   GitHub 接続で取得した blob:
//   6d34c717bbab7f764cd84d74badb79c12e326907
//
// ============================================================
// 第1周の自己採点
// ============================================================
//
// (1) シルエット・キャラクター性: 2/5
//     頂部が狭く、下に向かって直線的に広がっている。
//     スライムというより、おにぎりや雫に近い。
//     丸い肩と横方向の膨らみが不足している。
//
// (2) 造形・配色・質感: 4/5
//     ミントから深い青緑へのグラデーション、
//     反射光、内部気泡、目の光沢は成立している。
//     一方、左上の反射光が輪郭からはみ出しており、
//     内部の光学レイヤーにも硬い境界が残っている。
//
// (3) 画面占有率: 5/5
//     画像は384×384px。
//     影を除いた本体のバウンディングボックスの高さは、
//     添付画像の目視による概算で以下の通り。
//       t0.3: 約258px / 384px = 約67.2%
//       t1.2: 約258px / 384px = 約67.2%
//       t2.4: 約258px / 384px = 約67.2%
//       t3.6: 約260px / 384px = 約67.7%
//     面積比ではなく高さの比率で評価。
//     55%以上という基準は満たしている。
//
// (4) 表情・ディテール: 4/5
//     目、口、頬の配置と配色は良好。
//     小さい表示サイズでも表情を認識できる。
//     まばたきの完成度は今回の静止画だけでは
//     確認できないため、満点にはしない。
//
// (5) アニメーション・生命感: 2/5
//     t0.3 → t1.2 では本体が約58px上昇している。
//     しかし、本体の高さと幅はほぼ同じであり、
//     変形よりも平行移動の印象が強い。
//     t0.3 と t2.4 の差もほとんどない。
//     跳ねる動きは確認できるが、弾力が伝わらない。
//     イージングや連続した揺れは静止画のみでは
//     完全には評価できない。
//
// (6) 接地感・仕上げ: 2/5
//     t1.2 では本体底部と影の間に約45〜50pxの
//     空白があり、浮遊しているように見える。
//     影の位置よりも、跳躍高度そのものが問題。
//     地面との関係を保ちながら変形を強調すべき。
//
// 合計: 19/30
//
// ============================================================
// 第2周の修正方針
// ============================================================
//
// A. シルエット
//    ・尖った頂部を廃止。
//    ・広い円弧の頭頂と丸く膨らんだ肩。
//    ・最大幅を下端付近から胴体中央付近に移動。
//    ・底面だけを柔らかく平坦化。
//    ・通常時の本体を約190×155pxに設計。
//    ・外形の変更に合わせて内部反射も再設計。
//
// B. 潰れと伸び
//    ・t0.3 / frame18: 通常の丸い形。
//    ・t1.2 / frame72: 縦方向に明確に伸びる。
//    ・t2.4 / frame144: 深い二次圧縮。
//    ・t3.6 / frame216: 小さな跳躍の着地直前。
//    ・主着地の圧縮から反動、二次圧縮までを連続化。
//    ・体積を近似的に維持しながら横方向へ広がる。
//    ・輪郭の非線形変形と遅延運動は維持。
//
// C. 接地感
//    ・主跳躍高度: 39 → 16。
//    ・副跳躍高度: 22 → 9。
//    ・影は地面に固定し、浮かせない。
//    ・空中で影を極端に縮小・消失させない。
//    ・接地時は底面を地面に固定して潰す。
//
// 維持項目:
//    ・第1周のパレット。
//    ・目、口、舌、頬の造形と色。
//    ・まばたきのキーフレーム、緩急、左右差。
//    ・口の表情アニメーション。
//    ・60fps、基準288フレームのループ。
//    ・正しい頂点ターゲット形式 #p0_<pointIndex>。
//    ・CubicAsymmetricVertex の互換性対策。
//
// 検証状況:
//    GitHub の chars-wip/src/chars/slime.ts は取得済み。
//    第2周コードの TypeScript ビルド、.riv生成、
//    Riveランタイムによる再描画は未実施。
//    第2周の改善値は設計目標であり実測値ではない。
//    採点項目名は今回の依頼に合わせて定義した。

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];

type Keyframe = TrackSpec["keyframes"][number];
type Property = TrackSpec["property"];
type Easing = NonNullable<Keyframe["easing"]>;

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing
];

type ScalarPose = [
  frame: number,
  value: number
];

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type Vec = {
  x: number;
  y: number;
};

type VertexPose = {
  x: number;
  y: number;
  rotation: number;
  inDistance: number;
  outDistance: number;
};

type VertexProperty =
  | "x"
  | "y"
  | "rotation"
  | "inDistance"
  | "outDistance";

type Field = (
  x: number,
  y: number,
  frame: number
) => Vec;

type ElasticPath = {
  id: string;
  points: Point[];
  response: number;
  delay: number;
};

const FPS = 60;
const BASE = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const FLOOR = 85;
const BODY_HEIGHT = 155;

const MAIN_HOP = 16;
const SMALL_HOP = 9;

const HANDLE_EPSILON = 0.0001;

const EASE = {
  smooth: [0.42, 0, 0.58, 1],
  anticipation: [0.40, 0.02, 0.70, 1],
  launch: [0.24, 0.02, 0.54, 1],
  rise: [0.16, 0.55, 0.36, 1],
  fall: [0.55, 0.02, 0.86, 0.48],
  impact: [0.12, 0.72, 0.30, 1],
  settle: [0.22, 0.76, 0.40, 1],
  blinkClose: [0.45, 0.02, 0.82, 0.55],
  blinkOpen: [0.12, 0.76, 0.35, 1],
  linear: "linear",
  hold: "hold"
} satisfies Record<string, Easing>;

const VERTEX_PROPERTIES: readonly VertexProperty[] = [
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance"
];

// ============================================================
// NUMERIC UTILITIES
// ============================================================

function clamp(
  value: number,
  lo: number,
  hi: number
): number {
  return Math.max(lo, Math.min(hi, value));
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function round(value: number): number {
  return Math.round(value * 100000) / 100000;
}

function wrap(frame: number): number {
  return ((frame % BASE) + BASE) % BASE;
}

function smootherstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function unwrapAngle(
  angle: number,
  reference: number
): number {
  while (angle - reference > 180) {
    angle -= 360;
  }

  while (angle - reference < -180) {
    angle += 360;
  }

  return angle;
}

function mix(
  a: string,
  b: string,
  amount: number
): string {
  const t = clamp(amount, 0, 1);

  const aa = a.replace(/^#/, "");
  const bb = b.replace(/^#/, "");

  let result = "#";

  for (let i = 0; i < 6; i += 2) {
    const x = parseInt(aa.slice(i, i + 2), 16);
    const y = parseInt(bb.slice(i, i + 2), 16);

    result += Math.round(lerp(x, y, t))
      .toString(16)
      .padStart(2, "0");
  }

  return result;
}

// ============================================================
// CUBIC GEOMETRY
// ============================================================

function tangent(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance
    }
  };
}

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return tangent(
    x,
    y,
    rotation,
    distance,
    distance
  );
}

function anchors(data: Anchor[]): Point[] {
  return data.map((a) => tangent(...a));
}

function copyPoints(points: Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  }));
}

function pointPose(point: Point): VertexPose {
  if (!point.cubic) {
    throw new Error("Slime: cubic vertex required");
  }

  return {
    x: point.x,
    y: point.y,
    rotation: point.cubic.rotation,
    inDistance:
      point.cubic.inDistance ??
      point.cubic.distance ??
      0,
    outDistance:
      point.cubic.outDistance ??
      point.cubic.distance ??
      0
  };
}

// Preserve the writer compatibility fix from r1.
//
// rivWriter selects CubicMirroredVertex if the initial
// incoming and outgoing handle lengths are identical.

function asymmetricHandles(
  pose: VertexPose
): VertexPose {
  const inDistance = round(
    Math.max(0, pose.inDistance)
  );

  let outDistance = round(
    Math.max(0, pose.outDistance)
  );

  if (inDistance === outDistance) {
    outDistance = round(
      outDistance + HANDLE_EPSILON
    );
  }

  return {
    x: round(pose.x),
    y: round(pose.y),
    rotation: round(pose.rotation),
    inDistance,
    outDistance
  };
}

// Deform the anchor and its tangent using the same local
// Jacobian, preserving continuous cubic curvature.

function deformVertex(
  point: Point,
  frame: number,
  field: Field
): VertexPose {
  const p = pointPose(point);
  const epsilon = 0.05;

  const left = field(
    p.x - epsilon,
    p.y,
    frame
  );

  const right = field(
    p.x + epsilon,
    p.y,
    frame
  );

  const top = field(
    p.x,
    p.y - epsilon,
    frame
  );

  const bottom = field(
    p.x,
    p.y + epsilon,
    frame
  );

  const jxx =
    1 + (right.x - left.x) / (2 * epsilon);

  const jyx =
    (right.y - left.y) / (2 * epsilon);

  const jxy =
    (bottom.x - top.x) / (2 * epsilon);

  const jyy =
    1 + (bottom.y - top.y) / (2 * epsilon);

  const radians = p.rotation * DEG;

  const tx = Math.cos(radians);
  const ty = Math.sin(radians);

  const dx = jxx * tx + jxy * ty;
  const dy = jyx * tx + jyy * ty;

  const length = Math.max(
    0.001,
    Math.hypot(dx, dy)
  );

  const rotation = unwrapAngle(
    Math.atan2(dy, dx) / DEG,
    p.rotation
  );

  const displacement = field(
    p.x,
    p.y,
    frame
  );

  return {
    x: p.x + displacement.x,
    y: p.y + displacement.y,
    rotation,
    inDistance: p.inDistance * length,
    outDistance: p.outDistance * length
  };
}

function poseToPoint(p: VertexPose): Point {
  const pose = asymmetricHandles(p);

  return tangent(
    pose.x,
    pose.y,
    pose.rotation,
    pose.inDistance,
    pose.outDistance
  );
}

function vertexTarget(
  shapeId: string,
  pointIndex: number
): string {
  return `${shapeId}#p0_${pointIndex}`;
}

// ============================================================
// PAINT UTILITIES
// ============================================================

function solid(color: string): Fill {
  return { color };
}

function gradient(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[number, string]>,
  type: "linear" | "radial" = "linear"
): Fill {
  return {
    gradient: {
      type,
      start: {
        x: x1,
        y: y1
      },
      end: {
        x: x2,
        y: y2
      },
      stops: stops.map(([position, color]) => ({
        position,
        color
      }))
    }
  };
}

function alpha(
  color: string,
  opacity: number
): string {
  const a = Math.round(
    clamp(opacity, 0, 1) * 255
  );

  return (
    "#" +
    a.toString(16).padStart(2, "0") +
    color.replace(/^#/, "")
  );
}

// ============================================================
// MOTION MODEL
// ============================================================
//
// Main revision:
//
// Instead of spending the entire airborne interval close
// to unit scale, preserve a clear stretch through the apex.
//
// A secondary grounded compression near frame144 makes
// the jelly's weight visible even in sparse screenshots.
//
// The reduced hop height keeps the main airborne pose
// close to the shadow.
//
// The body is animated around its bottom contact pivot.

const HEIGHT_KEYS: ScalarPose[] = [
  [0, 0],
  [35, 0],
  [53, 0],
  [62, 12],
  [72, MAIN_HOP],
  [82, 11],
  [90, 0],
  [177, 0],
  [190, 0],
  [198, 7],
  [204, SMALL_HOP],
  [212, 6],
  [218, 0],
  [BASE, 0]
];

const STRETCH_KEYS: ScalarPose[] = [
  // Quiet idle.
  [0, 1],
  [17, 1.012],
  [35, 1],

  // Anticipation.
  [43, 0.96],
  [49, 0.87],
  [53, 0.78],

  // Takeoff and sustained airborne elongation.
  [58, 1.19],
  [64, 1.18],
  [72, 1.145],
  [79, 1.115],
  [85, 1.13],
  [90, 1.075],

  // Main landing: immediate heavy compression.
  [94, 0.72],

  // Elastic rebound with progressively slower motion.
  [101, 1.085],
  [110, 0.89],
  [119, 1.045],
  [128, 1.00],

  // A deliberate secondary weight shift.
  // A slower grounded squeeze contrasts with the
  // quick impact deformation.
  [135, 0.96],
  [141, 0.82],
  [144, 0.78],
  [148, 0.80],
  [155, 0.91],
  [162, 1.045],
  [170, 0.986],
  [177, 1],

  // Small second hop.
  [185, 0.91],
  [190, 0.81],
  [195, 1.145],
  [204, 1.105],
  [214, 1.07],
  [218, 1.035],

  // Second landing.
  [222, 0.77],
  [229, 1.095],
  [236, 0.92],
  [243, 1.035],
  [252, 1],
  [270, 1.012],
  [BASE, 1]
];

function sample(
  keys: ScalarPose[],
  frame: number
): number {
  const f = wrap(frame);

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];

    if (f < a[0] || f > b[0]) {
      continue;
    }

    const t = (f - a[0]) / (b[0] - a[0]);

    return lerp(
      a[1],
      b[1],
      smootherstep(t)
    );
  }

  return keys[keys.length - 1][1];
}

function altitude(frame: number): number {
  const f = wrap(frame);

  const jump = (
    start: number,
    end: number,
    height: number
  ): number => {
    if (f <= start || f >= end) {
      return 0;
    }

    const t = (f - start) / (end - start);

    return 4 * height * t * (1 - t);
  };

  return (
    jump(53, 90, MAIN_HOP) +
    jump(190, 218, SMALL_HOP)
  );
}

function stretch(frame: number): number {
  return sample(STRETCH_KEYS, frame);
}

// Partial area conservation.
//
// Maximum width is bounded so that the compressed
// character remains inside the 256px artboard.

function widthScale(frame: number): number {
  const sy = stretch(frame);

  return clamp(
    Math.pow(sy, -0.72),
    0.86,
    1.20
  );
}

function compression(frame: number): number {
  return 1 - stretch(frame);
}

function oscillation(
  frame: number,
  start: number,
  duration: number,
  amplitude: number,
  period: number,
  phase = 0
): number {
  const t = wrap(frame) - start;

  if (t <= 0 || t >= duration) {
    return 0;
  }

  const attack = smootherstep(t / 3);

  const release = smootherstep(
    (duration - t) / 9
  );

  const damping = Math.exp(-t / 14);

  return (
    amplitude *
    attack *
    release *
    damping *
    Math.sin(TAU * t / period + phase)
  );
}

function jellyWave(frame: number): number {
  const f = wrap(frame);

  return (
    oscillation(f, 53, 30, 5.2, 18) +
    oscillation(f, 90, 42, 9.8, 16) +
    oscillation(f, 144, 29, 5.5, 19) +
    oscillation(f, 190, 25, 3.9, 16) +
    oscillation(f, 218, 36, 7.6, 15)
  );
}

function sidewaysWave(frame: number): number {
  const f = wrap(frame);

  return (
    1.25 * Math.sin(TAU * f / BASE) +
    0.65 * Math.sin(2 * TAU * f / BASE) +
    oscillation(f, 53, 34, 4.2, 26, 0.4) +
    oscillation(f, 90, 42, 7.4, 20, 0.7) +
    oscillation(f, 137, 36, -3.8, 24, 0.3) +
    oscillation(f, 218, 36, -6.0, 18, 0.5)
  );
}

// Local elastic deformation.
//
// Changes are strongest near the crown and shoulders.
// The bottom edge remains pinned to y=0.
//
// The sideways bulge is reduced compared with group
// scaling so the silhouette does not exceed the canvas.

function jellyField(
  response: number,
  delay: number
): Field {
  return (x, y, frame) => {
    const f = wrap(frame - delay);

    const h = clamp(
      -y / BODY_HEIGHT,
      0,
      1.15
    );

    const crown = Math.pow(h, 1.6);

    const middle = Math.sin(
      Math.PI * clamp(h, 0, 1)
    );

    const sway = sidewaysWave(f);
    const wave = jellyWave(f);

    const squeeze = compression(f);

    const lag =
      stretch(f - 4) - stretch(f);

    const lateral =
      sway * crown +
      x * squeeze * 0.075 * middle +
      x * wave * 0.0015 * middle;

    const vertical =
      wave * crown +
      lag * 22 * crown +
      (x / 95) * sway * 0.22 * middle;

    return {
      x: response * lateral,
      y: response * vertical
    };
  };
}

// ============================================================
// CHARACTER
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  void pal;

  const groups = scene.groups ??= [];
  const shapes = scene.shapes ??= [];
  const animations = scene.animations ??= [];

  const tracks: TrackSpec[] = [];
  const elasticPaths: ElasticPath[] = [];

  const dark = theme === "dark";

  // Preserve the complete r1 palette.

  const C = {
    ink: dark ? "#173E49" : "#204853",

    eye: "#193944",
    eyeDepth: "#102B36",
    eyeLower: "#35636C",

    crown: "#D0FFDA",
    mint: "#9BEBC9",
    gel: "#63DDB7",
    jade: "#37BDA6",
    deep: "#238F88",
    base: "#206C75",

    innerLight: "#D5FFE1",
    innerMid: "#A4F5C9",

    reflection: "#F5FFF6",
    reflectionSoft: "#D6FFDF",
    rim: "#B9FBE0",

    cheek: "#FFA9AC",
    cheekLight: "#FFD0C0",
    mouth: "#294D53",
    tongue: "#E78F9E",

    shadow: dark ? "#030C16" : "#285D65"
  };

  const W = {
    outline: 3.4,
    face: 2.5,
    detail: 1.65,
    glint: 2.0
  };

  const actualSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / actualSpeed),
    240,
    300
  );

  const inkStroke = (
    thickness = W.outline
  ): Stroke => ({
    color: C.ink,
    thickness,
    cap: "round",
    join: "round"
  });

  const addGroup = (
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): void => {
    groups.push({
      id,
      parent,
      x,
      y,
      ...extra
    });
  };

  const oval = (
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id,
      parent,
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill,
      ...extra
    });
  };

  const path = (
    id: string,
    parent: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      points: copyPoints(points),
      closed: true,
      fill,
      ...extra
    });
  };

  const line = (
    id: string,
    parent: string,
    points: Point[],
    color: string,
    thickness: number,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      points: copyPoints(points),
      closed: false,
      stroke: {
        color,
        thickness,
        cap: "round",
        join: "round"
      },
      ...extra
    });
  };

  const elastic = (
    id: string,
    points: Point[],
    fill: Fill,
    response = 1,
    delay = 0,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    const original = copyPoints(points);
    const field = jellyField(response, delay);

    const initial = original.map((p) =>
      poseToPoint(
        deformVertex(p, 0, field)
      )
    );

    path(
      id,
      "slime-body",
      initial,
      fill,
      extra
    );

    elasticPaths.push({
      id,
      points: original,
      response,
      delay
    });
  };

  // ==========================================================
  // HIERARCHY
  // ==========================================================

  addGroup(
    "slime-shadow",
    "root",
    0,
    FLOOR + 3
  );

  addGroup(
    "slime-jump",
    "root",
    0,
    FLOOR
  );

  addGroup(
    "slime-body",
    "slime-jump"
  );

  addGroup(
    "slime-face",
    "slime-body",
    0,
    -74
  );

  addGroup(
    "slime-eye-L",
    "slime-face",
    -24,
    -6
  );

  addGroup(
    "slime-eye-R",
    "slime-face",
    24,
    -6
  );

  addGroup(
    "slime-mouth",
    "slime-face",
    0,
    14
  );

  addGroup(
    "slime-cheek-L",
    "slime-face",
    -43,
    10
  );

  addGroup(
    "slime-cheek-R",
    "slime-face",
    43,
    10
  );

  // Reposition highlights inside the broader rounded crown.
  // Their paint and local geometry remain unchanged.

  const glossX = -36;
  const glossY = -118;

  const smallGlossX = 43;
  const smallGlossY = -126;

  addGroup(
    "slime-gloss",
    "slime-body",
    glossX,
    glossY
  );

  addGroup(
    "slime-small-gloss",
    "slime-body",
    smallGlossX,
    smallGlossY
  );

  addGroup(
    "slime-inner-bubbles",
    "slime-body"
  );

  // ==========================================================
  // GROUND SHADOW
  // ==========================================================
  //
  // The shadow is fixed to the actual floor.
  // Altitude changes only its width, depth and intensity.
  //
  // Its upper edge overlaps the contact plane slightly,
  // allowing the small hop to retain visual grounding.

  oval(
    "slime-shadow-soft",
    "slime-shadow",
    0,
    0,
    198,
    25,
    gradient(
      0, 0,
      99, 0,
      [
        [0, alpha(C.shadow, 0.29)],
        [0.45, alpha(C.shadow, 0.16)],
        [1, alpha(C.shadow, 0)]
      ],
      "radial"
    ),
    {
      opacity: dark ? 0.86 : 0.72
    }
  );

  oval(
    "slime-shadow-middle",
    "slime-shadow",
    0,
    -1,
    158,
    15,
    solid(C.shadow),
    {
      opacity: dark ? 0.17 : 0.11
    }
  );

  oval(
    "slime-shadow-contact",
    "slime-shadow",
    0,
    -3,
    129,
    8,
    solid(C.shadow),
    {
      opacity: dark ? 0.43 : 0.26
    }
  );

  // ==========================================================
  // PRIMARY SILHOUETTE
  // ==========================================================
  //
  // r2:
  //   Rounded oblate dome, not a rounded triangle.
  //
  //   Broad crown with substantial upper-left and
  //   upper-right shoulder volume.
  //
  //   Maximum width near the middle/lower-middle body.
  //   Smooth inward turn toward the flattened contact edge.
  //
  //   Native dimensions approximately 190×155.
  //
  //   Clockwise tangent directions.

  const body = anchors([
    [ -5, -155,   0, 30, 31],
    [ 49, -143,  31, 24, 25],
    [ 83, -111,  60, 22, 23],
    [ 95,  -68,  90, 22, 21],
    [ 88,  -29, 117, 18, 17],
    [ 62,   -7, 159, 17, 19],
    [ 24,    0, 180, 19, 18],
    [-24,    0, 180, 18, 19],
    [-65,   -7, 201, 19, 17],
    [-90,  -31, 244, 17, 18],
    [-96,  -73, 270, 21, 22],
    [-81, -114, 305, 23, 23],
    [-48, -144, 331, 24, 25]
  ]);

  elastic(
    "slime-shell",
    body,
    gradient(
      -54, -155,
       53,    5,
      [
        [0.00, C.crown],
        [0.24, C.mint],
        [0.51, C.gel],
        [0.75, C.jade],
        [1.00, C.base]
      ]
    )
  );

  // ==========================================================
  // INTERNAL OPTICAL VOLUME
  // ==========================================================
  //
  // Redesign the internal light paths to fit the rounded
  // body, while retaining r1's optical palette.
  //
  // Keep all optical anchors well inside the shell.
  // The entire outer contour and internal rim use
  // compatible deformation fields.

  elastic(
    "slime-upper-volume",
    anchors([
      [-18, -145,   0, 25, 26],
      [ 26, -137,  22, 22, 22],
      [ 55, -113,  61, 18, 20],
      [ 56,  -80, 114, 17, 20],
      [ 17,  -62, 177, 24, 24],
      [-32,  -68, 199, 23, 20],
      [-67,  -91, 260, 19, 19],
      [-59, -124, 315, 19, 22]
    ]),
    gradient(
      -32, -140,
       34,  -64,
      [
        [0.00, alpha(C.innerLight, 0.72)],
        [0.43, alpha(C.innerMid, 0.31)],
        [1.00, alpha(C.innerMid, 0)]
      ],
      "radial"
    ),
    0.98,
    1
  );

  elastic(
    "slime-inner-core",
    anchors([
      [ -5, -113,   0, 29, 29],
      [ 45, -101,  40, 22, 21],
      [ 67,  -66,  90, 20, 20],
      [ 48,  -29, 145, 21, 22],
      [  1,  -17, 180, 27, 27],
      [-46,  -30, 218, 22, 21],
      [-68,  -65, 270, 20, 20],
      [-47, -101, 320, 21, 22]
    ]),
    gradient(
      -14, -76,
       64, -23,
      [
        [0, alpha("#E0FFE2", 0.38)],
        [0.52, alpha("#B1FFD1", 0.20)],
        [1, alpha("#B1FFD1", 0)]
      ],
      "radial"
    ),
    0.95,
    2
  );

  // A softly curved lower layer, replacing the more
  // angular lower wedge from r1.

  elastic(
    "slime-lower-density",
    anchors([
      [-78, -42,  42,  5, 12],
      [-48, -23,  17, 15, 18],
      [ -2, -18,   0, 22, 22],
      [ 45, -24, -17, 18, 16],
      [ 77, -43, -48, 12,  4],

      [ 80, -29, 110,  5,  8],
      [ 58, -12, 159, 13, 17],
      [ 23,  -6, 180, 18, 18],
      [-23,  -6, 180, 18, 18],
      [-59, -12, 203, 17, 13],
      [-80, -29, 250,  8,  5]
    ]),
    gradient(
      0, -45,
      0,  -3,
      [
        [0, alpha(C.deep, 0.04)],
        [0.52, alpha(C.deep, 0.30)],
        [1, alpha(C.base, 0.58)]
      ]
    ),
    1,
    0
  );

  elastic(
    "slime-base-reflection",
    anchors([
      [-60, -15,  11,  3, 14],
      [-25, -11,   1, 18, 19],
      [ 24, -11,  -2, 19, 18],
      [ 59, -16, -27, 13,  3],

      [ 45,  -9, 163,  6, 12],
      [  3,  -7, 180, 21, 21],
      [-40,  -9, 191, 18, 12]
    ]),
    gradient(
      -40, -15,
       48,  -6,
      [
        [0, alpha(C.rim, 0.09)],
        [0.48, alpha(C.rim, 0.62)],
        [1, alpha(C.rim, 0.04)]
      ]
    ),
    1,
    0
  );

  // ==========================================================
  // SIDE REFRACTION
  // ==========================================================
  //
  // The previous left rim could protrude outside the
  // silhouette. These narrower curves have a larger
  // inward margin and share the shell's deformation.

  elastic(
    "slime-left-rim",
    anchors([
      [-52, -127, 145,  3, 10],
      [-72, -106, 120, 11, 13],
      [-84,  -78,  98, 15, 14],
      [-82,  -48,  76, 13, 10],
      [-73,  -30,  45,  6,  3],

      [-86,  -45, 253,  8, 11],
      [-90,  -77, 275, 15, 15],
      [-78, -110, 304, 15, 13],
      [-61, -126, 327,  8,  3]
    ]),
    gradient(
      -56, -128,
      -79,  -29,
      [
        [0, alpha("#E8FFE6", 0.12)],
        [0.37, alpha("#D6FFDC", 0.76)],
        [1, alpha("#B7FFDB", 0.04)]
      ]
    ),
    1,
    0
  );

  elastic(
    "slime-right-refraction",
    anchors([
      [56, -127,  37,  3, 10],
      [77, -103,  66, 14, 15],
      [84,  -72,  89, 16, 14],
      [76,  -43, 120, 13, 10],
      [65,  -28, 146,  6,  3],

      [80,  -35, 305,  7, 10],
      [89,  -64, 270, 14, 16],
      [82,  -99, 246, 15, 15],
      [65, -121, 222, 12,  4]
    ]),
    gradient(
      56, -128,
      79,  -22,
      [
        [0, alpha(C.deep, 0.06)],
        [0.51, alpha(C.deep, 0.33)],
        [1, alpha(C.deep, 0.13)]
      ]
    ),
    1,
    0
  );

  // ==========================================================
  // SUBSURFACE BUBBLES
  // ==========================================================

  const bubbles = [
    {
      id: "slime-bubble-a",
      x: -56,
      y: -54,
      r: 4.8,
      opacity: 0.28,
      phase: 0.3
    },
    {
      id: "slime-bubble-b",
      x: 51,
      y: -38,
      r: 6.1,
      opacity: 0.24,
      phase: 1.9
    },
    {
      id: "slime-bubble-c",
      x: 59,
      y: -53,
      r: 2.5,
      opacity: 0.35,
      phase: 3.2
    }
  ];

  for (const b of bubbles) {
    addGroup(
      b.id,
      "slime-inner-bubbles",
      b.x,
      b.y
    );

    oval(
      b.id + "-core",
      b.id,
      0,
      0,
      b.r * 2,
      b.r * 2,
      gradient(
        -b.r * 0.5,
        -b.r * 0.7,
         b.r,
         b.r,
        [
          [0, alpha(C.innerLight, 0.05)],
          [1, alpha(C.deep, 0.34)]
        ]
      ),
      {
        opacity: b.opacity,
        stroke: {
          color: C.innerLight,
          thickness: 0.85,
          cap: "round",
          join: "round"
        }
      }
    );

    oval(
      b.id + "-shine",
      b.id,
      -b.r * 0.29,
      -b.r * 0.30,
      b.r * 0.72,
      b.r * 0.42,
      solid(C.reflection),
      {
        opacity: b.opacity * 0.85,
        rotation: -32
      }
    );
  }

  // ==========================================================
  // SPECULAR HIGHLIGHTS
  // ==========================================================

  path(
    "slime-main-gloss",
    "slime-gloss",
    anchors([
      [-27,   7, -65,  3, 10],
      [-12, -11, -29, 11, 11],
      [ 10, -14,   8, 11,  8],
      [ 22,  -6,  75,  6,  5],
      [ 12,  -2, 180,  6,  8],
      [ -5,   0, 155,  8,  9],
      [-18,  10, 132,  7,  4],
      [-26,  13, 230,  4,  4]
    ]),
    gradient(
      -15, -12,
       14,  12,
      [
        [0, alpha(C.reflection, 0.98)],
        [0.62, alpha(C.reflection, 0.78)],
        [1, alpha(C.reflectionSoft, 0.23)]
      ]
    )
  );

  line(
    "slime-gloss-hotspot",
    "slime-gloss",
    [
      tangent(-19, 1, -49, 0, 6),
      smooth(-9, -7, -23, 5.5),
      tangent(4, -9, 4, 5, 0)
    ],
    C.reflection,
    W.glint,
    {
      opacity: 0.88
    }
  );

  oval(
    "slime-crown-glint",
    "slime-small-gloss",
    0,
    0,
    13,
    6.8,
    gradient(
      -5, -3,
       5,  3,
      [
        [0, C.reflection],
        [1, C.reflectionSoft]
      ]
    ),
    {
      rotation: 36,
      opacity: 0.87
    }
  );

  oval(
    "slime-crown-glint-tiny",
    "slime-small-gloss",
    10,
    10,
    4.5,
    3.8,
    solid(C.reflection),
    {
      opacity: 0.52,
      rotation: 35
    }
  );

  // ==========================================================
  // CLEAN OUTER CONTOUR
  // ==========================================================
  //
  // Use exactly the same anchors and motion field as
  // slime-shell. The outline and fill cannot separate.

  const outlineInitial = body.map((p) =>
    poseToPoint(
      deformVertex(
        p,
        0,
        jellyField(1, 0)
      )
    )
  );

  shapes.push({
    id: "slime-outline",
    parent: "slime-body",
    type: "polygon",
    x: 0,
    y: 0,
    closed: true,
    points: outlineInitial,
    stroke: inkStroke()
  });

  elasticPaths.push({
    id: "slime-outline",
    points: copyPoints(body),
    response: 1,
    delay: 0
  });

  // ==========================================================
  // FACIAL FEATURES — PRESERVED FROM R1
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const parent = "slime-eye-" + side;

    oval(
      "slime-eye-dark-" + side,
      parent,
      0,
      0,
      16.5,
      23,
      solid(C.eyeDepth)
    );

    oval(
      "slime-eye-color-" + side,
      parent,
      0,
      0.5,
      13.7,
      20.2,
      gradient(
        0, -11,
        0,  11,
        [
          [0, C.eyeDepth],
          [0.55, C.eye],
          [1, C.eyeLower]
        ]
      )
    );

    oval(
      "slime-eye-reflected-" + side,
      parent,
      1.5,
      6.9,
      7.4,
      3.6,
      solid("#72CBBF"),
      {
        opacity: 0.50,
        rotation: -12
      }
    );

    oval(
      "slime-eye-shine-" + side,
      parent,
      -3.0,
      -5.2,
      5.8,
      7.3,
      solid("#FFFFFF"),
      {
        rotation: -19
      }
    );

    oval(
      "slime-eye-dot-" + side,
      parent,
      3.7,
      1.0,
      2.8,
      2.8,
      solid("#EEFFF5"),
      {
        opacity: 0.90
      }
    );
  }

  for (const side of ["L", "R"] as const) {
    const parent = "slime-cheek-" + side;

    const sign = side === "L" ? -1 : 1;

    oval(
      "slime-cheek-halo-" + side,
      parent,
      0,
      0,
      23,
      13,
      gradient(
        0, 0,
        11.5, 0,
        [
          [0, alpha(C.cheek, 0.70)],
          [0.44, alpha(C.cheek, 0.39)],
          [1, alpha(C.cheek, 0)]
        ],
        "radial"
      ),
      {
        rotation: sign * 7
      }
    );

    oval(
      "slime-cheek-center-" + side,
      parent,
      0,
      0,
      15,
      7.2,
      gradient(
        -5, -4,
         5,  4,
        [
          [0, C.cheekLight],
          [1, C.cheek]
        ]
      ),
      {
        opacity: 0.59,
        rotation: sign * 7
      }
    );

    for (let i = 0; i < 2; i++) {
      const x = -3 + i * 6;

      line(
        "slime-cheek-mark-" + side + "-" + i,
        parent,
        [
          tangent(x - 1, 1.1, -60, 0, 1),
          tangent(x + 1, -1.6, -60, 1, 0)
        ],
        mix(C.cheek, C.mouth, 0.18),
        0.95,
        {
          opacity: 0.44
        }
      );
    }
  }

  path(
    "slime-smile",
    "slime-mouth",
    anchors([
      [-12, -3,  33,  2, 4.8],
      [  0,  1,   0,  5, 5],
      [ 12, -3, -36,  5, 2],
      [ 10,  4, 121,  3, 4],
      [  0, 10, 180,  6, 6],
      [-10,  4, 239,  4, 3]
    ]),
    solid(C.mouth),
    {
      stroke: {
        color: C.mouth,
        thickness: 1.3,
        cap: "round",
        join: "round"
      }
    }
  );

  path(
    "slime-tongue",
    "slime-mouth",
    anchors([
      [-6, 5.2, -26, 1.8, 2.5],
      [ 0, 4.4,   0, 2.8, 2.8],
      [ 6, 5.2,  35, 2.5, 1.8],
      [ 0, 8.3, 180, 3.0, 3.0]
    ]),
    solid(C.tongue)
  );

  oval(
    "slime-tongue-shine",
    "slime-mouth",
    -1.5,
    5.6,
    4.0,
    1.4,
    solid("#FFC1C1"),
    {
      opacity: 0.55
    }
  );

  // ==========================================================
  // ANIMATION HELPERS
  // ==========================================================

  function toFrame(baseFrame: number): number {
    return clamp(
      Math.round(
        baseFrame * duration / BASE
      ),
      0,
      duration
    );
  }

  function track(
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void {
    const frames = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const frame = toFrame(f);

      frames.set(frame, {
        frame,
        value: round(value),
        ...(easing !== undefined
          ? { easing }
          : {})
      });
    }

    const keyframes = [...frames.values()]
      .sort((a, b) => a.frame - b.frame);

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  // Include the requested review poses explicitly.
  // Sample densely near impact and the secondary squeeze.

  const sampleFrameSet = new Set<number>([
    0,
    18,
    72,
    144,
    216,
    BASE,
    ...HEIGHT_KEYS.map((k) => k[0]),
    ...STRETCH_KEYS.map((k) => k[0])
  ]);

  for (let f = 0; f <= BASE; f += 6) {
    sampleFrameSet.add(f);
  }

  for (const [start, end] of [
    [43, 86],
    [88, 128],
    [132, 170],
    [181, 207],
    [212, 246]
  ] as const) {
    for (let f = start; f <= end; f += 2) {
      sampleFrameSet.add(f);
    }
  }

  const sampleFrames = [...sampleFrameSet]
    .sort((a, b) => a - b);

  function sampledTrack(
    target: string,
    property: Property,
    fn: (frame: number) => number,
    frames = sampleFrames
  ): void {
    const first = fn(0);

    track(
      target,
      property,
      frames.map((f): MotionKey => [
        f,
        f === BASE ? first : fn(f),
        EASE.linear
      ])
    );
  }

  // ==========================================================
  // PRIMARY JUMP
  // ==========================================================
  //
  // The body travels a shorter distance than r1.
  // Silhouette deformation supplies most of the energy.

  sampledTrack(
    "slime-jump",
    "y",
    (f) => FLOOR - altitude(f)
  );

  const driftKeys: ScalarPose[] = [
    [0, 0],
    [35, 0],
    [53, -1.5],
    [68, 2.5],
    [78, 4.0],
    [90, 2.5],
    [101, 1.5],
    [125, 0],
    [144, 0],
    [177, 0],
    [190, 1],
    [204, -3.0],
    [218, -2],
    [235, -0.5],
    [252, 0],
    [BASE, 0]
  ];

  sampledTrack(
    "slime-jump",
    "x",
    (f) => sample(driftKeys, f)
  );

  sampledTrack(
    "slime-body",
    "scaleY",
    stretch
  );

  sampledTrack(
    "slime-body",
    "scaleX",
    widthScale
  );

  // ==========================================================
  // CUBIC CONTOUR DEFORMATION
  // ==========================================================

  for (const shape of elasticPaths) {
    const field = jellyField(
      shape.response,
      shape.delay
    );

    for (
      let i = 0;
      i < shape.points.length;
      i++
    ) {
      const point = shape.points[i];

      const poses = sampleFrames.map((f) => {
        const pose = deformVertex(
          point,
          f === BASE ? 0 : f,
          field
        );

        if (f === 0 || f === BASE) {
          return asymmetricHandles(pose);
        }

        return pose;
      });

      const target = vertexTarget(shape.id, i);

      for (const property of VERTEX_PROPERTIES) {
        const first = poses[0][property];

        const variation = Math.max(
          ...poses.map((p) =>
            Math.abs(p[property] - first)
          )
        );

        if (variation < 0.0001) {
          continue;
        }

        track(
          target,
          property,
          sampleFrames.map((f, j): MotionKey => [
            f,
            poses[j][property],
            EASE.linear
          ])
        );
      }
    }
  }

  // ==========================================================
  // ALTITUDE-DEPENDENT SHADOW
  // ==========================================================
  //
  // Keep the shadow in direct horizontal alignment with
  // the character.
  //
  // Do not animate shadow.y.
  //
  // A broad, nearly constant shadow is more appropriate
  // for this small hop than a rapidly disappearing spot.

  sampledTrack(
    "slime-shadow",
    "x",
    (f) => sample(driftKeys, f)
  );

  sampledTrack(
    "slime-shadow",
    "scaleX",
    (f) => {
      const height = clamp(
        altitude(f) / MAIN_HOP,
        0,
        1
      );

      return clamp(
        1 -
        height * 0.10 +
        compression(f) * 0.38,
        0.85,
        1.12
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "scaleY",
    (f) => {
      const height = clamp(
        altitude(f) / MAIN_HOP,
        0,
        1
      );

      return clamp(
        1 -
        height * 0.07 +
        compression(f) * 0.14,
        0.86,
        1.10
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "opacity",
    (f) => (
      1 -
      clamp(
        altitude(f) / MAIN_HOP,
        0,
        1
      ) * 0.18
    )
  );

  sampledTrack(
    "slime-shadow-contact",
    "opacity",
    (f) => {
      const groundedOpacity =
        dark ? 0.43 : 0.26;

      const contact =
        Math.exp(-altitude(f) / 5.5);

      return groundedOpacity * contact;
    }
  );

  // ==========================================================
  // FACIAL FOLLOW-THROUGH
  // ==========================================================
  //
  // Preserve the eye/mouth/cheek geometry.
  //
  // Slightly increase resistance to body scale so that
  // the larger squash does not destroy the expression.

  const facialField = jellyField(
    0.82,
    4
  );

  sampledTrack(
    "slime-face",
    "x",
    (f) => {
      const p = facialField(0, -74, f);

      return (
        p.x +
        oscillation(f, 90, 33, 2.3, 18) +
        oscillation(f, 218, 28, -1.8, 17)
      );
    }
  );

  sampledTrack(
    "slime-face",
    "y",
    (f) => {
      const p = facialField(0, -74, f);

      const inertia =
        (stretch(f - 5) - stretch(f)) * 19;

      const impact =
        oscillation(f, 90, 35, 3.7, 16) +
        oscillation(f, 218, 28, 2.5, 15);

      return -74 + p.y + inertia + impact;
    }
  );

  sampledTrack(
    "slime-face",
    "rotation",
    (f) => (
      sidewaysWave(f - 4) * 0.34
    )
  );

  sampledTrack(
    "slime-face",
    "scaleX",
    (f) => Math.pow(
      widthScale(f),
      -0.55
    )
  );

  sampledTrack(
    "slime-face",
    "scaleY",
    (f) => Math.pow(
      stretch(f),
      -0.55
    )
  );

  // ==========================================================
  // EYE BLINKS — PRESERVED FROM R1
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const offset = side === "R" ? 1 : 0;

    const parent = "slime-eye-" + side;

    track(
      parent,
      "scaleY",
      [
        [0, 1, EASE.smooth],

        [25 + offset, 1, EASE.blinkClose],
        [29 + offset, 0.07, EASE.hold],
        [30 + offset, 0.07, EASE.blinkOpen],
        [36 + offset, 1, EASE.smooth],

        [49 + offset, 1, EASE.anticipation],
        [53 + offset, 0.83, EASE.blinkOpen],
        [61 + offset, 1.10, EASE.settle],
        [75 + offset, 1, EASE.smooth],

        [88 + offset, 1, EASE.blinkClose],
        [92 + offset, 0.055, EASE.hold],
        [95 + offset, 0.055, EASE.blinkOpen],
        [103 + offset, 1.10, EASE.settle],
        [111 + offset, 1, EASE.smooth],

        [186 + offset, 1, EASE.anticipation],
        [190 + offset, 0.88, EASE.blinkOpen],
        [197 + offset, 1.06, EASE.settle],
        [207 + offset, 1, EASE.smooth],

        [218 + offset, 1, EASE.impact],
        [222 + offset, 0.74, EASE.settle],
        [230 + offset, 1, EASE.smooth],

        [254 + offset, 1, EASE.blinkClose],
        [258 + offset, 0.07, EASE.hold],
        [259 + offset, 0.07, EASE.blinkOpen],
        [266 + offset, 1, EASE.smooth],

        [BASE, 1]
      ]
    );

    track(
      parent,
      "scaleX",
      [
        [0, 1, EASE.smooth],

        [25 + offset, 1, EASE.blinkClose],
        [29 + offset, 1.12, EASE.hold],
        [30 + offset, 1.12, EASE.blinkOpen],
        [36 + offset, 1, EASE.smooth],

        [88 + offset, 1, EASE.blinkClose],
        [92 + offset, 1.16, EASE.hold],
        [95 + offset, 1.16, EASE.blinkOpen],
        [103 + offset, 0.97, EASE.settle],
        [111 + offset, 1, EASE.smooth],

        [254 + offset, 1, EASE.blinkClose],
        [258 + offset, 1.10, EASE.blinkOpen],
        [266 + offset, 1, EASE.smooth],

        [BASE, 1]
      ]
    );

    for (const prefix of [
      "slime-eye-shine-",
      "slime-eye-dot-",
      "slime-eye-reflected-"
    ]) {
      const opacity =
        prefix === "slime-eye-reflected-"
          ? 0.50
          : prefix === "slime-eye-dot-"
            ? 0.90
            : 1;

      track(
        prefix + side,
        "opacity",
        [
          [0, opacity, EASE.smooth],

          [27 + offset, opacity, EASE.blinkClose],
          [29 + offset, 0, EASE.hold],
          [31 + offset, 0, EASE.blinkOpen],
          [35 + offset, opacity, EASE.smooth],

          [90 + offset, opacity, EASE.blinkClose],
          [92 + offset, 0, EASE.hold],
          [96 + offset, 0, EASE.blinkOpen],
          [102 + offset, opacity, EASE.smooth],

          [256 + offset, opacity, EASE.blinkClose],
          [258 + offset, 0, EASE.hold],
          [260 + offset, 0, EASE.blinkOpen],
          [265 + offset, opacity, EASE.smooth],

          [BASE, opacity]
        ]
      );
    }
  }

  // ==========================================================
  // MOUTH EXPRESSION — PRESERVED FROM R1
  // ==========================================================

  track(
    "slime-mouth",
    "scaleX",
    [
      [0, 1, EASE.smooth],
      [35, 1, EASE.anticipation],
      [53, 0.81, EASE.launch],
      [60, 0.88, EASE.rise],
      [73, 1.03, EASE.smooth],
      [87, 1, EASE.impact],
      [94, 1.18, EASE.settle],
      [102, 0.93, EASE.settle],
      [113, 1, EASE.smooth],
      [177, 1, EASE.anticipation],
      [190, 0.87, EASE.launch],
      [198, 0.92, EASE.rise],
      [209, 1, EASE.smooth],
      [222, 1.11, EASE.settle],
      [235, 1, EASE.smooth],
      [BASE, 1]
    ]
  );

  track(
    "slime-mouth",
    "scaleY",
    [
      [0, 1, EASE.smooth],
      [35, 1, EASE.anticipation],
      [53, 0.63, EASE.launch],
      [60, 1.34, EASE.rise],
      [73, 1.12, EASE.smooth],
      [87, 1, EASE.impact],
      [94, 0.53, EASE.settle],
      [102, 1.17, EASE.settle],
      [115, 1, EASE.smooth],
      [177, 1, EASE.anticipation],
      [190, 0.76, EASE.launch],
      [198, 1.20, EASE.rise],
      [209, 1, EASE.smooth],
      [222, 0.68, EASE.settle],
      [235, 1, EASE.smooth],
      [BASE, 1]
    ]
  );

  sampledTrack(
    "slime-mouth",
    "y",
    (f) => {
      const lag =
        stretch(f - 3) - stretch(f);

      return 14 + lag * 6;
    }
  );

  // ==========================================================
  // CHEEK FOLLOW-THROUGH
  // ==========================================================

  for (const [side, sign] of [
    ["L", -1],
    ["R", 1]
  ] as const) {
    const parent = "slime-cheek-" + side;

    sampledTrack(
      parent,
      "x",
      (f) => (
        sign * (
          43 +
          compression(f - 3) * 7
        )
      )
    );

    sampledTrack(
      parent,
      "y",
      (f) => (
        10 +
        oscillation(
          f,
          92,
          28,
          2.1,
          15
        ) +
        oscillation(
          f,
          220,
          25,
          1.6,
          14
        )
      )
    );

    sampledTrack(
      parent,
      "scaleY",
      (f) => (
        1 - compression(f - 3) * 0.45
      )
    );
  }

  // ==========================================================
  // MOVING SPECULAR REFLECTIONS
  // ==========================================================
  //
  // Use the new inset positions.
  // Reduce the independent displacement of reflections
  // so that the stronger body deformation does not
  // push them beyond the outer contour.

  const glossField = jellyField(
    0.94,
    2
  );

  sampledTrack(
    "slime-gloss",
    "x",
    (f) => {
      const p = glossField(
        glossX,
        glossY,
        f
      );

      return (
        glossX +
        p.x -
        sidewaysWave(f) * 0.18
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "y",
    (f) => {
      const p = glossField(
        glossX,
        glossY,
        f
      );

      return (
        glossY +
        p.y +
        compression(f - 2) * 5
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "rotation",
    (f) => (
      sidewaysWave(f - 2) * 0.48
    )
  );

  sampledTrack(
    "slime-gloss",
    "scaleX",
    (f) => (
      1 + compression(f - 2) * 0.31
    )
  );

  sampledTrack(
    "slime-gloss",
    "scaleY",
    (f) => (
      1 - compression(f - 2) * 0.28
    )
  );

  sampledTrack(
    "slime-gloss",
    "opacity",
    (f) => (
      0.93 +
      clamp(
        altitude(f) / MAIN_HOP,
        0,
        1
      ) * 0.07
    )
  );

  sampledTrack(
    "slime-small-gloss",
    "x",
    (f) => {
      const p = glossField(
        smallGlossX,
        smallGlossY,
        f
      );

      return smallGlossX + p.x;
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "y",
    (f) => {
      const p = glossField(
        smallGlossX,
        smallGlossY,
        f
      );

      return (
        smallGlossY +
        p.y +
        compression(f - 3) * 4
      );
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "rotation",
    (f) => (
      sidewaysWave(f - 3) * 0.58
    )
  );

  sampledTrack(
    "slime-small-gloss",
    "opacity",
    (f) => (
      0.91 +
      0.09 * Math.sin(
        TAU * wrap(f) / BASE
      )
    )
  );

  // ==========================================================
  // INTERNAL BUBBLE INERTIA
  // ==========================================================

  for (const b of bubbles) {
    const field = jellyField(
      0.70,
      7
    );

    sampledTrack(
      b.id,
      "x",
      (f) => {
        const t = TAU * wrap(f) / BASE;

        const p = field(
          b.x,
          b.y,
          f
        );

        return (
          b.x +
          p.x +
          1.2 * (
            Math.sin(t + b.phase) -
            Math.sin(b.phase)
          )
        );
      }
    );

    sampledTrack(
      b.id,
      "y",
      (f) => {
        const t = TAU * wrap(f) / BASE;

        const p = field(
          b.x,
          b.y,
          f
        );

        const lag =
          (
            stretch(f - 7) -
            stretch(f)
          ) * 12;

        return (
          b.y +
          p.y +
          lag +
          1.8 * (
            Math.sin(t + b.phase) -
            Math.sin(b.phase)
          )
        );
      }
    );

    sampledTrack(
      b.id,
      "scaleX",
      (f) => (
        1 + compression(f - 5) * 0.28
      )
    );

    sampledTrack(
      b.id,
      "scaleY",
      (f) => (
        1 - compression(f - 5) * 0.28
      )
    );
  }

  // ==========================================================
  // INITIAL POSE SYNCHRONIZATION
  // ==========================================================

  const groupMap = new Map(
    groups.map((g) => [g.id, g] as const)
  );

  const shapeMap = new Map(
    shapes.map((s) => [s.id, s] as const)
  );

  const transformProperties = new Set<Property>([
    "x",
    "y",
    "rotation",
    "scaleX",
    "scaleY",
    "opacity"
  ]);

  for (const tr of tracks) {
    if (!transformProperties.has(tr.property)) {
      continue;
    }

    if (tr.target.includes("#p")) {
      continue;
    }

    const node =
      groupMap.get(tr.target) ??
      shapeMap.get(tr.target);

    const value = tr.keyframes[0]?.value;

    if (!node || value === undefined) {
      continue;
    }

    switch (tr.property) {
      case "x":
        node.x = value;
        break;

      case "y":
        node.y = value;
        break;

      case "rotation":
        node.rotation = value;
        break;

      case "scaleX":
        node.scaleX = value;
        break;

      case "scaleY":
        node.scaleY = value;
        break;

      case "opacity":
        node.opacity = value;
        break;
    }
  }

  // ==========================================================
  // VALIDATION
  // ==========================================================

  const seenTracks = new Set<string>();

  const vertexProperties = new Set<Property>(
    VERTEX_PROPERTIES
  );

  for (const tr of tracks) {
    const label =
      `${tr.target}.${tr.property}`;

    if (seenTracks.has(label)) {
      throw new Error(
        `Slime: duplicate track ${label}`
      );
    }

    seenTracks.add(label);

    const vertexMatch =
      /^(.*)#p(\d+)_(\d+)$/.exec(tr.target);

    if (tr.target.includes("#p")) {
      if (!vertexMatch) {
        throw new Error(
          `Slime: invalid vertex target ${label}; ` +
          "expected <shapeId>#p<subpathIndex>_<pointIndex>"
        );
      }

      const shapeId = vertexMatch[1];

      const subpathIndex = Number(
        vertexMatch[2]
      );

      const pointIndex = Number(
        vertexMatch[3]
      );

      const shape = shapeMap.get(shapeId);

      if (!shape || shape.type !== "polygon") {
        throw new Error(
          `Slime: missing polygon ${label}`
        );
      }

      const subpaths =
        shape.subpaths ??
        (
          shape.points
            ? [{
                closed: shape.closed,
                points: shape.points
              }]
            : []
        );

      const point =
        subpaths[subpathIndex]?.points[pointIndex];

      if (!point?.cubic) {
        throw new Error(
          `Slime: invalid vertex target ${label}`
        );
      }

      if (!vertexProperties.has(tr.property)) {
        throw new Error(
          `Slime: unsupported vertex property ${label}`
        );
      }

      const cubic = point.cubic;

      const inDistance =
        cubic.inDistance ??
        cubic.distance ??
        0;

      const outDistance =
        cubic.outDistance ??
        cubic.distance ??
        0;

      const isDetached =
        cubic.inRotation !== undefined;

      const isMirrored =
        !isDetached &&
        inDistance === outDistance;

      if (isDetached) {
        throw new Error(
          `Slime: unexpected detached vertex ${label}`
        );
      }

      if (
        isMirrored &&
        (
          tr.property === "inDistance" ||
          tr.property === "outDistance"
        )
      ) {
        throw new Error(
          `Slime: mirrored handle animation ${label}`
        );
      }
    } else if (
      !groupMap.has(tr.target) &&
      !shapeMap.has(tr.target)
    ) {
      throw new Error(
        `Slime: missing animation target ${label}`
      );
    }

    const keys = tr.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `Slime: insufficient keyframes ${label}`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Slime: incomplete loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||
      Math.abs(first.value - last.value) > 0.0001
    ) {
      throw new Error(
        `Slime: mismatched loop endpoints ${label}`
      );
    }

    let previous = -1;

    for (const key of keys) {
      if (
        !Number.isInteger(key.frame) ||
        key.frame <= previous ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Slime: invalid frame order ${label}`
        );
      }

      previous = key.frame;

      if (
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Slime: invalid numeric value ${label}`
        );
      }

      if (
        (
          tr.property === "inDistance" ||
          tr.property === "outDistance"
        ) &&
        key.value < 0
      ) {
        throw new Error(
          `Slime: negative cubic handle ${label}`
        );
      }

      if (
        tr.property === "opacity" &&
        (
          key.value < 0 ||
          key.value > 1
        )
      ) {
        throw new Error(
          `Slime: invalid opacity ${label}`
        );
      }

      if (
        (
          tr.property === "scaleX" ||
          tr.property === "scaleY"
        ) &&
        key.value <= 0
      ) {
        throw new Error(
          `Slime: invalid scale ${label}`
        );
      }

      if (Array.isArray(key.easing)) {
        if (
          key.easing.length !== 4 ||
          !key.easing.every(
            (n) => Number.isFinite(n)
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `Slime: invalid easing ${label}`
          );
        }
      }
    }
  }

  // ==========================================================
  // R2 MOTION REGRESSION CHECKS
  // ==========================================================
  //
  // These checks validate the authored motion model,
  // not the rendered pixels.
  //
  // At speed=1:
  //   t0.3 -> frame18
  //   t1.2 -> frame72
  //   t2.4 -> frame144
  //   t3.6 -> frame216
  //
  // Ensure the designated review poses actually have
  // different body proportions.

  const idleStretch = stretch(18);
  const airborneStretch = stretch(72);
  const compressedStretch = stretch(144);

  if (
    airborneStretch <
    idleStretch * 1.10
  ) {
    throw new Error(
      "Slime: airborne stretch is too weak"
    );
  }

  if (
    compressedStretch >
    idleStretch * 0.82
  ) {
    throw new Error(
      "Slime: grounded squash is too weak"
    );
  }

  if (
    widthScale(144) <
    widthScale(18) * 1.14
  ) {
    throw new Error(
      "Slime: insufficient lateral expansion"
    );
  }

  if (altitude(144) !== 0) {
    throw new Error(
      "Slime: secondary squash must remain grounded"
    );
  }

  for (let f = 0; f <= BASE; f++) {
    if (altitude(f) > MAIN_HOP + 0.001) {
      throw new Error(
        "Slime: excessive jump height"
      );
    }

    if (
      widthScale(f) > 1.20 ||
      widthScale(f) < 0.86
    ) {
      throw new Error(
        "Slime: body width scale outside bounds"
      );
    }
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // Relaxed round jelly
  // -> anticipation squash
  // -> short, visibly elongated hop
  // -> heavy landing
  // -> damped rebound
  // -> secondary grounded compression
  // -> round recovery
  // -> smaller hop
  // -> soft landing and wobble
  // -> relaxed blink
  // -> seamless return.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
