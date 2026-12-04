// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime — Mint Jelly
//
// 修正対象:
//   ODU33104/rive-mcp
//   chars-wip/src/rivWriter.ts
//
// GitHub 接続で rivWriter.ts の実装を再確認済み。
//
// 頂点ターゲットの正式な書式:
//   <shapeId>#p<subpathIndex>_<pointIndex>
//
// points を直接指定する polygon は subpathIndex = 0。
// 全頂点ターゲットを `${shape.id}#p0_${i}` に修正。
// バリデーションの正規表現も同じ書式に修正。
//
// 追加の互換性修正:
//   rivWriter.ts は distance の有無ではなく、
//   inDistance === outDistance によって
//   CubicMirroredVertex を選択する。
//   対称ハンドルの初期値に 0.0001 の差を設け、
//   CubicAsymmetricVertex として出力されるようにする。
//   これにより inDistance / outDistance のアニメーションを
//   維持したまま、次の実行時エラーを防ぐ。
//
// 配色・輪郭の座標・形状構成・タイムライン・
// アニメーションの演出は前回版を維持。
// ハンドル長の 0.0001 の差のみ互換性確保のための変更。
//
// GitHub 上の src/chars/slime.ts は取得時に 404 だったため、
// 前回回答のコードを修正元として使用。
// 修正後の TypeScript ビルドおよび Rive 実描画は未検証。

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

const FLOOR = 91;

// rivWriter.ts selects CubicMirroredVertex when the two
// handle lengths are equal, even if distance is omitted.
//
// A negligible difference in the initial handle lengths
// guarantees CubicAsymmetricVertex for animated vertices.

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

function smoothstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * (3 - 2 * t);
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

function v(x: number, y: number): Vec {
  return { x, y };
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

// Guarantee the actual vertex type selected by rivWriter.ts.
//
// The writer checks:
//
//   if (p.cubic.inRotation !== undefined)
//     CubicDetachedVertex
//   else if (inDistance === outDistance)
//     CubicMirroredVertex
//   else
//     CubicAsymmetricVertex
//
// Omitting distance alone is therefore insufficient.
//
// Apply this only to animated contours, leaving all static
// decorative paths unchanged.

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

// Transform the tangent using the local Jacobian.
//
// Unlike independently translating the anchors, this keeps
// the incoming and outgoing handles collinear during motion.
// It prevents sharp seams between adjacent cubic segments.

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

// All animated paths in this character use ShapeSpec.points.
// rivWriter.ts wraps points in a single subpath, index 0.
//
// The point index is zero-based.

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

// Rive color notation: #AARRGGBB.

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

type ScalarPose = [
  frame: number,
  value: number
];

// Nonuniform timeline.
//
// 0–35     relaxed breathing
// 35–53    anticipation
// 53–58    launch
// 58–90    primary airborne motion
// 90–120   landing and jelly rebound
// 120–177  relaxed recovery
// 177–190  second anticipation
// 190–218  small hop
// 218–248  damped landing
// 248–288  quiet idle

const HEIGHT_KEYS: ScalarPose[] = [
  [0, 0],
  [35, 0],
  [53, 0],
  [58, 19],
  [72, 39],
  [90, 0],
  [177, 0],
  [190, 0],
  [195, 13],
  [204, 22],
  [218, 0],
  [BASE, 0]
];

const STRETCH_KEYS: ScalarPose[] = [
  [0, 1],
  [17, 1.016],
  [35, 1],
  [46, 0.94],
  [53, 0.81],
  [58, 1.15],
  [66, 1.075],
  [75, 1.01],
  [84, 1.025],
  [90, 1.045],
  [94, 0.79],
  [101, 1.085],
  [108, 0.952],
  [115, 1.026],
  [124, 1],
  [149, 1.018],
  [166, 0.994],
  [177, 1],
  [185, 0.91],
  [190, 0.86],
  [195, 1.105],
  [204, 1.015],
  [214, 1.028],
  [218, 1.03],
  [222, 0.84],
  [229, 1.07],
  [236, 0.962],
  [243, 1.019],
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

// Actual airborne position uses ballistic-like arcs.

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
    jump(53, 90, 39) +
    jump(190, 218, 22)
  );
}

function stretch(frame: number): number {
  return sample(STRETCH_KEYS, frame);
}

function widthScale(frame: number): number {
  const sy = stretch(frame);

  return Math.pow(sy, -0.82);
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

  const damping = Math.exp(-t / 13);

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
    oscillation(f, 53, 30, 4.8, 17) +
    oscillation(f, 90, 39, 9.0, 15) +
    oscillation(f, 190, 25, 3.6, 15) +
    oscillation(f, 218, 34, 6.7, 14)
  );
}

function sidewaysWave(frame: number): number {
  const f = wrap(frame);

  return (
    1.25 * Math.sin(TAU * f / BASE) +
    0.65 * Math.sin(2 * TAU * f / BASE) +
    oscillation(f, 53, 34, 4.0, 26, 0.4) +
    oscillation(f, 90, 42, 7.0, 20, 0.7) +
    oscillation(f, 218, 34, -5.5, 18, 0.5)
  );
}

