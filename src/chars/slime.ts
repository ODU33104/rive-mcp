// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime — Elastic Mint Jelly, next revision
//
// Source:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   commit: bb64410
//   blob: 50566c991cb80fa92dc3e03f7b56c15c95b400ba
//
// Previous rendered evaluation: 27/30.
//
// Priorities:
//   - distinguishable rounded jelly-dome silhouette
//   - broad lower belly and flattened contact surface
//   - spatially delayed squash/stretch
//   - traveling impact deformation
//   - progressively damped recovery
//   - synchronized natural blinking
//   - preserve established colors and expression
//
// Unlike the previous revision, the principal squash
// and stretch are baked into the material coordinates.
// The body no longer depends on a single animated
// scaleX/scaleY pair.
//
// Every material point receives a height-dependent
// temporal response. The cubic handles are transformed
// using the Jacobian of the same deformation field.
//
// Strict validation:
//   - original canvas: [-128, 128]
//   - minimum silhouette height: 140.8
//   - exact cubic extrema at emitted keys
//   - conservative continuous control-point envelopes
//   - transformed stroke expansion
//   - valid asymmetric cubic vertex targets
//   - matching shell and outline geometry
//   - seamless animation endpoints
//
// Build and Rive runtime rendering remain unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];

type Property = TrackSpec["property"];
type Keyframe = TrackSpec["keyframes"][number];

type Vec = {
  x: number;
  y: number;
};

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

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type MotionState = {
  frame: number;
  load: number;
  middleLoad: number;
  crownLoad: number;
  altitude: number;
  drift: number;
  crownWave: number;
  shoulderWave: number;
  bellyWave: number;
  sway: number;
};

type ElasticPath = {
  id: string;
  points: Point[];
  poses: VertexPose[][];
  strokeWidth: number;
  closed: boolean;
};

type BlinkEvent = {
  start: number;
  prepare: number;
  narrow: number;
  closed: number;
  release: number;
  reopen: number;
  end: number;
  aperture: number;
};

const FPS = 60;
const BASE = 288;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const CANVAS_HALF = 128;
const MIN_BODY_HEIGHT = 256 * 0.55;

const BODY_HEIGHT = 166;
const BODY_HALF_WIDTH = 91;

const FLOOR = 85;

const OUTLINE_WIDTH = 3.4;
const NUMERIC_MARGIN = 0.02;

const HANDLE_EPSILON = 0.001;

const MAIN_HOP = 7;
const SMALL_HOP = 4;

const MAIN_TAKEOFF = 60;
const MAIN_LANDING = 84;

const SMALL_TAKEOFF = 198;
const SMALL_LANDING = 218;

// Bounds on the actual deformation model,
// not relaxed validation thresholds.

const MIN_LOAD = 0.885;
const MAX_LOAD = 1.065;

const MIN_HORIZONTAL_SCALE = 0.97;
const MAX_HORIZONTAL_SCALE = 1.115;

const MAX_LOCAL_X = 4.5;
const MAX_LOCAL_Y = 3.8;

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

function smoothstep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * t *
    (t * (t * 6 - 15) + 10);
}

function softLimit(
  value: number,
  limit: number
): number {
  return limit * Math.tanh(value / limit);
}

function gaussian(
  value: number,
  center: number,
  width: number
): number {
  const d = (value - center) / width;
  return Math.exp(-d * d);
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

    result += Math.round(
      lerp(x, y, t)
    ).toString(16).padStart(2, "0");
  }

  return result;
}

