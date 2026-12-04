// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime r3 — Elastic Mint Jelly
//
// 改修元:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   第2周コミット: e9c879a（依頼時指定）
//   GitHub 接続で取得した blob:
//   7a49a22a4d1fa66caed704fc547b3d7af1069eb9
//
// ============================================================
// 第2周の自己採点・第1周からの差分
// ============================================================
//
// (1) シルエット・キャラクター性: 3/5 (+1)
//     第1周: 2/5
//     三角形に近い外形から、幅のある丸い胴体に改善。
//     スライムとしての認識性は上がった。
//     ただし頂部の平坦な区間と肩の曲率変化が目立つ。
//     丸いというより、角を丸めた多角形に見える。
//     第3周では外形の生成方式そのものを変更する。
//
// (2) 造形・配色・質感: 4/5 (±0)
//     第1周: 4/5
//     ミント色の透明感と光沢は維持されている。
//     左上の反射光のはみ出しも改善した。
//     ただし内部の明暗境界には人工的な硬さが残る。
//     今回は配色を維持し、輪郭との整合性を優先する。
//
// (3) 画面占有率: 4/5 (-1)
//     第1周: 5/5
//     384×384pxの添付画像から、影を除外した
//     本体のバウンディングボックス高さを目視概算。
//
//       t0.3: 約241px / 384px = 62.8%
//       t1.2: 約272px / 384px = 70.8%
//       t2.4: 約184px / 384px = 47.9%
//       t3.6: 約250px / 384px = 65.1%
//
//     4姿勢の平均高さ比: 約61.7%。
//     面積比ではない。
//     通常姿勢は55%以上を満たすが、
//     強い圧縮姿勢では55%を下回る。
//     圧縮という演出上の理由はあるものの減点する。
//
// (4) 表情・ディテール: 4/5 (±0)
//     第1周: 4/5
//     目、口、頬、気泡の視認性は維持されている。
//     圧縮時にも表情が大きく崩れていない。
//     まばたきの時間的品質は静止画では判定不能。
//     今回も顔の造形・配色・瞬き設定は維持する。
//
// (5) アニメーション・生命感: 3/5 (+1)
//     第1周: 2/5
//
//     t0.3 → t1.2 の画像差:
//       本体上端: 約81px → 約27px
//       本体下端: 約322px → 約299px
//       本体高さ: 約241px → 約272px
//       本体幅:   約290px → 約264px
//
//     高さは約13%増加し、幅は約9%減少。
//     第1周のほぼ平行移動だった跳躍から改善。
//     縦に伸びながら跳ねることは読み取れる。
//
//     一方、t0.3 はまだ通常姿勢で、
//     跳躍前の沈み込みが比較画像に現れていない。
//     ソースには予備動作があるが、その開始時刻が遅い。
//
//     また t2.4 は強い圧縮を示しているが、
//     それが着地に由来する減衰振動なのか、
//     独立した潰れなのかは画像だけでは判別できない。
//
//     第3周では予備動作を早め、着地後の反動を
//     一連の減衰運動として設計し直す。
//
// (6) 接地感・仕上げ: 4/5 (+2)
//     第1周: 2/5
//     t1.2 の本体と影の間隔が大幅に縮小した。
//     浮遊ではなく短い跳躍として読み取れる。
//     圧縮時の接地面も安定している。
//     第2周の影の造形・色・高度応答を維持する。
//
// 合計: 22/30
// 第1周: 19/30
// 差分: +3点
//
// ============================================================
// 第3周の修正方針
// ============================================================
//
// A. 輪郭の丸み
//
//    第2周の問題は、単純な頂点数不足ではない。
//    接線が連続していても、頂点間の曲率が急変すると
//    平坦な頂部や角張った肩が見える。
//
//    手動の多点アンカーによる外形を廃止し、
//    周期的な解析曲線を基礎にしたベジェ輪郭へ変更。
//
//    ・自然な円弧状の頭頂。
//    ・丸い肩から側面まで連続する曲率。
//    ・底面だけを滑らかに平坦化。
//    ・左右にごく小さな非対称性。
//    ・解析曲線の微分を利用したベジェハンドル。
//    ・外周と塗りは完全に同じ形状とアニメーション。
//
// B. 予備動作
//
//    frame 6 から予備動作を開始。
//    frame 18 (t0.3) では明確な沈み込み。
//    frame 43〜50 では最も深い圧縮。
//    frame 53 から跳躍。
//    frame 72 (t1.2) では縦に伸びた空中姿勢。
//
//    第2周より長い予備動作によって、
//    溜め → 解放という力の流れを明確にする。
//
// C. 着地後の余韻
//
//    第2周の独立した二次圧縮を廃止。
//    主着地から連続する減衰反動へ変更する。
//
//    frame 94:  強い着地圧縮
//    frame 105: 第1反動
//    frame 117: 第2圧縮
//    frame 132: 第2反動
//    frame 144: 第3圧縮
//    frame 156: 第3反動
//    frame 172: 収束
//
//    各極値の振幅を減少させる。
//    顔・反射・内部気泡の遅延応答を残す。
//
//    t2.4だけで余韻を証明することはできない。
//    連続描画または追加の中間フレームが必要。
//
// 維持:
//    ・第2周の全配色。
//    ・顔の造形、目、口、頬、舌。
//    ・瞬きのキーフレームと緩急。
//    ・口の表情アニメーション。
//    ・影の形状、色、位置、高度応答の計算式。
//    ・主跳躍高度16、副跳躍高度9。
//    ・60fps、240〜300フレームのループ。
//    ・頂点ターゲット #p0_<pointIndex>。
//    ・CubicAsymmetricVertex 互換性対策。
//
// 検証状況:
//    GitHub 接続で第2周のソースを取得済み。
//    採点の画像寸法は目視概算であり、ピクセル抽出値ではない。
//    第3周のTypeScriptビルド、.riv生成、実描画は未実施。
//    下記の回帰検証は設計値を検証するものであり、
//    Riveランタイムの描画品質を保証するものではない。
//    指定時刻と基準フレームの対応はspeed=1を前提とする。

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

