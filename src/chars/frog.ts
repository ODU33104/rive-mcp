// rive-mcp by ODU33104. Original vector frog.
// See LICENSE and AGENTS.md.
//
// Frog r2 — Moss Hopper / Vocal Pouch & Grounded Anticipation
//
// ============================================================
// 1. 現状の自己採点（修正前・各5点満点）
// ============================================================
//
// 確認対象:
//   ODU33104/rive-mcp
//   branch: chars-wip
//   commit: 5178cb3
//   src/chars/frog.ts
//
// 添付された t0.3 / t1.2 / t2.4 / t3.6 の実描画画像を確認。
//
// (1) 輪郭が滑らか                         3.7 / 5
//     左右の腰の外縁に曲率の急変があり、膝から足への
//     接続部分もやや角ばっている。
//     胴の目の隆起から肩へ移行する部分にも硬さがある。
//     前脚の先端と水かきのくぼみは滑らかさが不足。
//
// (2) パーツのずれ・離れがない             4.3 / 5
//     明白なパーツの分離は見られない。
//     ただし後脚と足先の重なり方がやや機械的。
//     旧実装では前足が胴の変形を継承するため、
//     強い潰れを追加すると接地位置がずれる構造だった。
//
// (3) 外形の高さが画面の55%以上            4.8 / 5
//     添付384px画像の緑色領域の高さを実測。
//       t0.3 : 約263px / 384px = 68.5%
//       t1.2 : 約262px / 384px = 68.2%
//       t2.4 : 約249px / 384px = 64.8%
//       t3.6 : 約261px / 384px = 68.0%
//     緑色領域による近似測定。影は除外。
//     4枚の画像については基準を満たしている。
//     全フレームについては旧画像からは判定できない。
//
// (4) 表情が生きている                     4.0 / 5
//     琥珀色の虹彩、横長の瞳孔、頬は有効。
//     一方、口と目の表情変化が小さく、静止画間の
//     感情差が不足している。
//
// (5) 動きが自然                           2.8 / 5
//     t0.3 と t1.2 の外形高さの差がわずか約1px。
//     喉の大きさもほぼ同一に見える。
//     t2.4 では跳躍を確認できるが、その前段階の
//     蓄力と筋肉の変形が十分に伝わっていない。
//
//     旧コードの根本原因:
//       t0.3 = f18
//       t1.2 = f72
//
//       主膨張のピークは f38。
//       f18 はまだ膨張初期。
//       膨張係数そのものも最大9% / 14.5%と小さい。
//
//       本格的なジャンプ前の溜めは f94 以降。
//       f72 ではほとんど沈み込まない設計だった。
//
//     したがって振幅だけでなく、タイミングと
//     脚の接地構造を変更する必要がある。
//
//     なお、4枚の静止画だけでは瞬きの緩急や
//     フォロースルーの連続性は評価しきれない。
//
// (6) 他キャラとシルエットで見分けがつく   4.8 / 5
//     頭部の二つの大きな隆起、幅広い胴、
//     折り畳まれた後脚がカエル固有の特徴になっている。
//
// 合計: 24.4 / 30
// 平均: 4.07 / 5
//
// ============================================================
// 2. 輪郭が4.5点未満の部品と再構築対象
// ============================================================
//
//   primary body / shoulder       4.0 / 5
//   left haunch                   3.5 / 5
//   right haunch                  3.5 / 5
//   left forearm                  4.0 / 5
//   right forearm                 4.0 / 5
//   left hind foot                3.7 / 5
//   right hind foot               3.7 / 5
//   left fore foot                3.8 / 5
//   right fore foot               3.8 / 5
//   vocal pouch                   4.2 / 5
//   smile / mouth corners         4.2 / 5
//
// 上記すべての輪郭をゼロから再生成する。
// 旧輪郭の頂点座標を微調整する方法は採用しない。
//
// 胴・腰・前脚・水かき・喉:
//   周期的な解析曲線から対称 cubic を生成。
//   接線は曲線の微分から算出。
//   各頂点の in/out ハンドルは同長。
//   32〜64頂点で生成する。
//
// 円・楕円:
//   4頂点 cubic。
//   KAPPA = 0.5523。
//
// 口:
//   単一の解析的な開曲線として再生成。
//   別々の口角パーツを廃止し、継ぎ目をなくす。
//
// 舌についても、旧輪郭を再利用せずに再生成する。
//
// ============================================================
// 3. 今回の修正方針
// ============================================================
//
// f18 / t0.3:
//   主膨張の最大値。
//   喉を横方向1.30倍、縦方向1.34倍に拡張。
//   前脚を外側へ逃がし、膨らんだ喉を露出させる。
//   単なる色変化ではなく実際の面積変化を作る。
//
// f72 / t1.2:
//   最初の深い蓄力姿勢。
//   胴の scaleY = 0.81。
//   胴の scaleX = 1.10。
//   後脚の膝が広がり、下方へ沈む。
//   前脚は足先を固定したまま短く折り畳まれる。
//
// f90:
//   わずかに圧力を緩める。
//   長時間の静止した溜めにしない。
//
// f118–122:
//   最大蓄力。
//   胴の scaleY = 0.80。
//   後脚の折り畳みが最大になる。
//
// f124:
//   離陸。
//
// f130:
//   上体の伸びに対して足先が遅れて付いてくる。
//
// f145:
//   跳躍頂点。
//
// f166:
//   着地。
//
// f174:
//   遅れて最大着地圧縮。
//
// f187–204:
//   減衰する弾性回復。
//
// f216 / t3.6:
//   舌が見えるように演出を前倒し。
//
// 瞬き:
//   3回。
//   閉じる速度と開く速度を分離。
//   最初と最後のみ左右に小さな時間差を設ける。
//
// 重要:
//   前足と後足を bodyPivot の子から分離。
//   接地中は足先の位置を固定し、
//   前脚の肩から手首までの変形を再計算する。
//
// ============================================================
// 4. 検証状況と制約
// ============================================================
//
// 指定コミットの frog.ts、designTokens.ts、rivWriter.ts
// をGitHub接続で確認済み。
//
// 下記は完全な差し替え用コード。
// リポジトリへの直接変更は行っていない。
//
// 修正後の実描画、TypeScriptコンパイル、
// .rivバイナリの生成・再生は未実施。
//
// このため、修正後の視覚的な採点は確定しない。
// 4.5点以上に到達したとはまだ主張しない。
//
// コード内には以下の検査を実装する:
//
//   - 頂点の形式とハンドル長
//   - アニメーショントラックの重複
//   - 初期状態とループ終端の一致
//   - 全整数フレームでの制御点包絡境界
//   - 全整数フレームでの外形高さの下限
//   - 接地中の足先座標の一致
//   - f18とf72の喉面積比
//   - f18とf72の頭部高さの差
//
// 整数フレーム間の連続境界については、
// 実ランタイムでの追加確認が必要。
//
// ============================================================
// VERIFIED EXTERNAL PALETTE KEYS
// ============================================================
//
// src/designTokens.ts @ 5178cb3:
//
//   bg
//   bgDeep
//   surface
//   primary
//   primaryStrong
//   primarySoft
//   accent
//   accentSoft
//   text
//   textMuted
//   outline
//
// External palette keys consumed: none.
//
// 固定配色はr1の方針を維持する。
// light/darkによって輪郭と影の色を切り替える。
// ============================================================

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];

type Keyframe = TrackSpec["keyframes"][number];

type Side = -1 | 1;

type Vec = {
  x: number;
  y: number;
};

type Pose = {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
};

type Matrix = {
  xx: number;
  xy: number;
  yx: number;
  yy: number;
  tx: number;
  ty: number;
};

type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type Curve = (t: number) => Vec;

type Ease =
  | "smooth"
  | "smoother"
  | "accelerate"
  | "decelerate"
  | "linear"
  | "hold";

type ScalarKey = [
  frame: number,
  value: number,
  easing?: Ease
];

type LegRig = {
  side: Side;
  suffix: string;
  haunch: string;
  hindFoot: string;
  forearm: string;
  foreFoot: string;
};

type EyeRig = {
  side: Side;
  suffix: string;
  socket: string;
  aperture: string;
  gaze: string;
  lid: string;
};

type BlinkEvent = {
  start: number;
  narrow: number;
  closed: number;
  release: number;
  halfOpen: number;
  end: number;
};

type BodyState = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  rotation: number;
};

const FPS = 60;
const BASE = 288;

const PI = Math.PI;
const TAU = PI * 2;
const DEG = PI / 180;
const KAPPA = 0.5523;

const TAKEOFF = 124;
const LANDING = 166;
const JUMP_HEIGHT = 27;

const GROUND_Y = 75;
const BODY_PIVOT = 87;

const MIN_HEIGHT = 256 * 0.55;
const CANVAS_LIMIT = 128;

const POSE_PROPERTIES = [
  "x",
  "y",
  "rotation",
  "scaleX",
  "scaleY",
  "opacity"
] as const;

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

