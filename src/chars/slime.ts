// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime r5 — Cohesive Mint Jelly
//
// Source:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   blob: da6574d6eef756e82e6ab666b57c2834ddcd70c4
//
// R5:
//   - bounded squash and stretch
//   - delayed crown response
//   - low, weighted jumps
//   - smooth asymmetric jelly silhouette
//   - coherent internal optical deformation
//   - distinct open/closed eye representations
//   - conservative continuous-interval canvas validation
//   - minimum silhouette height throughout the loop
//
// No runtime canvas-bound exception is suppressed.
// No clipping is used to conceal overflowing geometry.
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
type Easing = NonNullable<Keyframe["easing"]>;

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

type Field = (
  x: number,
  y: number,
  frame: number
) => Vec;

type ElasticPath = {
  id: string;
  points: Point[];
  field: Field;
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
const BODY_HALF_WIDTH = 94;

const OUTLINE_WIDTH = 3.4;

const MAIN_HOP = 7;
const SMALL_HOP = 4;

const MAIN_TAKEOFF = 60;
const MAIN_LANDING = 84;

const SMALL_TAKEOFF = 198;
const SMALL_LANDING = 218;

// Unlike r4, the width limit includes sufficient
// headroom for secondary deformation and cubic handles.

const MIN_STRETCH = 0.89;
const MAX_STRETCH = 1.075;

const MIN_WIDTH_SCALE = 0.98;
const MAX_WIDTH_SCALE = 1.105;

const HANDLE_EPSILON = 0.001;

const LINEAR: Easing = "linear";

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

// The writer selects CubicMirroredVertex when the
// incoming and outgoing handle lengths are equal.
//
// Animated paths must use asymmetric vertices because
// both handle distances are independently animated.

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
// R5 ANALYTIC SILHOUETTE
// ============================================================
//
// A soft, asymmetric gel dome.
//
// The lower half is fuller than the crown.
// The base flattens continuously toward contact.
//
// There are no discrete feet, ears, limbs, or
// polygonal corners.
//
// Unlike a simple ellipse, the body has:
//
//   - a slightly displaced crown;
//   - softly sloping shoulders;
//   - a fuller lower belly;
//   - a flattened contact surface.
//
// This retains a distinct slime silhouette even
// without its facial features.

function bodyPosition(theta: number): Vec {
  const s = Math.sin(theta);
  const c = Math.cos(theta);

  const t = (1 - c) * 0.5;

  const fullness =
    0.935 +
    0.105 * t +
    0.042 * Math.sin(Math.PI * t);

  const asymmetry =
    1 +
    0.009 *
    Math.sin(theta + 0.5) *
    Math.sin(Math.PI * t);

  const crownOffset =
    -3.2 * Math.pow(1 - t, 2);

  const x =
    BODY_HALF_WIDTH *
    s *
    fullness *
    asymmetry +
    crownOffset;

  let vertical = t;

  if (t > 0.5) {
    const u = (t - 0.5) * 2;

    // Continuous soft flattening of the lower body.
    // No hard y clamp or tangent discontinuity.

    vertical +=
      0.5 *
      u * u * u *
      (1 - u);
  }

  return {
    x,
    y: -BODY_HEIGHT * (1 - vertical)
  };
}

// Periodic cubic Hermite approximation.
//
// Each anchor's tangent and handle length are derived
// from the same analytic curve.
//
// Increasing the number of vertices improves the
// curvature without adding manual straight segments.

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

// A contour inset derived from the same outer
// silhouette rather than an unrelated polygon.

function insetPosition(
  theta: number,
  amount: number
): Vec {
  const p = bodyPosition(theta);

  const cx = -1;
  const cy = -78;

  return {
    x: cx + (p.x - cx) * amount,
    y: cy + (p.y - cy) * amount
  };
}

// Closed ribbon following an angular interval
// of the body's analytic contour.
//
// Both ends taper continuously. The control points
// stay inset from the outer body.

function contourRibbon(
  startAngle: number,
  endAngle: number,
  outerScale: number,
  innerScale: number,
  segments = 12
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
// ELASTIC VERTEX DEFORMATION
// ============================================================
//
// A shared displacement field moves the anchor and
// its tangent coherently.
//
// The local Jacobian transforms the cubic tangent.
// Incoming and outgoing handles remain collinear.
//
// Shell, outline, and inset optical paths share
// exactly the same material displacement field.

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
    field(
      p.x,
      p.y,
      frame
    );

  return asymmetricPose({
    x: p.x + displacement.x,
    y: p.y + displacement.y,
    rotation,

    inDistance:
      p.inDistance * magnitude,

    outDistance:
      p.outDistance * magnitude
  });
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
// MOTION MODEL
// ============================================================
//
// R3 rendered reference:
//
//   frame18:
//     compressed, broad silhouette
//
//   frame72:
//     approximately 30% taller and 19% narrower
//     than frame18
//
// The excessive contrast weakened the sense of weight.
//
// R5 preserves the anticipation/release distinction
// but distributes the energy between:
//
//   - bounded group compression;
//   - delayed crown deformation;
//   - delayed sidewall bulging;
//   - facial follow-through;
//   - short vertical displacement.
//
// The main jump uses a shorter flight interval.
// Strong acceleration occurs during release and
// impact, not through exaggerated body elongation.
//
// All authored group-scale values stay inside the
// declared deformation envelope.

const STRETCH_KEYS: readonly ScalarPose[] = [
  [0, 1.00],
  [5, 1.008],

  // Slow anticipation.
  [10, 0.972],
  [18, 0.915],
  [28, 0.908],
  [38, 0.900],
  [46, 0.890],

  // Stored compression.
  [50, 0.890],
  [53, 0.900],

  // Fast release, with crown lag supplied separately.
  [56, 0.975],
  [60, 1.065],
  [64, 1.075],
  [68, 1.055],

  // Broad, heavy airborne pose.
  [72, 1.045],
  [78, 1.020],
  [84, 1.025],

  // Quick impact.
  [88, 0.890],
  [91, 0.890],

  // First rebound.
  [96, 0.965],
  [102, 1.068],

  // Second compression.
  [108, 1.000],
  [114, 0.944],

  // Second rebound.
  [120, 1.000],
  [126, 1.040],

  // Third compression.
  [132, 1.000],
  [138, 0.978],

  // Final low-amplitude rebound.
  [144, 1.012],
  [150, 1.018],
  [160, 0.993],
  [170, 1.003],
  [177, 1.000],

  // Secondary anticipation.
  [182, 0.977],
  [190, 0.925],
  [194, 0.905],

  // Secondary release.
  [198, 1.045],
  [202, 1.058],
  [208, 1.030],
  [214, 1.012],
  [218, 1.020],

  // Secondary impact and recovery.
  [222, 0.910],
  [225, 0.925],
  [231, 1.052],
  [238, 0.975],
  [246, 1.020],
  [254, 0.992],
  [264, 1.004],
  [274, 0.999],

  [BASE, 1.000]
];

const DRIFT_KEYS: readonly ScalarPose[] = [
  [0, 0],
  [18, 0],
  [38, -0.4],
  [53, -1.1],
  [60, -0.7],
  [66, 0.4],
  [72, 1.6],
  [78, 2.2],
  [84, 2.1],
  [94, 1.5],
  [106, 0.7],
  [126, 0],
  [144, 0],
  [177, 0],

  [190, 0.6],
  [198, 0.2],
  [208, -1.6],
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

// Approximate volume preservation with different
// responses for compression and extension.
//
// Compression expands the belly.
// Extension does not aggressively narrow it.

function widthScale(frame: number): number {
  const sy = stretch(frame);

  const exponent =
    sy < 1
      ? -0.82
      : -0.28;

  return clamp(
    Math.pow(sy, exponent),
    MIN_WIDTH_SCALE,
    MAX_WIDTH_SCALE
  );
}

function altitude(frame: number): number {
  const f = wrap(frame);

  function jump(
    start: number,
    end: number,
    height: number
  ): number {
    if (f <= start || f >= end) {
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

function drift(frame: number): number {
  return sample(
    DRIFT_KEYS,
    frame
  );
}

// ============================================================
// SECONDARY MATERIAL MOTION
// ============================================================
//
// The material lag has a deliberate sign:
//
// During extension:
//   stretch(current) > stretch(delayed)
//
// The upper material must lag downward,
// rather than move upward before the body.
//
// During compression:
//   stretch(current) < stretch(delayed)
//
// The upper material momentarily retains height.
//
// This creates a physically readable follow-through
// rather than amplifying every scale change.
//
// Bounded secondary displacement prevents the old
// r4 failure at frame88.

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

  if (t <= 0 || t >= duration) {
    return 0;
  }

  const attack =
    smootherstep(t / 3);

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
      53,
      31,
      1.7,
      19,
      0,
      14
    ) +

    oscillation(
      frame,
      MAIN_LANDING,
      88,
      3.4,
      23,
      0.25,
      26
    ) +

    oscillation(
      frame,
      SMALL_LANDING,
      46,
      2.6,
      18,
      0,
      18
    )
  );
}

function sidewaysWave(
  frame: number
): number {
  const f = wrap(frame);

  return (
    0.85 *
    Math.sin(TAU * f / BASE) +

    0.38 *
    Math.sin(2 * TAU * f / BASE) -

    1.1 *
    Math.sin(
      Math.PI *
      clamp((f - 6) / 47, 0, 1)
    ) +

    oscillation(
      f,
      53,
      31,
      1.7,
      24,
      0.4,
      15
    ) +

    oscillation(
      f,
      MAIN_LANDING,
      88,
      3.3,
      26,
      0.7,
      27
    ) +

    oscillation(
      f,
      SMALL_LANDING,
      46,
      -2.7,
      19,
      0.5,
      18
    )
  );
}

// Bounded, smoothly saturating displacement.
//
// tanh avoids an abrupt change in derivative
// at the displacement limit.

function softLimit(
  value: number,
  limit: number
): number {
  return (
    limit *
    Math.tanh(value / limit)
  );
}

function jellyField(
  response = 1,
  delay = 0
): Field {
  return (x, y, frame) => {
    const f =
      wrap(frame - delay);

    const h = clamp(
      -y / BODY_HEIGHT,
      0,
      1
    );

    // Upper material moves more than the bottom.
    const crown =
      h * h *
      (0.75 + 0.25 * h);

    // Middle sidewalls have the largest bulge.
    const middle =
      Math.sin(Math.PI * h);

    // Lower portions remain firmly attached
    // to the ground-contact pivot.
    const attachment =
      smoothstep(h / 0.25);

    // The crown responds later than the belly.
    const lagFrames =
      1.5 + h * 4.5;

    const localLag =
      stretch(f) -
      stretch(f - lagFrames);

    const delayedSqueeze =
      compression(f - 3);

    const air =
      airborneAmount(f);

    const sway =
      sidewaysWave(f - h * 2);

    const delayedWave =
      crownWave(f - h * 2);

    // Delayed sidewall expansion is small enough
    // to preserve the horizontal canvas envelope.

    const lateral =
      sway * crown +

      x *
      delayedSqueeze *
      0.055 *
      middle +

      x *
      air *
      0.008 *
      middle;

    // Correctly signed follow-through:
    // the crown trails rapid changes in group scale.

    const vertical =
      (
        localLag * 19 +
        delayedWave
      ) *
      crown *
      (1 - air * 0.28) +

      (x / BODY_HALF_WIDTH) *
      sway *
      0.16 *
      middle;

    return {
      x:
        response *
        attachment *
        softLimit(lateral, 3.4),

      y:
        response *
        attachment *
        softLimit(vertical, 3.5)
    };
  };
}

// ============================================================
// BLINK MODEL
// ============================================================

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

  // Recovery blink.
  // At speed=1, frame144 is the pre-closure pose.
  {
    start: 136,
    prepare: 140,
    narrow: 144,
    closed: 146,
    release: 148,
    reopen: 152,
    end: 158,
    aperture: 0.42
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
      [event.prepare, 0.93],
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
        // Gradually accelerate into closure.
        eased = t * t;
      } else if (i === 2) {
        // Rapid final closure.
        eased =
          1 - Math.pow(1 - t, 2);
      } else if (i === 4) {
        // Slower reopening.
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
    (aperture - 0.24) / 0.50
  );
}

// ============================================================
// GEOMETRY AND BOUNDS
// ============================================================

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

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

// Calculate actual extrema of a cubic coordinate,
// rather than relying only on fixed subdivision
// samples which can miss a narrow extremum.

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

  const result: number[] = [
    p0,
    p3
  ];

  const epsilon = 1e-10;

  function addRoot(t: number): void {
    if (t > 0 && t < 1) {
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
    qb * qb - 4 * qa * qc;

  if (discriminant < 0) {
    return result;
  }

  const root =
    Math.sqrt(
      Math.max(0, discriminant)
    );

  addRoot(
    (-qb + root) / (2 * qa)
  );

  addRoot(
    (-qb - root) / (2 * qa)
  );

  return result;
}

function contourBounds(
  poses: readonly VertexPose[]
): Bounds {
  const bounds =
    emptyBounds();

  for (let i = 0; i < poses.length; i++) {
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
        Math.min(bounds.minX, x);

      bounds.maxX =
        Math.max(bounds.maxX, x);
    }

    for (const y of ys) {
      bounds.minY =
        Math.min(bounds.minY, y);

      bounds.maxY =
        Math.max(bounds.maxY, y);
    }
  }

  return bounds;
}

// Conservative range of a product.
//
// Works with positive and negative local coordinates.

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

// Conservative interval envelope for a linearly
// interpolated cubic vertex.
//
// Both the vertex and handle distances interpolate
// linearly. Rotation may change within the interval.
//
// A handle cannot extend farther than its length,
// regardless of its rotation.
//
// Consequently the complete cubic segment remains
// inside the union of these vertex/handle envelopes.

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
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),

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

  const duration = clamp(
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

  // All optical contours use the same material field
  // as the shell. This removes the independent
  // drifting of the old rim and density boundaries.

  const bodyField =
    jellyField(1, 0);

  function elastic(
    id: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): void {
    const original =
      copyPoints(points);

    const initial =
      original.map((p) =>
        poseToPoint(
          deformVertex(
            p,
            0,
            bodyField
          )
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
      field: bodyField
    });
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

  // All deformation occurs around the floor pivot.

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

  const glossX = -34;
  const glossY = -120;

  const smallGlossX = 41;
  const smallGlossY = -128;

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
  // The shadow never follows the body vertically.
  //
  // The reduced jump height keeps the body close
  // to its actual ground-contact plane.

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

  const body =
    bodyContour();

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
    )
  );

  // ==========================================================
  // INTERNAL OPTICAL VOLUME
  // ==========================================================
  //
  // Colors remain those of r3/r4.
  //
  // The inner forms are kept farther inside the shell
  // and receive its exact deformation field.

  elastic(
    "slime-upper-volume",

    roundedVolume(
      -12,
      -109,
      61,
      43,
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
      65,
      47,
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
  //
  // Construct the dark lower layer from a smooth
  // inset contour instead of independent hard corners.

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
  //
  // The side ribbons are derived directly from
  // bodyPosition(), with an inward margin.
  //
  // Unlike the old manually placed side paths,
  // they cannot independently drift away from
  // the analytic shell.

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
  // SPECULAR HIGHLIGHTS
  // ==========================================================

  path(
    "slime-main-gloss",
    "slime-gloss",

    anchors([
      [-25,   7, -65,  3,  9],
      [-12, -11, -29, 10, 10],
      [  9, -14,   8, 10,  8],
      [ 20,  -6,  75,  6,  5],
      [ 11,  -2, 180,  6,  8],
      [ -5,   0, 155,  8,  8],
      [-17,  10, 132,  6,  4],
      [-24,  13, 230,  4,  4]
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
      tangent(
        -18, 1, -49, 0, 6
      ),

      smooth(
        -9, -7, -23, 5.5
      ),

      tangent(
        4, -9, 4, 5, 0
      )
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
  // OUTER CONTOUR
  // ==========================================================
  //
  // Use precisely the same base points, field,
  // frame sampling, rounding, and interpolation
  // as slime-shell.
  //
  // There is no separate outline animation model.

  shapes.push({
    id: "slime-outline",
    parent: "slime-body",
    type: "polygon",

    x: 0,
    y: 0,

    closed: true,

    points:
      body.map((p) =>
        poseToPoint(
          deformVertex(
            p,
            0,
            bodyField
          )
        )
      ),

    stroke: inkStroke()
  });

  elasticPaths.push({
    id: "slime-outline",
    points: copyPoints(body),
    field: bodyField
  });

  // ==========================================================
  // FACIAL FEATURES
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

    // Closed eyelid: an independently drawn
    // shallow cubic arch, not a flattened ellipse.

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
  // CHEEKS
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
  // MOUTH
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
  // ACTUAL TIMELINE SAMPLING
  // ==========================================================
  //
  // Sample directly on the final integer-frame grid.
  //
  // The old approach rounded independently authored
  // base frames onto a shorter timeline, potentially
  // replacing important neighboring keys.
  //
  // R5 instead evaluates the normalized model at
  // actual output frames.
  //
  // All geometry and body transform tracks use an
  // identical grid, enabling continuous-interval
  // validation of their real interpolation.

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

  // Moderate sampling density for the vertex tracks.
  for (
    let f = 0;
    f <= duration;
    f += 3
  ) {
    geometryFrameSet.add(f);
  }

  // All extrema of the motion model.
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

  // Standard review poses and important motion events.
  for (const f of [
    18,
    46,
    53,
    MAIN_TAKEOFF,
    64,
    72,
    MAIN_LANDING,
    88,
    91,
    102,
    114,
    126,
    138,
    144,
    150,
    177,
    SMALL_TAKEOFF,
    208,
    216,
    SMALL_LANDING,
    222,
    231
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

  // Dense sampling through the fast transitions.
  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const t = baseFrame(f);

    if (
      (t >= 50 && t <= 68) ||
      (t >= 80 && t <= 104) ||
      (t >= 190 && t <= 205) ||
      (t >= 214 && t <= 232)
    ) {
      geometryFrameSet.add(f);
    }
  }

  const geometryFrames =
    [...geometryFrameSet]
      .sort((a, b) => a - b);

  // Blink and facial tracks have a finer time grid.

  const fullFrames =
    Array.from(
      { length: duration + 1 },
      (_, i) => i
    );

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

          value:
            round(values[i]),

          easing: LINEAR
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

      frames.map((f) =>
        f === duration
          ? first
          : fn(baseFrame(f))
      )
    );
  }

  // ==========================================================
  // BODY GEOMETRY SAMPLES
  // ==========================================================
  //
  // Cache the exact rounded vertex values that will be
  // emitted into the animation.
  //
  // The validator therefore sees the same data as
  // the animation tracks, not a different approximation.

  const bodySamples: VertexPose[][] =
    geometryFrames.map((f) => {
      const t =
        baseFrame(f);

      return body.map((p) =>
        deformVertex(
          p,
          t,
          bodyField
        )
      );
    });

  const sxSamples =
    geometryFrames.map((f) =>
      round(
        widthScale(
          baseFrame(f)
        )
      )
    );

  const sySamples =
    geometryFrames.map((f) =>
      round(
        stretch(
          baseFrame(f)
        )
      )
    );

  const txSamples =
    geometryFrames.map((f) =>
      round(
        drift(
          baseFrame(f)
        )
      )
    );

  const tySamples =
    geometryFrames.map((f) =>
      round(
        FLOOR -
        altitude(
          baseFrame(f)
        )
      )
    );

  // ==========================================================
  // STRICT CONTINUOUS CANVAS VALIDATION
  // ==========================================================
  //
  // R4 checked individual sampled poses and could
  // still produce invalid geometry between them.
  //
  // R5 validates:
  //
  //   1. exact cubic extrema at each emitted key;
  //   2. conservative control-point envelopes between
  //      every pair of consecutive keys;
  //   3. transformed outline half-width;
  //   4. minimum silhouette height throughout each
  //      linearly interpolated interval.
  //
  // The physical canvas remains [-128, 128].
  // Its permitted size has NOT been enlarged.
  //
  // A small numerical safety margin is added rather
  // than removing or weakening a failing assertion.

  const NUMERIC_MARGIN = 0.02;

  function checkCanvas(
    bounds: Bounds,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    frame: number
  ): void {
    const margin =
      W.outline *
      0.5 *
      Math.max(sx, sy) +
      NUMERIC_MARGIN;

    const left =
      bounds.minX * sx +
      tx -
      margin;

    const right =
      bounds.maxX * sx +
      tx +
      margin;

    const top =
      bounds.minY * sy +
      ty -
      margin;

    const bottom =
      bounds.maxY * sy +
      ty +
      margin;

    if (
      left < -CANVAS_HALF ||
      right > CANVAS_HALF ||
      top < -CANVAS_HALF ||
      bottom > CANVAS_HALF
    ) {
      throw new Error(
        `Slime: contour exceeds canvas at frame ${frame}; ` +
        `bounds=(${left.toFixed(3)},${top.toFixed(3)})` +
        `..(${right.toFixed(3)},${bottom.toFixed(3)})`
      );
    }

    // Height deliberately excludes the outline.
    // This is stricter than measuring the complete
    // rendered outer bounding box.

    const height =
      (
        bounds.maxY -
        bounds.minY
      ) * sy;

    if (height < MIN_BODY_HEIGHT) {
      throw new Error(
        `Slime: silhouette height below 55% at frame ${frame}; ` +
        `height=${height.toFixed(3)}`
      );
    }
  }

  for (
    let i = 0;
    i < geometryFrames.length;
    i++
  ) {
    const bounds =
      contourBounds(
        bodySamples[i]
      );

    checkCanvas(
      bounds,
      sxSamples[i],
      sySamples[i],
      txSamples[i],
      tySamples[i],
      geometryFrames[i]
    );
  }

  // bodyContour() uses theta=0 at the crown and
  // theta=PI at the bottom.
  //
  // With 32 vertices, point16 is the floor anchor.
  //
  // The distance between these two anchors is a lower
  // bound for the complete silhouette height.

  const crownIndex = 0;

  const floorIndex =
    body.length / 2;

  for (
    let i = 0;
    i < geometryFrames.length - 1;
    i++
  ) {
    const a =
      bodySamples[i];

    const b =
      bodySamples[i + 1];

    const localBounds =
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
        localBounds.minX,
        localBounds.maxX,
        sxMin,
        sxMax
      );

    const yr =
      productRange(
        localBounds.minY,
        localBounds.maxY,
        syMin,
        syMax
      );

    const margin =
      W.outline *
      0.5 *
      Math.max(sxMax, syMax) +
      NUMERIC_MARGIN;

    const left =
      xr[0] + txMin - margin;

    const right =
      xr[1] + txMax + margin;

    const top =
      yr[0] + tyMin - margin;

    const bottom =
      yr[1] + tyMax + margin;

    if (
      left < -CANVAS_HALF ||
      right > CANVAS_HALF ||
      top < -CANVAS_HALF ||
      bottom > CANVAS_HALF
    ) {
      throw new Error(
        "Slime: continuous contour envelope exceeds canvas " +
        `between frames ${geometryFrames[i]} and ` +
        `${geometryFrames[i + 1]}; ` +
        `bounds=(${left.toFixed(3)},${top.toFixed(3)})` +
        `..(${right.toFixed(3)},${bottom.toFixed(3)})`
      );
    }

    // Because the anchor coordinates interpolate
    // linearly, their vertical separation cannot
    // become smaller than both endpoint separations.
    //
    // Multiplying by the interval's minimum scale
    // gives a conservative lower bound.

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
      ) * syMin;

    if (
      guaranteedHeight <
      MIN_BODY_HEIGHT + NUMERIC_MARGIN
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
  // Only the following vertex properties are emitted:
  //
  //   x
  //   y
  //   rotation
  //   inDistance
  //   outDistance
  //
  // The first and last values use the same asymmetric
  // representation as the initial scene geometry.

  for (const elasticPath of elasticPaths) {
    const isOuterContour =
      elasticPath.id === "slime-shell" ||
      elasticPath.id === "slime-outline";

    const poses =
      isOuterContour
        ? bodySamples
        : geometryFrames.map((f) =>
            elasticPath.points.map((p) =>
              deformVertex(
                p,
                baseFrame(f),
                elasticPath.field
              )
            )
          );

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
          poses.map(
            (framePoses) =>
              framePoses[i][property]
          );

        const first =
          values[0];

        let variation = 0;

        for (const value of values) {
          variation =
            Math.max(
              variation,
              Math.abs(value - first)
            );
        }

        // Constant properties already exist on
        // the initialized vertex and need no track.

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
  // SHADOW RESPONSE
  // ==========================================================

  function shadowResponse(
    frame: number
  ): number {
    const h =
      airborneAmount(frame);

    return (
      h * 0.4 +
      smootherstep(h) * 0.6
    );
  }

  sampledTrack(
    "slime-shadow",
    "x",

    (f) =>
      drift(f)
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
  // The face is embedded in the same material field
  // as the outer shell.
  //
  // A small additional delay gives it inertia
  // without allowing facial features to drift
  // toward or beyond the outline.

  function faceDisplacement(
    frame: number
  ): Vec {
    const p =
      bodyField(
        faceX,
        faceY,
        frame
      );

    const lag =
      stretch(frame) -
      stretch(frame - 5);

    return {
      x:
        p.x +

        softLimit(
          oscillation(
            frame,
            MAIN_LANDING,
            76,
            1.7,
            24,
            0.4,
            25
          ) +

          oscillation(
            frame,
            SMALL_LANDING,
            30,
            -1.2,
            17
          ),

          1.3
        ),

      y:
        p.y +

        softLimit(
          lag * 11 +

          oscillation(
            frame,
            MAIN_LANDING,
            76,
            2.3,
            24,
            0.5,
            25
          ) +

          oscillation(
            frame,
            SMALL_LANDING,
            30,
            1.6,
            16
          ),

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
      0.30
  );

  // Partial inverse-scale compensation keeps the
  // expression readable while allowing the face
  // to participate in the body's elasticity.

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

  const EYE_REACTION_KEYS: readonly ScalarPose[] = [
    [0, 1],
    [38, 1],
    [53, 0.92],
    [62, 1.045],
    [72, 1.015],
    [80, 1],
    [89, 0.92],
    [102, 1.035],
    [114, 1],

    [136, 1],
    [158, 1],

    [185, 1],
    [194, 0.94],
    [202, 1.03],
    [210, 1],

    [218, 1],
    [222, 0.88],
    [231, 1],

    [BASE, 1]
  ];

  for (const side of ["L", "R"] as const) {
    const offset =
      side === "R" ? 1 : 0;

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
        closure(f) * 0.085,

      fullFrames
    );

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

  const MOUTH_X_KEYS: readonly ScalarPose[] = [
    [0, 1],
    [18, 1],
    [38, 0.97],
    [53, 0.87],
    [61, 0.95],
    [72, 1.035],
    [84, 1],
    [89, 1.13],
    [102, 0.96],
    [114, 1],

    [136, 1],
    [146, 1.04],
    [158, 1],

    [177, 1],
    [194, 0.91],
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
    [53, 0.76],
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
    [194, 0.82],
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
        sign * (
          43 +
          compression(f - 3) * 4.5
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
            MAIN_LANDING + 2,
            76,
            1.6,
            24,
            0,
            24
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
  // MATERIAL-ATTACHED SPECULAR HIGHLIGHTS
  // ==========================================================
  //
  // Reflections follow their actual material
  // coordinates, using the same field as the shell.
  //
  // Independent highlight motion is restricted
  // to a small optical slip.

  sampledTrack(
    "slime-gloss",
    "x",

    (f) => {
      const p =
        bodyField(
          glossX,
          glossY,
          f
        );

      return (
        glossX +
        p.x -
        sidewaysWave(f) * 0.10
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "y",

    (f) => {
      const p =
        bodyField(
          glossX,
          glossY,
          f
        );

      return (
        glossY +
        p.y +

        compression(f - 2) *
        3
      );
    }
  );

  sampledTrack(
    "slime-gloss",
    "rotation",

    (f) =>
      sidewaysWave(f - 2) *
      0.38
  );

  sampledTrack(
    "slime-gloss",
    "scaleX",

    (f) =>
      1 +
      compression(f - 2) *
      0.22
  );

  sampledTrack(
    "slime-gloss",
    "scaleY",

    (f) =>
      1 -
      compression(f - 2) *
      0.20
  );

  sampledTrack(
    "slime-gloss",
    "opacity",

    (f) =>
      0.93 +
      airborneAmount(f) * 0.07
  );

  sampledTrack(
    "slime-small-gloss",
    "x",

    (f) => {
      const p =
        bodyField(
          smallGlossX,
          smallGlossY,
          f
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
        bodyField(
          smallGlossX,
          smallGlossY,
          f
        );

      return (
        smallGlossY +
        p.y +

        compression(f - 2) *
        2.5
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
  // Bubbles follow the shared material field and
  // exhibit only a very small delayed drift inside it.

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
          bodyField(
            b.x,
            b.y,
            f
          );

        const delayed =
          bodyField(
            b.x,
            b.y,
            f - 6
          );

        return (
          b.x +

          lerp(
            p.x,
            delayed.x,
            0.25
          ) +

          0.65 * (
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
          bodyField(
            b.x,
            b.y,
            f
          );

        const delayed =
          bodyField(
            b.x,
            b.y,
            f - 6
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
            lag * 6,
            0.9
          ) +

          0.90 * (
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
        (g) => [g.id, g] as const
      )
    );

  const shapeMap =
    new Map(
      shapes.map(
        (s) => [s.id, s] as const
      )
    );

  for (const track of tracks) {
    // Vertex transforms must never be applied
    // to their owning shape or group.

    if (track.target.includes("#p")) {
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

    if (track.target.includes("#p")) {
      if (!vertexMatch) {
        throw new Error(
          `Slime: invalid vertex target ${label}`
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
  // MOTION REGRESSION CHECKS
  // ==========================================================
  //
  // Evaluate the actual emitted geometry interpolation,
  // rather than comparing only nominal scale values.
  //
  // The standard review phases remain normalized
  // to BASE=288. At speed=1:
  //
  //   frame18  = 0.30s
  //   frame72  = 1.20s
  //   frame144 = 2.40s
  //   frame216 = 3.60s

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
      local.minX * sx + tx;

    const right =
      local.maxX * sx + tx;

    const top =
      local.minY * sy + ty;

    const bottom =
      local.maxY * sy + ty;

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

  // The shape must stretch enough to communicate
  // release, but remain broad and heavy.

  if (
    heightRatio < 1.08 ||
    heightRatio > 1.24
  ) {
    throw new Error(
      "Slime: invalid anticipation/flight height contrast; " +
      `ratio=${heightRatio.toFixed(4)}`
    );
  }

  // Preserve lateral mass during flight.

  if (
    widthRatio < 0.87 ||
    widthRatio > 1.02
  ) {
    throw new Error(
      "Slime: invalid anticipation/flight width contrast; " +
      `ratio=${widthRatio.toFixed(4)}`
    );
  }

  // The airborne silhouette must not become
  // a narrow egg.

  if (airborne.aspect > 0.95) {
    throw new Error(
      "Slime: airborne silhouette became too narrow; " +
      `aspect=${airborne.aspect.toFixed(4)}`
    );
  }

  const airborneGap =
    FLOOR - airborne.bottom;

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

  // The stored-energy pose must be more compressed
  // than the early anticipation pose.

  if (
    stretch(46) >=
    stretch(18)
  ) {
    throw new Error(
      "Slime: missing anticipation buildup"
    );
  }

  // ==========================================================
  // LANDING REGRESSION
  // ==========================================================

  const compressionExtrema = [
    1 - stretch(88),
    1 - stretch(114),
    1 - stretch(138)
  ];

  const reboundExtrema = [
    stretch(102) - 1,
    stretch(126) - 1,
    stretch(150) - 1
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

  if (
    recovery.height <=
    anticipation.height
  ) {
    throw new Error(
      "Slime: late recovery is indistinguishable from anticipation"
    );
  }

  for (const f of [
    88,
    91,
    102,
    114,
    126,
    138,
    144,
    150
  ]) {
    if (altitude(f) !== 0) {
      throw new Error(
        `Slime: landing response left ground at frame ${f}`
      );
    }
  }

  // ==========================================================
  // MATERIAL LAG REGRESSION
  // ==========================================================
  //
  // Verify the sign of the delayed crown response
  // during both release and impact.
  //
  // Positive local y is downward.
  //
  // Release must produce positive inertial lag;
  // impact must produce negative inertial lag.

  const releaseLag =
    stretch(58) -
    stretch(52);

  const impactLag =
    stretch(88) -
    stretch(82);

  if (releaseLag <= 0) {
    throw new Error(
      "Slime: missing delayed release response"
    );
  }

  if (impactLag >= 0) {
    throw new Error(
      "Slime: missing delayed impact response"
    );
  }

  // ==========================================================
  // BLINK REGRESSION
  // ==========================================================

  const reviewLeft =
    blinkAperture(144, 0);

  const reviewRight =
    blinkAperture(144, 1);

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
        "Slime: incomplete blink reopening"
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
        "Slime: blink timing lacks acceleration contrast"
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
  // FLOOR AND MOTION SAFETY
  // ==========================================================

  for (
    let f = 0;
    f <= BASE;
    f++
  ) {
    const h =
      altitude(f);

    if (
      h < 0 ||
      h > MAIN_HOP + 0.0001
    ) {
      throw new Error(
        `Slime: invalid altitude at frame ${f}`
      );
    }

    const sx =
      widthScale(f);

    const sy =
      stretch(f);

    if (
      sx < MIN_WIDTH_SCALE ||
      sx > MAX_WIDTH_SCALE ||

      sy < MIN_STRETCH ||
      sy > MAX_STRETCH
    ) {
      throw new Error(
        `Slime: scale envelope violation at frame ${f}`
      );
    }

    const contact =
      bodyField(
        0,
        0,
        f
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
    shapeMap.get("slime-shell");

  const outline =
    shapeMap.get("slime-outline");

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
          `Slime: initial shell/outline mismatch at vertex ${i}`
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
          `Slime: shell/outline track mismatch at vertex ${i}`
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
          a.value !== b.value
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
  // FINAL ANIMATION
  // ==========================================================
  //
  // Motion sequence:
  //
  //   relaxed rounded gel
  //   -> gradually loaded anticipation
  //   -> broad compressed contact pose
  //   -> rapid release
  //   -> delayed crown extension
  //   -> short weighted flight
  //   -> grounded impact
  //   -> upper material follows the lower body
  //   -> progressively damped rebounds
  //   -> relaxed recovery blink
  //   -> secondary short hop
  //   -> final recovery
  //   -> seamless loop
  //
  // Important review frames at speed=1:
  //
  //   t0.00 / frame0
  //     neutral silhouette
  //
  //   t0.30 / frame18
  //     early grounded anticipation
  //
  //   t0.77 / frame46
  //     stored compression
  //
  //   t0.97 / frame58
  //     rapid body release with crown lag
  //
  //   t1.20 / frame72
  //     broad airborne silhouette
  //
  //   t1.40 / frame84
  //     ground contact
  //
  //   t1.47 / frame88
  //     main impact; explicitly included in
  //     continuous canvas validation
  //
  //   t1.70 / frame102
  //     first rebound
  //
  //   t1.90 / frame114
  //     second compression
  //
  //   t2.10 / frame126
  //     second rebound
  //
  //   t2.33 / frame140
  //     blink preparation
  //
  //   t2.40 / frame144
  //     narrowed eyes during late recovery
  //
  //   t2.45 / frame147
  //     fully closed curved eyelids
  //
  //   t2.53 / frame152
  //     slower reopening
  //
  //   t2.63 / frame158
  //     restored expression
  //
  //   t3.60 / frame216
  //     secondary descent
  //
  // The complete cubic geometry is checked against
  // the original 256x256 boundary, with outline
  // expansion and conservative inter-key envelopes.
  //
  // The 55% requirement is a minimum height
  // requirement across the entire authored loop,
  // including impact poses.
  //
  // Runtime visual review is still necessary to
  // assess the subjective quality of elasticity,
  // material appearance, and blinking.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