const BODY_HEIGHT = 162;
const BODY_HALF_WIDTH = 94;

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
    throw new Error(
      "Slime: cubic vertex required"
    );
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

// Preserve the writer compatibility fix.
//
// rivWriter selects CubicMirroredVertex if the initial
// incoming and outgoing handle lengths are identical.
// Animated paths must remain CubicAsymmetricVertex.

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

// ============================================================
// ANALYTIC JELLY CONTOUR
// ============================================================
//
// The upper silhouette follows a continuously rounded
// ellipse-derived curve instead of a polygonal dome.
//
// The lower hemisphere gradually flattens toward its
// contact surface.
//
// No abrupt change of tangent is introduced at the
// shoulder or at the transition into the flattened base.
//
// theta = 0       crown
// theta = PI/2    right side
// theta = PI      bottom center
// theta = 3PI/2   left side
//
// The slight asymmetry is periodic and vanishes near
// the contact surface.

function bodyPosition(theta: number): Vec {
  const s = Math.sin(theta);
  const c = Math.cos(theta);

  // t=0 at crown, t=1 at bottom.
  const t = (1 - c) * 0.5;

  // Preserve the round upper hemisphere.
  // Add a smooth lateral bulge below the midpoint.
  const fullness =
    0.97 +
    0.085 * Math.sin(Math.PI * t) +
    0.025 * t;

  const asymmetry =
    1 +
    0.012 *
      Math.sin(theta + 0.5) *
      Math.sin(Math.PI * t);

  const crownOffset =
    -2.8 * Math.pow(1 - t, 2);

  const x =
    BODY_HALF_WIDTH *
      s *
      fullness *
      asymmetry +
    crownOffset;

  // Start with an ellipse, then softly flatten
  // the lower portion without a hard clamp.
  //
  // This polynomial remapping has matching first
  // and second derivatives at the midpoint.

  let vertical = t;

  if (t > 0.5) {
    const u = (t - 0.5) * 2;

    const correction =
      0.5 *
      u * u * u *
      (1 - u);

    vertical = t + correction;
  }

  const y =
    -BODY_HEIGHT * (1 - vertical);

  return { x, y };
}

// Periodic cubic Hermite approximation.
//
// The tangent of every anchor is obtained from
// the derivative of the same continuous curve.
//
// With sufficiently short angular intervals,
// the approximation avoids visibly flat segments.

function periodicCurve(
  fn: (theta: number) => Vec,
  segments: number,
  startAngle = 0
): Point[] {
  const points: Point[] = [];

  const step = TAU / segments;
  const epsilon = 0.0001;

  let previousRotation = 0;

  for (let i = 0; i < segments; i++) {
    const theta =
      startAngle + i * step;

    const p = fn(theta);

    const before = fn(
      theta - epsilon
    );

    const after = fn(
      theta + epsilon
    );

    const dx =
      (after.x - before.x) /
      (2 * epsilon);

    const dy =
      (after.y - before.y) /
      (2 * epsilon);

    const magnitude =
      Math.hypot(dx, dy);

    if (magnitude < 0.000001) {
      throw new Error(
        "Slime: degenerate contour tangent"
      );
    }

    let rotation =
      Math.atan2(dy, dx) / DEG;

    if (i > 0) {
      rotation = unwrapAngle(
        rotation,
        previousRotation
      );
    }

    previousRotation = rotation;

    const distance =
      magnitude * step / 3;

    points.push(
      tangent(
        p.x,
        p.y,
        rotation,
        distance,
        distance
      )
    );
  }

  return points;
}

function bodyContour(): Point[] {
  // Twenty segments provide fine curvature sampling
  // while keeping the number of animated vertices
  // within a practical range.

  return periodicCurve(
    bodyPosition,
    20
  );
}

// An ellipse-derived internal volume with smooth
// curvature and a compatible clockwise winding.

function roundedVolume(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 12
): Point[] {
  return periodicCurve(
    (theta) => ({
      x: cx + Math.sin(theta) * rx,
      y: cy - Math.cos(theta) * ry
    }),
    segments
  );
}

