// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime r6 — Living Mint Gel
//
// Source:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   commit: 2212c79
//   blob: 5adec79bd1ee61824c16352a1c7e2dd745e5745a
//
// R6 priorities:
//
//   1. Different temporal responses for crown,
//      shoulders, belly and contact surface.
//   2. Fast release and impact, followed by slower
//      progressively damped material recovery.
//   3. Distinct asymmetrical jelly-dome silhouette.
//   4. Preserve the established palette and expression.
//   5. Preserve continuous canvas-bound validation.
//   6. Maintain >=55% silhouette height throughout.
//
// The motion model no longer relies exclusively on
// group scaling to communicate elasticity.
//
// Geometry is generated from a shared deformation
// field. Shell, outline and internal optical layers
// use the same field and identical sampling times.
//
// Validation remains strict:
//   canvas: [-128,128] on both axes
//   minimum body height: 140.8 units
//   outline expansion included in canvas checks
//   continuous conservative control-point envelopes
//
// TypeScript build and Rive runtime rendering of
// this revision have not been executed.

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
  stretch: number;
  width: number;
  altitude: number;
  drift: number;
  crownLag: number;
  crownWave: number;
  shoulderWave: number;
  bellyWave: number;
  sway: number;
};

type ElasticPath = {
  id: string;
  points: Point[];
  poses: VertexPose[][];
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

const FLOOR = 85;
const BODY_HEIGHT = 166;
const BODY_HALF_WIDTH = 92;

const OUTLINE_WIDTH = 3.4;
const NUMERIC_MARGIN = 0.02;

const HANDLE_EPSILON = 0.001;

const MAIN_HOP = 7;
const SMALL_HOP = 4;

const MAIN_TAKEOFF = 60;
const MAIN_LANDING = 84;

const SMALL_TAKEOFF = 198;
const SMALL_LANDING = 218;

const MIN_STRETCH = 0.90;
const MAX_STRETCH = 1.065;

const MIN_WIDTH_SCALE = 0.98;
const MAX_WIDTH_SCALE = 1.095;

// Maximum local displacement, independently of
// the global squash/stretch transformation.
//
// The limits apply to the actual geometry,
// not to the canvas validator.

const MAX_LOCAL_X = 5.0;
const MAX_LOCAL_Y = 5.5;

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

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function softLimit(
  value: number,
  limit: number
): number {
  return limit * Math.tanh(value / limit);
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

// Force the writer to select CubicAsymmetricVertex
// for animated vertices.
//
// Equal initial handle distances would otherwise
// select CubicMirroredVertex, which does not support
// independent inDistance animation.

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
  index: number
): string {
  return `${shapeId}#p0_${index}`;
}

// ============================================================
// R6 DISTINCT JELLY SILHOUETTE
// ============================================================
//
// R5 remained relatively elliptical.
//
// R6 introduces:
//
//   - a softly off-center crown;
//   - a broad, curved dome;
//   - maximum width below the vertical midpoint;
//   - a low, rounded skirt near the ground;
//   - a smoothly flattened contact surface.
//
// The lower bulge is not a separate appendage.
// All of these features belong to one continuous
// analytic contour.
//
// There are no spikes, pointed droplet tips,
// feet, ears or separate body parts.

function bodyPosition(theta: number): Vec {
  const s = Math.sin(theta);
  const c = Math.cos(theta);

  const t = (1 - c) * 0.5;

  // A slightly stronger lower-belly profile than r5.
  //
  // The Gaussian term adds fullness near the
  // lower shoulder without creating a corner.

  const lowerBelly =
    Math.exp(
      -Math.pow(
        (t - 0.70) / 0.24,
        2
      )
    );

  const fullness =
    0.875 +
    0.175 * t +
    0.065 * lowerBelly +
    0.022 * Math.sin(Math.PI * t);

  const asymmetry =
    1 +
    0.013 *
    Math.sin(theta + 0.7) *
    Math.sin(Math.PI * t);

  // The crown is displaced leftward.
  // This displacement fades naturally toward
  // the centered ground-contact surface.

  const crownOffset =
    -5.2 * Math.pow(1 - t, 2);

  const x =
    BODY_HALF_WIDTH *
    s *
    fullness *
    asymmetry +
    crownOffset;

  // Preserve the smooth upper dome.
  //
  // Gradually flatten the lower half, with
  // continuous derivatives at the midpoint.

  let vertical = t;

  if (t > 0.5) {
    const u = (t - 0.5) * 2;

    vertical +=
      0.5 *
      u * u * u *
      (1 - u);
  }

  return {
    x,
    y:
      -BODY_HEIGHT *
      (1 - vertical)
  };
}

// Periodic cubic Hermite approximation.
// All handles derive from the analytic tangent.
//
// 32 outer vertices maintain the smooth r5
// silhouette while keeping the path manageable.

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
    32
  );
}

function roundedVolume(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 16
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
  const p =
    bodyPosition(theta);

  const cx = -1;
  const cy = -78;

  return {
    x:
      cx + (p.x - cx) * amount,

    y:
      cy + (p.y - cy) * amount
  };
}

// Closed, smoothly tapered optical ribbon.
//
// Both sides of the ribbon derive from the same
// analytic outer contour, preventing the older
// independently authored refraction shapes
// from separating from the shell.