// Deformation coordinates are relative to the floor pivot.
//
// y = 0      contact surface
// y = -166   crown

function jellyField(
  response: number,
  delay: number
): Field {
  return (x, y, frame) => {
    const f = wrap(frame - delay);

    const h = clamp(-y / 166, 0, 1.15);

    const crown = Math.pow(h, 1.65);

    const lower =
      Math.sin(Math.PI * clamp(h, 0, 1));

    const sway = sidewaysWave(f);

    const wave = jellyWave(f);

    const delayedCompression =
      compression(f);

    const lag =
      stretch(f - 4) - stretch(f);

    const lateral =
      sway * crown +
      x * delayedCompression * 0.13 * lower +
      x * wave * 0.0019 * lower;

    const vertical =
      wave * crown +
      lag * 28 * crown +
      (x / 84) * sway * 0.28 * lower;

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
    FLOOR + 4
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

  addGroup(
    "slime-gloss",
    "slime-body",
    -30,
    -122
  );

  addGroup(
    "slime-small-gloss",
    "slime-body",
    35,
    -139
  );

  addGroup(
    "slime-inner-bubbles",
    "slime-body"
  );

  // ==========================================================
  // GROUND SHADOW
  // ==========================================================

  oval(
    "slime-shadow-soft",
    "slime-shadow",
    0,
    0,
    194,
    29,
    gradient(
      0, 0,
      97, 0,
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
    151,
    17,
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
    119,
    8,
    solid(C.shadow),
    {
      opacity: dark ? 0.43 : 0.26
    }
  );

  // ==========================================================
  // PRIMARY SILHOUETTE
  // ==========================================================

  const body = anchors([
    [-12, -166,   0, 27, 24],
    [ 32, -148,  37, 23, 24],
    [ 64, -108,  60, 25, 20],
    [ 84,  -59,  76, 21, 19],
    [ 87,  -25, 104, 15, 12],
    [ 68,   -6, 157, 17, 20],
    [ 29,    0, 180, 17, 17],
    [-30,    0, 180, 20, 20],
    [-72,   -8, 205, 20, 16],
    [-91,  -33, 270, 17, 21],
    [-78,  -81, 292, 22, 22],
    [-52, -126, 312, 24, 23]
  ]);

  elastic(
    "slime-shell",
    body,
    gradient(
      -54, -165,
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

  elastic(
    "slime-upper-volume",
    anchors([
      [-18, -153,   2, 23, 21],
      [ 17, -142,  37, 18, 18],
      [ 44, -112,  72, 18, 20],
      [ 41,  -74, 135, 18, 18],
      [  9,  -61, 179, 20, 21],
      [-39,  -71, 207, 20, 19],
      [-64,  -99, 270, 18, 17],
      [-52, -134, 321, 19, 20]
    ]),
    gradient(
      -31, -145,
       20,  -62,
      [
        [0.00, alpha(C.innerLight, 0.72)],
        [0.43, alpha(C.innerMid, 0.31)],
        [1.00, alpha(C.innerMid, 0)]
      ],
      "radial"
    ),
    0.93,
    1
  );

  elastic(
    "slime-inner-core",
    anchors([
      [ -4, -112,   0, 24, 26],
      [ 39,  -99,  45, 18, 17],
      [ 58,  -61,  89, 20, 17],
      [ 39,  -25, 145, 20, 23],
      [ -1,  -16, 180, 22, 22],
      [-43,  -27, 219, 20, 20],
      [-59,  -64, 275, 20, 19],
      [-42,  -99, 318, 20, 20]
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
    0.90,
    3
  );

  elastic(
    "slime-lower-density",
    anchors([
      [-79, -40,  38,  7, 13],
      [-49, -22,  12, 15, 18],
      [ -4, -19,  -2, 19, 19],
      [ 42, -25, -16, 18, 17],
      [ 77, -46, -53, 15,  6],
      [ 82, -25, 102,  8,  9],
      [ 65,  -9, 162, 14, 17],
      [ 28,  -4, 180, 18, 18],
      [-28,  -4, 180, 18, 18],
      [-68, -11, 205, 16, 12],
      [-82, -25, 265, 10,  6]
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
      [-61, -15,  10,  4, 15],
      [-24, -11,   0, 18, 20],
      [ 23, -11,  -2, 18, 17],
      [ 56, -17, -35, 12,  4],
      [ 45, -10, 164,  6, 12],
      [  4,  -7, 180, 20, 20],
      [-39,  -9, 188, 18, 13]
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

  elastic(
    "slime-left-rim",
    anchors([
      [-55, -111, 129,  6,  8],
      [-72,  -83, 113, 13, 15],
      [-80,  -48,  93, 16, 13],
      [-75,  -29,  53,  8,  4],
      [-84,  -39, 254,  8, 11],
      [-79,  -74, 290, 14, 14],
      [-64, -103, 304, 12,  6]
    ]),
    gradient(
      -60, -112,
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
      [52, -110,  58,  5, 11],
      [69,  -75,  67, 15, 15],
      [77,  -42,  90, 15, 12],
      [69,  -22, 145,  7,  5],
      [82,  -28, 287,  7, 10],
      [79,  -58, 252, 15, 15],
      [65,  -91, 239, 15, 10]
    ]),
    gradient(
      56, -108,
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
  // FACIAL FEATURES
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

  const sampleFrameSet = new Set<number>([
    0,
    BASE,
    ...HEIGHT_KEYS.map((k) => k[0]),
    ...STRETCH_KEYS.map((k) => k[0])
  ]);

  for (let f = 0; f <= BASE; f += 6) {
    sampleFrameSet.add(f);
  }

  for (const [start, end] of [
    [43, 70],
    [84, 120],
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

  sampledTrack(
    "slime-jump",
    "y",
    (f) => FLOOR - altitude(f)
  );

  const driftKeys: ScalarPose[] = [
    [0, 0],
    [35, 0],
    [53, -2],
    [68, 3.5],
    [78, 6.0],
    [90, 4],
    [101, 2],
    [125, 0],
    [177, 0],
    [190, 1],
    [204, -4.5],
    [218, -3],
    [235, -1],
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

  // FIX:
  // The writer registers path vertices with:
  //
  //   `${s.id}#p${subpathIndex}_${pointIndex}`
  //
  // Every animated path in this file uses ShapeSpec.points,
  // so the subpath index is always zero.
  //
  // All five properties of every animated vertex use the
  // same corrected target generated by vertexTarget().
  //
  // Examples:
  //   slime-shell#p0_0
  //   slime-shell#p0_1
  //   slime-outline#p0_11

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

        // Only the initial vertex representation determines
        // the Rive object type. Keep the first and last
        // keyframes consistent with the emitted geometry.
        //
        // Intermediate poses retain their original values,
        // including equal handle lengths when appropriate.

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

  sampledTrack(
    "slime-shadow",
    "x",
    (f) => sample(driftKeys, f) * 0.65
  );

  sampledTrack(
    "slime-shadow",
    "scaleX",
    (f) => {
      const height = altitude(f) / 39;

      return (
        1 -
        height * 0.27 +
        compression(f) * 0.43
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "scaleY",
    (f) => {
      const height = altitude(f) / 39;

      return (
        1 -
        height * 0.26 +
        compression(f) * 0.18
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "opacity",
    (f) => 1 - altitude(f) / 39 * 0.42
  );

  sampledTrack(
    "slime-shadow-contact",
    "opacity",
    (f) => {
      const groundedOpacity =
        dark ? 0.43 : 0.26;

      const contact = Math.exp(
        -altitude(f) / 5.5
      );

      return groundedOpacity * contact;
    }
  );

  // ==========================================================
  // FACIAL FOLLOW-THROUGH
  // ==========================================================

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
      -0.38
    )
  );

  sampledTrack(
    "slime-face",
    "scaleY",
    (f) => Math.pow(
      stretch(f),
      -0.36
    )
  );

  // ==========================================================
  // EYE BLINKS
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
  // MOUTH EXPRESSION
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

  const glossField = jellyField(
    0.94,
    2
  );

  sampledTrack(
    "slime-gloss",
    "x",
    (f) => {
      const p = glossField(-30, -122, f);

      return (
        -30 +
        p.x -
        sidewaysWave(f) * 0.24
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "y",
    (f) => {
      const p = glossField(-30, -122, f);

      return (
        -122 +
        p.y +
        compression(f - 2) * 7
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "rotation",
    (f) => (
      sidewaysWave(f - 2) * 0.62
    )
  );

  sampledTrack(
    "slime-gloss",
    "scaleX",
    (f) => (
      1 + compression(f - 2) * 0.47
    )
  );

  sampledTrack(
    "slime-gloss",
    "scaleY",
    (f) => (
      1 - compression(f - 2) * 0.36
    )
  );

  sampledTrack(
    "slime-gloss",
    "opacity",
    (f) => (
      0.93 +
      altitude(f) / 39 * 0.07
    )
  );

  sampledTrack(
    "slime-small-gloss",
    "x",
    (f) => {
      const p = glossField(35, -139, f);

      return 35 + p.x;
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "y",
    (f) => {
      const p = glossField(35, -139, f);

      return (
        -139 +
        p.y +
        compression(f - 3) * 5
      );
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "rotation",
    (f) => (
      sidewaysWave(f - 3) * 0.78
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

    // Path vertices are initialized by poseToPoint().
    // Do not mistake vertex x/y/rotation for shape transforms.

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

    // FIX:
    // Match the writer's complete vertex target syntax.
    //
    // Group 1: shape ID
    // Group 2: subpath index
    // Group 3: point index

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

      // Resolve the subpath exactly as rivWriter.ts does.
      //
      // ShapeSpec.points is represented as a single
      // implicit subpath at index zero.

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

      // Match the actual vertex-type dispatch in rivWriter.ts.
      //
      // The old check only tested cubic.distance and could
      // miss mirrored vertices specified with equal explicit
      // inDistance and outDistance values.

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
  // FINAL ANIMATION
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