// ============================================================
// ELASTIC VERTEX DEFORMATION
// ============================================================
//
// Apply the deformation field to the anchor and its
// tangent using the same local Jacobian.
//
// Incoming and outgoing handles stay collinear.
// The curve therefore retains tangent continuity.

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
    1 +
    (right.x - left.x) /
    (2 * epsilon);

  const jyx =
    (right.y - left.y) /
    (2 * epsilon);

  const jxy =
    (bottom.x - top.x) /
    (2 * epsilon);

  const jyy =
    1 +
    (bottom.y - top.y) /
    (2 * epsilon);

  const radians =
    p.rotation * DEG;

  const tx = Math.cos(radians);
  const ty = Math.sin(radians);

  const dx =
    jxx * tx + jxy * ty;

  const dy =
    jyx * tx + jyy * ty;

  const length = Math.max(
    0.001,
    Math.hypot(dx, dy)
  );

  const rotation = unwrapAngle(
    Math.atan2(dy, dx) / DEG,
    p.rotation
  );

  const displacement =
    field(p.x, p.y, frame);

  return {
    x: p.x + displacement.x,
    y: p.y + displacement.y,
    rotation,

    inDistance:
      p.inDistance * length,

    outDistance:
      p.outDistance * length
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

      stops: stops.map(
        ([position, color]) => ({
          position,
          color
        })
      )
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
// The main jump timing and height are retained.
//
// Anticipation starts earlier than r2 so that frame18
// already contains a readable grounded compression.
//
// Landing is followed by one continuous sequence
// of decreasing elastic extrema.
//
// There is no unrelated deep squash at frame144.

const HEIGHT_KEYS: ScalarPose[] = [
  [0, 0],
  [18, 0],
  [43, 0],
  [53, 0],

  [62, 12],
  [72, MAIN_HOP],
  [82, 11],
  [90, 0],

  [144, 0],
  [177, 0],

  [190, 0],
  [198, 7],
  [204, SMALL_HOP],
  [212, 6],
  [218, 0],

  [BASE, 0]
];

const STRETCH_KEYS: ScalarPose[] = [
  // Initial round pose.
  [0, 1],
  [5, 1.012],

  // Early anticipation.
  // t0.3 must already read as a loaded spring.
  [10, 0.96],
  [18, 0.88],
  [28, 0.85],
  [36, 0.82],
  [43, 0.79],

  // Hold the stored compression briefly.
  [48, 0.77],
  [50, 0.77],
  [53, 0.80],

  // Rapid release into a short jump.
  [57, 1.105],
  [61, 1.18],
  [66, 1.17],
  [72, 1.145],
  [79, 1.115],
  [85, 1.13],
  [90, 1.075],

  // Contact and first compression.
  [94, 0.76],

  // First rebound.
  [99, 0.91],
  [105, 1.135],

  // Second compression.
  [111, 1.00],
  [117, 0.895],

  // Second rebound.
  [124, 1.00],
  [132, 1.075],

  // Third compression, visibly weaker.
  [138, 1.00],
  [144, 0.94],

  // Final small rebound.
  [150, 0.995],
  [156, 1.038],

  // Decay into the relaxed pose.
  [163, 0.985],
  [170, 1.008],
  [177, 1.00],

  // Secondary anticipation.
  [182, 0.94],
  [187, 0.86],
  [190, 0.81],

  // Secondary short hop.
  [195, 1.145],
  [204, 1.105],
  [214, 1.07],
  [218, 1.035],

  // Secondary damped landing.
  [222, 0.79],
  [229, 1.105],
  [236, 0.925],
  [244, 1.04],
  [252, 0.985],
  [260, 1.012],
  [270, 0.997],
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

    const t =
      (f - a[0]) /
      (b[0] - a[0]);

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

    const t =
      (f - start) /
      (end - start);

    return (
      4 * height * t * (1 - t)
    );
  };

  return (
    jump(53, 90, MAIN_HOP) +
    jump(190, 218, SMALL_HOP)
  );
}

function stretch(frame: number): number {
  return sample(
    STRETCH_KEYS,
    frame
  );
}

// Approximate area conservation.
//
// The character widens as it compresses but is
// bounded to preserve a margin inside the canvas.

function widthScale(frame: number): number {
  return clamp(
    Math.pow(
      stretch(frame),
      -0.72
    ),
    0.86,
    1.20
  );
}

function compression(frame: number): number {
  return 1 - stretch(frame);
}

// A damped oscillation with a smooth attack
// and smooth finite-duration release.

function oscillation(
  frame: number,
  start: number,
  duration: number,
  amplitude: number,
  period: number,
  phase = 0,
  decay = 14
): number {
  const t =
    wrap(frame) - start;

  if (t <= 0 || t >= duration) {
    return 0;
  }

  const attack =
    smootherstep(t / 3);

  const release =
    smootherstep(
      (duration - t) / 9
    );

  const damping =
    Math.exp(-t / decay);

  return (
    amplitude *
    attack *
    release *
    damping *
    Math.sin(
      TAU * t / period + phase
    )
  );
}

// ============================================================
// MATERIAL RESPONSE
// ============================================================
//
// Group scale supplies the major squash and stretch.
//
// The local deformation field supplies independent
// secondary movement, especially in the upper body.
//
// The longer main impact response is continuous
// through frame144 instead of starting a new event.