function contourRibbon(
  startAngle: number,
  endAngle: number,
  outerScale: number,
  innerScale: number,
  segments = 16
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

// Writer color format: #AARRGGBB.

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
// PRIMARY MOTION
// ============================================================
//
// R5 rendered reference:
//
//   t0.3:
//     broad compressed pose
//
//   t1.2:
//     approximately 14% taller and 8% narrower
//
// These proportions are substantially better
// than the excessive vertical stretch of r3.
//
// R6 therefore does not increase global stretching.
//
// Instead, the release and impact are faster,
// the loading phase is slower, and the upper
// material retains a delayed response.
//
// The primary scale signal represents the
// load-bearing lower body.
//
// The crown and shoulder responses are generated
// separately by materialDisplacement().

const STRETCH_KEYS: readonly ScalarPose[] = [
  [0, 1.000],
  [5, 1.008],

  // Slow preparation.
  [12, 0.971],
  [18, 0.910],
  [28, 0.906],
  [39, 0.902],

  // Loaded spring.
  [46, 0.900],
  [51, 0.900],
  [54, 0.905],

  // Fast release.
  [56, 0.946],
  [58, 1.015],
  [60, 1.055],

  // Broad flight, without excessive elongation.
  [64, 1.065],
  [68, 1.050],
  [72, 1.042],
  [78, 1.023],
  [84, 1.022],

  // Fast lower-body impact.
  [86, 0.963],
  [89, 0.900],
  [91, 0.902],

  // The lower body rebounds before the crown.
  [96, 0.986],
  [100, 1.061],

  // Decreasing rebound amplitude.
  [106, 1.010],
  [111, 0.946],
  [115, 0.951],
  [123, 1.035],

  [129, 1.000],
  [135, 0.976],
  [143, 1.017],
  [151, 1.004],
  [158, 0.991],
  [168, 1.004],
  [177, 1.000],

  // Smaller secondary preparation.
  [184, 0.975],
  [191, 0.925],
  [195, 0.910],

  // Secondary release.
  [198, 1.045],
  [202, 1.052],
  [208, 1.028],
  [214, 1.010],
  [218, 1.015],

  // Secondary impact.
  [221, 0.916],
  [224, 0.922],
  [230, 1.045],

  // Secondary settling.
  [237, 0.976],
  [245, 1.018],
  [253, 0.991],
  [263, 1.004],
  [275, 0.999],

  [BASE, 1.000]
];

const DRIFT_KEYS: readonly ScalarPose[] = [
  [0, 0],
  [18, 0],
  [39, -0.4],
  [54, -1.0],
  [60, -0.5],
  [67, 0.5],
  [72, 1.5],
  [78, 2.1],
  [84, 2.0],
  [94, 1.5],
  [106, 0.6],
  [126, 0],
  [144, 0],
  [177, 0],

  [191, 0.5],
  [198, 0.1],
  [208, -1.5],
  [218, -1.4],
  [235, -0.4],
  [252, 0],

  [BASE, 0]
];

function stretch(frame: number): number {
  return clamp(
    sample(STRETCH_KEYS, frame),
    MIN_STRETCH,
    MAX_STRETCH
  );
}

function compression(frame: number): number {
  return 1 - stretch(frame);
}

function widthScale(frame: number): number {
  const sy =
    stretch(frame);

  const exponent =
    sy < 1
      ? -0.84
      : -0.25;

  return clamp(
    Math.pow(sy, exponent),
    MIN_WIDTH_SCALE,
    MAX_WIDTH_SCALE
  );
}

function drift(frame: number): number {
  return sample(
    DRIFT_KEYS,
    frame
  );
}

// Low-altitude ballistic arcs.
//
// The contact surface stays close to the ground.
// The visual energy comes primarily from material
// deformation instead of flight distance.

function altitude(frame: number): number {
  const f =
    wrap(frame);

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
// SECONDARY MATERIAL WAVES
// ============================================================
//
// Each material layer receives a different phase.
//
// Lower belly:
//   reacts quickly to compression and impact.
//
// Shoulder:
//   follows the lower belly with a short delay.
//
// Crown:
//   follows both with a longer delay.
//
// The result is a traveling deformation rather
// than a uniformly rescaled silhouette.

function oscillation(
  frame: number,
  start: number,
  duration: number,
  amplitude: number,
  period: number,
  phase = 0,
  decay = 16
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

function crownWave(frame: number): number {
  return (
    oscillation(
      frame,
      58,
      34,
      3.3,
      21,
      0.10,
      16
    ) +

    oscillation(
      frame,
      MAIN_LANDING + 5,
      80,
      6.0,
      23,
      0.20,
      24
    ) +

    oscillation(
      frame,
      SMALL_LANDING + 4,
      44,
      3.8,
      19,
      0.15,
      17
    )
  );
}

function shoulderWave(
  frame: number
): number {
  return (
    oscillation(
      frame,
      56,
      30,
      2.1,
      19,
      0.30,
      14
    ) +

    oscillation(
      frame,
      MAIN_LANDING + 3,
      72,
      4.4,
      22,
      0.70,
      22
    ) +

    oscillation(
      frame,
      SMALL_LANDING + 2,
      40,
      2.8,
      18,
      0.30,
      16
    )
  );
}

function bellyWave(frame: number): number {
  return (
    oscillation(
      frame,
      54,
      24,
      1.7,
      17,
      0.40,
      12
    ) +

    oscillation(
      frame,
      MAIN_LANDING,
      65,
      3.2,
      21,
      1.0,
      20
    ) +

    oscillation(
      frame,
      SMALL_LANDING,
      37,
      2.2,
      17,
      0.70,
      15
    )
  );
}

function sidewaysWave(
  frame: number
): number {
  const f =
    wrap(frame);

  return (
    0.90 *
    Math.sin(TAU * f / BASE) +

    0.40 *
    Math.sin(2 * TAU * f / BASE) -

    1.4 *
    Math.sin(
      Math.PI *
      clamp(
        (f - 6) / 48,
        0,
        1
      )
    ) +

    oscillation(
      f,
      57,
      31,
      2.5,
      25,
      0.50,
      15
    ) +

    oscillation(
      f,
      MAIN_LANDING + 4,
      78,
      5.2,
      27,
      0.90,
      26
    ) +

    oscillation(
      f,
      SMALL_LANDING + 3,
      44,
      -3.6,
      20,
      0.60,
      18
    )
  );
}

// ============================================================
// SHARED MATERIAL STATE
// ============================================================
//
// Cache temporal quantities separately from
// spatial quantities.
//
// This avoids repeatedly evaluating the complete
// motion curves for every numerical derivative
// of every cubic vertex.

function motionState(
  frame: number
): MotionState {
  const f =
    wrap(frame);

  return {
    stretch:
      stretch(f),

    width:
      widthScale(f),

    altitude:
      altitude(f),

    drift:
      drift(f),

    // Positive during extension:
    // the crown is delayed downward.
    //
    // Negative during compression:
    // the crown momentarily retains height.

    crownLag:
      stretch(f) -
      stretch(f - 7),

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
// NONLINEAR MATERIAL DEFORMATION
// ============================================================
//
// The global group transform supplies the
// principal load-bearing squash and stretch.
//
// The local field supplies:
//   1. delayed vertical crown displacement;
//   2. traveling shoulder and belly expansion;
//   3. asymmetric lateral follow-through;
//   4. a locally flattened contact region.
//
// Important:
//   The bottom anchor stays fixed.
//   Displacement saturates smoothly.
//   No discontinuous vertex clamping is used.
//
// This allows stronger visible follow-through
// without exceeding the validated envelope.

function materialDisplacement(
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

  // Shoulder response is strongest in
  // the upper-middle portion of the gel.

  const shoulderWeight =
    Math.exp(
      -Math.pow(
        (h - 0.68) / 0.25,
        2
      )
    );

  // Belly response is strongest lower down.

  const bellyWeight =
    Math.exp(
      -Math.pow(
        (h - 0.31) / 0.23,
        2
      )
    );

  // Smooth attachment to the grounded base.

  const attachment =
    smoothstep(h / 0.20);

  const air =
    clamp(
      state.altitude / MAIN_HOP,
      0,
      1
    );

  const squeeze =
    1 - state.stretch;

  const normalizedX =
    x / BODY_HALF_WIDTH;

  // Lateral deformation travels from the lower
  // belly through the shoulder toward the crown.
  //
  // The crown also has an independent lateral
  // inertia component.

  const lateral =
    state.sway *
    crownWeight +

    normalizedX *
    (
      state.bellyWave *
      bellyWeight *

      0.75 +

      state.shoulderWave *
      shoulderWeight *

      0.60
    ) +

    x *
    squeeze *
    bellyWeight *
    0.12 +

    x *
    air *
    bellyWeight *
    0.010;

  // The crown retains its previous shape during
  // the fastest parts of global compression and
  // extension, then follows with a damped rebound.
  //
  // Y is positive downward.

  const vertical =
    (
      state.crownLag * 42 +

      state.crownWave
    ) *
    crownWeight *

    (1 - air * 0.15) +

    state.shoulderWave *
    shoulderWeight *
    0.45 +

    state.bellyWave *
    bellyWeight *
    0.20 +

    normalizedX *
    state.sway *
    shoulderWeight *
    0.22;

  return {
    x:
      attachment *
      softLimit(
        lateral,
        MAX_LOCAL_X
      ),

    y:
      attachment *
      softLimit(
        vertical,
        MAX_LOCAL_Y
      )
  };
}

// Apply the material field to a cubic vertex
// and transform its tangent using the Jacobian.
//
// Both handle distances remain positive.
// Incoming and outgoing handles remain collinear,
// preserving tangent continuity throughout motion.

function deformVertex(
  point: Point,
  state: MotionState
): VertexPose {
  const p =
    pointPose(point);

  const epsilon = 0.05;

  const left =
    materialDisplacement(
      p.x - epsilon,
      p.y,
      state
    );

  const right =
    materialDisplacement(
      p.x + epsilon,
      p.y,
      state
    );

  const top =
    materialDisplacement(
      p.x,
      p.y - epsilon,
      state
    );

  const bottom =
    materialDisplacement(
      p.x,
      p.y + epsilon,
      state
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

  const displacement =
    materialDisplacement(
      p.x,
      p.y,
      state
    );

  return asymmetricPose({
    x:
      p.x + displacement.x,

    y:
      p.y + displacement.y,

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
// Preserve r5's separate open and closed eye
// representations.
//
// Reduce the left/right time offset from 1 frame
// to 0.25 frames.
//
// This retains slight organic asymmetry without
// producing the unintended wink visible at t2.4.

const BLINK_EVENTS: readonly BlinkEvent[] = [
  {
    start: 23,
    prepare: 25,
    narrow: 27,
    closed: 29,
    release: 30,
    reopen: 34,
    end: 39,
    aperture: 0.46
  },

  {
    start: 81,
    prepare: 83,
    narrow: 85,
    closed: 88,
    release: 91,
    reopen: 96,
    end: 104,
    aperture: 0.40
  },

  // Relaxed recovery blink.
  // Frame144 remains a readable pre-closure pose.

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
    aperture: 0.45
  }
];

function blinkAperture(
  frame: number,
  offset = 0
): number {
  const f =
    wrap(frame - offset);

  for (const event of BLINK_EVENTS) {
    if (
      f < event.start ||
      f > event.end
    ) {
      continue;
    }

    const keys: ScalarPose[] = [
      [event.start, 1],
      [event.prepare, 0.94],
      [event.narrow, event.aperture],
      [event.closed, 0.065],
      [event.release, 0.065],
      [event.reopen, 0.72],
      [event.end, 1]
    ];

    for (
      let i = 0;
      i < keys.length - 1;
      i++
    ) {
      const a = keys[i];
      const b = keys[i + 1];

      if (
        f < a[0] ||
        f > b[0]
      ) {
        continue;
      }

      const t =
        clamp(
          (f - a[0]) /
          (b[0] - a[0]),

          0,
          1
        );

      let eased: number;

      if (i === 1) {
        // Accelerating preparation.
        eased = t * t;
      } else if (i === 2) {
        // Quick final closure.
        eased =
          1 - Math.pow(1 - t, 2);
      } else if (i === 4) {
        // Smooth initial reopening.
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
      (aperture - 0.085) / 0.18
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
    (aperture - 0.30) / 0.45
  );
}

// ============================================================
// EXACT CUBIC BOUNDS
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
    Math.min(bounds.minX, x);

  bounds.maxX =
    Math.max(bounds.maxX, x);

  bounds.minY =
    Math.min(bounds.minY, y);

  bounds.maxY =
    Math.max(bounds.maxY, y);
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
  poses: readonly VertexPose[]
): Bounds {
  const bounds =
    emptyBounds();

  for (
    let i = 0;
    i < poses.length;
    i++
  ) {
    const a =
      poses[i];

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

function productRange(
  aMin: number,
  aMax: number,
  bMin: number,
  bMax: number
): [number, number] {
  const values = [
    aMin * bMin,
    aMin * bMax,
    aMax * bMin,
    aMax * bMax
  ];

  return [
    Math.min(...values),
    Math.max(...values)
  ];
}

// ============================================================
// CONTINUOUS INTERVAL BOUNDS
// ============================================================
//
// Preserve the conservative r5 validator.
//
// Every interpolated handle is contained in a
// radius equal to the maximum endpoint handle
// length around its interpolated anchor.
//
// This remains conservative even when the
// vertex rotation changes between keys.
//
// The cubic segment remains inside the convex
// hull of its four control points.
//
// No permitted canvas dimension is enlarged.

function intervalControlBounds(
  a: readonly VertexPose[],
  b: readonly VertexPose[]
): Bounds {
  const bounds =
    emptyBounds();

  for (
    let i = 0;
    i < a.length;
    i++
  ) {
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
      `Slime: invalid geometry bounds ${label}`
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

  // Established r5 palette, unchanged.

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
  // TIMELINE SAMPLING
  // ==========================================================
  //
  // The final integer-frame timeline is the
  // authoritative sampling grid.
  //
  // Dense geometry sampling during release and
  // impact preserves the fast material response.
  //
  // Slower sections use a coarser grid to avoid
  // unnecessarily large animation payloads.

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

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const t =
      baseFrame(f);

    const dense =
      (t >= 52 && t <= 75) ||
      (t >= 81 && t <= 113) ||
      (t >= 192 && t <= 211) ||
      (t >= 215 && t <= 239);

    const medium =
      (t >= 8 && t <= 52) ||
      (t >= 113 && t <= 164);

    if (
      dense ||
      (medium && f % 2 === 0) ||
      f % 3 === 0
    ) {
      geometryFrameSet.add(f);
    }
  }

  for (const [f] of STRETCH_KEYS) {
    geometryFrameSet.add(
      clamp(
        Math.round(
          f * duration / BASE
        ),
        0,
        duration
      )
    );
  }

  for (const [f] of DRIFT_KEYS) {
    geometryFrameSet.add(
      clamp(
        Math.round(
          f * duration / BASE
        ),
        0,
        duration
      )
    );
  }

  for (const f of [
    18,
    46,
    51,
    54,
    56,
    58,
    60,
    64,
    72,
    84,
    86,
    89,
    91,
    96,
    100,
    111,
    123,
    135,
    144,
    158,
    177,
    195,
    198,
    208,
    216,
    218,
    221,
    230
  ]) {
    geometryFrameSet.add(
      clamp(
        Math.round(
          f * duration / BASE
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

  const sxSamples =
    states.map(
      (state) =>
        round(state.width)
    );

  const sySamples =
    states.map(
      (state) =>
        round(state.stretch)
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
      poses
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
        `Slime: invalid track samples ${target}.${property}`
      );
    }

    const keyframes: Keyframe[] =
      frames.map(
        (frame, i) => ({
          frame,
          value: round(values[i]),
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
    const initial =
      fn(0);

    addTrack(
      target,
      property,
      frames,

      frames.map(
        (f) =>
          f === duration
            ? initial
            : fn(baseFrame(f))
      )
    );
  }

  // ==========================================================
  // OUTER GEOMETRY AND VALIDATION
  // ==========================================================
  //
  // Validate the exact rounded values before
  // authoring the visible character.
  //
  // Shell and outline subsequently reuse
  // the same cached vertex data.

  const body =
    bodyContour();

  const bodySamples =
    generatePoses(body);

  const crownIndex = 0;
  const floorIndex = body.length / 2;

  // Exact per-key bounding boxes.

  for (
    let i = 0;
    i < geometryFrames.length;
    i++
  ) {
    const bounds =
      contourBounds(
        bodySamples[i]
      );

    const sx =
      sxSamples[i];

    const sy =
      sySamples[i];

    const tx =
      txSamples[i];

    const ty =
      tySamples[i];

    const margin =
      W.outline *
      0.5 *
      Math.max(sx, sy) +
      NUMERIC_MARGIN;

    assertCanvas(
      {
        minX:
          bounds.minX * sx +
          tx -
          margin,

        maxX:
          bounds.maxX * sx +
          tx +
          margin,

        minY:
          bounds.minY * sy +
          ty -
          margin,

        maxY:
          bounds.maxY * sy +
          ty +
          margin
      },

      `at frame ${geometryFrames[i]}`
    );

    const height =
      (
        bounds.maxY -
        bounds.minY
      ) * sy;

    // Retain the stronger fill-height criterion,
    // excluding outline thickness.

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

  // Conservative continuous interval validation.
  //
  // This is the same physical criterion as r5,
  // including control-handle reach and the
  // transformed outline width.

  for (
    let i = 0;
    i < geometryFrames.length - 1;
    i++
  ) {
    const a =
      bodySamples[i];

    const b =
      bodySamples[i + 1];

    const local =
      intervalControlBounds(a, b);

    const sxMin =
      Math.min(
        sxSamples[i],
        sxSamples[i + 1]
      );

    const sxMax =
      Math.max(
        sxSamples[i],
        sxSamples[i + 1]
      );

    const syMin =
      Math.min(
        sySamples[i],
        sySamples[i + 1]
      );

    const syMax =
      Math.max(
        sySamples[i],
        sySamples[i + 1]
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

    const xr =
      productRange(
        local.minX,
        local.maxX,
        sxMin,
        sxMax
      );

    const yr =
      productRange(
        local.minY,
        local.maxY,
        syMin,
        syMax
      );

    const margin =
      W.outline *
      0.5 *
      Math.max(
        sxMax,
        syMax
      ) +
      NUMERIC_MARGIN;

    assertCanvas(
      {
        minX:
          xr[0] +
          txMin -
          margin,

        maxX:
          xr[1] +
          txMax +
          margin,

        minY:
          yr[0] +
          tyMin -
          margin,

        maxY:
          yr[1] +
          tyMax +
          margin
      },

      `between frames ${geometryFrames[i]} ` +
      `and ${geometryFrames[i + 1]}`
    );

    // The separation of the crown and floor
    // anchors is a conservative lower bound
    // for the actual silhouette height.
    //
    // Linear interpolation cannot reduce this
    // separation below both endpoint values.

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
      ) *
      syMin;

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

  // The pivot remains at the bottom contact surface.

  addGroup(
    "slime-body",
    "slime-jump"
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
  // SHADOW — PRESERVED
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
  //
  // Preserve the established colors and stop
  // positions.
  //
  // Slightly inset the upper volume to accommodate
  // the more distinctive crown and shoulder profile.

  elastic(
    "slime-upper-volume",

    roundedVolume(
      -12,
      -108,
      58,
      41,
      16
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
      16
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

  elastic(
    "slime-lower-density",

    contourRibbon(
      Math.PI * 0.66,
      Math.PI * 1.34,
      0.957,
      0.70,
      20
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
      Math.PI * 0.79,
      Math.PI * 1.21,
      0.955,
      0.885,
      16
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
      16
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
      16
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
  // MATERIAL-ATTACHED SPECULAR HIGHLIGHTS
  // ==========================================================
  //
  // R5 animated the main highlight as a separate
  // transformed group.
  //
  // R6 embeds its cubic contour directly in the
  // material field.
  //
  // The highlight bends along with the crown,
  // rather than translating as a rigid patch.
  //
  // This reinforces the traveling jelly deformation.

  const glossX = -32;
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
        x: point.x + glossX,
        y: point.y + glossY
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

  // The fine reflection line is also deformed
  // using the shared material field.
  //
  // Its open endpoints remain open.

  const hotspotPoints: Point[] = [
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
  ];

  const hotspotPoses =
    generatePoses(
      hotspotPoints
    );

  line(
    "slime-gloss-hotspot",
    "slime-body",

    hotspotPoses[0].map(
      poseToPoint
    ),

    C.reflection,
    W.glint,

    {
      opacity: 0.88
    }
  );

  elasticPaths.push({
    id: "slime-gloss-hotspot",
    points: copyPoints(hotspotPoints),
    poses: hotspotPoses
  });

  // Small crown reflections retain their
  // established elliptical appearance.

  const smallGlossX = 38;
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
  // Use the same exact vertex samples as the shell.
  // No separate deformation or rounding pass.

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
    poses: bodySamples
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
  // PRIMARY BODY TRANSFORMS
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

  addTrack(
    "slime-body",
    "scaleX",
    geometryFrames,
    sxSamples
  );

  addTrack(
    "slime-body",
    "scaleY",
    geometryFrames,
    sySamples
  );

  // ==========================================================
  // CUBIC VERTEX ANIMATION
  // ==========================================================
  //
  // Only supported vertex properties are emitted.
  //
  // All sampled positions and handles have already
  // been rounded to their emitted representation.
  //
  // No additional transformation is applied here.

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

      for (
        const property
        of VERTEX_PROPERTIES
      ) {
        const values =
          elasticPath.poses.map(
            (poses) =>
              poses[i][property]
          );

        const initial =
          values[0];

        let variation = 0;

        for (const value of values) {
          variation =
            Math.max(
              variation,
              Math.abs(
                value - initial
              )
            );
        }

        if (
          variation <
          0.00001
        ) {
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
  // SHADOW ANIMATION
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
  // FACIAL FOLLOW-THROUGH
  // ==========================================================
  //
  // The face follows the central material.
  //
  // Its additional inertia is smaller than the
  // crown's inertia, which communicates that the
  // face is embedded in the gel rather than
  // independently floating above it.

  function faceDisplacement(
    frame: number
  ): Vec {
    const state =
      motionState(frame);

    const p =
      materialDisplacement(
        faceX,
        faceY,
        state
      );

    const lag =
      stretch(frame) -
      stretch(frame - 4);

    const secondary =
      oscillation(
        frame,
        MAIN_LANDING + 3,
        64,
        1.7,
        23,
        0.30,
        21
      ) +

      oscillation(
        frame,
        SMALL_LANDING + 2,
        31,
        1.2,
        17,
        0.20,
        15
      );

    return {
      x:
        p.x +

        softLimit(
          sidewaysWave(
            frame - 5
          ) * 0.20,

          0.9
        ),

      y:
        p.y +

        softLimit(
          lag * 15 +
          secondary,

          2.1
        )
    };
  }

  sampledTrack(
    "slime-face",
    "x",

    (f) =>
      faceX +
      faceDisplacement(f).x
  );

  sampledTrack(
    "slime-face",
    "y",

    (f) =>
      faceY +
      faceDisplacement(f).y
  );

  sampledTrack(
    "slime-face",
    "rotation",

    (f) =>
      sidewaysWave(f - 4) *
      0.38
  );

  sampledTrack(
    "slime-face",
    "scaleX",

    (f) =>
      Math.pow(
        widthScale(f),
        -0.52
      )
  );

  sampledTrack(
    "slime-face",
    "scaleY",

    (f) =>
      Math.pow(
        stretch(f),
        -0.52
      )
  );

  // ==========================================================
  // EYE REACTION
  // ==========================================================

  const EYE_REACTION_KEYS:
    readonly ScalarPose[] = [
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
    const offset =
      side === "R"
        ? 0.25
        : 0;

    const eye =
      "slime-eye-" + side;

    const open =
      "slime-eye-open-" + side;

    const closed =
      "slime-eye-closed-" + side;

    const aperture = (
      frame: number
    ): number =>
      blinkAperture(
        frame,
        offset
      );

    const closure = (
      frame: number
    ): number =>
      1 - aperture(frame);

    sampledTrack(
      eye,
      "scaleY",

      (f) =>
        sample(
          EYE_REACTION_KEYS,
          f - offset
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
        closure(f) * 0.070,

      fullFrames
    );

    // Upper lid descends slightly toward the
    // cheek instead of closing around a fixed
    // central point.

    sampledTrack(
      open,
      "y",

      (f) =>
        closure(f) * 1.15,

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
        closure(f) * 0.045,

      fullFrames
    );

    sampledTrack(
      closed,
      "y",

      (f) =>
        0.8 +
        closure(f) * 0.35,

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
  // MOUTH EXPRESSION
  // ==========================================================
  //
  // Preserve the open smiling expression.
  //
  // Make the mouth respond immediately after
  // impact, then recover with the embedded face.

  const MOUTH_X_KEYS:
    readonly ScalarPose[] = [
      [0, 1],
      [18, 1],
      [39, 0.97],
      [54, 0.87],
      [61, 0.95],
      [72, 1.035],
      [84, 1],

      [90, 1.13],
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

  const MOUTH_Y_KEYS:
    readonly ScalarPose[] = [
      [0, 1],
      [18, 1],
      [39, 0.92],
      [54, 0.76],
      [61, 1.17],
      [72, 1.08],
      [84, 1],

      [90, 0.67],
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
          stretch(f) -
          stretch(f - 3)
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
            64,
            1.6,
            23,
            0.20,
            22
          ) +

          oscillation(
            f,
            SMALL_LANDING + 2,
            25,
            1.2,
            14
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
  // SMALL SPECULAR REFLECTIONS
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

    (f) => {
      const p =
        materialDisplacement(
          smallGlossX,
          smallGlossY,
          motionState(f)
        );

      return (
        smallGlossX +
        p.x
      );
    }
  );

  sampledTrack(
    "slime-small-gloss",
    "y",

    (f) => {
      const p =
        materialDisplacement(
          smallGlossX,
          smallGlossY,
          motionState(f)
        );

      return (
        smallGlossY +
        p.y
      );
    }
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
  // Each bubble follows the local material field.
  //
  // The additional delayed displacement remains
  // small enough to keep bubbles visually embedded.

  for (const b of bubbles) {
    sampledTrack(
      b.id,
      "x",

      (f) => {
        const t =
          TAU *
          wrap(f) /
          BASE;

        const p =
          materialDisplacement(
            b.x,
            b.y,
            motionState(f)
          );

        const delayed =
          materialDisplacement(
            b.x,
            b.y,
            motionState(f - 6)
          );

        return (
          b.x +

          lerp(
            p.x,
            delayed.x,
            0.25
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

        const p =
          materialDisplacement(
            b.x,
            b.y,
            motionState(f)
          );

        const delayed =
          materialDisplacement(
            b.x,
            b.y,
            motionState(f - 7)
          );

        const lag =
          stretch(f) -
          stretch(f - 6);

        return (
          b.y +

          lerp(
            p.y,
            delayed.y,
            0.30
          ) +

          softLimit(
            lag * 7,
            1.0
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
        1 +

        compression(f - 5) *
        0.20
    );

    sampledTrack(
      b.id,
      "scaleY",

      (f) =>
        1 -

        compression(f - 5) *
        0.20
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

    if (
      seenTracks.has(label)
    ) {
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
  // EMITTED GEOMETRY REGRESSION
  // ==========================================================
  //
  // Evaluate the interpolated emitted geometry
  // rather than relying on nominal scale values.
  //
  // Standard review phases are normalized to
  // BASE=288:
  //
  //   frame18  = t0.3 at speed=1
  //   frame72  = t1.2 at speed=1
  //   frame144 = t2.4 at speed=1
  //   frame216 = t3.6 at speed=1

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

    const t =
      clamp(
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

    const sx =
      lerp(
        sxSamples[index],
        sxSamples[index + 1],
        t
      );

    const sy =
      lerp(
        sySamples[index],
        sySamples[index + 1],
        t
      );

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
      local.minX * sx +
      tx;

    const right =
      local.maxX * sx +
      tx;

    const top =
      local.minY * sy +
      ty;

    const bottom =
      local.maxY * sy +
      ty;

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

  // Preserve r5's successful review-pose contrast.
  //
  // More motion should come from follow-through,
  // not a return to exaggerated vertical scaling.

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

  if (
    airborne.aspect >
    0.95
  ) {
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

  if (
    stretch(46) >=
    stretch(18)
  ) {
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
  // R6 MATERIAL LAG REGRESSION
  // ==========================================================
  //
  // Check both the temporal signal and its
  // actual contribution to the spatial field.
  //
  // This is stronger than checking only the
  // sign of a nominal delay parameter.

  const releaseState =
    motionState(58);

  const impactState =
    motionState(89);

  if (
    releaseState.crownLag <= 0
  ) {
    throw new Error(
      "Slime: missing delayed release response"
    );
  }

  if (
    impactState.crownLag >= 0
  ) {
    throw new Error(
      "Slime: missing delayed impact response"
    );
  }

  const releaseCrown =
    materialDisplacement(
      0,
      -BODY_HEIGHT,
      releaseState
    );

  const releaseCrownWithoutLag =
    materialDisplacement(
      0,
      -BODY_HEIGHT,
      {
        ...releaseState,
        crownLag: 0
      }
    );

  const impactCrown =
    materialDisplacement(
      0,
      -BODY_HEIGHT,
      impactState
    );

  const impactCrownWithoutLag =
    materialDisplacement(
      0,
      -BODY_HEIGHT,
      {
        ...impactState,
        crownLag: 0
      }
    );

  const releaseLagDisplacement =
    releaseCrown.y -
    releaseCrownWithoutLag.y;

  const impactLagDisplacement =
    impactCrown.y -
    impactCrownWithoutLag.y;

  if (
    releaseLagDisplacement <
    1.0
  ) {
    throw new Error(
      "Slime: crown release follow-through is too weak"
    );
  }

  if (
    impactLagDisplacement >
    -1.0
  ) {
    throw new Error(
      "Slime: crown impact follow-through is too weak"
    );
  }

  // ==========================================================
  // LANDING REGRESSION
  // ==========================================================

  const compressionExtrema = [
    1 - stretch(89),
    1 - stretch(111),
    1 - stretch(135)
  ];

  const reboundExtrema = [
    stretch(100) - 1,
    stretch(123) - 1,
    stretch(143) - 1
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

  const reviewLeft =
    blinkAperture(144, 0);

  const reviewRight =
    blinkAperture(144, 0.25);

  if (
    reviewLeft < 0.25 ||
    reviewLeft > 0.65 ||

    reviewRight < 0.25 ||
    reviewRight > 0.80
  ) {
    throw new Error(
      "Slime: recovery blink is not visible at frame144"
    );
  }

  // Prevent the asymmetric half-blink that was
  // visible in the supplied r5 screenshot.

  if (
    Math.abs(
      reviewLeft -
      reviewRight
    ) > 0.10
  ) {
    throw new Error(
      "Slime: excessive left/right blink asymmetry"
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

  for (const offset of [
    0,
    0.25
  ]) {
    const aperture =
      blinkAperture(
        147,
        offset
      );

    if (
      closedEyeOpacity(
        aperture
      ) < 0.95
    ) {
      throw new Error(
        "Slime: closed eyelid is not visible"
      );
    }

    if (
      eyeHighlightOpacity(
        aperture
      ) > 0.01
    ) {
      throw new Error(
        "Slime: closed eye retained catchlights"
      );
    }
  }

  // ==========================================================
  // FLOOR AND MOTION SAFETY
  // ==========================================================

  for (
    let f = 0;
    f <= BASE;
    f++
  ) {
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

    if (
      state.width <
        MIN_WIDTH_SCALE ||

      state.width >
        MAX_WIDTH_SCALE ||

      state.stretch <
        MIN_STRETCH ||

      state.stretch >
        MAX_STRETCH
    ) {
      throw new Error(
        `Slime: scale envelope violation at frame ${f}`
      );
    }

    const contact =
      materialDisplacement(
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

    for (
      const property
      of VERTEX_PROPERTIES
    ) {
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
    for (
      const property
      of VERTEX_PROPERTIES
    ) {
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
  // INTERNAL OPTICAL PATH CANVAS SAFETY
  // ==========================================================
  //
  // The outer contour is not the only geometry
  // capable of overflowing.
  //
  // Also validate the continuous envelopes of
  // the directly animated internal optical paths.
  //
  // The main highlight and hotspot now use the
  // same field as the body, so their vertex
  // animation receives this additional check.
  //
  // This checks canvas containment, not complete
  // geometric containment within the outer shell.

  for (const elasticPath of elasticPaths) {
    if (
      elasticPath.id === "slime-shell" ||
      elasticPath.id === "slime-outline"
    ) {
      continue;
    }

    const shape =
      shapeMap.get(
        elasticPath.id
      );

    if (!shape) {
      throw new Error(
        `Slime: missing elastic path ${elasticPath.id}`
      );
    }

    const strokeWidth =
      shape.stroke?.thickness ??
      0;

    for (
      let i = 0;
      i < geometryFrames.length - 1;
      i++
    ) {
      const local =
        intervalControlBounds(
          elasticPath.poses[i],
          elasticPath.poses[i + 1]
        );

      const sxMin =
        Math.min(
          sxSamples[i],
          sxSamples[i + 1]
        );

      const sxMax =
        Math.max(
          sxSamples[i],
          sxSamples[i + 1]
        );

      const syMin =
        Math.min(
          sySamples[i],
          sySamples[i + 1]
        );

      const syMax =
        Math.max(
          sySamples[i],
          sySamples[i + 1]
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

      const xr =
        productRange(
          local.minX,
          local.maxX,
          sxMin,
          sxMax
        );

      const yr =
        productRange(
          local.minY,
          local.maxY,
          syMin,
          syMax
        );

      const margin =
        strokeWidth *
        0.5 *
        Math.max(
          sxMax,
          syMax
        ) +
        NUMERIC_MARGIN;

      assertCanvas(
        {
          minX:
            xr[0] +
            txMin -
            margin,

          maxX:
            xr[1] +
            txMax +
            margin,

          minY:
            yr[0] +
            tyMin -
            margin,

          maxY:
            yr[1] +
            tyMax +
            margin
        },

        `for ${elasticPath.id} between frames ` +
        `${geometryFrames[i]} and ` +
        `${geometryFrames[i + 1]}`
      );
    }
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // R6 motion:
  //
  //   relaxed asymmetric jelly dome
  //     -> slow grounded loading
  //     -> broad lower-body compression
  //     -> fast release of the lower body
  //     -> delayed extension of the crown
  //     -> low, broad jump
  //     -> rapid grounded impact
  //     -> lower-belly rebound
  //     -> delayed shoulder expansion
  //     -> delayed crown wobble
  //     -> progressively damped recovery
  //     -> coordinated relaxed blink
  //     -> smaller secondary hop
  //     -> secondary material settling
  //     -> seamless loop
  //
  // Standard review frames at speed=1:
  //
  //   t0.30 / frame18
  //     Early grounded compression.
  //
  //   t1.20 / frame72
  //     Broad airborne shape with residual
  //     upper-material follow-through.
  //
  //   t2.40 / frame144
  //     Late recovery and coordinated
  //     pre-closure blink.
  //
  //   t3.60 / frame216
  //     Secondary descent.
  //
  // Additional motion-review frames:
  //
  //   frame46 / t0.767
  //     Stored compression.
  //
  //   frame54 / t0.900
  //     Start of rapid release.
  //
  //   frame58 / t0.967
  //     Lower-body extension while the crown
  //     still trails downward.
  //
  //   frame60 / t1.000
  //     Takeoff.
  //
  //   frame64 / t1.067
  //     Crown following the released body.
  //
  //   frame84 / t1.400
  //     Ground contact.
  //
  //   frame89 / t1.483
  //     Lower-body impact compression.
  //     The crown retains part of its height.
  //
  //   frame96 / t1.600
  //     Lower-body rebound and delayed
  //     upper-material compression.
  //
  //   frame100 / t1.667
  //     First elastic rebound.
  //
  //   frame111 / t1.850
  //     Smaller secondary compression.
  //
  //   frame123 / t2.050
  //     Smaller secondary rebound.
  //
  //   frame135 / t2.250
  //     Final low-amplitude compression.
  //
  //   frame147 / t2.450
  //     Both curved eyelids fully visible.
  //
  //   frame152 / t2.533
  //     Gradual reopening.
  //
  // Continuous runtime rendering remains necessary
  // to verify the subjective naturalness of the
  // material response and silhouette.
  //
  // The strict geometric checks above are retained
  // and must not be treated as substitutes for
  // that visual review.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