function round(value: number): number {
  return Math.round(value * 1000000) / 1000000;
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function v(
  x: number,
  y: number
): Vec {
  return { x, y };
}

function add(
  a: Vec,
  b: Vec
): Vec {
  return v(
    a.x + b.x,
    a.y + b.y
  );
}

function sub(
  a: Vec,
  b: Vec
): Vec {
  return v(
    a.x - b.x,
    a.y - b.y
  );
}

function mul(
  a: Vec,
  scalar: number
): Vec {
  return v(
    a.x * scalar,
    a.y * scalar
  );
}

function magnitude(
  a: Vec
): number {
  return Math.hypot(a.x, a.y);
}

function angle(
  a: Vec
): number {
  return Math.atan2(a.y, a.x) / DEG;
}

function polar(
  degrees: number,
  distance: number
): Vec {
  return v(
    Math.cos(degrees * DEG) * distance,
    Math.sin(degrees * DEG) * distance
  );
}

function smoothstep(
  value: number
): number {
  const t = clamp(value, 0, 1);

  return t * t * (3 - 2 * t);
}

function smootherstep(
  value: number
): number {
  const t = clamp(value, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function easeValue(
  t: number,
  easing: Ease
): number {
  const u = clamp(t, 0, 1);

  switch (easing) {
    case "hold":
      return u >= 1 ? 1 : 0;

    case "linear":
      return u;

    case "accelerate":
      return u * u * u;

    case "decelerate":
      return 1 - Math.pow(1 - u, 3);

    case "smoother":
      return smootherstep(u);

    case "smooth":
    default:
      return smoothstep(u);
  }
}

function scalar(
  f: number,
  keys: ScalarKey[]
): number {
  if (f <= keys[0][0]) {
    return keys[0][1];
  }

  for (let i = 0; i < keys.length - 1; i++) {
    const [start, a, easing = "smooth"] =
      keys[i];

    const [end, b] =
      keys[i + 1];

    if (f <= end) {
      const t =
        (f - start) / (end - start);

      return lerp(
        a,
        b,
        easeValue(t, easing)
      );
    }
  }

  return keys[keys.length - 1][1];
}

function bump(
  f: number,
  start: number,
  peak: number,
  end: number
): number {
  if (f <= start || f >= end) {
    return 0;
  }

  if (f <= peak) {
    return smootherstep(
      (f - start) / (peak - start)
    );
  }

  return 1 - smootherstep(
    (f - peak) / (end - peak)
  );
}

function pose(
  x = 0,
  y = 0,
  rotation = 0,
  scaleX = 1,
  scaleY = 1,
  opacity = 1
): Pose {
  return {
    x,
    y,
    rotation,
    scaleX,
    scaleY,
    opacity
  };
}

// ============================================================
// CUBIC GEOMETRY
// ============================================================
//
// All vertices are CubicMirroredVertex.
//
// No inDistance/outDistance animation.
// No angle vertices.
// No polygon corner-radius approximations.
//
// Group transforms supply coordinated deformation,
// retaining opposite and equal tangent handles.
// ============================================================

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return {
    x: round(x),
    y: round(y),

    cubic: {
      rotation: round(rotation),
      distance: round(distance)
    }
  };
}

function copyPoints(
  points: Point[]
): Point[] {
  return points.map((point) => ({
    ...point,

    ...(point.cubic
      ? {
          cubic: {
            ...point.cubic
          }
        }
      : {})
  }));
}

function ellipsePoints(
  rx: number,
  ry: number,
  cx = 0,
  cy = 0
): Point[] {
  return [
    smooth(
      cx,
      cy - ry,
      0,
      rx * KAPPA
    ),

    smooth(
      cx + rx,
      cy,
      90,
      ry * KAPPA
    ),

    smooth(
      cx,
      cy + ry,
      180,
      rx * KAPPA
    ),

    smooth(
      cx - rx,
      cy,
      270,
      ry * KAPPA
    )
  ];
}

// Analytic periodic contour.
//
// Sample the curve at uniform parameter intervals.
// Estimate the first derivative with a centered difference.
// Each cubic handle follows the local tangent.
//
// The tangent-derived handle length is analogous to
// the standard cubic approximation of a circular arc.
//
// This produces a C1-continuous closed contour with
// equal incoming/outgoing handles.

function periodicContour(
  evaluate: Curve,
  count = 48
): Point[] {
  if (count < 8 || count % 2 !== 0) {
    throw new Error(
      "Frog: periodic contour requires an even count >= 8"
    );
  }

  const step = TAU / count;
  const epsilon = 0.00001;

  const handleFactor =
    (4 / 3) * Math.tan(step / 4);

  const result: Point[] = [];

  for (let i = 0; i < count; i++) {
    const t = i * step;

    const p = evaluate(t);

    const derivative = mul(
      sub(
        evaluate(t + epsilon),
        evaluate(t - epsilon)
      ),

      1 / (2 * epsilon)
    );

    const length = magnitude(derivative);

    if (length < 1e-6) {
      throw new Error(
        "Frog: degenerate periodic tangent"
      );
    }

    result.push(
      smooth(
        p.x,
        p.y,
        angle(derivative),
        length * handleFactor
      )
    );
  }

  return result;
}

// Analytic open contour.
//
// Useful for the smile and small curved eyelid strokes.
// Internal vertices have equal tangent handles.

function openContour(
  evaluate: Curve,
  segments = 8
): Point[] {
  const h = 1 / segments;
  const epsilon = 0.00001;

  const result: Point[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;

    const p = evaluate(t);

    const derivative = mul(
      sub(
        evaluate(t + epsilon),
        evaluate(t - epsilon)
      ),

      1 / (2 * epsilon)
    );

    result.push(
      smooth(
        p.x,
        p.y,
        angle(derivative),
        magnitude(derivative) * h / 3
      )
    );
  }

  return result;
}

function anchors(
  data: Array<[number, number, number, number]>
): Point[] {
  return data.map((entry) =>
    smooth(...entry)
  );
}

function mirror(
  points: Point[]
): Point[] {
  return points.map((point): Point => ({
    ...point,

    x: -point.x,

    ...(point.cubic
      ? {
          cubic: {
            ...point.cubic,

            rotation:
              180 - point.cubic.rotation
          }
        }
      : {})
  }));
}

// ============================================================
// ORIGINAL r2 CONTOURS
// ============================================================
//
// These are newly generated geometric definitions.
// No r1 anchor positions are reused.
// ============================================================

// Body:
//
// Start with a broad oval base, then construct the two
// eye turrets by modifying the vertical coordinate.
//
// The Gaussian functions are smooth through the crown,
// eye domes, shoulders and belly.
//
// Unlike the previous hand-authored contour, there is
// no abrupt change from an almost straight shoulder
// segment into a strongly curved side.

function createBody(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);

      const valley =
        40 * Math.exp(
          -Math.pow(
            (c - 1) / 0.055,
            2
          )
        );

      const eyeTurrets =
        24 * Math.exp(
          -Math.pow(
            (c - 0.85) / 0.13,
            2
          )
        );

      return v(
        88 * s * (1 + 0.035 * c),

        -5 -
        77 * c +
        valley -
        eyeTurrets
      );
    },

    64
  );
}

// Haunch:
//
// Continuous pear-like contour.
// The upper knee is broad, while the lower attachment
// narrows gently toward the foot.
//
// The outer knee is a curved surface from its highest
// point to its widest point, not a flattened corner.

function createHaunch(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);

      const width =
        33 +
        4.8 * c -
        1.4 * Math.cos(2 * t);

      return v(
        width * s,

        -39 * c
      );
    },

    48
  );
}

// Forearm:
//
// A single soft, tapered contour.
//
// The shoulder sits near local y=0.
// The wrist is located near local y=42.
// Both ends extend past those landmarks so the
// forearm overlaps its attachments throughout motion.

function createForearm(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);

      return v(
        (11.5 + 1.8 * c) * s,

        20 - 26 * c
      );
    },

    32
  );
}

// Webbed foot:
//
// New analytic three-lobed contour.
//
// Base ellipse plus a smooth lower-edge modulation.
// The scallops are introduced only on the underside.
//
// The square envelope makes their contribution and
// first derivative vanish at the side transitions.
//
// This avoids the hard tangent changes seen in r1's
// hand-authored toe and web anchors.

function createFoot(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);

      const x =
        24 * Math.sin(t);

      const underside =
        Math.max(0, -c);

      const envelope =
        underside * underside;

      const lobes =
        4.0 *
        envelope *
        Math.cos(
          TAU * x / 17
        );

      return v(
        x,

        1 -
        13 * c +
        lobes
      );
    },

    48
  );
}

// Vocal pouch:
//
// A narrow upper attachment and fuller lower volume.
//
// It is no longer a flattened belly oval.
// A complete pear-like membrane grows from the
// underside of the mouth.

function createPouch(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);

      return v(
        41.5 *
        s *
        (1 - 0.12 * c),

        25 -
        25 * c
      );
    },

    48
  );
}

function createTongue(): Point[] {
  return periodicContour(
    (t) => {
      const c = Math.cos(t);

      return v(
        (7.7 - 1.3 * c) *
        Math.sin(t),

        12.5 -
        17.0 * c
      );
    },

    32
  );
}

// ============================================================
// MATRIX UTILITIES
// ============================================================

function matrix(
  x: number,
  y: number,
  rotation = 0,
  sx = 1,
  sy = 1
): Matrix {
  const c = Math.cos(rotation * DEG);
  const s = Math.sin(rotation * DEG);

  return {
    xx: c * sx,
    xy: -s * sy,

    yx: s * sx,
    yy: c * sy,

    tx: x,
    ty: y
  };
}

function identity(): Matrix {
  return matrix(0, 0);
}

function multiply(
  a: Matrix,
  b: Matrix
): Matrix {
  return {
    xx:
      a.xx * b.xx +
      a.xy * b.yx,

    xy:
      a.xx * b.xy +
      a.xy * b.yy,

    yx:
      a.yx * b.xx +
      a.yy * b.yx,

    yy:
      a.yx * b.xy +
      a.yy * b.yy,

    tx:
      a.xx * b.tx +
      a.xy * b.ty +
      a.tx,

    ty:
      a.yx * b.tx +
      a.yy * b.ty +
      a.ty
  };
}

function transform(
  m: Matrix,
  p: Vec
): Vec {
  return v(
    m.xx * p.x +
    m.xy * p.y +
    m.tx,

    m.yx * p.x +
    m.yy * p.y +
    m.ty
  );
}

function poseMatrix(
  p: Pose
): Matrix {
  return matrix(
    p.x,
    p.y,
    p.rotation,
    p.scaleX,
    p.scaleY
  );
}

function bounds(): Bounds {
  return {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity
  };
}

function include(
  b: Bounds,
  p: Vec
): void {
  b.minX = Math.min(b.minX, p.x);
  b.maxX = Math.max(b.maxX, p.x);

  b.minY = Math.min(b.minY, p.y);
  b.maxY = Math.max(b.maxY, p.y);
}

function unionBounds(
  a: Bounds,
  b: Bounds
): void {
  include(a, v(b.minX, b.minY));
  include(a, v(b.maxX, b.maxY));
}

// ============================================================
// PAINT UTILITIES
// ============================================================