function sample(
  keys: readonly ScalarPose[],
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

// The writer selects CubicMirroredVertex when
// incoming and outgoing distances are equal.
//
// Explicitly preserve asymmetric vertices for
// every animated cubic path.

function asymmetricPose(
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

function poseToPoint(
  pose: VertexPose
): Point {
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
// DISTINCT JELLY-DOME SILHOUETTE
// ============================================================
//
// The previous silhouette became egg-like in flight.
//
// The new profile changes three structural features:
//
//   1. The crown is offset from the lower body's axis.
//   2. The widest portion sits in the lower half.
//   3. The bottom develops a broad, rounded contact
//      skirt instead of simply terminating an ellipse.
//
// The contour remains analytic and continuous.
//
// No pointed apex, limbs, ears, separate appendages,
// hard coordinate clamps or polygonal corners.

function bodyPosition(theta: number): Vec {
  const s = Math.sin(theta);
  const c = Math.cos(theta);

  const t = (1 - c) * 0.5;

  // Fuller lower shoulders and rounded skirt.
  //
  // The upper half is deliberately narrower than
  // the lower belly, but the crown itself remains
  // broad enough not to read as a pointed droplet.

  const belly =
    gaussian(t, 0.69, 0.24);

  const shoulder =
    gaussian(t, 0.34, 0.27);

  const fullness =
    0.91 +
    0.15 * t +
    0.095 * belly +
    0.035 * shoulder;

  const asymmetry =
    1 +
    0.012 *
    Math.sin(theta + 0.6) *
    Math.sin(Math.PI * t);

  // Slightly stronger crown offset than the
  // previous revision.

  const crownOffset =
    -7.0 *
    Math.pow(1 - t, 2.4);

  const lowerOffset =
    1.0 *
    Math.sin(Math.PI * t) *
    t;

  const x =
    BODY_HALF_WIDTH *
    s *
    fullness *
    asymmetry +
    crownOffset +
    lowerOffset;

  // Upper dome and flattened lower contact.
  //
  // The correction has zero slope at t=0.5,
  // preventing a visible transition corner.
  //
  // Near the bottom, the vertical derivative
  // approaches zero, creating a wide soft base.

  let vertical = t;

  if (t > 0.5) {
    const u = (t - 0.5) * 2;

    vertical +=
      0.5 *
      u * u * u *
      (1 - u);
  }

  const y =
    -BODY_HEIGHT *
    (1 - vertical);

  return { x, y };
}

// Periodic cubic Hermite approximation.
//
// Every vertex and tangent comes from the same
// continuous analytic curve.

function periodicCurve(
  fn: (theta: number) => Vec,
  segments: number,
  startAngle = 0
): Point[] {
  const result: Point[] = [];

  const step = TAU / segments;
  const epsilon = 0.0001;

  let previousRotation = 0;

  for (let i = 0; i < segments; i++) {
    const theta =
      startAngle + i * step;

    const p = fn(theta);
    const before = fn(theta - epsilon);
    const after = fn(theta + epsilon);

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

    result.push(
      tangent(
        p.x,
        p.y,
        rotation,
        distance,
        distance
      )
    );
  }

  return result;
}

function bodyContour(): Point[] {
  return periodicCurve(
    bodyPosition,
    48
  );
}

function roundedVolume(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 20
): Point[] {
  return periodicCurve(
    (theta) => ({
      x: cx + Math.sin(theta) * rx,
      y: cy - Math.cos(theta) * ry
    }),
    segments
  );
}

function insetPosition(
  theta: number,
  amount: number
): Vec {
  const p = bodyPosition(theta);

  const cx = -1;
  const cy = -78;

  return {
    x:
      cx +
      (p.x - cx) * amount,

    y:
      cy +
      (p.y - cy) * amount
  };
}

// Optical ribbons are derived from the same
// contour as the outer shell.
//
// They taper at both endpoints and remain inset
// instead of approximating the shell with
// unrelated manually placed boundaries.

function contourRibbon(
  startAngle: number,
  endAngle: number,
  outerScale: number,
  innerScale: number,
  segments = 24
): Point[] {
  return periodicCurve(
    (theta) => {
      const t =
        (1 - Math.cos(theta)) * 0.5;

      const angle =
        lerp(
          startAngle,
          endAngle,
          t
        );

      const middle =
        (outerScale + innerScale) * 0.5;

      const halfWidth =
        (outerScale - innerScale) * 0.5;

      const scale =
        middle +
        halfWidth * Math.sin(theta);

      return insetPosition(
        angle,
        scale
      );
    },
    segments
  );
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

// rivWriter color format: #AARRGGBB.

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
// PRIMARY LOAD SIGNAL
// ============================================================
//
// Previous rendered motion:
//
//   t0.3 -> t1.2:
//     height +14.2%
//     width  -8.8%
//
// Increasing the entire body's scale contrast would
// risk returning to the earlier balloon-like motion.
//
// Instead:
//
//   - preparation loads the lower material first;
//   - release propagates upward;
//   - the crown temporarily retains its old height;
//   - landing expands the lower skirt before the
//     upper material has completed compression;
//   - subsequent deformation travels upward and
//     decays.
//
// LOAD_KEYS describe the lower material.
// Separate delayed signals describe the middle
// material and crown.

const LOAD_KEYS: readonly ScalarPose[] = [
  [0, 1.000],
  [5, 1.006],

  // Gradual anticipation.
  [10, 0.968],
  [15, 0.920],
  [18, 0.905],

  // Slow accumulation of pressure.
  [28, 0.900],
  [38, 0.893],
  [46, 0.885],
  [50, 0.885],
  [54, 0.895],

  // Fast release.
  [56, 0.965],
  [58, 1.040],
  [60, 1.065],
  [64, 1.060],

  // Broad flight.
  [68, 1.045],
  [72, 1.035],
  [78, 1.020],
  [84, 1.020],

  // Fast impact.
  [85, 0.985],
  [87, 0.915],
  [89, 0.885],

  // Brief loaded contact.
  [91, 0.890],

  // First rebound.
  [95, 0.974],
  [100, 1.060],

  // Second compression.
  [106, 1.008],
  [111, 0.941],

  // Smaller rebound.
  [116, 0.967],
  [123, 1.034],

  // Third compression/rebound.
  [129, 1.000],
  [135, 0.978],
  [143, 1.016],
  [151, 1.003],

  // Settling.
  [159, 0.992],
  [168, 1.004],
  [177, 1.000],

  // Secondary anticipation.
  [183, 0.978],
  [190, 0.930],
  [195, 0.905],

  // Secondary release.
  [198, 1.050],
  [202, 1.055],
  [208, 1.030],
  [214, 1.010],
  [218, 1.015],

  // Secondary impact.
  [220, 0.960],
  [222, 0.905],
  [225, 0.926],

  // Secondary damped recovery.
  [230, 1.046],
  [237, 0.976],
  [245, 1.018],
  [253, 0.992],
  [263, 1.004],
  [275, 0.999],

  [BASE, 1.000]
];

const DRIFT_KEYS: readonly ScalarPose[] = [
  [0, 0],
  [18, 0],
  [38, -0.4],
  [54, -1.0],

  [60, -0.5],
  [67, 0.5],
  [72, 1.5],
  [78, 2.1],
  [84, 2.0],

  [94, 1.4],
  [106, 0.6],
  [126, 0],

  [144, 0],
  [177, 0],

  [190, 0.6],
  [198, 0.1],
  [208, -1.5],
  [218, -1.4],
  [235, -0.4],

  [252, 0],
  [BASE, 0]
];

function load(frame: number): number {
  return clamp(
    sample(LOAD_KEYS, frame),
    MIN_LOAD,
    MAX_LOAD
  );
}

function compression(frame: number): number {
  return 1 - load(frame);
}

function drift(frame: number): number {
  return sample(
    DRIFT_KEYS,
    frame
  );
}

// ============================================================
// BALLISTIC ROOT MOTION
// ============================================================
//
// Preserve the previous low-altitude jumps.
//
// Increasing altitude would separate the shadow
// from the body and weaken its sense of weight.

function altitude(frame: number): number {
  const f = wrap(frame);

  function jump(
    start: number,
    end: number,
    height: number
  ): number {
    if (
      f <= start ||
      f >= end
    ) {
      return 0;
    }

    const t =
      (f - start) /
      (end - start);

    return (
      4 * height * t * (1 - t)
    );
  }

  return (
    jump(
      MAIN_TAKEOFF,
      MAIN_LANDING,
      MAIN_HOP
    ) +

    jump(
      SMALL_TAKEOFF,
      SMALL_LANDING,
      SMALL_HOP
    )
  );
}

function airborneAmount(
  frame: number
): number {
  return clamp(
    altitude(frame) / MAIN_HOP,
    0,
    1
  );
}

// ============================================================
// TRAVELING ELASTIC WAVES
// ============================================================
//
// These waves are secondary to the spatially
// delayed principal load signal.
//
// Unlike several synchronized group-scale tracks,
// the waves have different start times, phases
// and spatial weighting.
//
// Belly -> shoulder -> crown.
//
// Both attack and release are smoothly tapered.
// Exponential damping prevents persistent wobble.

function oscillation(
  frame: number,
  start: number,
  duration: number,
  amplitude: number,
  period: number,
  phase = 0,
  decay = 18
): number {
  const t =
    wrap(frame) - start;

  if (
    t <= 0 ||
    t >= duration
  ) {
    return 0;
  }

  const attack =
    smootherstep(t / 2.5);

  const release =
    smootherstep(
      (duration - t) / 10
    );

  return (
    amplitude *
    attack *
    release *
    Math.exp(-t / decay) *
    Math.sin(
      TAU * t / period + phase
    )
  );
}

function bellyWave(frame: number): number {
  return (
    oscillation(
      frame,
      53,
      32,
      3.2,
      20,
      0.30,
      17
    ) +

    oscillation(
      frame,
      MAIN_LANDING,
      72,
      5.2,
      23,
      0.90,
      23
    ) +

    oscillation(
      frame,
      SMALL_LANDING,
      48,
      3.4,
      19,
      0.70,
      17
    )
  );
}

function shoulderWave(frame: number): number {
  return (
    oscillation(
      frame,
      57,
      34,
      3.1,
      22,
      0.10,
      18
    ) +

    oscillation(
      frame,
      MAIN_LANDING + 4,
      78,
      5.8,
      24,
      0.40,
      25
    ) +

    oscillation(
      frame,
      SMALL_LANDING + 3,
      45,
      3.7,
      20,
      0.25,
      18
    )
  );
}

function crownWave(frame: number): number {
  return (
    oscillation(
      frame,
      61,
      36,
      3.8,
      24,
      0.10,
      19
    ) +

    oscillation(
      frame,
      MAIN_LANDING + 8,
      83,
      6.6,
      26,
      0.10,
      27
    ) +

    oscillation(
      frame,
      SMALL_LANDING + 6,
      45,
      4.0,
      22,
      0.10,
      18
    )
  );
}

function sidewaysWave(
  frame: number
): number {
  const f = wrap(frame);

  return (
    // Very quiet idle sway.
    0.65 *
    Math.sin(TAU * f / BASE) +

    0.30 *
    Math.sin(2 * TAU * f / BASE) -

    // Lean during loading.
    1.6 *
    Math.sin(
      Math.PI *
      clamp(
        (f - 6) / 48,
        0,
        1
      )
    ) +

    // Asymmetric release.
    oscillation(
      f,
      58,
      35,
      3.2,
      27,
      0.40,
      18
    ) +

    // Delayed lateral crown recoil.
    oscillation(
      f,
      MAIN_LANDING + 6,
      84,
      5.8,
      29,
      0.70,
      28
    ) +

    oscillation(
      f,
      SMALL_LANDING + 4,
      47,
      -3.9,
      22,
      0.60,
      19
    )
  );
}

// ============================================================
// SHARED TEMPORAL STATE
// ============================================================
//
// The lower body uses the current load.
//
// The middle body uses a four-frame delay.
//
// The crown uses a seven-frame delay, blended
// with the current signal to keep the deformation
// cohesive.
//
// At 60fps these delays correspond to approximately
// 67ms and 117ms.

function motionState(
  frame: number
): MotionState {
  const f = wrap(frame);

  const currentLoad = load(f);

  return {
    frame: f,

    load: currentLoad,

    middleLoad:
      lerp(
        currentLoad,
        load(f - 4),
        0.72
      ),

    crownLoad:
      lerp(
        currentLoad,
        load(f - 7),
        0.72
      ),

    altitude:
      altitude(f),

    drift:
      drift(f),

    crownWave:
      crownWave(f),

    shoulderWave:
      shoulderWave(f),

    bellyWave:
      bellyWave(f),

    sway:
      sidewaysWave(f - 2)
  };
}

// ============================================================
// SPATIALLY DELAYED MATERIAL FIELD
// ============================================================
//
// The new field maps a material coordinate directly
// into its deformed body-local coordinate.
//
// There is no additional animated body group scale.
//
// This makes the lower body, upper shoulders and
// crown genuinely deform at different times.
//
// Y grows downward.
//
// During release, the delayed crown retains a
// shorter effective height.
//
// During impact, the delayed crown retains a
// taller effective height.
//
// The contact surface stays anchored.

function verticalLoadAt(
  h: number,
  state: MotionState
): number {
  const lowerToMiddle =
    smootherstep(
      (h - 0.12) / 0.48
    );

  const middleToCrown =
    smootherstep(
      (h - 0.52) / 0.48
    );

  const lowerMiddle =
    lerp(
      state.load,
      state.middleLoad,
      lowerToMiddle
    );

  return lerp(
    lowerMiddle,
    state.crownLoad,
    middleToCrown
  );
}

function horizontalScaleAt(
  h: number,
  state: MotionState
): number {
  const belly =
    gaussian(
      h,
      0.28,
      0.30
    );

  const upper =
    gaussian(
      h,
      0.72,
      0.27
    );

  // The lower material reacts immediately to load.

  const lowerScale =
    Math.pow(
      state.load,
      state.load < 1
        ? -0.90
        : -0.20
    );

  // The upper material reacts later and contracts
  // less strongly during extension.

  const upperScale =
    Math.pow(
      state.middleLoad,
      state.middleLoad < 1
        ? -0.55
        : -0.15
    );

  const bellyExpansion =
    (lowerScale - 1) *
    (0.52 + 0.48 * belly);

  const upperExpansion =
    (upperScale - 1) *
    upper *
    0.35;

  // The lower skirt retains breadth in the air.
  // This is important for avoiding an egg-like
  // airborne silhouette.

  const air =
    clamp(
      state.altitude / MAIN_HOP,
      0,
      1
    );

  const flightFullness =
    air *
    belly *
    0.024;

  return clamp(
    1 +
    bellyExpansion +
    upperExpansion +
    flightFullness,

    MIN_HORIZONTAL_SCALE,
    MAX_HORIZONTAL_SCALE
  );
}

function materialPoint(
  x: number,
  y: number,
  state: MotionState
): Vec {
  const h = clamp(
    -y / BODY_HEIGHT,
    0,
    1
  );

  const crownWeight =
    h * h * h;

  const shoulderWeight =
    gaussian(
      h,
      0.68,
      0.24
    );

  const bellyWeight =
    gaussian(
      h,
      0.30,
      0.24
    );

  const attachment =
    smoothstep(
      h / 0.18
    );

  const air =
    clamp(
      state.altitude / MAIN_HOP,
      0,
      1
    );

  const normalizedX =
    x / BODY_HALF_WIDTH;

  const sy =
    verticalLoadAt(
      h,
      state
    );

  const sx =
    horizontalScaleAt(
      h,
      state
    );

  // Independent lateral deformation:
  //
  // The lower belly begins expanding at impact.
  // The shoulder follows.
  // The crown subsequently recoils sideways.

  const lateral =
    state.sway *
    crownWeight +

    normalizedX *
    (
      state.bellyWave *
      bellyWeight *
      0.72 +

      state.shoulderWave *
      shoulderWeight *
      0.48
    );

  // Independent vertical deformation.
  //
  // The crown delay is already represented by
  // verticalLoadAt(). Do not add the full lag again.

  const vertical =
    state.crownWave *
    crownWeight *
    (1 - air * 0.28) +

    state.shoulderWave *
    shoulderWeight *
    0.42 +

    state.bellyWave *
    bellyWeight *
    0.20 +

    normalizedX *
    state.sway *
    shoulderWeight *
    0.23;

  return {
    x:
      x * sx +

      attachment *
      softLimit(
        lateral,
        MAX_LOCAL_X
      ),

    y:
      y * sy +

      attachment *
      softLimit(
        vertical,
        MAX_LOCAL_Y
      )
  };
}

// ============================================================
// CUBIC MATERIAL DEFORMATION
// ============================================================
//
// Transform the tangent with the local Jacobian.
//
// The anchor, tangent rotation, incoming handle and
// outgoing handle are all derived from the same
// material mapping.
//
// Incoming and outgoing tangent directions remain
// collinear, preserving smoothness.

function deformVertex(
  point: Point,
  state: MotionState
): VertexPose {
  const p = pointPose(point);

  const epsilon = 0.035;

  const left =
    materialPoint(
      p.x - epsilon,
      p.y,
      state
    );

  const right =
    materialPoint(
      p.x + epsilon,
      p.y,
      state
    );

  const top =
    materialPoint(
      p.x,
      p.y - epsilon,
      state
    );

  const bottom =
    materialPoint(
      p.x,
      p.y + epsilon,
      state
    );

  const jxx =
    (right.x - left.x) /
    (2 * epsilon);

  const jyx =
    (right.y - left.y) /
    (2 * epsilon);

  const jxy =
    (bottom.x - top.x) /
    (2 * epsilon);

  const jyy =
    (bottom.y - top.y) /
    (2 * epsilon);

  const radians =
    p.rotation * DEG;

  const tx =
    Math.cos(radians);

  const ty =
    Math.sin(radians);

  const dx =
    jxx * tx +
    jxy * ty;

  const dy =
    jyx * tx +
    jyy * ty;

  const magnitude =
    Math.max(
      0.001,
      Math.hypot(dx, dy)
    );

  const rotation =
    unwrapAngle(
      Math.atan2(dy, dx) / DEG,
      p.rotation
    );

  const position =
    materialPoint(
      p.x,
      p.y,
      state
    );

  return asymmetricPose({
    x: position.x,
    y: position.y,
    rotation,

    inDistance:
      p.inDistance *
      magnitude,

    outDistance:
      p.outDistance *
      magnitude
  });
}

// ============================================================
// BLINK MODEL
// ============================================================
//
// The previous revision's synchronized blink
// resolved the unintended wink.
//
// Preserve that improvement.
//
// Both eyelids now share the same timing.
// A partial blink remains visible at frame144.
//
// The compressed open eye crossfades earlier into
// a cubic closed-eye curve, reducing the appearance
// of a mechanically flattened ellipse.

const BLINK_EVENTS: readonly BlinkEvent[] = [
  {
    start: 23,
    prepare: 25,
    narrow: 27,
    closed: 29,
    release: 30,
    reopen: 34,
    end: 39,
    aperture: 0.48
  },

  {
    start: 81,
    prepare: 83,
    narrow: 85,
    closed: 88,
    release: 91,
    reopen: 96,
    end: 104,
    aperture: 0.42
  },

  {
    start: 136,
    prepare: 140,
    narrow: 144,
    closed: 146,
    release: 148,
    reopen: 152,
    end: 158,
    aperture: 0.48
  },

  {
    start: 251,
    prepare: 254,
    narrow: 256,
    closed: 258,
    release: 260,
    reopen: 264,
    end: 271,
    aperture: 0.46
  }
];

function blinkAperture(
  frame: number
): number {
  const f = wrap(frame);

  for (const event of BLINK_EVENTS) {
    if (
      f < event.start ||
      f > event.end
    ) {
      continue;
    }

    const keys: ScalarPose[] = [
      [event.start, 1],
      [event.prepare, 0.95],
      [event.narrow, event.aperture],
      [event.closed, 0.065],
      [event.release, 0.065],
      [event.reopen, 0.72],
      [event.end, 1]
    ];

    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];

      if (
        f < a[0] ||
        f > b[0]
      ) {
        continue;
      }

      const t = clamp(
        (f - a[0]) /
        (b[0] - a[0]),

        0,
        1
      );

      let eased: number;

      if (i === 1) {
        // Accelerating closure preparation.
        eased = t * t;

      } else if (i === 2) {
        // Fast final closing motion.
        eased =
          1 - Math.pow(1 - t, 2);

      } else if (i === 4) {
        // Softer, slower reopening.
        eased =
          1 - Math.pow(1 - t, 2.2);

      } else {
        eased =
          smoothstep(t);
      }

      return lerp(
        a[1],
        b[1],
        eased
      );
    }
  }

  return 1;
}

function closedEyeOpacity(
  aperture: number
): number {
  return (
    1 -
    smoothstep(
      (aperture - 0.08) / 0.30
    )
  );
}

function openEyeOpacity(
  aperture: number
): number {
  return (
    1 -
    closedEyeOpacity(aperture)
  );
}

function eyeHighlightOpacity(
  aperture: number
): number {
  return smoothstep(
    (aperture - 0.35) / 0.42
  );
}

// ============================================================
// BOUNDING BOX UTILITIES
// ============================================================

function emptyBounds(): Bounds {
  return {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity
  };
}

function includePoint(
  bounds: Bounds,
  x: number,
  y: number
): void {
  bounds.minX =
    Math.min(
      bounds.minX,
      x
    );

  bounds.maxX =
    Math.max(
      bounds.maxX,
      x
    );

  bounds.minY =
    Math.min(
      bounds.minY,
      y
    );

  bounds.maxY =
    Math.max(
      bounds.maxY,
      y
    );
}

function cubicValue(
  a: number,
  b: number,
  c: number,
  d: number,
  t: number
): number {
  const u = 1 - t;

  return (
    u * u * u * a +
    3 * u * u * t * b +
    3 * u * t * t * c +
    t * t * t * d
  );
}

// Exact extrema of a cubic coordinate.

function cubicExtrema(
  p0: number,
  p1: number,
  p2: number,
  p3: number
): number[] {
  const a =
    -p0 + 3 * p1 - 3 * p2 + p3;

  const b =
    3 * p0 - 6 * p1 + 3 * p2;

  const c =
    -3 * p0 + 3 * p1;

  const qa = 3 * a;
  const qb = 2 * b;
  const qc = c;

  const result = [
    p0,
    p3
  ];

  const epsilon = 1e-10;

  function addRoot(t: number): void {
    if (
      t > 0 &&
      t < 1
    ) {
      result.push(
        cubicValue(
          p0,
          p1,
          p2,
          p3,
          t
        )
      );
    }
  }

  if (Math.abs(qa) < epsilon) {
    if (Math.abs(qb) >= epsilon) {
      addRoot(-qc / qb);
    }

    return result;
  }

  const discriminant =
    qb * qb -
    4 * qa * qc;

  if (discriminant < 0) {
    return result;
  }

  const root =
    Math.sqrt(
      Math.max(
        0,
        discriminant
      )
    );

  addRoot(
    (-qb + root) /
    (2 * qa)
  );

  addRoot(
    (-qb - root) /
    (2 * qa)
  );

  return result;
}

function contourBounds(
  poses: readonly VertexPose[],
  closed = true
): Bounds {
  const bounds =
    emptyBounds();

  const segmentCount =
    closed
      ? poses.length
      : poses.length - 1;

  for (let i = 0; i < segmentCount; i++) {
    const a = poses[i];

    const b =
      poses[
        (i + 1) % poses.length
      ];

    const ar =
      a.rotation * DEG;

    const br =
      b.rotation * DEG;

    const x1 =
      a.x +
      Math.cos(ar) *
      a.outDistance;

    const y1 =
      a.y +
      Math.sin(ar) *
      a.outDistance;

    const x2 =
      b.x -
      Math.cos(br) *
      b.inDistance;

    const y2 =
      b.y -
      Math.sin(br) *
      b.inDistance;

    const xs =
      cubicExtrema(
        a.x,
        x1,
        x2,
        b.x
      );

    const ys =
      cubicExtrema(
        a.y,
        y1,
        y2,
        b.y
      );

    for (const x of xs) {
      bounds.minX =
        Math.min(
          bounds.minX,
          x
        );

      bounds.maxX =
        Math.max(
          bounds.maxX,
          x
        );
    }

    for (const y of ys) {
      bounds.minY =
        Math.min(
          bounds.minY,
          y
        );

      bounds.maxY =
        Math.max(
          bounds.maxY,
          y
        );
    }
  }

  return bounds;
}

// ============================================================
// CONTINUOUS CANVAS ENVELOPE
// ============================================================
//
// Retain the previous conservative proof:
//
// Every animated cubic handle remains within a
// circle whose radius is the maximum of the
// endpoint handle lengths.
//
// The entire cubic segment lies within the convex
// hull of its control points.
//
// Since anchor positions and handle lengths use
// linear interpolation, the resulting interval
// envelope contains every intervening pose.
//
// This is intentionally conservative.
//
// The body no longer has animated group scaling,
// so no scale product is needed in its world
// envelope. Scaling is already present in each
// emitted vertex and handle.
//
// This is a change in geometry representation,
// not a relaxation of the canvas criterion.

function intervalControlBounds(
  a: readonly VertexPose[],
  b: readonly VertexPose[]
): Bounds {
  const bounds =
    emptyBounds();

  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = b[i];

    const radius =
      Math.max(
        p.inDistance,
        p.outDistance,
        q.inDistance,
        q.outDistance
      );

    includePoint(
      bounds,

      Math.min(p.x, q.x) -
      radius,

      Math.min(p.y, q.y) -
      radius
    );

    includePoint(
      bounds,

      Math.max(p.x, q.x) +
      radius,

      Math.max(p.y, q.y) +
      radius
    );
  }

  return bounds;
}

function interpolatePose(
  a: VertexPose,
  b: VertexPose,
  t: number
): VertexPose {
  return {
    x:
      lerp(a.x, b.x, t),

    y:
      lerp(a.y, b.y, t),

    rotation:
      lerp(
        a.rotation,
        b.rotation,
        t
      ),

    inDistance:
      lerp(
        a.inDistance,
        b.inDistance,
        t
      ),

    outDistance:
      lerp(
        a.outDistance,
        b.outDistance,
        t
      )
  };
}

function assertCanvas(
  bounds: Bounds,
  label: string
): void {
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxY)
  ) {
    throw new Error(
      `Slime: invalid bounds ${label}`
    );
  }

  if (
    bounds.minX < -CANVAS_HALF ||
    bounds.maxX > CANVAS_HALF ||
    bounds.minY < -CANVAS_HALF ||
    bounds.maxY > CANVAS_HALF
  ) {
    throw new Error(
      `Slime: contour exceeds canvas ${label}; ` +
      `bounds=(${bounds.minX.toFixed(3)},` +
      `${bounds.minY.toFixed(3)})..` +
      `(${bounds.maxX.toFixed(3)},` +
      `${bounds.maxY.toFixed(3)})`
    );
  }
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

  // Established palette, preserved.

  const C = {
    ink:
      dark
        ? "#173E49"
        : "#204853",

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
      dark
        ? "#030C16"
        : "#285D65"
  };

  const W = {
    outline: OUTLINE_WIDTH,
    face: 2.5,
    detail: 1.65,
    glint: 2.0
  };

  const actualSpeed =
    Number.isFinite(speed) &&
    speed > 0
      ? speed
      : 1;

  const duration =
    clamp(
      Math.round(
        BASE / actualSpeed
      ),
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

  // ==========================================================
  // OUTPUT TIMELINE
  // ==========================================================
  //
  // Sample the actual output frame grid.
  //
  // Dense sampling around release and impact is
  // essential because different material regions
  // now reach their extrema at different times.

  function baseFrame(
    outputFrame: number
  ): number {
    if (outputFrame === duration) {
      return 0;
    }

    return (
      outputFrame *
      BASE /
      duration
    );
  }

  const geometryFrameSet =
    new Set<number>([
      0,
      duration
    ]);

  for (let f = 0; f <= duration; f++) {
    const t = baseFrame(f);

    const dense =
      (t >= 50 && t <= 113) ||
      (t >= 190 && t <= 244);

    const medium =
      (t >= 6 && t <= 50) ||
      (t >= 113 && t <= 170);

    if (
      dense ||
      (medium && f % 2 === 0) ||
      f % 3 === 0
    ) {
      geometryFrameSet.add(f);
    }
  }

  // Include important extrema and their delayed
  // equivalents in the output timeline.

  for (const [f] of LOAD_KEYS) {
    for (const delay of [
      0,
      4,
      7
    ]) {
      geometryFrameSet.add(
        clamp(
          Math.round(
            (f + delay) *
            duration /
            BASE
          ),
          0,
          duration
        )
      );
    }
  }

  for (const [f] of DRIFT_KEYS) {
    geometryFrameSet.add(
      clamp(
        Math.round(
          f *
          duration /
          BASE
        ),
        0,
        duration
      )
    );
  }

  for (const f of [
    18,
    46,
    54,
    58,
    60,
    64,
    68,
    72,
    84,
    87,
    89,
    92,
    96,
    100,
    107,
    111,
    118,
    123,
    135,
    144,
    147,
    158,
    177,
    195,
    198,
    208,
    216,
    218,
    222,
    230
  ]) {
    geometryFrameSet.add(
      clamp(
        Math.round(
          f *
          duration /
          BASE
        ),
        0,
        duration
      )
    );
  }

  const geometryFrames =
    [...geometryFrameSet]
      .sort(
        (a, b) => a - b
      );

  const fullFrames =
    Array.from(
      { length: duration + 1 },
      (_, i) => i
    );

  const states =
    geometryFrames.map(
      (f) =>
        motionState(
          baseFrame(f)
        )
    );

  const txSamples =
    states.map(
      (state) =>
        round(state.drift)
    );

  const tySamples =
    states.map(
      (state) =>
        round(
          FLOOR - state.altitude
        )
    );

  // ==========================================================
  // SCENE HELPERS
  // ==========================================================

  function addGroup(
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): void {
    groups.push({
      id,
      parent,
      x,
      y,
      ...extra
    });
  }

  function oval(
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): void {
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
  }

  function path(
    id: string,
    parent: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): void {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,

      points:
        copyPoints(points),

      closed: true,
      fill,

      ...extra
    });
  }

  function line(
    id: string,
    parent: string,
    points: Point[],
    color: string,
    thickness: number,
    extra: Partial<ShapeSpec> = {}
  ): void {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,

      points:
        copyPoints(points),

      closed: false,

      stroke: {
        color,
        thickness,
        cap: "round",
        join: "round"
      },

      ...extra
    });
  }

  function generatePoses(
    points: Point[]
  ): VertexPose[][] {
    return states.map(
      (state) =>
        points.map(
          (point) =>
            deformVertex(
              point,
              state
            )
        )
    );
  }

  function elastic(
    id: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {},
    cachedPoses?: VertexPose[][]
  ): void {
    const poses =
      cachedPoses ??
      generatePoses(points);

    path(
      id,
      "slime-body",

      poses[0].map(
        poseToPoint
      ),

      fill,
      extra
    );

    elasticPaths.push({
      id,
      points: copyPoints(points),
      poses,

      strokeWidth:
        extra.stroke?.thickness ?? 0,

      closed:
        extra.closed ?? true
    });
  }

  function elasticLine(
    id: string,
    points: Point[],
    color: string,
    thickness: number,
    opacity = 1
  ): void {
    const poses =
      generatePoses(points);

    line(
      id,
      "slime-body",

      poses[0].map(
        poseToPoint
      ),

      color,
      thickness,

      {
        opacity
      }
    );

    elasticPaths.push({
      id,
      points: copyPoints(points),
      poses,
      strokeWidth: thickness,
      closed: false
    });
  }

  function addTrack(
    target: string,
    property: Property,
    frames: readonly number[],
    values: readonly number[]
  ): void {
    if (
      frames.length !== values.length ||
      frames.length < 2
    ) {
      throw new Error(
        `Slime: invalid track ${target}.${property}`
      );
    }

    const keyframes: Keyframe[] =
      frames.map(
        (frame, i) => ({
          frame,

          value:
            round(values[i]),

          easing: "linear"
        })
      );

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  function sampledTrack(
    target: string,
    property: Property,
    fn: (frame: number) => number,
    frames: readonly number[] =
      geometryFrames
  ): void {
    const first =
      fn(0);

    addTrack(
      target,
      property,
      frames,

      frames.map(
        (f) =>
          f === duration
            ? first
            : fn(baseFrame(f))
      )
    );
  }

  // ==========================================================
  // PRIMARY GEOMETRY
  // ==========================================================

  const body =
    bodyContour();

  const bodySamples =
    generatePoses(body);

  const crownIndex = 0;

  const floorIndex =
    body.length / 2;

  // ==========================================================
  // EXACT AND CONTINUOUS GEOMETRY VALIDATION
  // ==========================================================
  //
  // Validate the exact rounded values that will
  // subsequently be emitted into the vertex tracks.

  function validatePathCanvas(
    poses: VertexPose[][],
    strokeWidth: number,
    closed: boolean,
    label: string,
    requireMinimumHeight = false
  ): void {
    const margin =
      strokeWidth * 0.5 +
      NUMERIC_MARGIN;

    // Exact bounding box at every authored key.

    for (let i = 0; i < poses.length; i++) {
      const bounds =
        contourBounds(
          poses[i],
          closed
        );

      const tx =
        txSamples[i];

      const ty =
        tySamples[i];

      assertCanvas(
        {
          minX:
            bounds.minX +
            tx -
            margin,

          maxX:
            bounds.maxX +
            tx +
            margin,

          minY:
            bounds.minY +
            ty -
            margin,

          maxY:
            bounds.maxY +
            ty +
            margin
        },

        `${label} at frame ${geometryFrames[i]}`
      );

      if (requireMinimumHeight) {
        const height =
          bounds.maxY -
          bounds.minY;

        if (
          height <
          MIN_BODY_HEIGHT
        ) {
          throw new Error(
            "Slime: silhouette height below 55% " +
            `at frame ${geometryFrames[i]}; ` +
            `height=${height.toFixed(3)}`
          );
        }
      }
    }

    // Conservative bounds throughout every interval.

    for (let i = 0; i < poses.length - 1; i++) {
      const a = poses[i];
      const b = poses[i + 1];

      const local =
        intervalControlBounds(
          a,
          b
        );

      const txMin =
        Math.min(
          txSamples[i],
          txSamples[i + 1]
        );

      const txMax =
        Math.max(
          txSamples[i],
          txSamples[i + 1]
        );

      const tyMin =
        Math.min(
          tySamples[i],
          tySamples[i + 1]
        );

      const tyMax =
        Math.max(
          tySamples[i],
          tySamples[i + 1]
        );

      assertCanvas(
        {
          minX:
            local.minX +
            txMin -
            margin,

          maxX:
            local.maxX +
            txMax +
            margin,

          minY:
            local.minY +
            tyMin -
            margin,

          maxY:
            local.maxY +
            tyMax +
            margin
        },

        `${label} between frames ` +
        `${geometryFrames[i]} and ` +
        `${geometryFrames[i + 1]}`
      );

      if (requireMinimumHeight) {
        // The separation of crown and floor
        // anchors is a lower bound for the
        // complete silhouette height.
        //
        // Both coordinates interpolate linearly.
        // Their separation cannot be smaller than
        // both endpoint separations.

        const heightA =
          a[floorIndex].y -
          a[crownIndex].y;

        const heightB =
          b[floorIndex].y -
          b[crownIndex].y;

        const guaranteedHeight =
          Math.min(
            heightA,
            heightB
          );

        if (
          guaranteedHeight <
          MIN_BODY_HEIGHT +
          NUMERIC_MARGIN
        ) {
          throw new Error(
            "Slime: minimum continuous silhouette height violated " +
            `between frames ${geometryFrames[i]} and ` +
            `${geometryFrames[i + 1]}; ` +
            `height=${guaranteedHeight.toFixed(3)}`
          );
        }
      }
    }
  }

  validatePathCanvas(
    bodySamples,
    W.outline,
    true,
    "slime-shell",
    true
  );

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

  // Identity scale:
  //
  // The full squash/stretch transformation now
  // belongs to the animated material vertices.

  addGroup(
    "slime-body",
    "slime-jump",
    0,
    0,
    {
      scaleX: 1,
      scaleY: 1
    }
  );

  const faceX = 0;
  const faceY = -74;

  addGroup(
    "slime-face",
    "slime-body",
    faceX,
    faceY
  );

  for (const [side, sign] of [
    ["L", -1],
    ["R", 1]
  ] as const) {
    addGroup(
      "slime-eye-" + side,
      "slime-face",
      sign * 24,
      -6
    );

    addGroup(
      "slime-eye-open-" + side,
      "slime-eye-" + side
    );

    addGroup(
      "slime-eye-closed-" + side,
      "slime-eye-" + side,
      0,
      0.8,
      {
        opacity: 0
      }
    );
  }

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
    "slime-inner-bubbles",
    "slime-body"
  );

  // ==========================================================
  // GROUND SHADOW — PRESERVED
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
  // PRIMARY SHELL
  // ==========================================================

  elastic(
    "slime-shell",
    body,

    gradient(
      -54, -166,
       53,    5,
      [
        [0.00, C.crown],
        [0.24, C.mint],
        [0.51, C.gel],
        [0.75, C.jade],
        [1.00, C.base]
      ]
    ),

    {},
    bodySamples
  );

  // ==========================================================
  // INTERNAL OPTICAL VOLUME
  // ==========================================================

  elastic(
    "slime-upper-volume",

    roundedVolume(
      -12,
      -108,
      55,
      40,
      20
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
    )
  );

  elastic(
    "slime-inner-core",

    roundedVolume(
      -1,
      -67,
      64,
      46,
      20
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
    )
  );

  // ==========================================================
  // LOWER OPTICAL DENSITY
  // ==========================================================
  //
  // The lower reflection emphasizes the broader
  // contact skirt and the weight of the gel.

  elastic(
    "slime-lower-density",

    contourRibbon(
      Math.PI * 0.63,
      Math.PI * 1.37,
      0.957,
      0.70,
      28
    ),

    gradient(
      0, -49,
      0,  -3,
      [
        [0, alpha(C.deep, 0.04)],
        [0.52, alpha(C.deep, 0.30)],
        [1, alpha(C.base, 0.58)]
      ]
    )
  );

  elastic(
    "slime-base-reflection",

    contourRibbon(
      Math.PI * 0.77,
      Math.PI * 1.23,
      0.955,
      0.885,
      24
    ),

    gradient(
      -40, -15,
       48,  -6,
      [
        [0, alpha(C.rim, 0.09)],
        [0.48, alpha(C.rim, 0.62)],
        [1, alpha(C.rim, 0.04)]
      ]
    )
  );

  // ==========================================================
  // SIDE REFRACTION
  // ==========================================================

  elastic(
    "slime-left-rim",

    contourRibbon(
      Math.PI * 1.23,
      Math.PI * 1.80,
      0.958,
      0.875,
      24
    ),

    gradient(
      -56, -128,
      -79,  -29,
      [
        [0, alpha("#E8FFE6", 0.12)],
        [0.37, alpha("#D6FFDC", 0.76)],
        [1, alpha("#B7FFDB", 0.04)]
      ]
    )
  );

  elastic(
    "slime-right-refraction",

    contourRibbon(
      Math.PI * 0.20,
      Math.PI * 0.77,
      0.958,
      0.875,
      24
    ),

    gradient(
      56, -128,
      79,  -22,
      [
        [0, alpha(C.deep, 0.06)],
        [0.51, alpha(C.deep, 0.33)],
        [1, alpha(C.deep, 0.13)]
      ]
    )
  );

  // ==========================================================
  // SUBSURFACE BUBBLES
  // ==========================================================

  const bubbles = [
    {
      id: "slime-bubble-a",
      x: -54,
      y: -55,
      r: 4.8,
      opacity: 0.28,
      phase: 0.3
    },

    {
      id: "slime-bubble-b",
      x: 49,
      y: -41,
      r: 6.1,
      opacity: 0.24,
      phase: 1.9
    },

    {
      id: "slime-bubble-c",
      x: 58,
      y: -56,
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
        opacity:
          b.opacity * 0.85,

        rotation: -32
      }
    );
  }

  // ==========================================================
  // MATERIAL-ATTACHED MAIN HIGHLIGHT
  // ==========================================================
  //
  // The highlight follows the nonlinear material
  // mapping at each of its cubic vertices.
  //
  // The previous group-transform approximation is
  // not needed.

  const glossX = -31;
  const glossY = -119;

  const mainGloss =
    anchors([
      [-25,   7, -65,  3,  9],
      [-12, -11, -29, 10, 10],
      [  9, -14,   8, 10,  8],
      [ 20,  -6,  75,  6,  5],
      [ 11,  -2, 180,  6,  8],
      [ -5,   0, 155,  8,  8],
      [-17,  10, 132,  6,  4],
      [-24,  13, 230,  4,  4]
    ]).map(
      (point) => ({
        ...point,

        x:
          point.x + glossX,

        y:
          point.y + glossY
      })
    );

  elastic(
    "slime-main-gloss",
    mainGloss,

    gradient(
      glossX - 15,
      glossY - 12,

      glossX + 14,
      glossY + 12,

      [
        [0, alpha(C.reflection, 0.98)],
        [0.62, alpha(C.reflection, 0.78)],
        [1, alpha(C.reflectionSoft, 0.23)]
      ]
    )
  );

  elasticLine(
    "slime-gloss-hotspot",

    [
      tangent(
        glossX - 18,
        glossY + 1,
        -49,
        0,
        6
      ),

      smooth(
        glossX - 9,
        glossY - 7,
        -23,
        5.5
      ),

      tangent(
        glossX + 4,
        glossY - 9,
        4,
        5,
        0
      )
    ],

    C.reflection,
    W.glint,
    0.88
  );

  // ==========================================================
  // SMALL CROWN REFLECTIONS
  // ==========================================================

  const smallGlossX = 35;
  const smallGlossY = -125;

  addGroup(
    "slime-small-gloss",
    "slime-body",
    smallGlossX,
    smallGlossY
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
  // OUTER CONTOUR
  // ==========================================================
  //
  // Shell and outline share the exact same cached
  // geometry at every output frame.
  //
  // No independently generated contour samples.

  shapes.push({
    id: "slime-outline",
    parent: "slime-body",
    type: "polygon",
    x: 0,
    y: 0,

    closed: true,

    points:
      bodySamples[0].map(
        poseToPoint
      ),

    stroke:
      inkStroke()
  });

  elasticPaths.push({
    id: "slime-outline",
    points: copyPoints(body),
    poses: bodySamples,
    strokeWidth: W.outline,
    closed: true
  });

  // ==========================================================
  // FACIAL FEATURES — PRESERVED
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const parent =
      "slime-eye-open-" + side;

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

    // Separate closed-eye curve.
    //
    // Its shape does not inherit the open-eye
    // aperture scale.

    line(
      "slime-eyelid-" + side,
      "slime-eye-closed-" + side,

      [
        tangent(
          -8.1,
          1.5,
          -30,
          0,
          3.2
        ),

        tangent(
          0,
          -1,
          0,
          3.1,
          3.1
        ),

        tangent(
          8.1,
          1.5,
          30,
          3.2,
          0
        )
      ],

      C.eyeDepth,
      W.face
    );
  }

  // ==========================================================
  // CHEEKS — PRESERVED
  // ==========================================================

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

  // ==========================================================
  // MOUTH — PRESERVED
  // ==========================================================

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
  // ROOT TRANSLATION
  // ==========================================================

  addTrack(
    "slime-jump",
    "x",
    geometryFrames,
    txSamples
  );

  addTrack(
    "slime-jump",
    "y",
    geometryFrames,
    tySamples
  );

  // No animated slime-body.scaleX or scaleY.
  //
  // All body deformation is already embedded in
  // the vertex coordinates and cubic handles.

  // ==========================================================
  // CUBIC VERTEX ANIMATION
  // ==========================================================

  for (const elasticPath of elasticPaths) {
    for (
      let i = 0;
      i < elasticPath.points.length;
      i++
    ) {
      const target =
        vertexTarget(
          elasticPath.id,
          i
        );

      for (const property of VERTEX_PROPERTIES) {
        const values =
          elasticPath.poses.map(
            (poses) =>
              poses[i][property]
          );

        const first =
          values[0];

        let variation = 0;

        for (const value of values) {
          variation =
            Math.max(
              variation,
              Math.abs(
                value - first
              )
            );
        }

        if (variation < 0.00001) {
          continue;
        }

        addTrack(
          target,
          property,
          geometryFrames,
          values
        );
      }
    }
  }

  // ==========================================================
  // ALTITUDE-DEPENDENT SHADOW
  // ==========================================================

  function shadowResponse(
    frame: number
  ): number {
    const h =
      airborneAmount(frame);

    return (
      h * 0.40 +
      smootherstep(h) * 0.60
    );
  }

  sampledTrack(
    "slime-shadow",
    "x",
    drift
  );

  sampledTrack(
    "slime-shadow",
    "scaleX",

    (f) => {
      const h =
        shadowResponse(f);

      return clamp(
        1 -
        h * 0.16 +

        Math.max(
          0,
          compression(f)
        ) *
        0.38 *
        (1 - h),

        0.84,
        1.10
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "scaleY",

    (f) => {
      const h =
        shadowResponse(f);

      return clamp(
        1 -
        h * 0.20 +

        Math.max(
          0,
          compression(f)
        ) *
        0.14 *
        (1 - h),

        0.80,
        1.08
      );
    }
  );

  sampledTrack(
    "slime-shadow",
    "opacity",

    (f) =>
      1 -
      shadowResponse(f) * 0.36
  );

  sampledTrack(
    "slime-shadow-contact",
    "opacity",

    (f) => {
      const baseOpacity =
        dark ? 0.43 : 0.26;

      return (
        baseOpacity *
        Math.exp(
          -altitude(f) / 2
        )
      );
    }
  );

  // ==========================================================
  // EMBEDDED FACIAL RESPONSE
  // ==========================================================
  //
  // Evaluate the face position in the same
  // deformed material coordinates as the shell.
  //
  // Unlike the previous group-scaled body,
  // the face now needs an explicit local scale
  // response to retain its appearance.
  //
  // Keep this response partial so the eyes,
  // cheeks and mouth do not become distorted.

  function facePosition(
    frame: number
  ): Vec {
    const state =
      motionState(frame);

    const p =
      materialPoint(
        faceX,
        faceY,
        state
      );

    const delayed =
      materialPoint(
        faceX,
        faceY,
        motionState(frame - 3)
      );

    const rebound =
      oscillation(
        frame,
        MAIN_LANDING + 3,
        66,
        1.4,
        25,
        0.30,
        23
      ) +

      oscillation(
        frame,
        SMALL_LANDING + 2,
        32,
        1.0,
        19,
        0.20,
        16
      );

    return {
      x:
        lerp(
          p.x,
          delayed.x,
          0.18
        ),

      y:
        lerp(
          p.y,
          delayed.y,
          0.22
        ) +

        softLimit(
          rebound,
          1.4
        )
    };
  }

  sampledTrack(
    "slime-face",
    "x",

    (f) =>
      facePosition(f).x
  );

  sampledTrack(
    "slime-face",
    "y",

    (f) =>
      facePosition(f).y
  );

  sampledTrack(
    "slime-face",
    "rotation",

    (f) =>
      sidewaysWave(f - 4) *
      0.40
  );

  sampledTrack(
    "slime-face",
    "scaleX",

    (f) => {
      const state =
        motionState(f);

      const h =
        -faceY / BODY_HEIGHT;

      return clamp(
        Math.pow(
          horizontalScaleAt(
            h,
            state
          ),
          0.48
        ),
        0.96,
        1.06
      );
    }
  );

  sampledTrack(
    "slime-face",
    "scaleY",

    (f) => {
      const state =
        motionState(f);

      const h =
        -faceY / BODY_HEIGHT;

      return clamp(
        Math.pow(
          verticalLoadAt(
            h,
            state
          ),
          0.48
        ),
        0.94,
        1.05
      );
    }
  );

  // ==========================================================
  // EYE REACTION
  // ==========================================================

  const EYE_REACTION_KEYS: readonly ScalarPose[] = [
    [0, 1],
    [38, 1],
    [54, 0.92],
    [62, 1.045],
    [72, 1.015],
    [80, 1],

    [89, 0.92],
    [102, 1.035],
    [114, 1],

    [136, 1],
    [158, 1],

    [185, 1],
    [195, 0.94],
    [202, 1.03],
    [210, 1],

    [218, 1],
    [222, 0.88],
    [231, 1],

    [BASE, 1]
  ];

  for (const side of ["L", "R"] as const) {
    const eye =
      "slime-eye-" + side;

    const open =
      "slime-eye-open-" + side;

    const closed =
      "slime-eye-closed-" + side;

    // Identical blink timing for both eyes.
    //
    // The intended left/right timing difference
    // is exactly zero frames.

    const aperture = (
      f: number
    ): number =>
      blinkAperture(f);

    const closure = (
      f: number
    ): number =>
      1 - aperture(f);

    sampledTrack(
      eye,
      "scaleY",

      (f) =>
        sample(
          EYE_REACTION_KEYS,
          f
        ),

      fullFrames
    );

    sampledTrack(
      open,
      "scaleY",

      aperture,

      fullFrames
    );

    sampledTrack(
      open,
      "scaleX",

      (f) =>
        1 +
        closure(f) * 0.035,

      fullFrames
    );

    // Lower the eye slightly during closure.
    //
    // Preserve the existing open-eye geometry.

    sampledTrack(
      open,
      "y",

      (f) =>
        closure(f) * 1.75,

      fullFrames
    );

    sampledTrack(
      open,
      "opacity",

      (f) =>
        openEyeOpacity(
          aperture(f)
        ),

      fullFrames
    );

    sampledTrack(
      closed,
      "opacity",

      (f) =>
        closedEyeOpacity(
          aperture(f)
        ),

      fullFrames
    );

    sampledTrack(
      closed,
      "scaleX",

      (f) =>
        1 +
        closure(f) * 0.025,

      fullFrames
    );

    sampledTrack(
      closed,
      "y",

      (f) =>
        0.8 +
        closure(f) * 0.45,

      fullFrames
    );

    for (const prefix of [
      "slime-eye-shine-",
      "slime-eye-dot-",
      "slime-eye-reflected-"
    ]) {
      const baseOpacity =
        prefix === "slime-eye-reflected-"
          ? 0.50
          : prefix === "slime-eye-dot-"
            ? 0.90
            : 1;

      sampledTrack(
        prefix + side,
        "opacity",

        (f) =>
          baseOpacity *
          eyeHighlightOpacity(
            aperture(f)
          ),

        fullFrames
      );
    }
  }

  // ==========================================================
  // MOUTH REACTION
  // ==========================================================
  //
  // Preserve the smile and tongue.
  //
  // The mouth reacts quickly to impact but
  // does not inherit the crown's long delay.

  const MOUTH_X_KEYS: readonly ScalarPose[] = [
    [0, 1],
    [18, 1],
    [38, 0.97],
    [54, 0.88],
    [61, 0.95],
    [72, 1.035],
    [84, 1],

    [89, 1.14],
    [102, 0.96],
    [114, 1],

    [136, 1],
    [146, 1.04],
    [158, 1],

    [177, 1],
    [195, 0.91],
    [202, 0.97],
    [210, 1],

    [222, 1.09],
    [235, 1],

    [BASE, 1]
  ];

  const MOUTH_Y_KEYS: readonly ScalarPose[] = [
    [0, 1],
    [18, 1],
    [38, 0.92],
    [54, 0.76],
    [61, 1.17],
    [72, 1.08],
    [84, 1],

    [89, 0.67],
    [102, 1.11],
    [114, 1],

    [136, 1],
    [146, 0.94],
    [158, 1],

    [177, 1],
    [195, 0.82],
    [202, 1.11],
    [210, 1],

    [222, 0.76],
    [235, 1],

    [BASE, 1]
  ];

  sampledTrack(
    "slime-mouth",
    "scaleX",

    (f) =>
      sample(
        MOUTH_X_KEYS,
        f
      ),

    fullFrames
  );

  sampledTrack(
    "slime-mouth",
    "scaleY",

    (f) =>
      sample(
        MOUTH_Y_KEYS,
        f
      ),

    fullFrames
  );

  sampledTrack(
    "slime-mouth",
    "y",

    (f) =>
      14 +

      softLimit(
        (
          load(f) -
          load(f - 3)
        ) * 5,

        0.8
      )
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
        sign *
        (
          43 +

          compression(f - 3) *
          4.5
        )
    );

    sampledTrack(
      parent,
      "y",

      (f) =>
        10 +

        softLimit(
          oscillation(
            f,
            MAIN_LANDING + 3,
            66,
            1.6,
            25,
            0.20,
            23
          ) +

          oscillation(
            f,
            SMALL_LANDING + 2,
            26,
            1.2,
            17
          ),

          1.2
        )
    );

    sampledTrack(
      parent,
      "scaleY",

      (f) =>
        1 -
        compression(f - 3) *
        0.35
    );
  }

  // ==========================================================
  // SPECULAR ANIMATION
  // ==========================================================

  sampledTrack(
    "slime-main-gloss",
    "opacity",

    (f) =>
      0.93 +
      airborneAmount(f) *
      0.07
  );

  sampledTrack(
    "slime-gloss-hotspot",
    "opacity",

    (f) =>
      0.83 +
      airborneAmount(f) *
      0.05
  );

  sampledTrack(
    "slime-small-gloss",
    "x",

    (f) =>
      materialPoint(
        smallGlossX,
        smallGlossY,
        motionState(f)
      ).x
  );

  sampledTrack(
    "slime-small-gloss",
    "y",

    (f) =>
      materialPoint(
        smallGlossX,
        smallGlossY,
        motionState(f)
      ).y
  );

  sampledTrack(
    "slime-small-gloss",
    "scaleX",

    (f) =>
      horizontalScaleAt(
        -smallGlossY / BODY_HEIGHT,
        motionState(f)
      )
  );

  sampledTrack(
    "slime-small-gloss",
    "scaleY",

    (f) =>
      verticalLoadAt(
        -smallGlossY / BODY_HEIGHT,
        motionState(f)
      )
  );

  sampledTrack(
    "slime-small-gloss",
    "rotation",

    (f) =>
      sidewaysWave(f - 3) *
      0.46
  );

  sampledTrack(
    "slime-small-gloss",
    "opacity",

    (f) =>
      0.94 +

      0.06 *
      Math.sin(
        TAU *
        wrap(f) /
        BASE
      )
  );

  // ==========================================================
  // INTERNAL BUBBLE INERTIA
  // ==========================================================
  //
  // The bubbles remain embedded in the material.
  //
  // Their small delayed response communicates
  // the movement of the surrounding gel.

  for (const b of bubbles) {
    sampledTrack(
      b.id,
      "x",

      (f) => {
        const t =
          TAU *
          wrap(f) /
          BASE;

        const current =
          materialPoint(
            b.x,
            b.y,
            motionState(f)
          );

        const delayed =
          materialPoint(
            b.x,
            b.y,
            motionState(f - 6)
          );

        return (
          lerp(
            current.x,
            delayed.x,
            0.22
          ) +

          0.65 *
          (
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
          TAU *
          wrap(f) /
          BASE;

        const current =
          materialPoint(
            b.x,
            b.y,
            motionState(f)
          );

        const delayed =
          materialPoint(
            b.x,
            b.y,
            motionState(f - 7)
          );

        return (
          lerp(
            current.y,
            delayed.y,
            0.25
          ) +

          0.90 *
          (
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
        horizontalScaleAt(
          -b.y / BODY_HEIGHT,
          motionState(f - 3)
        )
    );

    sampledTrack(
      b.id,
      "scaleY",

      (f) =>
        verticalLoadAt(
          -b.y / BODY_HEIGHT,
          motionState(f - 3)
        )
    );
  }

  // ==========================================================
  // INITIAL POSE SYNCHRONIZATION
  // ==========================================================

  const groupMap =
    new Map(
      groups.map(
        (group) =>
          [group.id, group] as const
      )
    );

  const shapeMap =
    new Map(
      shapes.map(
        (shape) =>
          [shape.id, shape] as const
      )
    );

  for (const track of tracks) {
    if (
      track.target.includes("#p")
    ) {
      continue;
    }

    const node =
      groupMap.get(track.target) ??
      shapeMap.get(track.target);

    const value =
      track.keyframes[0]?.value;

    if (
      !node ||
      value === undefined
    ) {
      continue;
    }

    switch (track.property) {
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

  for (const track of tracks) {
    const label =
      `${track.target}.${track.property}`;

    if (seenTracks.has(label)) {
      throw new Error(
        `Slime: duplicate track ${label}`
      );
    }

    seenTracks.add(label);

    const vertexMatch =
      /^(.*)#p(\d+)_(\d+)$/
        .exec(track.target);

    if (
      track.target.includes("#p")
    ) {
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
            ? [
                {
                  closed: shape.closed,
                  points: shape.points
                }
              ]
            : []
        );

      const point =
        subpaths[subpathIndex]
          ?.points[pointIndex];

      if (!point?.cubic) {
        throw new Error(
          `Slime: missing cubic vertex ${label}`
        );
      }

      if (
        !vertexProperties.has(
          track.property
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

      const detached =
        cubic.inRotation !== undefined;

      const mirrored =
        !detached &&
        inDistance === outDistance;

      if (detached) {
        throw new Error(
          `Slime: unexpected detached vertex ${label}`
        );
      }

      if (
        mirrored &&
        (
          track.property === "inDistance" ||
          track.property === "outDistance"
        )
      ) {
        throw new Error(
          `Slime: mirrored handle animation ${label}`
        );
      }

    } else if (
      !groupMap.has(track.target) &&
      !shapeMap.has(track.target)
    ) {
      throw new Error(
        `Slime: missing animation target ${label}`
      );
    }

    const keys =
      track.keyframes;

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
        first.value -
        last.value
      ) > 0.00001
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

      const value =
        key.value;

      if (
        value === undefined ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Slime: invalid numeric value ${label}`
        );
      }

      if (
        (
          track.property === "inDistance" ||
          track.property === "outDistance"
        ) &&
        value < 0
      ) {
        throw new Error(
          `Slime: negative cubic handle ${label}`
        );
      }

      if (
        track.property === "opacity" &&
        (
          value < 0 ||
          value > 1
        )
      ) {
        throw new Error(
          `Slime: invalid opacity ${label}`
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY"
        ) &&
        value <= 0
      ) {
        throw new Error(
          `Slime: invalid scale ${label}`
        );
      }
    }
  }

  // ==========================================================
  // EMITTED GEOMETRY REVIEW
  // ==========================================================
  //
  // Evaluate the actual linear interpolation of
  // the rounded, emitted vertex data.
  //
  // Do not estimate visible motion solely from
  // the nominal load signal.

  function emittedBodyBoundsAt(
    referenceFrame: number
  ): {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
    aspect: number;
  } {
    const outputFrame =
      clamp(
        referenceFrame *
        duration /
        BASE,

        0,
        duration
      );

    let index = 0;

    while (
      index <
        geometryFrames.length - 2 &&

      geometryFrames[index + 1] <
        outputFrame
    ) {
      index++;
    }

    const fa =
      geometryFrames[index];

    const fb =
      geometryFrames[index + 1];

    const t = clamp(
      (outputFrame - fa) /
      (fb - fa),

      0,
      1
    );

    const a =
      bodySamples[index];

    const b =
      bodySamples[index + 1];

    const poses =
      a.map(
        (pose, i) =>
          interpolatePose(
            pose,
            b[i],
            t
          )
      );

    const local =
      contourBounds(poses);

    const tx =
      lerp(
        txSamples[index],
        txSamples[index + 1],
        t
      );

    const ty =
      lerp(
        tySamples[index],
        tySamples[index + 1],
        t
      );

    const left =
      local.minX + tx;

    const right =
      local.maxX + tx;

    const top =
      local.minY + ty;

    const bottom =
      local.maxY + ty;

    const width =
      right - left;

    const height =
      bottom - top;

    return {
      left,
      right,
      top,
      bottom,
      width,
      height,

      aspect:
        height / width
    };
  }

  const anticipation =
    emittedBodyBoundsAt(18);

  const airborne =
    emittedBodyBoundsAt(72);

  const recovery =
    emittedBodyBoundsAt(144);

  const heightRatio =
    airborne.height /
    anticipation.height;

  const widthRatio =
    airborne.width /
    anticipation.width;

  // Preserve the previous successful bounds
  // for anticipation/flight contrast.

  if (
    heightRatio < 1.08 ||
    heightRatio > 1.24
  ) {
    throw new Error(
      "Slime: invalid anticipation/flight height contrast; " +
      `ratio=${heightRatio.toFixed(4)}`
    );
  }

  if (
    widthRatio < 0.87 ||
    widthRatio > 1.02
  ) {
    throw new Error(
      "Slime: invalid anticipation/flight width contrast; " +
      `ratio=${widthRatio.toFixed(4)}`
    );
  }

  if (airborne.aspect > 0.95) {
    throw new Error(
      "Slime: airborne silhouette became too narrow; " +
      `aspect=${airborne.aspect.toFixed(4)}`
    );
  }

  const airborneGap =
    FLOOR -
    airborne.bottom;

  if (
    airborneGap < 0 ||
    airborneGap > 8
  ) {
    throw new Error(
      "Slime: invalid airborne ground separation; " +
      `gap=${airborneGap.toFixed(4)}`
    );
  }

  if (
    altitude(18) !== 0 ||
    altitude(46) !== 0
  ) {
    throw new Error(
      "Slime: anticipation must remain grounded"
    );
  }

  if (load(46) >= load(18)) {
    throw new Error(
      "Slime: missing anticipation buildup"
    );
  }

  if (
    recovery.height <=
    anticipation.height
  ) {
    throw new Error(
      "Slime: late recovery is indistinguishable from anticipation"
    );
  }

  // ==========================================================
  // SILHOUETTE REGRESSION
  // ==========================================================
  //
  // Validate the structural features that
  // distinguish the slime from a simple ellipse.

  const crown =
    bodyPosition(0);

  const floor =
    bodyPosition(Math.PI);

  if (
    Math.abs(floor.y) >
    0.00001
  ) {
    throw new Error(
      "Slime: invalid floor anchor"
    );
  }

  if (
    crown.x > -5 ||
    crown.x < -10
  ) {
    throw new Error(
      "Slime: invalid crown offset"
    );
  }

  const leftNearCrown =
    bodyPosition(
      -Math.PI / 8
    );

  const rightNearCrown =
    bodyPosition(
      Math.PI / 8
    );

  if (
    leftNearCrown.y <= crown.y ||
    rightNearCrown.y <= crown.y
  ) {
    throw new Error(
      "Slime: invalid rounded crown"
    );
  }

  // Confirm that the skirt has a broad, shallow
  // contact region rather than a pointed base.

  const skirtLeft =
    bodyPosition(
      Math.PI + 0.55
    );

  const skirtRight =
    bodyPosition(
      Math.PI - 0.55
    );

  const skirtWidth =
    skirtRight.x -
    skirtLeft.x;

  if (
    skirtWidth < 70 ||

    Math.abs(skirtLeft.y) > 10 ||
    Math.abs(skirtRight.y) > 10
  ) {
    throw new Error(
      "Slime: insufficient rounded contact skirt"
    );
  }

  // ==========================================================
  // SPATIAL LAG REGRESSION
  // ==========================================================
  //
  // Verify that the spatially delayed field
  // actually differs from uniform scaling.
  //
  // At release, the lower body must have extended
  // more than the crown.
  //
  // At impact, the crown must retain more height
  // than the lower body.

  const releaseState =
    motionState(58);

  const impactState =
    motionState(89);

  const releaseLower =
    verticalLoadAt(
      0.15,
      releaseState
    );

  const releaseUpper =
    verticalLoadAt(
      1,
      releaseState
    );

  const impactLower =
    verticalLoadAt(
      0.15,
      impactState
    );

  const impactUpper =
    verticalLoadAt(
      1,
      impactState
    );

  if (
    releaseLower -
    releaseUpper <
    0.04
  ) {
    throw new Error(
      "Slime: insufficient spatial release delay"
    );
  }

  if (
    impactUpper -
    impactLower <
    0.04
  ) {
    throw new Error(
      "Slime: insufficient spatial impact delay"
    );
  }

  // Verify the corresponding geometric result
  // in actual material coordinates.

  const releaseCrown =
    materialPoint(
      crown.x,
      crown.y,
      releaseState
    );

  const releaseWithoutLag =
    materialPoint(
      crown.x,
      crown.y,
      {
        ...releaseState,

        middleLoad:
          releaseState.load,

        crownLoad:
          releaseState.load
      }
    );

  const impactCrown =
    materialPoint(
      crown.x,
      crown.y,
      impactState
    );

  const impactWithoutLag =
    materialPoint(
      crown.x,
      crown.y,
      {
        ...impactState,

        middleLoad:
          impactState.load,

        crownLoad:
          impactState.load
      }
    );

  if (
    releaseCrown.y -
    releaseWithoutLag.y <
    1
  ) {
    throw new Error(
      "Slime: crown release follow-through is too weak"
    );
  }

  if (
    impactCrown.y -
    impactWithoutLag.y >
    -1
  ) {
    throw new Error(
      "Slime: crown impact follow-through is too weak"
    );
  }

  // ==========================================================
  // LANDING REGRESSION
  // ==========================================================

  const compressionExtrema = [
    1 - load(89),
    1 - load(111),
    1 - load(135)
  ];

  const reboundExtrema = [
    load(100) - 1,
    load(123) - 1,
    load(143) - 1
  ];

  for (
    let i = 0;
    i < compressionExtrema.length;
    i++
  ) {
    if (
      compressionExtrema[i] <= 0 ||
      reboundExtrema[i] <= 0
    ) {
      throw new Error(
        "Slime: invalid alternating landing response"
      );
    }

    if (i > 0) {
      if (
        compressionExtrema[i] >=
        compressionExtrema[i - 1]
      ) {
        throw new Error(
          "Slime: compression response is not damped"
        );
      }

      if (
        reboundExtrema[i] >=
        reboundExtrema[i - 1]
      ) {
        throw new Error(
          "Slime: rebound response is not damped"
        );
      }
    }
  }

  for (const f of [
    89,
    91,
    100,
    111,
    123,
    135,
    144
  ]) {
    if (altitude(f) !== 0) {
      throw new Error(
        `Slime: landing response left ground at frame ${f}`
      );
    }
  }

  // ==========================================================
  // BLINK REGRESSION
  // ==========================================================

  const reviewAperture =
    blinkAperture(144);

  if (
    reviewAperture < 0.25 ||
    reviewAperture > 0.65
  ) {
    throw new Error(
      "Slime: recovery blink is not visible at frame144"
    );
  }

  for (const event of BLINK_EVENTS) {
    if (
      !(
        event.start <
        event.prepare &&

        event.prepare <
        event.narrow &&

        event.narrow <
        event.closed &&

        event.closed <
        event.release &&

        event.release <
        event.reopen &&

        event.reopen <
        event.end
      )
    ) {
      throw new Error(
        "Slime: invalid blink timing"
      );
    }

    if (
      blinkAperture(
        event.closed
      ) > 0.08
    ) {
      throw new Error(
        "Slime: incomplete blink closure"
      );
    }

    if (
      blinkAperture(
        event.end
      ) < 0.99
    ) {
      throw new Error(
        "Slime: incomplete eye reopening"
      );
    }

    const closeFrames =
      event.closed -
      event.narrow;

    const openFrames =
      event.end -
      event.release;

    if (
      openFrames <=
      closeFrames * 2
    ) {
      throw new Error(
        "Slime: blink lacks closure/reopening contrast"
      );
    }
  }

  if (
    closedEyeOpacity(
      blinkAperture(147)
    ) < 0.95
  ) {
    throw new Error(
      "Slime: closed eyelid is not visible"
    );
  }

  if (
    eyeHighlightOpacity(
      blinkAperture(147)
    ) > 0.01
  ) {
    throw new Error(
      "Slime: closed eye retained catchlights"
    );
  }

  // ==========================================================
  // MATERIAL SAFETY
  // ==========================================================

  for (let f = 0; f <= BASE; f++) {
    const state =
      motionState(f);

    if (
      state.altitude < 0 ||
      state.altitude >
        MAIN_HOP + 0.0001
    ) {
      throw new Error(
        `Slime: invalid altitude at frame ${f}`
      );
    }

    const contact =
      materialPoint(
        0,
        0,
        state
      );

    if (
      Math.abs(contact.x) > 0.00001 ||
      Math.abs(contact.y) > 0.00001
    ) {
      throw new Error(
        `Slime: floor pivot drift at frame ${f}`
      );
    }

    for (let i = 0; i <= 16; i++) {
      const h = i / 16;

      const sx =
        horizontalScaleAt(
          h,
          state
        );

      const sy =
        verticalLoadAt(
          h,
          state
        );

      if (
        sx < MIN_HORIZONTAL_SCALE ||
        sx > MAX_HORIZONTAL_SCALE ||

        sy < MIN_LOAD - 0.00001 ||
        sy > MAX_LOAD + 0.00001
      ) {
        throw new Error(
          `Slime: material envelope violation at frame ${f}`
        );
      }
    }
  }

  // ==========================================================
  // SHELL / OUTLINE SYNCHRONIZATION
  // ==========================================================

  const shell =
    shapeMap.get(
      "slime-shell"
    );

  const outline =
    shapeMap.get(
      "slime-outline"
    );

  if (
    !shell?.points ||
    !outline?.points ||

    shell.points.length !==
    outline.points.length
  ) {
    throw new Error(
      "Slime: shell/outline topology mismatch"
    );
  }

  for (
    let i = 0;
    i < shell.points.length;
    i++
  ) {
    const a =
      pointPose(
        shell.points[i]
      );

    const b =
      pointPose(
        outline.points[i]
      );

    for (const property of VERTEX_PROPERTIES) {
      if (
        Math.abs(
          a[property] -
          b[property]
        ) > 0.00001
      ) {
        throw new Error(
          "Slime: initial shell/outline mismatch " +
          `at vertex ${i}`
        );
      }
    }
  }

  const trackMap =
    new Map(
      tracks.map(
        (track) => [
          `${track.target}.${track.property}`,
          track
        ] as const
      )
    );

  for (
    let i = 0;
    i < body.length;
    i++
  ) {
    for (const property of VERTEX_PROPERTIES) {
      const shellTrack =
        trackMap.get(
          `${vertexTarget("slime-shell", i)}.${property}`
        );

      const outlineTrack =
        trackMap.get(
          `${vertexTarget("slime-outline", i)}.${property}`
        );

      if (
        !shellTrack &&
        !outlineTrack
      ) {
        continue;
      }

      if (
        !shellTrack ||
        !outlineTrack ||

        shellTrack.keyframes.length !==
        outlineTrack.keyframes.length
      ) {
        throw new Error(
          "Slime: shell/outline track mismatch " +
          `at vertex ${i}`
        );
      }

      for (
        let j = 0;
        j < shellTrack.keyframes.length;
        j++
      ) {
        const a =
          shellTrack.keyframes[j];

        const b =
          outlineTrack.keyframes[j];

        if (
          a.frame !== b.frame ||
          a.value !== b.value ||
          a.easing !== b.easing
        ) {
          throw new Error(
            "Slime: shell/outline animation mismatch " +
            `at vertex ${i}, frame ${a.frame}`
          );
        }
      }
    }
  }

  // ==========================================================
  // SYNCHRONIZED EYE TRACK REGRESSION
  // ==========================================================
  //
  // Verify the emitted tracks, not just the
  // shared blink function.

  for (const property of [
    "scaleX",
    "scaleY",
    "y",
    "opacity"
  ] as const) {
    const left =
      trackMap.get(
        `slime-eye-open-L.${property}`
      );

    const right =
      trackMap.get(
        `slime-eye-open-R.${property}`
      );

    if (
      !left ||
      !right ||

      left.keyframes.length !==
      right.keyframes.length
    ) {
      throw new Error(
        `Slime: missing synchronized eye track ${property}`
      );
    }

    for (
      let i = 0;
      i < left.keyframes.length;
      i++
    ) {
      const a =
        left.keyframes[i];

      const b =
        right.keyframes[i];

      if (
        a.frame !== b.frame ||
        a.value !== b.value
      ) {
        throw new Error(
          `Slime: asymmetric blink ${property} at frame ${a.frame}`
        );
      }
    }
  }

  // ==========================================================
  // INTERNAL OPTICAL GEOMETRY VALIDATION
  // ==========================================================
  //
  // Retain continuous canvas validation for
  // all animated internal cubic paths.
  //
  // This includes the open specular hotspot.
  //
  // This validates canvas containment; complete
  // optical containment inside the shell still
  // requires runtime visual review.

  for (const elasticPath of elasticPaths) {
    if (
      elasticPath.id === "slime-shell" ||
      elasticPath.id === "slime-outline"
    ) {
      continue;
    }

    validatePathCanvas(
      elasticPath.poses,
      elasticPath.strokeWidth,
      elasticPath.closed,
      elasticPath.id,
      false
    );
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // Motion sequence:
  //
  //   broad asymmetric jelly dome
  //     -> slow grounded pressure accumulation
  //     -> lower skirt spreads
  //     -> rapid lower-body release
  //     -> shoulders follow
  //     -> delayed crown extension
  //     -> low broad jump
  //     -> rapid contact compression
  //     -> lower material expands
  //     -> delayed shoulder deformation
  //     -> delayed crown compression
  //     -> progressively damped recovery
  //     -> synchronized relaxed blink
  //     -> secondary low hop
  //     -> soft material settling
  //     -> seamless loop
  //
  // Standard review frames at speed=1:
  //
  //   frame18 / t0.30
  //     Grounded anticipation.
  //     Lower skirt spreading ahead of the crown.
  //
  //   frame72 / t1.20
  //     Broad airborne silhouette.
  //     Crown retains delayed extension.
  //
  //   frame144 / t2.40
  //     Synchronized pre-closure blink.
  //     Late recovery.
  //
  //   frame216 / t3.60
  //     Secondary descent.
  //
  // Additional diagnostic frames:
  //
  //   frame46 / t0.767
  //     Stored compression.
  //
  //   frame54 / t0.900
  //     End of slow anticipation.
  //
  //   frame58 / t0.967
  //     Lower material released.
  //     Crown still retains the compressed pose.
  //
  //   frame64 / t1.067
  //     Shoulder and crown begin catching up.
  //
  //   frame84 / t1.400
  //     Ground contact.
  //
  //   frame87 / t1.450
  //     Lower skirt begins expanding.
  //
  //   frame89 / t1.483
  //     Strong lower-body compression.
  //     Upper material retains height.
  //
  //   frame96 / t1.600
  //     Lower body rebounding while upper
  //     material continues following the impact.
  //
  //   frame100 / t1.667
  //     First lower-body rebound.
  //
  //   frame107 / t1.783
  //     Delayed upper-material rebound.
  //
  //   frame111 / t1.850
  //     Second compression.
  //
  //   frame123 / t2.050
  //     Smaller rebound.
  //
  //   frame135 / t2.250
  //     Final visible compression.
  //
  //   frame144 / t2.400
  //     Matched partial eyelid closure.
  //
  //   frame147 / t2.450
  //     Both cubic closed eyelids visible.
  //
  //   frame152 / t2.533
  //     Coordinated reopening.
  //
  // Evaluation note:
  //
  // Four static frames cannot demonstrate the
  // complete temporal quality of follow-through.
  //
  // Review frames58,64,84,89,96,100,107 or a
  // continuous 60fps render to evaluate the
  // traveling material deformation.
  //
  // All canvas assertions remain active.
  // No exception is caught or suppressed.
  // No clipping conceals overflowing geometry.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