function jellyWave(frame: number): number {
  const f = wrap(frame);

  return (
    oscillation(
      f, 53, 32, 5.2, 18
    ) +

    oscillation(
      f, 90, 86, 10.5, 24, 0.15, 29
    ) +

    oscillation(
      f, 190, 25, 3.9, 16
    ) +

    oscillation(
      f, 218, 48, 7.6, 17, 0, 19
    )
  );
}

function sidewaysWave(frame: number): number {
  const f = wrap(frame);

  return (
    1.25 *
      Math.sin(TAU * f / BASE) +

    0.65 *
      Math.sin(2 * TAU * f / BASE) +

    // Slight lean while storing compression.
    -1.8 *
      Math.sin(
        Math.PI *
        clamp((f - 6) / 47, 0, 1)
      ) +

    oscillation(
      f, 53, 34, 4.2, 26, 0.4
    ) +

    // One long damped response after landing.
    oscillation(
      f, 90, 86, 7.4, 27, 0.7, 28
    ) +

    oscillation(
      f, 218, 46, -6.0, 19, 0.5, 19
    )
  );
}

function jellyField(
  response: number,
  delay: number
): Field {
  return (x, y, frame) => {
    const f =
      wrap(frame - delay);

    const h = clamp(
      -y / BODY_HEIGHT,
      0,
      1.15
    );

    // The lower body stays pinned to the floor.
    const crown =
      Math.pow(h, 1.6);

    const middle =
      Math.sin(
        Math.PI *
        clamp(h, 0, 1)
      );

    const sway =
      sidewaysWave(f);

    const wave =
      jellyWave(f);

    const squeeze =
      compression(f);

    const lag =
      stretch(f - 4) -
      stretch(f);

    // Smooth lateral expansion through the
    // shoulder and middle of the gel.

    const lateral =
      sway * crown +

      x * squeeze *
        0.075 * middle +

      x * wave *
        0.0015 * middle;

    // The crown reacts later than the contact
    // surface and continues to wobble after impact.

    const vertical =
      wave * crown +

      lag * 19 * crown +

      (x / 95) *
        sway *
        0.22 *
        middle;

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

  const groups =
    scene.groups ??= [];

  const shapes =
    scene.shapes ??= [];

  const animations =
    scene.animations ??= [];

  const tracks: TrackSpec[] = [];
  const elasticPaths: ElasticPath[] = [];

  const dark =
    theme === "dark";

  // Complete r2 palette preserved.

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

    shadow:
      dark ? "#030C16" : "#285D65"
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
    const original =
      copyPoints(points);

    const field =
      jellyField(response, delay);

    const initial =
      original.map((p) =>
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

  // The highlight positions are adjusted to the
  // continuous round contour. Their local shapes
  // and paint remain those of r2.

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
  // GROUND SHADOW — PRESERVED FROM R2
  // ==========================================================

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
      opacity:
        dark ? 0.86 : 0.72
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
      opacity:
        dark ? 0.17 : 0.11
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
      opacity:
        dark ? 0.43 : 0.26
    }
  );

  // ==========================================================
  // PRIMARY SILHOUETTE
  // ==========================================================
  //
  // Native height: 162.
  //
  // The crown has no plateau.
  // The shoulders have no manually inserted corners.
  // The base is flattened by continuous remapping
  // of the lower hemisphere.

  const body =
    bodyContour();

  elastic(
    "slime-shell",
    body,

    gradient(
      -54, -162,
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
  // Smooth analytic contours also replace the more
  // polygon-like internal volume boundaries.
  //
  // Paint colors and gradient stops are preserved.

  elastic(
    "slime-upper-volume",

    roundedVolume(
      -13,
      -106,
      65,
      44,
      14
    ),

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

    roundedVolume(
      -1,
      -65,
      68,
      49,
      14
    ),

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

  // ==========================================================
  // LOWER OPTICAL DENSITY
  // ==========================================================
  //
  // Inset the lower optical layer so it follows
  // the rounded lower body without protruding.

  elastic(
    "slime-lower-density",

    anchors([
      [-77, -47,  45,  5, 12],
      [-51, -27,  22, 14, 18],
      [-24, -19,   9, 14, 14],
      [  2, -17,   0, 14, 14],
      [ 29, -20, -11, 14, 14],
      [ 54, -29, -26, 14, 13],
      [ 76, -48, -54, 12,  4],

      [ 76, -31, 116,  6,  8],
      [ 52, -13, 155, 14, 16],
      [ 23,  -6, 174, 15, 16],
      [ -3,  -5, 180, 15, 15],
      [-29,  -7, 188, 15, 15],
      [-55, -15, 207, 15, 13],
      [-77, -33, 250,  8,  5]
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
      [-54, -17,  16,  3, 13],
      [-26, -11,   6, 16, 17],
      [  0, -10,   0, 15, 15],
      [ 26, -12,  -7, 16, 16],
      [ 54, -18, -30, 12,  3],

      [ 39, -10, 165,  7, 11],
      [  0,  -6, 180, 20, 20],
      [-37, -10, 194, 18, 11]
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
  // Side highlights follow the continuously rounded
  // shoulders rather than tracing long straight sides.

  elastic(
    "slime-left-rim",

    anchors([
      [-46, -137, 145,  3,  9],
      [-67, -119, 130, 11, 12],
      [-81,  -93, 110, 13, 14],
      [-86,  -66,  90, 14, 13],
      [-80,  -42,  65, 12,  9],
      [-67,  -26,  39,  6,  3],

      [-80,  -36, 240,  7,  9],
      [-91,  -65, 265, 14, 14],
      [-87,  -95, 288, 14, 14],
      [-72, -122, 315, 14, 12],
      [-53, -137, 340,  8,  3]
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
      [48, -137,  34,  3,  9],
      [69, -117,  50, 11, 12],
      [82,  -91,  72, 13, 14],
      [86,  -64,  93, 14, 13],
      [77,  -39, 120, 12,  9],
      [63,  -25, 145,  6,  3],

      [79,  -34, 305,  7,  9],
      [92,  -63, 275, 14, 14],
      [87,  -94, 251, 14, 14],
      [73, -120, 232, 14, 12],
      [55, -136, 211,  8,  3]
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
  // SUBSURFACE BUBBLES — PRESERVED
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
  // SPECULAR HIGHLIGHTS — PRESERVED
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
  // Identical source geometry and deformation field
  // for shell and outline.

  const outlineInitial =
    body.map((p) =>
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
  // FACIAL FEATURES — PRESERVED FROM R2
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const parent =
      "slime-eye-" + side;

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
    const parent =
      "slime-cheek-" + side;

    const sign =
      side === "L" ? -1 : 1;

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
      const x =
        -3 + i * 6;

      line(
        "slime-cheek-mark-" +
          side +
          "-" +
          i,

        parent,

        [
          tangent(
            x - 1,
            1.1,
            -60,
            0,
            1
          ),

          tangent(
            x + 1,
            -1.6,
            -60,
            1,
            0
          )
        ],

        mix(
          C.cheek,
          C.mouth,
          0.18
        ),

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

  function toFrame(
    baseFrame: number
  ): number {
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
    const frames =
      new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const frame =
        toFrame(f);

      frames.set(frame, {
        frame,
        value: round(value),

        ...(easing !== undefined
          ? { easing }
          : {})
      });
    }

    const keyframes =
      [...frames.values()]
        .sort(
          (a, b) => a.frame - b.frame
        );

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  // Include all critical poses.
  //
  // Dense sampling through anticipation, takeoff,
  // contact and recovery prevents the secondary
  // motion from turning into a series of rigid poses.

  const sampleFrameSet =
    new Set<number>([
      0,

      10,
      18,
      28,
      36,
      43,
      48,
      50,
      53,

      57,
      61,
      66,
      72,
      79,
      85,

      90,
      94,
      99,
      105,
      111,
      117,
      124,
      132,
      138,
      144,
      150,
      156,
      163,
      170,
      177,

      190,
      204,
      216,
      218,
      222,
      229,
      236,
      244,
      252,

      BASE,

      ...HEIGHT_KEYS.map(
        (k) => k[0]
      ),

      ...STRETCH_KEYS.map(
        (k) => k[0]
      )
    ]);

  for (
    let f = 0;
    f <= BASE;
    f += 6
  ) {
    sampleFrameSet.add(f);
  }

  for (const [start, end] of [
    [6, 50],
    [50, 90],
    [90, 174],
    [181, 207],
    [212, 252]
  ] as const) {
    for (
      let f = start;
      f <= end;
      f += 2
    ) {
      sampleFrameSet.add(f);
    }
  }

  const sampleFrames =
    [...sampleFrameSet]
      .sort((a, b) => a - b);

  function sampledTrack(
    target: string,
    property: Property,
    fn: (frame: number) => number,
    frames = sampleFrames
  ): void {
    const first =
      fn(0);

    track(
      target,
      property,

      frames.map(
        (f): MotionKey => [
          f,
          f === BASE
            ? first
            : fn(f),
          EASE.linear
        ]
      )
    );
  }

  // ==========================================================
  // PRIMARY JUMP
  // ==========================================================

  sampledTrack(
    "slime-jump",
    "y",

    (f) =>
      FLOOR - altitude(f)
  );

  const driftKeys: ScalarPose[] = [
    [0, 0],
    [18, 0],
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

    (f) =>
      sample(driftKeys, f)
  );

  // All major compression takes place around
  // the ground-contact pivot.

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
    const field =
      jellyField(
        shape.response,
        shape.delay
      );

    for (
      let i = 0;
      i < shape.points.length;
      i++
    ) {
      const point =
        shape.points[i];

      const poses =
        sampleFrames.map((f) => {
          const pose =
            deformVertex(
              point,
              f === BASE ? 0 : f,
              field
            );

          if (f === 0 || f === BASE) {
            return asymmetricHandles(
              pose
            );
          }

          return pose;
        });

      const target =
        vertexTarget(
          shape.id,
          i
        );

      for (
        const property
        of VERTEX_PROPERTIES
      ) {
        const first =
          poses[0][property];

        const variation =
          Math.max(
            ...poses.map((p) =>
              Math.abs(
                p[property] - first
              )
            )
          );

        if (variation < 0.0001) {
          continue;
        }

        track(
          target,
          property,

          sampleFrames.map(
            (f, j): MotionKey => [
              f,
              poses[j][property],
              EASE.linear
            ]
          )
        );
      }
    }
  }

  // ==========================================================
  // ALTITUDE-DEPENDENT SHADOW — PRESERVED FROM R2
  // ==========================================================
  //
  // The response equations are unchanged.
  // Their inputs reflect the revised body compression.

  sampledTrack(
    "slime-shadow",
    "x",

    (f) =>
      sample(driftKeys, f)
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
        Math.exp(
          -altitude(f) / 5.5
        );

      return (
        groundedOpacity * contact
      );
    }
  );

  // ==========================================================
  // FACIAL FOLLOW-THROUGH
  // ==========================================================
  //
  // Keep the same facial expression and compensate
  // for the changing body proportions.
  //
  // Only the material-response timing is extended
  // so the face follows the landing's decaying motion.

  const facialField =
    jellyField(0.82, 4);

  sampledTrack(
    "slime-face",
    "x",

    (f) => {
      const p =
        facialField(
          0,
          -74,
          f
        );

      return (
        p.x +

        oscillation(
          f, 90, 76, 2.3, 24, 0, 25
        ) +

        oscillation(
          f, 218, 28, -1.8, 17
        )
      );
    }
  );

  sampledTrack(
    "slime-face",
    "y",

    (f) => {
      const p =
        facialField(
          0,
          -74,
          f
        );

      const inertia =
        (
          stretch(f - 5) -
          stretch(f)
        ) * 19;

      const impact =
        oscillation(
          f, 90, 76, 3.7, 24, 0, 25
        ) +

        oscillation(
          f, 218, 28, 2.5, 15
        );

      return (
        -74 +
        p.y +
        inertia +
        impact
      );
    }
  );

  sampledTrack(
    "slime-face",
    "rotation",

    (f) =>
      sidewaysWave(f - 4) * 0.34
  );

  sampledTrack(
    "slime-face",
    "scaleX",

    (f) =>
      Math.pow(
        widthScale(f),
        -0.55
      )
  );

  sampledTrack(
    "slime-face",
    "scaleY",

    (f) =>
      Math.pow(
        stretch(f),
        -0.55
      )
  );

  // ==========================================================
  // EYE BLINKS — PRESERVED FROM R2
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const offset =
      side === "R" ? 1 : 0;

    const parent =
      "slime-eye-" + side;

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
  // MOUTH EXPRESSION — PRESERVED FROM R2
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
        stretch(f - 3) -
        stretch(f);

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
    const parent =
      "slime-cheek-" + side;

    sampledTrack(
      parent,
      "x",

      (f) =>
        sign * (
          43 +
          compression(f - 3) * 7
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
          72,
          2.1,
          24,
          0,
          24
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

      (f) =>
        1 -
        compression(f - 3) * 0.45
    );
  }

  // ==========================================================
  // MOVING SPECULAR REFLECTIONS
  // ==========================================================

  const glossField =
    jellyField(0.94, 2);

  sampledTrack(
    "slime-gloss",
    "x",

    (f) => {
      const p =
        glossField(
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
      const p =
        glossField(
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

    (f) =>
      sidewaysWave(f - 2) * 0.48
  );

  sampledTrack(
    "slime-gloss",
    "scaleX",

    (f) =>
      1 +
      compression(f - 2) * 0.31
  );

  sampledTrack(
    "slime-gloss",
    "scaleY",

    (f) =>
      1 -
      compression(f - 2) * 0.28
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
      const p =
        glossField(
          smallGlossX,
          smallGlossY,
          f
        );

      return (
        smallGlossX + p.x
      );
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "y",

    (f) => {
      const p =
        glossField(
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

    (f) =>
      sidewaysWave(f - 3) * 0.58
  );

  sampledTrack(
    "slime-small-gloss",
    "opacity",

    (f) => (
      0.91 +

      0.09 *
      Math.sin(
        TAU * wrap(f) / BASE
      )
    )
  );

  // ==========================================================
  // INTERNAL BUBBLE INERTIA
  // ==========================================================

  for (const b of bubbles) {
    const field =
      jellyField(0.70, 7);

    sampledTrack(
      b.id,
      "x",

      (f) => {
        const t =
          TAU * wrap(f) / BASE;

        const p =
          field(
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
        const t =
          TAU * wrap(f) / BASE;

        const p =
          field(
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

      (f) =>
        1 +
        compression(f - 5) * 0.28
    );

    sampledTrack(
      b.id,
      "scaleY",

      (f) =>
        1 -
        compression(f - 5) * 0.28
    );
  }

  // ==========================================================
  // INITIAL POSE SYNCHRONIZATION
  // ==========================================================

  const groupMap =
    new Map(
      groups.map(
        (g) => [g.id, g] as const
      )
    );

  const shapeMap =
    new Map(
      shapes.map(
        (s) => [s.id, s] as const
      )
    );

  const transformProperties =
    new Set<Property>([
      "x",
      "y",
      "rotation",
      "scaleX",
      "scaleY",
      "opacity"
    ]);

  for (const tr of tracks) {
    if (
      !transformProperties.has(
        tr.property
      )
    ) {
      continue;
    }

    if (tr.target.includes("#p")) {
      continue;
    }

    const node =
      groupMap.get(tr.target) ??
      shapeMap.get(tr.target);

    const value =
      tr.keyframes[0]?.value;

    if (
      !node ||
      value === undefined
    ) {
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
  // TRACK VALIDATION
  // ==========================================================

  const seenTracks =
    new Set<string>();

  const vertexProperties =
    new Set<Property>(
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
      /^(.*)#p(\d+)_(\d+)$/
        .exec(tr.target);

    if (tr.target.includes("#p")) {
      if (!vertexMatch) {
        throw new Error(
          `Slime: invalid vertex target ${label}; ` +
          "expected <shapeId>#p<subpathIndex>_<pointIndex>"
        );
      }

      const shapeId =
        vertexMatch[1];

      const subpathIndex =
        Number(vertexMatch[2]);

      const pointIndex =
        Number(vertexMatch[3]);

      const shape =
        shapeMap.get(shapeId);

      if (
        !shape ||
        shape.type !== "polygon"
      ) {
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
        subpaths[subpathIndex]
          ?.points[pointIndex];

      if (!point?.cubic) {
        throw new Error(
          `Slime: invalid vertex target ${label}`
        );
      }

      if (
        !vertexProperties.has(
          tr.property
        )
      ) {
        throw new Error(
          `Slime: unsupported vertex property ${label}`
        );
      }

      const cubic =
        point.cubic;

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

    const keys =
      tr.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `Slime: insufficient keyframes ${label}`
      );
    }

    const first =
      keys[0];

    const last =
      keys[keys.length - 1];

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

      Math.abs(
        first.value - last.value
      ) > 0.0001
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

      previous =
        key.frame;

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
  // R3 CONTOUR REGRESSION CHECKS
  // ==========================================================
  //
  // These checks operate on the authored geometry.
  // They do not substitute for runtime rendering.

  function cubicPosition(
    a: Point,
    b: Point,
    t: number
  ): Vec {
    const ac = pointPose(a);
    const bc = pointPose(b);

    const ar =
      ac.rotation * DEG;

    const br =
      bc.rotation * DEG;

    const x1 =
      a.x +
      Math.cos(ar) * ac.outDistance;

    const y1 =
      a.y +
      Math.sin(ar) * ac.outDistance;

    const x2 =
      b.x -
      Math.cos(br) * bc.inDistance;

    const y2 =
      b.y -
      Math.sin(br) * bc.inDistance;

    const u =
      1 - t;

    return {
      x:
        u * u * u * a.x +
        3 * u * u * t * x1 +
        3 * u * t * t * x2 +
        t * t * t * b.x,

      y:
        u * u * u * a.y +
        3 * u * u * t * y1 +
        3 * u * t * t * y2 +
        t * t * t * b.y
    };
  }

  function contourBounds(
    points: Point[]
  ): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } {
    let minX = Infinity;
    let maxX = -Infinity;

    let minY = Infinity;
    let maxY = -Infinity;

    for (
      let i = 0;
      i < points.length;
      i++
    ) {
      const a =
        points[i];

      const b =
        points[
          (i + 1) % points.length
        ];

      for (
        let j = 0;
        j <= 16;
        j++
      ) {
        const p =
          cubicPosition(
            a,
            b,
            j / 16
          );

        minX =
          Math.min(minX, p.x);

        maxX =
          Math.max(maxX, p.x);

        minY =
          Math.min(minY, p.y);

        maxY =
          Math.max(maxY, p.y);
      }
    }

    return {
      minX,
      maxX,
      minY,
      maxY
    };
  }

  // Verify that the crown has no artificial plateau.

  const crown =
    bodyPosition(0);

  const crownLeft =
    bodyPosition(-Math.PI / 10);

  const crownRight =
    bodyPosition(Math.PI / 10);

  if (
    crownLeft.y <= crown.y + 2 ||
    crownRight.y <= crown.y + 2
  ) {
    throw new Error(
      "Slime: crown curvature too flat"
    );
  }

  // Verify that the contact surface is centered
  // around the floor pivot.

  const baseBounds =
    contourBounds(body);

  if (
    Math.abs(baseBounds.maxY) > 0.3
  ) {
    throw new Error(
      "Slime: invalid floor pivot"
    );
  }

  const nativeHeight =
    baseBounds.maxY -
    baseBounds.minY;

  if (
    nativeHeight <
    256 * 0.55
  ) {
    throw new Error(
      "Slime: native silhouette too small"
    );
  }

  // ==========================================================
  // R3 MOTION REGRESSION CHECKS
  // ==========================================================

  // Anticipation must be visible before the jump.

  const anticipationStretch =
    stretch(18);

  const airborneStretch =
    stretch(72);

  const recoveryStretch =
    stretch(144);

  if (
    anticipationStretch > 0.90
  ) {
    throw new Error(
      "Slime: anticipation starts too late"
    );
  }

  if (
    altitude(18) !== 0 ||
    altitude(48) !== 0
  ) {
    throw new Error(
      "Slime: anticipation must remain grounded"
    );
  }

  if (
    stretch(48) >=
    anticipationStretch
  ) {
    throw new Error(
      "Slime: missing anticipation buildup"
    );
  }

  if (
    airborneStretch <
    anticipationStretch * 1.25
  ) {
    throw new Error(
      "Slime: insufficient contrast between anticipation and jump"
    );
  }

  if (
    altitude(72) <
    MAIN_HOP * 0.95
  ) {
    throw new Error(
      "Slime: invalid main jump apex"
    );
  }

  // Landing must alternate between compression
  // and rebound with progressively smaller amplitude.

  const compressionExtrema = [
    Math.abs(stretch(94) - 1),
    Math.abs(stretch(117) - 1),
    Math.abs(stretch(144) - 1)
  ];

  const reboundExtrema = [
    Math.abs(stretch(105) - 1),
    Math.abs(stretch(132) - 1),
    Math.abs(stretch(156) - 1)
  ];

  for (
    let i = 1;
    i < compressionExtrema.length;
    i++
  ) {
    if (
      compressionExtrema[i] >=
      compressionExtrema[i - 1]
    ) {
      throw new Error(
        "Slime: compression response is not damped"
      );
    }
  }

  for (
    let i = 1;
    i < reboundExtrema.length;
    i++
  ) {
    if (
      reboundExtrema[i] >=
      reboundExtrema[i - 1]
    ) {
      throw new Error(
        "Slime: rebound response is not damped"
      );
    }
  }

  if (
    stretch(94) >= 1 ||
    stretch(105) <= 1 ||
    stretch(117) >= 1 ||
    stretch(132) <= 1 ||
    stretch(144) >= 1 ||
    stretch(156) <= 1
  ) {
    throw new Error(
      "Slime: invalid alternating landing response"
    );
  }

  if (
    Math.abs(
      recoveryStretch -
      anticipationStretch
    ) < 0.05
  ) {
    throw new Error(
      "Slime: anticipation and late recovery too similar"
    );
  }

  if (
    Math.abs(
      stretch(177) - 1
    ) > 0.01
  ) {
    throw new Error(
      "Slime: main landing does not settle"
    );
  }

  // Review the authored silhouette bounds at
  // the four designated evaluation poses.
  //
  // These are geometry-space estimates, excluding
  // the shadow and outline stroke expansion.

  for (const f of [
    18,
    72,
    144,
    216
  ]) {
    const field =
      jellyField(1, 0);

    const posed =
      body.map((p) =>
        poseToPoint(
          deformVertex(
            p,
            f,
            field
          )
        )
      );

    const bounds =
      contourBounds(posed);

    const sx =
      widthScale(f);

    const sy =
      stretch(f);

    const height =
      (
        bounds.maxY -
        bounds.minY
      ) * sy;

    const left =
      bounds.minX * sx +
      sample(driftKeys, f);

    const right =
      bounds.maxX * sx +
      sample(driftKeys, f);

    const top =
      FLOOR -
      altitude(f) +
      bounds.minY * sy;

    if (
      height <
      256 * 0.55
    ) {
      throw new Error(
        `Slime: review pose too small at frame ${f}`
      );
    }

    if (
      left < -126 ||
      right > 126 ||
      top < -126
    ) {
      throw new Error(
        `Slime: review pose exceeds canvas at frame ${f}`
      );
    }
  }

  // Check the complete motion for reasonable scale
  // and the expected maximum jump height.

  for (
    let f = 0;
    f <= BASE;
    f++
  ) {
    if (
      altitude(f) >
      MAIN_HOP + 0.001
    ) {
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

    // The nominal contact point must stay pinned
    // under the nonlinear deformation field.

    const contact =
      jellyField(1, 0)(
        0,
        0,
        f
      );

    if (
      Math.abs(contact.y) > 0.00001
    ) {
      throw new Error(
        "Slime: contact surface drift"
      );
    }
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // Rounded relaxed jelly
  // -> gradual early anticipation
  // -> visibly compressed preparation
  // -> brief stored-energy hold
  // -> rapid release
  // -> short elongated jump
  // -> grounded impact
  // -> first strong elastic rebound
  // -> smaller compression and rebound
  // -> final low-amplitude wobble
  // -> stable round recovery
  // -> secondary short hop
  // -> soft damped landing
  // -> relaxed blink
  // -> seamless loop.
  //
  // Recommended additional visual review frames:
  //
  //   0.00s / frame 0:   relaxed round baseline
  //   0.30s / frame18:   early anticipation
  //   0.80s / frame48:   maximum stored compression
  //   1.20s / frame72:   airborne stretch
  //   1.57s / frame94:   landing compression
  //   1.75s / frame105:  first rebound
  //   1.95s / frame117:  second compression
  //   2.20s / frame132:  second rebound
  //   2.40s / frame144:  late damped compression
  //   2.60s / frame156:  final small rebound
  //   2.95s / frame177:  recovered round pose
  //   3.60s / frame216:  secondary descent
  //
  // These additional frames distinguish a genuinely
  // damped landing from an unrelated static squash.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