function alpha(
  color: string,
  opacity: number
): string {
  return (
    "#" +

    Math.round(
      clamp(opacity, 0, 1) * 255
    )
      .toString(16)
      .padStart(2, "0") +

    color.replace(/^#/, "")
  );
}

function solid(
  color: string
): Fill {
  return { color };
}

function paint(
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

// ============================================================
// MOTION ENVELOPES
// ============================================================

const CROAK_KEYS: ScalarKey[] = [
  [0, 0, "decelerate"],

  [9, 0.67, "decelerate"],

  [18, 1.00, "smooth"],

  [26, 0.96, "smooth"],

  [36, 0.62, "smoother"],

  [51, 0, "hold"],

  [238, 0, "smoother"],

  [249, 0.25, "smooth"],

  [261, 0.38, "smooth"],

  [276, 0, "hold"],

  [BASE, 0]
];

const LOAD_KEYS: ScalarKey[] = [
  [0, 0, "hold"],

  [44, 0, "smoother"],

  [58, 0.56, "smooth"],

  [72, 0.95, "smooth"],

  [82, 0.78, "smooth"],

  [94, 0.53, "smooth"],

  [107, 0.80, "smooth"],

  [118, 1.00, "hold"],

  [122, 1.00, "decelerate"],

  [130, 0, "hold"],

  [BASE, 0]
];

const BODY_SX_KEYS: ScalarKey[] = [
  [0, 1.00, "smooth"],

  [18, 1.006, "smooth"],

  [44, 1.00, "smoother"],

  [58, 1.055, "smooth"],

  [72, 1.10, "smooth"],

  [82, 1.075, "smooth"],

  [94, 1.045, "smooth"],

  [108, 1.085, "smooth"],

  [118, 1.11, "hold"],

  [122, 1.11, "decelerate"],

  [130, 0.94, "smooth"],

  [139, 0.975, "smooth"],

  [145, 1.00, "smooth"],

  [157, 0.985, "smooth"],

  [166, 0.975, "decelerate"],

  [174, 1.11, "smooth"],

  [187, 0.975, "smooth"],

  [196, 1.015, "smooth"],

  [204, 0.996, "smooth"],

  [213, 1.00, "hold"],

  [BASE, 1.00]
];

const BODY_SY_KEYS: ScalarKey[] = [
  [0, 1.00, "smooth"],

  [18, 1.008, "smooth"],

  [44, 1.00, "smoother"],

  [58, 0.89, "smooth"],

  [72, 0.81, "smooth"],

  [82, 0.85, "smooth"],

  [94, 0.90, "smooth"],

  [108, 0.84, "smooth"],

  [118, 0.80, "hold"],

  [122, 0.80, "decelerate"],

  [130, 1.065, "smooth"],

  [139, 1.015, "smooth"],

  [145, 0.99, "smooth"],

  [157, 1.01, "smooth"],

  [166, 1.035, "decelerate"],

  [174, 0.805, "smooth"],

  [187, 1.035, "smooth"],

  [196, 0.982, "smooth"],

  [204, 1.006, "smooth"],

  [213, 1.00, "hold"],

  [BASE, 1.00]
];

function croak(
  f: number
): number {
  return scalar(f, CROAK_KEYS);
}

function load(
  f: number
): number {
  return scalar(f, LOAD_KEYS);
}

function altitude(
  f: number
): number {
  if (
    f <= TAKEOFF ||
    f >= LANDING
  ) {
    return 0;
  }

  const t =
    (f - TAKEOFF) /
    (LANDING - TAKEOFF);

  return (
    JUMP_HEIGHT *
    4 *
    t *
    (1 - t)
  );
}

function impact(
  f: number
): number {
  return bump(
    f,
    LANDING,
    174,
    190
  );
}

function rebound(
  f: number
): number {
  return (
    bump(f, 174, 187, 196) -

    0.35 *
    bump(f, 187, 196, 204) +

    0.12 *
    bump(f, 196, 204, 213)
  );
}

function flight(
  f: number
): number {
  return (
    altitude(f) /
    JUMP_HEIGHT
  );
}

function bodyState(
  f: number
): BodyState {
  const x = scalar(
    f,

    [
      [0, 0],
      [18, -0.30],
      [44, 0],
      [72, 0],
      [118, 0],
      [124, 0],
      [145, 0.65],
      [166, 0],
      [174, -0.55],
      [187, 0.25],
      [213, 0],
      [BASE, 0]
    ]
  );

  const rotation = scalar(
    f,

    [
      [0, 0],
      [44, 0],
      [72, 0],
      [118, 0],
      [124, 0],
      [134, -0.40],
      [145, 0.45],
      [166, -0.25],
      [174, -0.40],
      [187, 0.25],
      [204, -0.06],
      [213, 0],
      [BASE, 0]
    ]
  );

  return {
    x,

    y: -altitude(f),

    sx: scalar(
      f,
      BODY_SX_KEYS
    ),

    sy: scalar(
      f,
      BODY_SY_KEYS
    ),

    rotation
  };
}

// Convert a body-local landmark into the coordinate
// system of the independent motion group.
//
// The legs use this transform to follow the shoulder
// without inheriting the body's entire squash.

function bodyLandmark(
  f: number,
  x: number,
  y: number
): Vec {
  const b = bodyState(f);

  const m = multiply(
    matrix(
      0,
      BODY_PIVOT,
      b.rotation,
      b.sx,
      b.sy
    ),

    matrix(
      0,
      -BODY_PIVOT
    )
  );

  return transform(
    m,
    v(x, y)
  );
}

// ============================================================
// GROUNDED LIMB KINEMATICS
// ============================================================
//
// Feet are independent of the squash hierarchy.
//
// Contact:
//   foot.x and foot.y stay constant.
//
// Flight:
//   hind feet tuck first;
//   forefeet follow a few frames later.
//
// Forearms are reconstructed from the moving shoulder
// and the independent wrist position.
// ============================================================

function hindFootPose(
  f: number,
  side: Side
): Pose {
  const lag =
    side < 0 ? 0 : 2;

  const tuck = bump(
    f,
    129 + lag,
    149 + lag,
    166
  );

  const tip = bump(
    f,
    124,
    133 + lag,
    144 + lag
  );

  return pose(
    side * (
      82 -
      9.0 * tuck
    ),

    GROUND_Y -
    15.0 * tuck,

    side * (
      -5 -
      10 * tip +
      25 * tuck
    ),

    1.05,
    0.82,
    1
  );
}

function foreFootPose(
  f: number,
  side: Side
): Pose {
  const lag =
    side < 0 ? 0 : 1.5;

  const tuck = bump(
    f,
    134 + lag,
    151 + lag,
    166
  );

  const laggedExtension = bump(
    f,
    126,
    133 + lag,
    145 + lag
  );

  return pose(
    side * (
      46 -
      6.0 * tuck
    ),

    GROUND_Y -
    17.0 * tuck,

    side * (
      3 +
      9 * laggedExtension -
      20 * tuck
    ),

    0.76,
    0.79,
    1
  );
}

function haunchPose(
  f: number,
  side: Side
): Pose {
  const lag =
    side < 0 ? 0 : 2;

  const pressure =
    load(f);

  const compression =
    impact(f - lag * 0.5);

  const release = bump(
    f,
    123 + lag,
    133 + lag,
    147 + lag
  );

  const tuck = bump(
    f,
    132 + lag,
    148 + lag,
    165
  );

  const recoil =
    rebound(f - lag);

  return pose(
    side * (
      72 +

      5.2 * pressure +
      5.4 * compression -

      5.5 * tuck -
      2.2 * release -

      0.8 * recoil
    ),

    44 +

    10.0 * pressure +
    10.2 * compression -

    7.0 * tuck -
    5.0 * release -

    2.0 * recoil,

    side * (
      14 +

      21 * pressure +
      23 * compression -

      17 * release -
      13 * tuck -

      2 * recoil
    ),

    1 +

    0.10 * pressure +
    0.10 * compression -

    0.055 * release,

    1 -

    0.23 * pressure -
    0.24 * compression +

    0.075 * release -
    0.04 * tuck +

    0.03 * recoil,

    1
  );
}

function forearmPose(
  f: number,
  side: Side
): Pose {
  const pressure =
    load(f);

  const voice =
    croak(f);

  const compression =
    impact(f);

  const foot =
    foreFootPose(f, side);

  // The shoulder moves outward during the croak,
  // revealing the expanding vocal membrane.
  //
  // It spreads farther during anticipation, causing
  // the arm to fold inward toward the planted hand.

  const shoulder = bodyLandmark(
    f,

    side * (
      39 +

      8.0 * voice +

      12.0 * pressure +

      11.0 * compression
    ),

    24 +
    3.0 * pressure +
    3.0 * compression
  );

  const wrist = v(
    foot.x,
    foot.y - 4
  );

  const delta =
    sub(wrist, shoulder);

  const length =
    magnitude(delta);

  // Local +Y is the long axis of the arm.
  const rotation =
    angle(delta) - 90;

  return pose(
    shoulder.x,
    shoulder.y,

    rotation,

    1 +
    0.08 * pressure +
    0.07 * compression,

    length / 42,

    1
  );
}

// ============================================================
// VOCAL POUCH
// ============================================================

function pouchPose(
  f: number
): Pose {
  const voice =
    croak(f);

  const pressure =
    load(f);

  const compression =
    impact(f);

  const breath =
    0.5 -
    0.5 * Math.cos(
      TAU * f / BASE * 3
    );

  return pose(
    0,

    15.5 -
    0.4 * voice,

    0,

    0.94 +
    0.36 * voice -

    0.04 * pressure +
    0.04 * compression +

    0.003 * breath *
    (1 - voice),

    0.86 +
    0.48 * voice -

    0.07 * pressure -
    0.05 * compression -

    0.05 * flight(f) +

    0.003 * breath *
    (1 - voice),

    1
  );
}

// ============================================================
// BLINKS
// ============================================================

const BLINKS: BlinkEvent[] = [
  {
    start: 43,
    narrow: 46,
    closed: 49,
    release: 51,
    halfOpen: 54,
    end: 59
  },

  {
    start: 106,
    narrow: 110,
    closed: 114,
    release: 118,
    halfOpen: 122,
    end: 128
  },

  {
    start: 253,
    narrow: 256,
    closed: 259,
    release: 261,
    halfOpen: 265,
    end: 271
  }
];

function blinkClosure(
  f: number,
  side: Side
): number {
  for (let i = 0; i < BLINKS.length; i++) {
    const b = BLINKS[i];

    const lag =
      side > 0 && i !== 1
        ? 1
        : 0;

    const t =
      f - lag;

    if (
      t < b.start ||
      t > b.end
    ) {
      continue;
    }

    return scalar(
      t,

      [
        [b.start, 0, "smooth"],

        [b.narrow, 0.22, "accelerate"],

        [b.closed, 1, "hold"],

        [b.release, 1, "decelerate"],

        [b.halfOpen, 0.28, "decelerate"],

        [b.end, 0]
      ]
    );
  }

  return 0;
}

function tongueExtension(
  f: number
): number {
  return scalar(
    f,

    [
      [0, 0, "hold"],

      [210, 0, "accelerate"],

      [213, 0.31, "decelerate"],

      [216, 1.00, "smooth"],

      [219, 0.91, "accelerate"],

      [223, 0.38, "decelerate"],

      [227, 0, "hold"],

      [BASE, 0]
    ]
  );
}

function mouthOpening(
  f: number
): number {
  return scalar(
    f,

    [
      [0, 0, "hold"],

      [205, 0, "decelerate"],

      [210, 0.75, "smooth"],

      [215, 1.00, "smooth"],

      [221, 0.90, "smooth"],

      [227, 0.52, "smooth"],

      [232, 0, "hold"],

      [BASE, 0]
    ]
  );
}

// ============================================================
// CHARACTER BUILDER
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  void pal;

  const groups =
    (scene.groups ??= []);

  const shapes =
    (scene.shapes ??= []);

  const animations =
    (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const dark =
    theme === "dark";

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  const occupiedIds = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id)
  ]);

  const groupIds = new Set<string>(
    groups.map((g) => g.id)
  );

  const groupMap =
    new Map<string, Group>();

  const shapeMap =
    new Map<string, ShapeSpec>();

  const groupMotion =
    new Map<string, Pose[]>();

  const trackIds =
    new Set<string>();

  const silhouetteIds =
    new Set<string>();

  if (!groupIds.has("root")) {
    throw new Error(
      "Frog: caller must supply root group"
    );
  }

  // ==========================================================
  // CHARACTER MATERIALS
  // ==========================================================

  const C = {
    ink: dark
      ? "#304D46"
      : "#324E45",

    inkSoft: "#54796A",

    crown: "#D8F1A9",
    crownLight: "#F0F8C5",

    leafLight: "#B9E294",
    leaf: "#8BCB8C",

    jade: "#72BA85",
    jadeMid: "#63AE80",
    jadeDeep: "#4E9675",

    moss: "#4D9474",
    mossDeep: "#397A65",
    mossShadow: "#35685C",

    reflected: "#BCECD0",
    reflectedWarm: "#DBF5B9",

    throatLight: "#FFF9D9",
    throatCream: "#F3EDBC",
    throatMid: "#DCE6A9",
    throatDeep: "#B8D28E",
    throatRim: "#739C69",

    white: "#FFFDF3",

    sclera: "#F9FAE8",
    scleraShade: "#DDE8CC",

    irisLight: "#F8E7A0",
    irisGold: "#E7C36A",
    irisAmber: "#C68D45",
    irisDeep: "#97633F",

    pupilDark: "#283A35",
    pupilMid: "#394B3D",

    blush: "#EDA88B",
    blushLight: "#FFD9B6",
    blushDeep: "#D78E79",

    mouth: "#354B41",
    mouthDeep: "#3C3437",

    tongue: "#ED9D9D",
    tongueDeep: "#C97988",
    tongueLight: "#FFD1BA",

    shadow: dark
      ? "#0A211D"
      : "#567A64"
  };

  const W = {
    outline: 2.75,
    face: 2.10,
    eyelid: 2.65,
    membrane: 1.75,
    detail: 1.55,
    fine: 1.05,
    highlight: 2.30
  };

  function stroke(
    color = C.ink,
    thickness = W.outline
  ): Stroke {
    return {
      color,
      thickness,
      cap: "round",
      join: "round"
    };
  }

  // ==========================================================
  // SCENE HELPERS
  // ==========================================================

  const id = (
    name: string
  ): string =>
    `frog-${name}`;

  function register(
    node: string
  ): void {
    if (occupiedIds.has(node)) {
      throw new Error(
        `Frog: duplicate node ${node}`
      );
    }

    occupiedIds.add(node);
  }

  function group(
    name: string,
    parent = "root",
    initial: Pose = pose()
  ): string {
    if (!groupIds.has(parent)) {
      throw new Error(
        `Frog: missing group parent ${parent}`
      );
    }

    const node: Group = {
      id: id(name),
      parent,
      ...initial
    };

    register(node.id);

    groups.push(node);

    groupMap.set(
      node.id,
      node
    );

    groupIds.add(node.id);

    return node.id;
  }

  function addShape(
    shape: ShapeSpec,
    silhouette = false
  ): string {
    if (
      shape.parent &&
      !groupIds.has(shape.parent)
    ) {
      throw new Error(
        `Frog: missing shape parent ${shape.parent}`
      );
    }

    register(shape.id);

    shapes.push(shape);

    shapeMap.set(
      shape.id,
      shape
    );

    if (silhouette) {
      silhouetteIds.add(shape.id);
    }

    return shape.id;
  }

  function path(
    name: string,
    parent: string,
    points: Point[],
    fill: Fill,

    extra: Partial<ShapeSpec> = {},

    silhouette = false
  ): string {
    return addShape(
      {
        id: id(name),
        parent,

        type: "polygon",

        x: 0,
        y: 0,

        closed: true,

        points: copyPoints(points),

        fill,

        ...extra
      },

      silhouette
    );
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,

    extra: Partial<ShapeSpec> = {}
  ): string {
    return path(
      name,
      parent,

      ellipsePoints(
        width / 2,
        height / 2
      ),

      fill,

      {
        x,
        y,
        ...extra
      }
    );
  }

  function line(
    name: string,
    parent: string,
    points: Point[],

    color = C.ink,
    thickness = W.face,
    opacity = 1,

    extra: Partial<ShapeSpec> = {}
  ): string {
    return addShape({
      id: id(name),
      parent,

      type: "polygon",

      x: 0,
      y: 0,

      closed: false,

      points: copyPoints(points),

      stroke: stroke(
        color,
        thickness
      ),

      opacity,

      ...extra
    });
  }

  function outline(
    name: string,
    parent: string,
    points: Point[],
    thickness = W.outline
  ): string {
    return addShape({
      id: id(name),

      parent,
      type: "polygon",

      x: 0,
      y: 0,

      closed: true,

      points: copyPoints(points),

      stroke: stroke(
        C.ink,
        thickness
      )
    });
  }

  // ==========================================================
  // FRAME SAMPLING
  // ==========================================================
  //
  // All coupled motion is evaluated on the same output-frame
  // grid. This keeps the body, shoulders, feet and eyes
  // synchronized even when speed changes.
  //
  // Easing is evaluated analytically before sampling.
  // Linear interpolation between sampled poses avoids
  // unintended double-easing.
  //
  // Redundant constant keys are removed.
  // ==========================================================

  function sourceFrame(
    frame: number
  ): number {
    return (
      frame * BASE / duration
    );
  }

  function roundPose(
    p: Pose
  ): Pose {
    return {
      x: round(p.x),
      y: round(p.y),

      rotation: round(p.rotation),

      scaleX: round(p.scaleX),
      scaleY: round(p.scaleY),

      opacity: round(p.opacity)
    };
  }

  function validatePose(
    target: string,
    p: Pose
  ): void {
    for (const property of POSE_PROPERTIES) {
      if (!Number.isFinite(p[property])) {
        throw new Error(
          `Frog: invalid pose ${target}.${property}`
        );
      }
    }

    if (
      p.scaleX <= 0 ||
      p.scaleY <= 0
    ) {
      throw new Error(
        `Frog: non-positive scale ${target}`
      );
    }

    if (
      p.opacity < 0 ||
      p.opacity > 1
    ) {
      throw new Error(
        `Frog: invalid opacity ${target}`
      );
    }
  }

  function drive(
    target: string,
    evaluate: (f: number) => Pose
  ): void {
    if (groupMotion.has(target)) {
      throw new Error(
        `Frog: duplicate group motion ${target}`
      );
    }

    const node =
      groupMap.get(target);

    if (!node) {
      throw new Error(
        `Frog: missing driven group ${target}`
      );
    }

    const samples: Pose[] = [];

    const first =
      roundPose(evaluate(0));

    const end =
      roundPose(evaluate(BASE));

    for (const property of POSE_PROPERTIES) {
      if (
        Math.abs(
          first[property] -
          end[property]
        ) > 0.00001
      ) {
        throw new Error(
          `Frog: authored loop mismatch ${target}.${property}`
        );
      }
    }

    for (
      let f = 0;
      f <= duration;
      f++
    ) {
      const p =
        f === duration
          ? { ...first }
          : roundPose(
              evaluate(sourceFrame(f))
            );

      validatePose(
        target,
        p
      );

      samples.push(p);
    }

    groupMotion.set(
      target,
      samples
    );

    Object.assign(
      node,
      first
    );

    for (const property of POSE_PROPERTIES) {
      const values =
        samples.map((p) =>
          p[property]
        );

      const initial =
        values[0];

      const varying =
        values.some((value) =>
          Math.abs(
            value - initial
          ) > 0.000001
        );

      if (!varying) {
        continue;
      }

      const label =
        `${target}.${property}`;

      if (trackIds.has(label)) {
        throw new Error(
          `Frog: duplicate track ${label}`
        );
      }

      const keys: Keyframe[] = [];

      for (
        let f = 0;
        f <= duration;
        f++
      ) {
        const value =
          values[f];

        const interior =
          f > 0 &&
          f < duration;

        // Retain the boundary frames of constant spans.
        // Remove only a redundant interior constant key.

        if (
          interior &&

          value === values[f - 1] &&

          value === values[f + 1]
        ) {
          continue;
        }

        keys.push({
          frame: f,
          value,

          ...(f < duration
            ? {
                easing: "linear" as const
              }
            : {})
        });
      }

      trackIds.add(label);

      tracks.push({
        target,
        property,
        keyframes: keys
      });
    }
  }

  // ==========================================================
  // HIERARCHY
  // ==========================================================
  //
  // root
  //   shadow
  //   motion
  //     haunch-L/R
  //     hind-foot-L/R
  //     body-pivot
  //       body-space
  //         throat
  //         eye-sockets
  //         smile
  //         mouth
  //         tongue
  //     forearm-L/R
  //     fore-foot-L/R
  //
  // All feet are independent from body-pivot.
  // Front arms are solved from shoulder and wrist.
  // ==========================================================

  const shadow = group(
    "shadow",
    "root",

    pose(
      0,
      94,
      0,
      1,
      0.14
    )
  );

  const motion = group(
    "motion"
  );

  const legs: LegRig[] = [];

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0
        ? "L"
        : "R";

    const haunch = group(
      `haunch-${suffix}`,
      motion,

      haunchPose(0, side)
    );

    const hindFoot = group(
      `hind-foot-${suffix}`,
      motion,

      hindFootPose(0, side)
    );

    legs.push({
      side,
      suffix,
      haunch,
      hindFoot,

      forearm: "",
      foreFoot: ""
    });
  }

  const bodyPivot = group(
    "body-pivot",
    motion,

    pose(
      0,
      BODY_PIVOT
    )
  );

  const body = group(
    "body-space",
    bodyPivot,

    pose(
      0,
      -BODY_PIVOT
    )
  );

  const throat = group(
    "throat",
    body,

    pouchPose(0)
  );

  for (const leg of legs) {
    leg.forearm = group(
      `forearm-${leg.suffix}`,
      motion,

      forearmPose(
        0,
        leg.side
      )
    );

    leg.foreFoot = group(
      `fore-foot-${leg.suffix}`,
      motion,

      foreFootPose(
        0,
        leg.side
      )
    );
  }

  const eyes: EyeRig[] = [];

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0
        ? "L"
        : "R";

    const socket = group(
      `eye-socket-${suffix}`,
      body,

      pose(
        side * 47,
        -58
      )
    );

    const aperture = group(
      `eye-aperture-${suffix}`,
      socket
    );

    const gaze = group(
      `eye-gaze-${suffix}`,
      aperture
    );

    const lid = group(
      `eye-lid-${suffix}`,
      socket,

      pose(
        0,
        0,
        0,
        1,
        1,
        0
      )
    );

    eyes.push({
      side,
      suffix,
      socket,
      aperture,
      gaze,
      lid
    });
  }

  const smileGroup = group(
    "smile-group",
    body,

    pose(
      0,
      3.5
    )
  );

  const mouth = group(
    "mouth",
    body,

    pose(
      0,
      13.5,
      0,
      0.86,
      0.10,
      0
    )
  );

  const tongue = group(
    "tongue",
    body,

    pose(
      0,
      13.5,
      -18,
      0.76,
      0.05,
      0
    )
  );

  const pouchLight = group(
    "pouch-light",
    throat
  );

  // ==========================================================
  // 01 — GROUND SHADOW
  // ==========================================================

  oval(
    "shadow-ambient",
    shadow,

    0,
    0,

    216,
    216,

    paint(
      0,
      0,
      108,
      0,

      [
        [0.00, alpha(C.shadow, dark ? 0.29 : 0.23)],
        [0.34, alpha(C.shadow, dark ? 0.22 : 0.16)],
        [0.68, alpha(C.shadow, 0.06)],
        [1.00, alpha(C.shadow, 0)]
      ],

      "radial"
    )
  );

  oval(
    "shadow-contact",
    shadow,

    0,
    -2,

    174,
    82,

    paint(
      0,
      0,
      87,
      0,

      [
        [0.00, alpha(C.shadow, 0.28)],
        [0.51, alpha(C.shadow, 0.15)],
        [1.00, alpha(C.shadow, 0)]
      ],

      "radial"
    )
  );

  // ==========================================================
  // 02 — REBUILT FOOT
  // ==========================================================

  const footPoints =
    createFoot();

  function drawFoot(
    name: string,
    parent: string,
    rear: boolean
  ): void {
    path(
      `${name}-shell`,
      parent,

      footPoints,

      paint(
        -12,
        -11,
        10,
        18,

        [
          [0.00, rear ? C.leaf : C.leafLight],
          [0.26, C.leaf],
          [0.67, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {
        stroke: stroke()
      },

      true
    );

    // Soft toe highlights.
    //
    // Repositioned for the new continuous scalloped
    // underside rather than the old toe anchors.

    for (const x of [-16, 0, 16]) {
      const middle =
        x === 0;

      oval(
        `${name}-toe-light-${x}`,
        parent,

        x,

        middle
          ? 10.2
          : 6.8,

        middle
          ? 10
          : 7.4,

        middle
          ? 5.4
          : 4.4,

        solid(
          alpha(
            C.reflectedWarm,
            0.39
          )
        ),

        {
          rotation:
            x < 0
              ? -18
              : x > 0
                ? 18
                : 0
        }
      );
    }

    for (const side of [-1, 1] as const) {
      line(
        `${name}-web-${side}`,
        parent,

        openContour(
          (t) => v(
            side * (
              5.0 +
              3.1 * t +
              0.7 * Math.sin(PI * t)
            ),

            -0.5 +
            7.7 * t
          ),

          4
        ),

        C.mossDeep,
        W.fine,
        0.72
      );
    }

    line(
      `${name}-palm-light`,
      parent,

      openContour(
        (t) => {
          const u =
            2 * t - 1;

          return v(
            12 * u,

            -7.1 +
            2.3 * u * u
          );
        },

        6
      ),

      C.reflectedWarm,
      W.detail,
      0.64
    );
  }

  // ==========================================================
  // 03 — REBUILT HIND LEGS
  // ==========================================================

  const haunchPoints =
    createHaunch();

  // Paint both haunches before either hind foot.
  // This keeps the relative layering symmetric.

  for (const leg of legs) {
    const {
      side,
      suffix,
      haunch
    } = leg;

    path(
      `haunch-shell-${suffix}`,
      haunch,

      haunchPoints,

      paint(
        -17,
        -36,
        16,
        39,

        [
          [0.00, C.leafLight],
          [0.24, C.leaf],
          [0.60, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {},

      true
    );

    path(
      `haunch-lower-plane-${suffix}`,
      haunch,

      haunchPoints,

      paint(
        0,
        -8,
        7,
        39,

        [
          [0.00, alpha(C.mossShadow, 0)],
          [0.50, alpha(C.mossShadow, 0.10)],
          [1.00, alpha(C.mossShadow, 0.30)]
        ]
      )
    );

    oval(
      `haunch-glow-${suffix}`,
      haunch,

      side * 11,
      -22,

      25,
      13,

      paint(
        -6,
        -5,
        11,
        6,

        [
          [0.00, alpha(C.crownLight, 0.67)],
          [0.45, alpha(C.crownLight, 0.31)],
          [1.00, alpha(C.crownLight, 0)]
        ]
      ),

      {
        rotation: side * 24
      }
    );

    const crease = openContour(
      (t) =>
        v(
          19 +
          4.3 * Math.sin(PI * t),

          1 +
          23 * t
        ),

      8
    );

    line(
      `haunch-crease-${suffix}`,
      haunch,

      side > 0
        ? crease
        : mirror(crease),

      C.mossDeep,
      W.detail,
      0.72
    );

    const rim = openContour(
      (t) =>
        v(
          28 -
          9 * t * t,

          5 +
          24 * t
        ),

      8
    );

    line(
      `haunch-rim-${suffix}`,
      haunch,

      side > 0
        ? rim
        : mirror(rim),

      C.reflected,
      W.highlight,
      0.37
    );

    outline(
      `haunch-outline-${suffix}`,
      haunch,
      haunchPoints
    );
  }

  for (const leg of legs) {
    drawFoot(
      `hind-foot-${leg.suffix}`,
      leg.hindFoot,
      true
    );
  }

  // ==========================================================
  // 04 — REBUILT PRIMARY BODY
  // ==========================================================

  const bodyPoints =
    createBody();

  const bodyShell = path(
    "body-shell",
    body,

    bodyPoints,

    paint(
      -42,
      -91,
      36,
      74,

      [
        [0.00, C.crown],
        [0.23, C.leafLight],
        [0.46, C.leaf],
        [0.73, C.jade],
        [1.00, C.jadeDeep]
      ]
    ),

    {},

    true
  );

  path(
    "body-lower-plane",
    body,

    bodyPoints,

    paint(
      -3,
      -7,
      8,
      74,

      [
        [0.00, alpha(C.mossDeep, 0)],
        [0.44, alpha(C.mossDeep, 0.04)],
        [0.75, alpha(C.mossDeep, 0.17)],
        [1.00, alpha(C.mossShadow, 0.35)]
      ]
    )
  );

  path(
    "body-crown-light",
    body,

    bodyPoints,

    paint(
      -45,
      -94,
      8,
      -2,

      [
        [0.00, alpha(C.crownLight, 0.52)],
        [0.37, alpha(C.crownLight, 0.23)],
        [0.80, alpha(C.crownLight, 0.03)],
        [1.00, alpha(C.crownLight, 0)]
      ]
    )
  );

  oval(
    "forehead-soft-light",
    body,

    -6,
    -32,

    61,
    23,

    paint(
      -15,
      -5,
      27,
      11,

      [
        [0.00, alpha(C.crownLight, 0.47)],
        [0.40, alpha(C.crownLight, 0.19)],
        [1.00, alpha(C.crownLight, 0)]
      ]
    ),

    {
      rotation: -7
    }
  );

  // Derive the side highlight from the new outer curve.
  // Keep it inside the silhouette.

  for (const side of [-1, 1] as const) {
    line(
      `body-side-light-${side}`,
      body,

      openContour(
        (t) => {
          const u =
            2 * t - 1;

          return v(
            side * (
              80 -
              6.2 * u * u
            ),

            -20 +
            40 * t
          );
        },

        10
      ),

      side < 0
        ? C.reflectedWarm
        : C.reflected,

      W.highlight,
      0.46
    );
  }

  const markings: Array<[
    number,
    number,
    number,
    number,
    number,
    number
  ]> = [
    [-72, -10, 7.1, 5.1, -30, 0.26],
    [-76,   0, 4.8, 3.5, -18, 0.21],
    [-68,  13, 5.4, 3.9,  15, 0.17],

    [70,  -9, 6.5, 4.7, 24, 0.23],
    [76,   2, 4.9, 3.6, 29, 0.20],
    [67,  14, 4.2, 3.2, -13, 0.15]
  ];

  for (let i = 0; i < markings.length; i++) {
    const [
      x,
      y,
      w,
      h,
      rotation,
      opacity
    ] = markings[i];

    oval(
      `skin-mark-${i}`,
      body,

      x,
      y,
      w,
      h,

      solid(C.mossDeep),

      {
        rotation,
        opacity
      }
    );
  }

  outline(
    "body-outline",
    body,
    bodyPoints
  );

  // ==========================================================
  // 05 — REBUILT VOCAL POUCH
  // ==========================================================
  //
  // Draw a complete, independently expanding membrane.
  //
  // At full inflation its bottom extends near the level
  // of the feet. Its upper attachment remains fixed.
  //
  // The forearms move away from it, avoiding the previous
  // situation in which the expanding area was hidden.
  // ==========================================================

  const pouchPoints =
    createPouch();

  // Soft contact shadow around the membrane.

  path(
    "pouch-contact-shadow",
    throat,

    pouchPoints,

    paint(
      0,
      0,
      0,
      51,

      [
        [0.00, alpha(C.mossShadow, 0.14)],
        [0.45, alpha(C.mossShadow, 0.19)],
        [1.00, alpha(C.mossShadow, 0.34)]
      ]
    ),

    {
      y: 2.5,
      scaleX: 1.035,
      scaleY: 1.005
    }
  );

  path(
    "pouch-shell",
    throat,

    pouchPoints,

    paint(
      -18,
      2,
      13,
      50,

      [
        [0.00, C.throatLight],
        [0.28, C.throatCream],
        [0.62, C.throatMid],
        [1.00, C.throatDeep]
      ]
    ),

    {
      stroke: stroke(
        alpha(C.ink, 0.66),
        W.membrane
      )
    },

    true
  );

  path(
    "pouch-lower-volume",
    throat,

    pouchPoints,

    paint(
      0,
      15,
      6,
      50,

      [
        [0.00, alpha(C.throatRim, 0)],
        [0.47, alpha(C.throatRim, 0.03)],
        [0.80, alpha(C.throatRim, 0.13)],
        [1.00, alpha(C.throatRim, 0.26)]
      ]
    )
  );

  // Broad membrane illumination.

  oval(
    "pouch-glow",
    pouchLight,

    -11,
    18,

    45,
    21,

    paint(
      -11,
      -6,
      18,
      9,

      [
        [0.00, alpha(C.white, 0.77)],
        [0.42, alpha(C.white, 0.31)],
        [1.00, alpha(C.white, 0)]
      ]
    ),

    {
      rotation: -11
    }
  );

  line(
    "pouch-specular",
    pouchLight,

    openContour(
      (t) => {
        const a =
          -2.48 +
          0.99 * t;

        return v(
          29 * Math.cos(a),

          26 +
          17 * Math.sin(a)
        );
      },

      8
    ),

    C.white,
    W.highlight,
    0.59
  );

  line(
    "pouch-lower-fold",
    throat,

    openContour(
      (t) => {
        const u =
          2 * t - 1;

        return v(
          23 * u,

          42 -
          7.5 * u * u
        );
      },

      8
    ),

    C.throatRim,
    W.fine,
    0.40
  );

  // Small internal reflected light at the lower edge.

  line(
    "pouch-reflected-rim",
    throat,

    openContour(
      (t) => {
        const u =
          2 * t - 1;

        return v(
          19 * u,

          46 -
          4.4 * u * u
        );
      },

      8
    ),

    C.reflectedWarm,
    W.detail,
    0.32
  );

  // ==========================================================
  // 06 — REBUILT FOREARMS
  // ==========================================================

  const forearmPoints =
    createForearm();

  for (const leg of legs) {
    const {
      side,
      suffix,
      forearm
    } = leg;

    // Contact shading follows the independently
    // solved arm rather than the deformed body.

    oval(
      `forearm-contact-${suffix}`,
      forearm,

      side * -2.0,
      20,

      28,
      49,

      paint(
        0,
        -24,
        0,
        24,

        [
          [0.00, alpha(C.mossDeep, 0)],
          [0.45, alpha(C.mossDeep, 0.10)],
          [1.00, alpha(C.mossDeep, 0.24)]
        ]
      )
    );

    path(
      `forearm-shell-${suffix}`,
      forearm,

      forearmPoints,

      paint(
        -9,
        -6,
        8,
        46,

        [
          [0.00, C.leafLight],
          [0.28, C.leaf],
          [0.68, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {
        stroke: stroke()
      },

      true
    );

    const armLight = openContour(
      (t) =>
        v(
          -7.0 -
          1.2 * Math.sin(PI * t),

          3 +
          27 * t
        ),

      8
    );

    line(
      `forearm-highlight-${suffix}`,
      forearm,

      side < 0
        ? armLight
        : mirror(armLight),

      C.reflectedWarm,
      W.highlight,
      0.62
    );

    const fold = openContour(
      (t) => {
        const u =
          2 * t - 1;

        return v(
          5.4 * u,

          35 -
          1.9 * u * u
        );
      },

      6
    );

    line(
      `forearm-wrist-fold-${suffix}`,
      forearm,

      fold,

      C.mossDeep,
      W.fine,
      0.38
    );
  }

  for (const leg of legs) {
    drawFoot(
      `fore-foot-${leg.suffix}`,
      leg.foreFoot,
      false
    );
  }

  // ==========================================================
  // 07 — CHEEKS
  // ==========================================================

  const cheekGroups: Array<{
    side: Side;
    node: string;
  }> = [];

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0
        ? "L"
        : "R";

    const cheek = group(
      `cheek-${suffix}`,
      body,

      pose(
        side * 59,
        2,
        side * -12
      )
    );

    cheekGroups.push({
      side,
      node: cheek
    });

    oval(
      `cheek-color-${suffix}`,
      cheek,

      0,
      0,

      24,
      16,

      paint(
        -2,
        -1,
        12,
        0,

        [
          [0.00, alpha(C.blush, 0.91)],
          [0.43, alpha(C.blush, 0.72)],
          [0.75, alpha(C.blushDeep, 0.28)],
          [1.00, alpha(C.blushDeep, 0)]
        ],

        "radial"
      )
    );

    oval(
      `cheek-light-${suffix}`,
      cheek,

      -2.5,
      -2.0,

      10.2,
      3.8,

      solid(
        alpha(C.blushLight, 0.65)
      ),

      {
        rotation: -12
      }
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `cheek-freckle-${suffix}-${i}`,
        cheek,

        -5 + i * 4.5,

        2.2 +
        (i === 1 ? 1.0 : 0),

        i === 1 ? 1.9 : 1.5,
        i === 1 ? 1.9 : 1.5,

        solid(
          alpha(C.blushDeep, 0.45)
        )
      );
    }
  }

  // ==========================================================
  // 08 — EYES
  //
  // The original golden-eye identity is retained.
  // Their circular and elliptical parts already use
  // four-vertex cubic construction.
  // ==========================================================

  for (const eye of eyes) {
    const {
      side,
      suffix,
      socket,
      aperture,
      gaze,
      lid
    } = eye;

    oval(
      `eye-skin-rim-${suffix}`,
      socket,

      0,
      0,

      44,
      49,

      paint(
        -10,
        -24,
        10,
        24,

        [
          [0.00, C.crownLight],
          [0.35, C.crown],
          [1.00, C.leaf]
        ]
      )
    );

    oval(
      `eye-sclera-${suffix}`,
      aperture,

      0,
      0,

      39,
      43,

      paint(
        -11,
        -18,
        12,
        21,

        [
          [0.00, C.white],
          [0.43, C.sclera],
          [0.82, "#EEF2D9"],
          [1.00, C.scleraShade]
        ]
      ),

      {
        stroke: stroke(
          C.ink,
          W.face
        )
      }
    );

    oval(
      `iris-rim-${suffix}`,
      gaze,

      0,
      0.7,

      29.2,
      33.2,

      paint(
        -5,
        -15,
        7,
        16,

        [
          [0.00, C.irisGold],
          [0.46, C.irisAmber],
          [1.00, C.irisDeep]
        ]
      )
    );

    oval(
      `iris-core-${suffix}`,
      gaze,

      0,
      0.4,

      26.6,
      30.4,

      paint(
        -7,
        -14,
        8,
        15,

        [
          [0.00, C.irisLight],
          [0.36, C.irisGold],
          [0.76, C.irisAmber],
          [1.00, C.irisDeep]
        ]
      )
    );

    for (let i = 0; i < 12; i++) {
      const t =
        -PI / 2 +
        i * TAU / 12;

      const a = v(
        Math.cos(t) * 11.4,

        0.5 +
        Math.sin(t) * 13.4
      );

      const b = v(
        Math.cos(t) * 9.3,

        0.5 +
        Math.sin(t) * 10.7
      );

      const direction =
        angle(sub(b, a));

      line(
        `iris-ray-${suffix}-${i}`,
        gaze,

        [
          smooth(
            a.x,
            a.y,
            direction,
            0.6
          ),

          smooth(
            b.x,
            b.y,
            direction,
            0.6
          )
        ],

        i % 3 === 0
          ? C.irisLight
          : C.irisDeep,

        0.70,

        i % 3 === 0
          ? 0.43
          : 0.23
      );
    }

    // Characteristic horizontal amphibian pupil.

    oval(
      `pupil-${suffix}`,
      gaze,

      0,
      0.1,

      24.0,
      14.8,

      paint(
        0,
        -7.4,
        0,
        7.4,

        [
          [0.00, C.pupilDark],
          [0.65, C.pupilDark],
          [1.00, C.pupilMid]
        ]
      ),

      {
        stroke: stroke(
          C.pupilDark,
          0.85
        )
      }
    );

    oval(
      `pupil-reflection-${suffix}`,
      gaze,

      2.8,
      4.9,

      10.2,
      2.7,

      solid(
        alpha(C.reflectedWarm, 0.22)
      ),

      {
        rotation: -7
      }
    );

    oval(
      `eye-shine-main-${suffix}`,
      gaze,

      -5.7,
      -4.1,

      7.1,
      5.2,

      solid(C.white),

      {
        rotation: -18
      }
    );

    oval(
      `eye-shine-secondary-${suffix}`,
      gaze,

      5.0,
      3.8,

      3.0,
      2.8,

      solid(
        alpha(C.white, 0.84)
      )
    );

    oval(
      `iris-shine-${suffix}`,
      gaze,

      -7.7,
      -10.7,

      3.3,
      2.2,

      solid(
        alpha(C.white, 0.65)
      ),

      {
        rotation: -24
      }
    );

    line(
      `eye-dome-light-${suffix}`,
      socket,

      openContour(
        (t) => {
          const a =
            -2.35 +
            0.82 * t;

          return v(
            24 * Math.cos(a),

            26 * Math.sin(a)
          );
        },

        8
      ),

      C.crownLight,
      W.highlight,
      0.74
    );

    // Closed eyelid:
    // a clean, continuous, slightly concave arc.

    line(
      `closed-eyelid-${suffix}`,
      lid,

      openContour(
        (t) => {
          const u =
            2 * t - 1;

          return v(
            16.8 * u,

            3.7 -
            4.4 * u * u
          );
        },

        10
      ),

      C.ink,
      W.eyelid
    );

    oval(
      `nostril-${suffix}`,
      body,

      side * 10.0,
      -18.0,

      4.5,
      2.7,

      solid(C.mossDeep),

      {
        rotation: side * -20,
        opacity: 0.84
      }
    );

    oval(
      `nostril-light-${suffix}`,
      body,

      side * 10.0 - 0.4,
      -19.7,

      3.0,
      1.1,

      solid(
        alpha(C.crownLight, 0.73)
      ),

      {
        rotation: side * -20
      }
    );
  }

  // ==========================================================
  // 09 — REBUILT SMILE
  // ==========================================================
  //
  // Single continuous smile.
  //
  // The previous separate mouth-corner strokes are
  // removed, eliminating their visible connection.
  //
  // The polynomial term steepens the ends smoothly.
  // ==========================================================

  const smilePoints = openContour(
    (t) => {
      const u =
        2 * t - 1;

      return v(
        49 * u,

        10.0 *
        (
          1 -
          0.73 * u * u -
          0.27 * Math.pow(u, 6)
        )
      );
    },

    20
  );

  line(
    "lower-lip-light",
    smileGroup,

    openContour(
      (t) => {
        const u =
          2 * t - 1;

        return v(
          25 * u,

          14.0 -
          2.3 * u * u
        );
      },

      10
    ),

    C.throatLight,
    W.highlight,
    0.55
  );

  line(
    "smile",
    smileGroup,

    smilePoints,

    C.ink,
    W.face
  );

  // Mouth cavity is painted above the central smile.
  // This masks the underlying center line during the
  // tongue flick.

  oval(
    "mouth-cavity",
    mouth,

    0,
    0,

    36,
    18,

    paint(
      -4,
      -9,
      4,
      9,

      [
        [0.00, C.mouth],
        [1.00, C.mouthDeep]
      ]
    ),

    {
      stroke: stroke(
        C.ink,
        W.face
      )
    }
  );

  // ==========================================================
  // 10 — REBUILT TONGUE
  // ==========================================================

  const tonguePoints =
    createTongue();

  path(
    "tongue-shell",
    tongue,

    tonguePoints,

    paint(
      -5,
      -5,
      5,
      30,

      [
        [0.00, C.tongueDeep],
        [0.27, C.tongue],
        [0.65, "#F4AEAA"],
        [1.00, C.tongue]
      ]
    ),

    {
      stroke: stroke(
        C.ink,
        W.face
      )
    }
  );

  line(
    "tongue-center-fold",
    tongue,

    openContour(
      (t) =>
        v(
          -0.55 *
          Math.sin(PI * t),

          2 +
          17 * t
        ),

      8
    ),

    C.tongueDeep,
    W.fine,
    0.65
  );

  oval(
    "tongue-tip-light",
    tongue,

    -1.8,
    23,

    7.8,
    5.8,

    solid(
      alpha(C.tongueLight, 0.77)
    ),

    {
      rotation: -17
    }
  );

  // ==========================================================
  // 11 — PRIMARY MOTION
  // ==========================================================

  drive(
    motion,

    (f) => {
      const state =
        bodyState(f);

      return pose(
        state.x,
        state.y
      );
    }
  );

  drive(
    bodyPivot,

    (f) => {
      const state =
        bodyState(f);

      return pose(
        0,
        BODY_PIVOT,

        state.rotation,

        state.sx,
        state.sy
      );
    }
  );

  // ==========================================================
  // 12 — LEG MOTION
  // ==========================================================

  for (const leg of legs) {
    drive(
      leg.haunch,

      (f) => haunchPose(
        f,
        leg.side
      )
    );

    drive(
      leg.hindFoot,

      (f) => hindFootPose(
        f,
        leg.side
      )
    );

    drive(
      leg.forearm,

      (f) => forearmPose(
        f,
        leg.side
      )
    );

    drive(
      leg.foreFoot,

      (f) => foreFootPose(
        f,
        leg.side
      )
    );
  }

  // ==========================================================
  // 13 — VOCAL MEMBRANE MOTION
  // ==========================================================

  drive(
    throat,
    pouchPose
  );

  drive(
    pouchLight,

    (f) => {
      const voice =
        croak(f - 2);

      return pose(
        -0.4 * voice,
        -0.8 * voice,

        -1.8 * voice,

        1 +
        0.07 * voice,

        1 +
        0.09 * voice,

        0.76 +
        0.24 * voice
      );
    }
  );

  // ==========================================================
  // 14 — EXPRESSIVE CHEEK MOTION
  // ==========================================================

  for (const cheek of cheekGroups) {
    const side =
      cheek.side;

    drive(
      cheek.node,

      (f) => {
        const voice =
          croak(f - 1);

        const pressure =
          load(f);

        const tongue =
          tongueExtension(f);

        return pose(
          side * (
            59 +
            1.3 * voice -
            1.4 * pressure
          ),

          2 +
          1.5 * pressure,

          side * (
            -12 -
            3 * pressure
          ),

          1 +
          0.10 * voice +
          0.09 * pressure,

          1 -
          0.08 * pressure,

          clamp(
            0.87 +
            0.09 * voice +
            0.04 * tongue,

            0,
            1
          )
        );
      }
    );
  }

  // ==========================================================
  // 15 — EYE SECONDARY MOTION
  // ==========================================================

  for (const eye of eyes) {
    const {
      side,
      socket,
      aperture,
      gaze,
      lid
    } = eye;

    const lag =
      side < 0 ? 0 : 2;

    drive(
      socket,

      (f) => {
        const release = bump(
          f,
          124 + lag,
          134 + lag,
          150 + lag
        );

        const recoil = bump(
          f,
          168 + lag,
          178 + lag,
          194 + lag
        );

        return pose(
          side * 47,

          -58 +

          0.8 * load(f) -

          1.1 * release +

          1.2 * recoil,

          side * (
            0.7 * release -
            0.5 * recoil
          )
        );
      }
    );

    drive(
      aperture,

      (f) => {
        const closed =
          blinkClosure(f, side);

        const narrow =
          0.13 * load(f);

        const visible =
          1 -

          smoothstep(
            (closed - 0.70) /
            0.30
          );

        const height =
          clamp(
            (1 - narrow) *
            (1 - 0.955 * closed),

            0.045,
            1
          );

        return pose(
          0,

          0.9 * closed,

          0,

          1 +
          0.025 * closed,

          height,

          visible
        );
      }
    );

    drive(
      lid,

      (f) => {
        const closed =
          blinkClosure(f, side);

        return pose(
          0,
          0.7 * closed,

          0,

          1,
          1,

          smoothstep(
            (closed - 0.70) /
            0.30
          )
        );
      }
    );

    drive(
      gaze,

      (f) => {
        const x = scalar(
          f,

          [
            [0, 0],

            [7, 0, "decelerate"],

            [18, -1.7],

            [30, -1.5],

            [43, 0],

            [58, 0.7],

            [72, 0.35],

            [95, 0],

            [118, 0.5],

            [135, 0],

            [166, 0],

            [202, 0, "decelerate"],

            [214, 1.9],

            [222, 1.8],

            [236, 0],

            [BASE, 0]
          ]
        );

        const y = scalar(
          f,

          [
            [0, 0],

            [18, 0.8],

            [44, 0],

            [72, 1.2],

            [94, 0.3],

            [118, -0.9],

            [130, -1.35],

            [145, -0.6],

            [157, 1.3],

            [166, 0.9],

            [187, 0],

            [216, 0.6],

            [236, 0],

            [BASE, 0]
          ]
        );

        return pose(
          x,
          y
        );
      }
    );
  }

  // ==========================================================
  // 16 — MOUTH AND TONGUE
  // ==========================================================

  drive(
    smileGroup,

    (f) => {
      const voice =
        croak(f);

      const pressure =
        load(f);

      const opening =
        mouthOpening(f);

      return pose(
        0,

        3.5 +
        0.3 * voice,

        0,

        1 +
        0.035 * voice -
        0.025 * pressure,

        1 +
        0.16 * voice -
        0.17 * pressure -
        0.08 * opening
      );
    }
  );

  drive(
    mouth,

    (f) => {
      const opening =
        mouthOpening(f);

      return pose(
        0,
        13.5,

        0,

        0.86 +
        0.14 * opening,

        0.10 +
        0.90 * opening,

        smoothstep(
          opening / 0.24
        )
      );
    }
  );

  drive(
    tongue,

    (f) => {
      const extension =
        tongueExtension(f);

      const follow = bump(
        f,
        213,
        219,
        227
      );

      return pose(
        1.6 * extension,
        13.5,

        -18 -
        15 * extension -
        4 * follow,

        0.76 +
        0.24 * extension,

        0.05 +
        0.95 * extension,

        smoothstep(
          extension / 0.18
        )
      );
    }
  );

  // ==========================================================
  // 17 — GROUND SHADOW RESPONSE
  // ==========================================================

  drive(
    shadow,

    (f) => {
      const height =
        flight(f);

      return pose(
        0,
        94,

        0,

        1 +

        0.095 * height +

        0.035 * load(f) +

        0.040 * impact(f),

        0.14 +

        0.043 * height -

        0.009 * impact(f),

        clamp(
          1 -
          0.52 * height,

          0,
          1
        )
      );
    }
  );

  // ==========================================================
  // 18 — STRUCTURAL VALIDATION
  // ==========================================================

  for (const shape of shapeMap.values()) {
    const points =
      shape.points;

    if (
      shape.type !== "polygon" ||
      !points ||
      points.length < 2
    ) {
      throw new Error(
        `Frog: invalid cubic path ${shape.id}`
      );
    }

    if (
      shape.closed !== false &&

      points.length !== 4 &&

      (
        points.length < 8 ||
        points.length % 2 !== 0
      )
    ) {
      throw new Error(
        `Frog: invalid closed contour count ${shape.id}`
      );
    }

    for (const point of points) {
      const cubic =
        point.cubic;

      if (
        !Number.isFinite(point.x) ||

        !Number.isFinite(point.y) ||

        point.radius !== undefined ||

        !cubic ||

        !Number.isFinite(cubic.rotation) ||

        cubic.distance === undefined ||

        !Number.isFinite(cubic.distance) ||

        cubic.distance <= 0 ||

        cubic.inRotation !== undefined ||

        cubic.inDistance !== undefined ||

        cubic.outDistance !== undefined
      ) {
        throw new Error(
          `Frog: invalid mirrored cubic ${shape.id}`
        );
      }
    }
  }

  const verifiedTrackIds =
    new Set<string>();

  for (const track of tracks) {
    const label =
      `${track.target}.${track.property}`;

    if (
      verifiedTrackIds.has(label)
    ) {
      throw new Error(
        `Frog: duplicate emitted track ${label}`
      );
    }

    verifiedTrackIds.add(label);

    if (!groupMap.has(track.target)) {
      throw new Error(
        `Frog: unknown animation target ${label}`
      );
    }

    const keys =
      track.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `Frog: insufficient animation keys ${label}`
      );
    }

    const first =
      keys[0];

    const last =
      keys[keys.length - 1];

    if (
      first.frame !== 0 ||

      last.frame !== duration ||

      first.value === undefined ||

      last.value === undefined ||

      first.value !== last.value
    ) {
      throw new Error(
        `Frog: discontinuous loop ${label}`
      );
    }

    let previous =
      -1;

    for (const key of keys) {
      if (
        !Number.isInteger(key.frame) ||

        key.frame <= previous ||

        key.frame < 0 ||

        key.frame > duration ||

        key.value === undefined ||

        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Frog: invalid animation key ${label}`
        );
      }

      if (
        track.property === "opacity" &&

        (
          key.value < 0 ||
          key.value > 1
        )
      ) {
        throw new Error(
          `Frog: opacity out of range ${label}`
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY"
        ) &&

        key.value <= 0
      ) {
        throw new Error(
          `Frog: scale out of range ${label}`
        );
      }

      previous =
        key.frame;
    }
  }

  // ==========================================================
  // 19 — TRANSFORMED GEOMETRY VALIDATION
  // ==========================================================
  //
  // For each emitted integer-frame pose:
  //
  //   1. Resolve the complete group hierarchy.
  //
  //   2. Transform every cubic anchor and control handle.
  //
  //   3. Use the control-point convex hull as a conservative
  //      enclosure of each rendered cubic path.
  //
  //   4. Expand the enclosure for the transformed stroke.
  //
  //   5. Compute a guaranteed lower bound on the character's
  //      height from actual transformed curve anchors.
  //
  // The shadow is checked for canvas overflow but excluded
  // from the character's minimum-height calculation.
  //
  // No clipping is used to conceal overflowing geometry.
  // ==========================================================

  function groupPoseAt(
    groupId: string,
    frame: number
  ): Pose {
    const motion =
      groupMotion.get(groupId);

    if (motion) {
      return motion[frame];
    }

    const group =
      groupMap.get(groupId);

    if (!group) {
      throw new Error(
        `Frog: missing group pose ${groupId}`
      );
    }

    return pose(
      group.x,
      group.y,
      group.rotation ?? 0,
      group.scaleX ?? 1,
      group.scaleY ?? 1,
      group.opacity ?? 1
    );
  }

  type WorldNode = {
    matrix: Matrix;
    opacity: number;
  };

  function worldAt(
    node: string,
    frame: number,
    cache: Map<string, WorldNode>
  ): WorldNode {
    if (node === "root") {
      return {
        matrix: identity(),
        opacity: 1
      };
    }

    const cached =
      cache.get(node);

    if (cached) {
      return cached;
    }

    const group =
      groupMap.get(node);

    if (!group) {
      throw new Error(
        `Frog: missing world node ${node}`
      );
    }

    const parent = worldAt(
      group.parent ?? "root",
      frame,
      cache
    );

    const p =
      groupPoseAt(node, frame);

    const result: WorldNode = {
      matrix: multiply(
        parent.matrix,
        poseMatrix(p)
      ),

      opacity:
        parent.opacity *
        p.opacity
    };

    cache.set(
      node,
      result
    );

    return result;
  }

  function transformedPath(
    shape: ShapeSpec,
    world: Matrix
  ): {
    hull: Bounds;
    anchors: Bounds;
  } {
    const local = matrix(
      shape.x,
      shape.y,
      shape.rotation ?? 0,
      shape.scaleX ?? 1,
      shape.scaleY ?? 1
    );

    const m =
      multiply(world, local);

    const hull =
      bounds();

    const anchorBounds =
      bounds();

    const points =
      shape.points!;

    for (let i = 0; i < points.length; i++) {
      const point =
        points[i];

      const cubic =
        point.cubic!;

      const anchor =
        v(point.x, point.y);

      const handle = polar(
        cubic.rotation,

        cubic.distance!
      );

      const incoming =
        sub(anchor, handle);

      const outgoing =
        add(anchor, handle);

      const p =
        transform(m, anchor);

      include(
        anchorBounds,
        p
      );

      include(
        hull,
        p
      );

      // Open-path endpoint handles that are not used
      // by a cubic segment are excluded.

      if (
        shape.closed !== false ||
        i > 0
      ) {
        include(
          hull,
          transform(m, incoming)
        );
      }

      if (
        shape.closed !== false ||
        i < points.length - 1
      ) {
        include(
          hull,
          transform(m, outgoing)
        );
      }
    }

    if (shape.stroke) {
      const radius =
        shape.stroke.thickness / 2;

      const paddingX =
        radius *
        Math.hypot(
          m.xx,
          m.xy
        );

      const paddingY =
        radius *
        Math.hypot(
          m.yx,
          m.yy
        );

      hull.minX -= paddingX;
      hull.maxX += paddingX;

      hull.minY -= paddingY;
      hull.maxY += paddingY;
    }

    return {
      hull,
      anchors: anchorBounds
    };
  }

  let minimumHeight =
    Infinity;

  let minimumHeightFrame =
    0;

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const cache =
      new Map<string, WorldNode>();

    const silhouette =
      bounds();

    for (const shape of shapeMap.values()) {
      const parent = worldAt(
        shape.parent ?? "root",
        f,
        cache
      );

      const opacity =
        parent.opacity *
        (shape.opacity ?? 1);

      if (opacity <= 0.000001) {
        continue;
      }

      const transformed =
        transformedPath(
          shape,
          parent.matrix
        );

      const b =
        transformed.hull;

      if (
        b.minX < -CANVAS_LIMIT - 0.0001 ||

        b.maxX > CANVAS_LIMIT + 0.0001 ||

        b.minY < -CANVAS_LIMIT - 0.0001 ||

        b.maxY > CANVAS_LIMIT + 0.0001
      ) {
        throw new Error(
          "Frog: transformed path exceeds canvas " +

          `${shape.id} at frame ${f}: ` +

          JSON.stringify(b)
        );
      }

      if (
        silhouetteIds.has(shape.id)
      ) {
        unionBounds(
          silhouette,
          transformed.anchors
        );
      }
    }

    const height =
      silhouette.maxY -
      silhouette.minY;

    if (height < minimumHeight) {
      minimumHeight =
        height;

      minimumHeightFrame =
        f;
    }

    if (
      !Number.isFinite(height) ||
      height < MIN_HEIGHT
    ) {
      throw new Error(
        "Frog: silhouette height below 55% " +

        `at frame ${f}: ${round(height)}px`
      );
    }
  }

  if (
    minimumHeight < MIN_HEIGHT
  ) {
    throw new Error(
      "Frog: minimum height regression " +

      `at frame ${minimumHeightFrame}`
    );
  }

  // ==========================================================
  // 20 — CONTACT REGRESSION
  // ==========================================================
  //
  // Verify that all four foot centers retain their
  // contact coordinates throughout grounded intervals.
  //
  // Lateral body movement is zero during anticipation.
  // Small post-landing lateral recovery is evaluated
  // separately from the local foot contact test.
  // ==========================================================

  const CONTACT_EPSILON =
    0.00001;

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const t =
      sourceFrame(f);

    const grounded =
      t <= TAKEOFF ||
      t >= LANDING;

    if (!grounded) {
      continue;
    }

    for (const leg of legs) {
      const hind =
        groupPoseAt(
          leg.hindFoot,
          f
        );

      const fore =
        groupPoseAt(
          leg.foreFoot,
          f
        );

      if (
        Math.abs(
          hind.y - GROUND_Y
        ) > CONTACT_EPSILON ||

        Math.abs(
          fore.y - GROUND_Y
        ) > CONTACT_EPSILON ||

        Math.abs(
          hind.x -
          leg.side * 82
        ) > CONTACT_EPSILON ||

        Math.abs(
          fore.x -
          leg.side * 46
        ) > CONTACT_EPSILON
      ) {
        throw new Error(
          `Frog: grounded foot drift at frame ${f}`
        );
      }
    }
  }

  // ==========================================================
  // 21 — MOTION CONTRAST REGRESSION
  // ==========================================================
  //
  // Explicitly test the two review times that exposed the
  // previous implementation's main weakness.
  //
  // f18 / t0.3:
  //   fully inflated throat.
  //
  // f72 / t1.2:
  //   visibly compressed preparation pose.
  //
  // These are canonical source frames at speed = 1.
  // ==========================================================

  const expanded =
    pouchPose(18);

  const compressed =
    pouchPose(72);

  const expandedBody =
    bodyState(18);

  const compressedBody =
    bodyState(72);

  // For identical local pouch geometry, area changes
  // according to the determinant of its linear transform.

  const expandedAreaFactor =
    expanded.scaleX *
    expanded.scaleY *

    expandedBody.sx *
    expandedBody.sy;

  const compressedAreaFactor =
    compressed.scaleX *
    compressed.scaleY *

    compressedBody.sx *
    compressedBody.sy;

  const pouchAreaRatio =
    expandedAreaFactor /
    compressedAreaFactor;

  // The fully expanded pouch must have at least twice
  // the geometric area of the compressed review pose.
  //
  // This measures the membrane geometry, not its
  // pixel-visible area after foreground occlusion.

  if (
    pouchAreaRatio < 2.0
  ) {
    throw new Error(
      "Frog: insufficient vocal pouch contrast " +

      `${round(pouchAreaRatio)}x`
    );
  }

  const expandedHeight =
    50 *
    expanded.scaleY *
    expandedBody.sy;

  const compressedHeight =
    50 *
    compressed.scaleY *
    compressedBody.sy;

  if (
    expandedHeight -
    compressedHeight < 28
  ) {
    throw new Error(
      "Frog: vocal pouch vertical change is too small"
    );
  }

  // Compare crown position under the complete body
  // squash transform.

  const shell =
    shapeMap.get(bodyShell);

  if (!shell?.points) {
    throw new Error(
      "Frog: missing primary shell"
    );
  }

  const neutralCrown =
    Math.min(
      ...shell.points.map((p) => p.y)
    );

  const expandedCrown =
    bodyLandmark(
      18,
      0,
      neutralCrown
    );

  const compressedCrown =
    bodyLandmark(
      72,
      0,
      neutralCrown
    );

  const crownDrop =
    compressedCrown.y -
    expandedCrown.y;

  // t1.2 must lower the crown by at least 30 canonical
  // pixels relative to t0.3.

  if (
    crownDrop < 30
  ) {
    throw new Error(
      "Frog: insufficient anticipation displacement " +

      `${round(crownDrop)}px`
    );
  }

  // Rear knee compression should be clearly visible.

  for (const side of [-1, 1] as const) {
    const neutralLeg =
      haunchPose(18, side);

    const loadedLeg =
      haunchPose(72, side);

    if (
      loadedLeg.y -
      neutralLeg.y < 8
    ) {
      throw new Error(
        "Frog: insufficient rear knee lowering"
      );
    }

    if (
      Math.abs(
        loadedLeg.rotation -
        neutralLeg.rotation
      ) < 16
    ) {
      throw new Error(
        "Frog: insufficient rear knee folding"
      );
    }

    const extendedArm =
      forearmPose(18, side);

    const foldedArm =
      forearmPose(72, side);

    if (
      foldedArm.scaleY >=
      extendedArm.scaleY * 0.85
    ) {
      throw new Error(
        "Frog: insufficient forearm compression"
      );
    }
  }

  if (
    duration < 240 ||
    duration > 300
  ) {
    throw new Error(
      "Frog: animation duration outside required range"
    );
  }

  // ==========================================================
  // 22 — REVIEW TARGETS
  // ==========================================================
  //
  // The following are design targets, not scores based
  // on an already-rendered r2 result.
  //
  // (1) Smooth contours             >= 4.5 / 5
  // (2) Attachment integrity        >= 4.5 / 5
  // (3) Character height            >= 4.5 / 5
  // (4) Expressive face             >= 4.5 / 5
  // (5) Natural motion              >= 4.5 / 5
  // (6) Distinct silhouette         >= 4.5 / 5
  //
  // Review at speed = 1:
  //
  // f000 / t0.000:
  //   Neutral frog.
  //
  // f018 / t0.300:
  //   Fully inflated vocal pouch.
  //   Front arms spread to reveal the membrane.
  //
  // f049 / t0.817:
  //   First closed-eye pose.
  //
  // f072 / t1.200:
  //   Deep first anticipation.
  //   Pouch deflated, crown visibly lowered,
  //   knees folded and feet planted.
  //
  // f094 / t1.567:
  //   Slight pressure release before final compression.
  //
  // f118 / t1.967:
  //   Maximum stored pressure.
  //
  // f130 / t2.167:
  //   Vertical stretch and delayed foot release.
  //
  // f145 / t2.417:
  //   Ballistic apex.
  //
  // f166 / t2.767:
  //   Ground contact.
  //
  // f174 / t2.900:
  //   Delayed maximum landing squash.
  //
  // f187 / t3.117:
  //   First elastic rebound.
  //
  // f216 / t3.600:
  //   Maximum tongue extension.
  //
  // f259 / t4.317:
  //   Final irregular blink.
  //
  // f288 / t4.800:
  //   Exact loop endpoint.
  //
  // Required next verification:
  //   Render all of the above poses in the actual Rive
  //   runtime and inspect continuous playback.
  //
  //   Specifically check the newly generated toe lobes,
  //   eye-turret transitions, haunch curvature, membrane
  //   visibility and the attachment of the front arms.
  //
  //   Run the same tests at both duration limits.
  //
  // No runtime rendering claim is made by these
  // geometric assertions alone.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
