// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. Original vector slime.
// See LICENSE and AGENTS.md.
//
// Slime r8 — Soft Pudding Jelly
//
// Based on:
//   ODU33104/rive-mcp
//   chars-wip/src/chars/slime.ts
//   commit: 6c3c96d
//
// R8 replaces the increasingly egg-like analytic
// contour with an explicitly designed jelly profile.
//
// Key design decisions:
//   - broad rounded crown;
//   - full, gently curved upper shoulders;
//   - independently spreading lower skirt;
//   - asymmetric elastic follow-through;
//   - stronger anticipation/flight contrast;
//   - delayed compression after landing;
//   - progressively damped elastic recovery;
//   - synchronized curved eyelids;
//   - shared deformation of shell and optical layers.
//
// The body uses animated cubic vertices rather than
// uniform animated group scaling.
//
// Validation:
//   - exact cubic bounds at authored keyframes;
//   - conservative bounds between keyframes;
//   - original canvas limits of +/-128;
//   - minimum continuous body height of 140.8;
//   - outline expansion included;
//   - independent cubic handles;
//   - synchronized shell and outline;
//   - synchronized eye tracks;
//   - identical loop endpoints.
//
// No runtime clipping or suppressed validation errors.
//
// TypeScript compilation and Rive runtime rendering
// of this revision have not been verified.
// No repository changes have been made.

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

type Pose = {
  x: number;
  y: number;
  rotation: number;
  inDistance: number;
  outDistance: number;
};

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type ScalarKey = [
  frame: number,
  value: number
];

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type VertexProperty =
  | "x"
  | "y"
  | "rotation"
  | "inDistance"
  | "outDistance";

type MaterialState = {
  frame: number;
  altitude: number;
  drift: number;

  lower: number;
  middle: number;
  crown: number;

  skirt: number;
  belly: number;
  shoulder: number;

  lean: number;
  crownDrop: number;
  shoulderDrop: number;
};

type ElasticPath = {
  id: string;
  poses: Pose[][];
  closed: boolean;
  strokeWidth: number;
  minimumHeight: boolean;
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

const OUTLINE = 3.4;
const MARGIN = 0.02;

const HANDLE_EPSILON = 0.001;

const MAIN_TAKEOFF = 60;
const MAIN_LANDING = 84;

const SMALL_TAKEOFF = 198;
const SMALL_LANDING = 218;

const MAIN_HOP = 7;
const SMALL_HOP = 4;

const MIN_LOAD = 0.89;
const MAX_LOAD = 1.065;

const PROPERTIES: readonly VertexProperty[] = [
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance"
];

// ============================================================
// Numeric utilities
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
    (t * (6 * t - 15) + 10);
}

function gaussian(
  value: number,
  center: number,
  width: number
): number {
  const d = (value - center) / width;
  return Math.exp(-d * d);
}

function softLimit(
  value: number,
  limit: number
): number {
  return limit * Math.tanh(value / limit);
}

function unwrapAngle(
  value: number,
  reference: number
): number {
  while (value - reference > 180) {
    value -= 360;
  }

  while (value - reference < -180) {
    value += 360;
  }

  return value;
}

function sample(
  keys: readonly ScalarKey[],
  frame: number
): number {
  const f = wrap(frame);

  for (let i = 0; i < keys.length - 1; i++) {
    const [fa, va] = keys[i];
    const [fb, vb] = keys[i + 1];

    if (f < fa || f > fb) {
      continue;
    }

    return lerp(
      va,
      vb,
      smootherstep((f - fa) / (fb - fa))
    );
  }

  return keys[keys.length - 1][1];
}

function mix(
  a: string,
  b: string,
  t: number
): string {
  const aa = a.replace(/^#/, "");
  const bb = b.replace(/^#/, "");

  let result = "#";

  for (let i = 0; i < 6; i += 2) {
    result += Math.round(
      lerp(
        parseInt(aa.slice(i, i + 2), 16),
        parseInt(bb.slice(i, i + 2), 16),
        clamp(t, 0, 1)
      )
    ).toString(16).padStart(2, "0");
  }

  return result;
}

// Writer color format: #AARRGGBB.

function alpha(
  color: string,
  opacity: number
): string {
  return (
    "#" +
    Math.round(
      clamp(opacity, 0, 1) * 255
    ).toString(16).padStart(2, "0") +
    color.replace(/^#/, "")
  );
}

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
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      stops: stops.map(
        ([position, color]) => ({
          position,
          color
        })
      )
    }
  };
}

// ============================================================
// Cubic geometry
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

function anchors(data: Anchor[]): Point[] {
  return data.map((a) => tangent(...a));
}

function poseOf(point: Point): Pose {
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

function roundedPose(p: Pose): Pose {
  const incoming = round(
    Math.max(0, p.inDistance)
  );

  let outgoing = round(
    Math.max(0, p.outDistance)
  );

  // Force CubicAsymmetricVertex.
  //
  // A mirrored vertex does not support independent
  // animation of its incoming handle distance.

  if (incoming === outgoing) {
    outgoing = round(
      outgoing + HANDLE_EPSILON
    );
  }

  return {
    x: round(p.x),
    y: round(p.y),
    rotation: round(p.rotation),

    inDistance: incoming,
    outDistance: outgoing
  };
}

function toPoint(p: Pose): Point {
  return tangent(
    p.x,
    p.y,
    p.rotation,
    p.inDistance,
    p.outDistance
  );
}

function vertexTarget(
  shapeId: string,
  index: number
): string {
  return `${shapeId}#p0_${index}`;
}

function periodicCurve(
  fn: (theta: number) => Vec,
  count: number
): Point[] {
  const points: Point[] = [];

  const step = TAU / count;
  const epsilon = 0.0001;

  let previousRotation = 0;

  for (let i = 0; i < count; i++) {
    const theta = i * step;

    const p = fn(theta);
    const a = fn(theta - epsilon);
    const b = fn(theta + epsilon);

    const dx =
      (b.x - a.x) / (2 * epsilon);

    const dy =
      (b.y - a.y) / (2 * epsilon);

    const length = Math.hypot(dx, dy);

    if (
      !Number.isFinite(length) ||
      length < 0.000001
    ) {
      throw new Error(
        "Slime: degenerate cubic tangent"
      );
    }

    let rotation = Math.atan2(dy, dx) / DEG;

    if (i > 0) {
      rotation = unwrapAngle(
        rotation,
        previousRotation
      );
    }

    previousRotation = rotation;

    const distance =
      length * step / 3;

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

function roundedVolume(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count = 24
): Point[] {
  return periodicCurve(
    (theta) => ({
      x: cx + Math.sin(theta) * rx,
      y: cy - Math.cos(theta) * ry
    }),
    count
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

function cubicDerivative(
  a: number,
  b: number,
  c: number,
  d: number,
  t: number
): number {
  const u = 1 - t;

  return (
    3 * u * u * (b - a) +
    6 * u * t * (c - b) +
    3 * t * t * (d - c)
  );
}

// ============================================================
// R8 explicitly designed silhouette
// ============================================================
//
// The old shape was fundamentally an ellipse with
// progressively modified radial coefficients.
//
// R8 starts with a different structural outline.
//
// The upper half is a broad dome with round shoulders.
// The lower half contains substantial horizontal mass
// and a deliberately wide, nearly flat contact skirt.
//
// All tangent directions are authored continuously.
//
// The floor pivot is the central bottom anchor.
// The crown is slightly left of the central axis.
//
// Clockwise order:
// crown -> upper right shoulder -> right side ->
// lower right skirt -> floor -> lower left skirt ->
// left side -> upper left shoulder -> crown.

const OUTER_ANCHORS: Anchor[] = [
  [-8, -166,   0, 15.0, 15.0],

  [25, -160,  20, 11.0, 11.0],

  [55, -143,  39, 11.0, 11.0],

  [77, -117,  60, 11.0, 11.0],

  [90,  -87,  76, 11.0, 11.0],

  [94,  -55,  90, 11.0, 11.0],

  [90,  -29, 119,  9.0,  9.0],

  [72,  -10, 153,  9.0,  9.0],

  [42,   -2, 175, 11.0, 11.0],

  [0,     0, 180, 14.0, 14.0],

  [-42,  -2, 185, 11.0, 11.0],

  [-72, -10, 207,  9.0,  9.0],

  [-90, -29, 241,  9.0,  9.0],

  [-95, -55, 270, 11.0, 11.0],

  [-94, -87, 282, 11.0, 11.0],

  [-82,-117, 302, 11.0, 11.0],

  [-61,-143, 321, 11.0, 11.0],

  [-36,-160, 342, 10.0, 10.0]
];

const OUTER = anchors(OUTER_ANCHORS);

// Evaluate a point on the authored closed contour.
//
// Optical ribbons use this same contour rather than
// a separately approximated ellipse.

function outerPosition(theta: number): Vec {
  const phase =
    ((theta % TAU) + TAU) % TAU;

  const u =
    phase / TAU * OUTER.length;

  const index = Math.floor(u);
  const t = u - index;

  const a = poseOf(
    OUTER[index % OUTER.length]
  );

  const b = poseOf(
    OUTER[(index + 1) % OUTER.length]
  );

  const ar = a.rotation * DEG;
  const br = b.rotation * DEG;

  return {
    x: cubicValue(
      a.x,
      a.x + Math.cos(ar) * a.outDistance,
      b.x - Math.cos(br) * b.inDistance,
      b.x,
      t
    ),

    y: cubicValue(
      a.y,
      a.y + Math.sin(ar) * a.outDistance,
      b.y - Math.sin(br) * b.inDistance,
      b.y,
      t
    )
  };
}

// Subdivide the authored outline exactly.
//
// De Casteljau-compatible subdivision through the
// analytic cubic derivative produces shorter handles,
// tighter conservative envelopes and improved local
// deformation resolution.
//
// Subdivision preserves the original cubic geometry.
// It does not replace the outline with straight lines.

function subdivideOuter(
  divisions = 3
): Point[] {
  const result: Point[] = [];

  let previousRotation = 0;

  for (let i = 0; i < OUTER.length; i++) {
    const a = poseOf(OUTER[i]);

    const b = poseOf(
      OUTER[(i + 1) % OUTER.length]
    );

    const ar = a.rotation * DEG;
    const br = b.rotation * DEG;

    const x1 =
      a.x + Math.cos(ar) * a.outDistance;

    const y1 =
      a.y + Math.sin(ar) * a.outDistance;

    const x2 =
      b.x - Math.cos(br) * b.inDistance;

    const y2 =
      b.y - Math.sin(br) * b.inDistance;

    for (let j = 0; j < divisions; j++) {
      const t = j / divisions;

      const x = cubicValue(
        a.x, x1, x2, b.x, t
      );

      const y = cubicValue(
        a.y, y1, y2, b.y, t
      );

      const dx = cubicDerivative(
        a.x, x1, x2, b.x, t
      );

      const dy = cubicDerivative(
        a.y, y1, y2, b.y, t
      );

      const length = Math.hypot(dx, dy);

      if (length < 0.000001) {
        throw new Error(
          "Slime: degenerate subdivided outline"
        );
      }

      let rotation =
        Math.atan2(dy, dx) / DEG;

      if (result.length > 0) {
        rotation = unwrapAngle(
          rotation,
          previousRotation
        );
      }

      previousRotation = rotation;

      let incoming =
        length / (3 * divisions);

      const outgoing =
        length / (3 * divisions);

      // At an original authored anchor, preserve
      // its incoming and outgoing handle lengths
      // independently.

      if (j === 0) {
        incoming =
          a.inDistance / divisions;
      }

      result.push(
        tangent(
          x,
          y,
          rotation,
          incoming,
          outgoing
        )
      );
    }
  }

  return result;
}

function insetPosition(
  theta: number,
  scale: number
): Vec {
  const p = outerPosition(theta);

  const cx = -1;
  const cy = -75;

  return {
    x: cx + (p.x - cx) * scale,
    y: cy + (p.y - cy) * scale
  };
}

function ribbon(
  start: number,
  end: number,
  outerScale: number,
  innerScale: number,
  count = 28
): Point[] {
  return periodicCurve(
    (theta) => {
      const t =
        (1 - Math.cos(theta)) * 0.5;

      const position =
        lerp(start, end, t);

      const middle =
        (outerScale + innerScale) * 0.5;

      const width =
        (outerScale - innerScale) * 0.5;

      return insetPosition(
        position,

        middle +
        width * Math.sin(theta)
      );
    },

    count
  );
}

// ============================================================
// Motion timing
// ============================================================
//
// R7:
//   rendered height contrast was about +10%;
//   width contrast was about -3%.
//
// R8 restores a stronger visual change while avoiding
// the excessive vertical stretch of earlier revisions.
//
// The lower-body load reacts immediately.
// The middle and upper body retain delayed versions
// of the same signal.
//
// The preparation does not remain frozen at maximum
// compression for an extended interval.
//
// Timing at speed=1:
//
//   f18: clearly compressed anticipation
//   f46: maximum stored pressure
//   f54: release begins
//   f58: lower body released; crown still delayed
//   f60: takeoff
//   f72: low, broad airborne pose
//   f84: contact
//   f89: lower skirt expands
//   f96: delayed upper compression
//   f100: first rebound
//   f112: second compression
//   f124: smaller rebound
//   f144: recovery blink

const LOAD_KEYS: readonly ScalarKey[] = [
  [0, 1.000],
  [5, 1.003],

  [10, 0.956],
  [15, 0.909],
  [18, 0.900],

  [24, 0.908],
  [32, 0.921],

  [40, 0.902],
  [46, 0.890],
  [50, 0.893],

  [53, 0.902],
  [55, 0.952],
  [57, 1.020],
  [60, 1.065],

  [64, 1.058],
  [68, 1.048],
  [72, 1.040],
  [78, 1.024],
  [84, 1.015],

  [85, 0.988],
  [87, 0.929],
  [89, 0.890],
  [91, 0.894],

  [95, 0.980],
  [100, 1.061],

  [106, 1.013],
  [112, 0.942],

  [118, 0.987],
  [124, 1.036],

  [130, 1.000],
  [136, 0.979],
  [144, 1.017],

  [152, 1.004],
  [160, 0.994],
  [170, 1.004],
  [177, 1.000],

  [183, 0.974],
  [190, 0.928],
  [195, 0.903],

  [198, 1.045],
  [202, 1.055],
  [208, 1.031],
  [214, 1.010],
  [218, 1.012],

  [220, 0.960],
  [222, 0.904],
  [226, 0.940],
  [231, 1.046],

  [239, 0.975],
  [247, 1.018],
  [255, 0.992],
  [265, 1.004],
  [276, 0.999],

  [BASE, 1.000]
];

const DRIFT_KEYS: readonly ScalarKey[] = [
  [0, 0],
  [18, 0],
  [40, -0.5],
  [53, -1.3],

  [60, -0.7],
  [66, 0.4],
  [72, 1.7],
  [78, 2.3],
  [84, 2.0],

  [94, 1.4],
  [106, 0.5],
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
      (f - start) / (end - start);

    return 4 * height * t * (1 - t);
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

function drift(frame: number): number {
  return sample(DRIFT_KEYS, frame);
}

function airborneAmount(frame: number): number {
  return clamp(
    altitude(frame) / MAIN_HOP,
    0,
    1
  );
}

// ============================================================
// Damped local waves
// ============================================================
//
// These are not uniform body oscillations.
//
// Each wave occupies a different material region and
// starts at a different time.
//
// Skirt: immediate impact response.
// Belly: follows the skirt.
// Shoulders: follow the belly.
// Crown: follows the shoulders.
//
// The local amplitude decreases exponentially.
// Smooth attack/release avoids popping at either end.

function wave(
  frame: number,
  start: number,
  duration: number,
  amplitude: number,
  period: number,
  phase: number,
  decay: number
): number {
  const t = wrap(frame) - start;

  if (t <= 0 || t >= duration) {
    return 0;
  }

  return (
    amplitude *

    smootherstep(t / 2.5) *

    smootherstep(
      (duration - t) / 10
    ) *

    Math.exp(-t / decay) *

    Math.sin(
      TAU * t / period + phase
    )
  );
}

function skirtWave(frame: number): number {
  return (
    wave(
      frame,
      50, 30,
      3.6, 20, 0.5, 15
    ) +

    wave(
      frame,
      MAIN_LANDING, 52,
      8.0, 19, 0.9, 18
    ) +

    wave(
      frame,
      SMALL_LANDING, 36,
      4.4, 17, 0.7, 15
    )
  );
}

function bellyWave(frame: number): number {
  return (
    wave(
      frame,
      54, 33,
      4.3, 22, 0.2, 18
    ) +

    wave(
      frame,
      MAIN_LANDING + 2, 65,
      7.4, 23, 0.7, 23
    ) +

    wave(
      frame,
      SMALL_LANDING + 2, 41,
      4.0, 19, 0.5, 17
    )
  );
}

function shoulderWave(frame: number): number {
  return (
    wave(
      frame,
      58, 35,
      4.5, 24, 0.2, 19
    ) +

    wave(
      frame,
      MAIN_LANDING + 5, 72,
      6.7, 25, 0.4, 25
    ) +

    wave(
      frame,
      SMALL_LANDING + 4, 44,
      4.0, 21, 0.3, 18
    )
  );
}

function crownWave(frame: number): number {
  return (
    wave(
      frame,
      61, 36,
      4.4, 25, 0.1, 19
    ) +

    wave(
      frame,
      MAIN_LANDING + 9, 83,
      7.5, 28, 0.2, 27
    ) +

    wave(
      frame,
      SMALL_LANDING + 7, 45,
      4.5, 23, 0.1, 19
    )
  );
}

// Explicit asymmetric follow-through.
//
// Compared with r7, the crown moves farther relative
// to the facial center and grounded skirt.
//
// This is a shear field, not a rigid-body rotation.

const LEAN_KEYS: readonly ScalarKey[] = [
  [0, 0],
  [8, -1],
  [18, -5.5],
  [30, -4.0],
  [40, -5.0],
  [50, -7.0],
  [55, -7.5],
  [60, -6.5],

  [65, -3.5],
  [69, 1.0],
  [72, 6.0],
  [77, 7.0],
  [84, 4.0],

  [89, 3.0],
  [94, -8.0],
  [98, -9.0],
  [104, -2.0],

  [111, 5.5],
  [120, -3.5],
  [130, 2.0],
  [139, -1.0],
  [148, 0.5],
  [165, 0],
  [177, 0],

  [190, 3.0],
  [198, 5.0],
  [204, 2.5],
  [211, -4.0],
  [218, -3.0],
  [226, 4.0],
  [235, -2.0],
  [245, 1.0],
  [256, -0.4],
  [268, 0],

  [BASE, 0]
];

function lean(frame: number): number {
  return (
    sample(LEAN_KEYS, frame) +

    0.6 * Math.sin(
      TAU * wrap(frame) / BASE
    )
  );
}

// Additional delayed vertical compression.
//
// The crown does not merely sway horizontally.
// It also compresses after the lower material
// has already begun rebounding.

const CROWN_DROP_KEYS: readonly ScalarKey[] = [
  [0, 0],
  [18, 0],
  [40, 0],
  [53, 0],

  [57, 1.0],
  [61, 2.6],
  [65, 0.5],
  [69, -1.2],
  [72, -0.8],
  [78, 0],
  [84, 0],

  [89, -1.0],
  [94, 2.5],
  [97, 4.0],
  [103, -1.8],
  [110, -1.0],

  [117, 2.0],
  [124, -1.2],
  [133, 0.8],
  [142, -0.3],
  [158, 0],
  [177, 0],

  [195, 0],
  [201, 1.6],
  [208, -0.6],
  [218, 0],
  [225, 2.5],
  [233, -1.2],
  [243, 0.6],
  [255, 0],

  [BASE, 0]
];

function stateAt(frame: number): MaterialState {
  const f = wrap(frame);

  const current = load(f);

  return {
    frame: f,

    altitude: altitude(f),
    drift: drift(f),

    lower: current,

    middle:
      lerp(
        current,
        load(f - 4),
        0.76
      ),

    crown:
      lerp(
        current,
        load(f - 8),
        0.75
      ),

    skirt: skirtWave(f),
    belly: bellyWave(f),
    shoulder: shoulderWave(f),

    lean: lean(f),

    crownDrop:
      sample(CROWN_DROP_KEYS, f) +
      crownWave(f) * 0.40,

    shoulderDrop:
      shoulderWave(f) * 0.48
  };
}

// ============================================================
// Material deformation
// ============================================================
//
// The spatial response is height-dependent.
//
// A lower vertex reacts sooner to load than a higher
// vertex. The lateral skirt wave occupies a narrow
// band near the bottom.
//
// The outer shape and optical layers are transformed
// by this same continuous map.
//
// There is no animated uniform body scale.

function verticalLoadAt(
  h: number,
  s: MaterialState
): number {
  const lowerMiddle =
    lerp(
      s.lower,
      s.middle,

      smootherstep(
        (h - 0.12) / 0.48
      )
    );

  return lerp(
    lowerMiddle,
    s.crown,

    smootherstep(
      (h - 0.52) / 0.48
    )
  );
}

function horizontalScaleAt(
  h: number,
  s: MaterialState
): number {
  const lowerCompression =
    Math.max(0, 1 - s.lower);

  const middleCompression =
    Math.max(0, 1 - s.middle);

  const extension =
    Math.max(0, s.lower - 1);

  const skirt =
    gaussian(h, 0.09, 0.20);

  const belly =
    gaussian(h, 0.32, 0.27);

  const shoulder =
    gaussian(h, 0.72, 0.24);

  const air = clamp(
    s.altitude / MAIN_HOP,
    0,
    1
  );

  // Compression visibly widens the lower material.
  //
  // Flight contracts the upper body more strongly
  // than the bottom skirt.

  return clamp(
    1 +

    lowerCompression *
      (0.64 + skirt * 0.48 + belly * 0.29) +

    middleCompression *
      shoulder * 0.22 -

    extension *
      (0.25 + shoulder * 0.22) +

    air *
      skirt * 0.025,

    0.97,
    1.105
  );
}

function materialPoint(
  x: number,
  y: number,
  s: MaterialState
): Vec {
  const h = clamp(
    -y / BODY_HEIGHT,
    0,
    1
  );

  const normalizedX =
    x / BODY_HALF_WIDTH;

  const skirtWeight =
    gaussian(h, 0.10, 0.17);

  const bellyWeight =
    gaussian(h, 0.32, 0.23);

  const shoulderWeight =
    gaussian(h, 0.70, 0.21);

  const crownWeight =
    Math.pow(h, 2.65);

  const verticalAttachment =
    smoothstep(h / 0.15);

  const air = clamp(
    s.altitude / MAIN_HOP,
    0,
    1
  );

  const sx =
    horizontalScaleAt(h, s);

  const sy =
    verticalLoadAt(h, s);

  // Radial deformation.
  //
  // Skirt expansion and shoulder expansion have
  // different timing and independent spatial weights.

  const radial =
    normalizedX *
    (
      s.skirt * skirtWeight * 0.85 +

      s.belly * bellyWeight * 0.74 +

      s.shoulder * shoulderWeight * 0.63
    );

  // Asymmetric lateral motion.
  //
  // Crown movement is deliberately much stronger
  // than displacement around the facial center.

  const shear =
    crownWeight *
    softLimit(s.lean, 11);

  // Upper shoulder follows the crown with a
  // small additional asymmetric deformation.

  const shoulderShear =
    shoulderWeight *
    softLimit(s.lean, 10) *
    0.15;

  // Local vertical waves.
  //
  // No vertical displacement at the contact surface.
  //
  // The crown remains bounded independently of
  // horizontal deformation.

  const vertical =
    s.crownDrop *
      crownWeight *

      (1 - air * 0.20) +

    s.shoulderDrop *
      shoulderWeight +

    s.belly *
      bellyWeight * 0.23 +

    normalizedX *
      s.lean *
      shoulderWeight * 0.28;

  return {
    x:
      x * sx +

      softLimit(radial, 4.2) +

      shear +

      shoulderShear *
      verticalAttachment,

    y:
      y * sy +

      verticalAttachment *
      softLimit(vertical, 4.1)
  };
}

// Transform the tangent using the Jacobian of the
// same deformation field.
//
// Incoming and outgoing tangent directions remain
// collinear, preserving continuous cubic curvature
// across the moving material surface.

function deformVertex(
  point: Point,
  s: MaterialState
): Pose {
  const p = poseOf(point);

  const epsilon = 0.035;

  const left = materialPoint(
    p.x - epsilon,
    p.y,
    s
  );

  const right = materialPoint(
    p.x + epsilon,
    p.y,
    s
  );

  const top = materialPoint(
    p.x,
    p.y - epsilon,
    s
  );

  const bottom = materialPoint(
    p.x,
    p.y + epsilon,
    s
  );

  const jxx =
    (right.x - left.x) / (2 * epsilon);

  const jyx =
    (right.y - left.y) / (2 * epsilon);

  const jxy =
    (bottom.x - top.x) / (2 * epsilon);

  const jyy =
    (bottom.y - top.y) / (2 * epsilon);

  const angle = p.rotation * DEG;

  const tx = Math.cos(angle);
  const ty = Math.sin(angle);

  const dx =
    jxx * tx + jxy * ty;

  const dy =
    jyx * tx + jyy * ty;

  const magnitude = Math.hypot(dx, dy);

  if (
    !Number.isFinite(magnitude) ||
    magnitude < 0.001
  ) {
    throw new Error(
      "Slime: degenerate material tangent"
    );
  }

  const position = materialPoint(
    p.x,
    p.y,
    s
  );

  return roundedPose({
    x: position.x,
    y: position.y,

    rotation:
      unwrapAngle(
        Math.atan2(dy, dx) / DEG,
        p.rotation
      ),

    inDistance:
      p.inDistance * magnitude,

    outDistance:
      p.outDistance * magnitude
  });
}

// ============================================================
// Blink — synchronized, curved eyelid transition
// ============================================================
//
// Preserve r7's visual expression.
//
// Both eyes have identical aperture timing.
// Closed eyes use the authored cubic eyelid rather
// than an almost completely flattened open eye.
//
// Closure is fast; reopening is slower.
//
// At frame144 the curved eyelid is dominant.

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
    aperture: 0.32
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

function blinkAperture(frame: number): number {
  const f = wrap(frame);

  for (const e of BLINK_EVENTS) {
    if (f < e.start || f > e.end) {
      continue;
    }

    const keys: ScalarKey[] = [
      [e.start, 1],
      [e.prepare, 0.95],
      [e.narrow, e.aperture],
      [e.closed, 0.065],
      [e.release, 0.065],
      [e.reopen, 0.72],
      [e.end, 1]
    ];

    for (let i = 0; i < keys.length - 1; i++) {
      const [fa, va] = keys[i];
      const [fb, vb] = keys[i + 1];

      if (f < fa || f > fb) {
        continue;
      }

      const t = clamp(
        (f - fa) / (fb - fa),
        0,
        1
      );

      let eased: number;

      if (i === 1) {
        eased = t * t;
      } else if (i === 2) {
        eased = 1 - (1 - t) ** 2;
      } else if (i === 4) {
        eased = 1 - (1 - t) ** 2.2;
      } else {
        eased = smoothstep(t);
      }

      return lerp(va, vb, eased);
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
      (aperture - 0.20) / 0.40
    )
  );
}

function eyeHighlightOpacity(
  aperture: number
): number {
  return smoothstep(
    (aperture - 0.43) / 0.37
  );
}

// ============================================================
// Strict cubic bounds
// ============================================================

function emptyBounds(): Bounds {
  return {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity
  };
}

function include(
  b: Bounds,
  x: number,
  y: number
): void {
  b.minX = Math.min(b.minX, x);
  b.maxX = Math.max(b.maxX, x);
  b.minY = Math.min(b.minY, y);
  b.maxY = Math.max(b.maxY, y);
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

  const result = [p0, p3];

  const epsilon = 1e-10;

  function addRoot(t: number): void {
    if (t > 0 && t < 1) {
      result.push(
        cubicValue(
          p0, p1, p2, p3, t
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
    Math.sqrt(Math.max(0, discriminant));

  addRoot(
    (-qb + root) / (2 * qa)
  );

  addRoot(
    (-qb - root) / (2 * qa)
  );

  return result;
}

function contourBounds(
  poses: readonly Pose[],
  closed = true
): Bounds {
  const b = emptyBounds();

  const count =
    closed
      ? poses.length
      : poses.length - 1;

  for (let i = 0; i < count; i++) {
    const a = poses[i];

    const next = poses[
      (i + 1) % poses.length
    ];

    const ar = a.rotation * DEG;
    const br = next.rotation * DEG;

    const xs = cubicExtrema(
      a.x,

      a.x +
      Math.cos(ar) * a.outDistance,

      next.x -
      Math.cos(br) * next.inDistance,

      next.x
    );

    const ys = cubicExtrema(
      a.y,

      a.y +
      Math.sin(ar) * a.outDistance,

      next.y -
      Math.sin(br) * next.inDistance,

      next.y
    );

    for (const x of xs) {
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
    }

    for (const y of ys) {
      b.minY = Math.min(b.minY, y);
      b.maxY = Math.max(b.maxY, y);
    }
  }

  return b;
}

// Conservative continuous envelope.
//
// This is intentionally the same conservative
// circle-based bound used in r7.
//
// It contains every possible interpolated handle
// orientation and length between the two keys.
//
// The cubic curve remains inside the convex hull
// of its control points.

function intervalControlBounds(
  a: readonly Pose[],
  b: readonly Pose[]
): Bounds {
  const bounds = emptyBounds();

  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = b[i];

    const radius = Math.max(
      p.inDistance,
      p.outDistance,
      q.inDistance,
      q.outDistance
    );

    include(
      bounds,

      Math.min(p.x, q.x) - radius,
      Math.min(p.y, q.y) - radius
    );

    include(
      bounds,

      Math.max(p.x, q.x) + radius,
      Math.max(p.y, q.y) + radius
    );
  }

  return bounds;
}

function assertCanvas(
  b: Bounds,
  label: string
): void {
  if (
    !Number.isFinite(b.minX) ||
    !Number.isFinite(b.maxX) ||
    !Number.isFinite(b.minY) ||
    !Number.isFinite(b.maxY)
  ) {
    throw new Error(
      `Slime: invalid bounds ${label}`
    );
  }

  if (
    b.minX < -CANVAS_HALF ||
    b.maxX > CANVAS_HALF ||
    b.minY < -CANVAS_HALF ||
    b.maxY > CANVAS_HALF
  ) {
    throw new Error(
      `Slime: contour exceeds canvas ${label}; ` +

      `bounds=(${b.minX.toFixed(3)},` +
      `${b.minY.toFixed(3)})..` +

      `(${b.maxX.toFixed(3)},` +
      `${b.maxY.toFixed(3)})`
    );
  }
}

function interpolatePose(
  a: Pose,
  b: Pose,
  t: number
): Pose {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),

    rotation:
      lerp(a.rotation, b.rotation, t),

    inDistance:
      lerp(a.inDistance, b.inDistance, t),

    outDistance:
      lerp(a.outDistance, b.outDistance, t)
  };
}

// ============================================================
// Character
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

  // Established r7 palette.

  const C = {
    ink:
      dark ? "#173E49" : "#204853",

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
    outline: OUTLINE,
    face: 2.5,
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

  // ==========================================================
  // Output sampling
  // ==========================================================
  //
  // All material geometry and its associated parts
  // use the same output frame grid.
  //
  // Sample every integer frame to preserve the
  // rapid local deformation after impact.
  //
  // Linear interpolation makes the conservative
  // continuous geometry proof applicable.

  const frames = Array.from(
    { length: duration + 1 },
    (_, i) => i
  );

  function baseFrame(f: number): number {
    return f === duration
      ? 0
      : f * BASE / duration;
  }

  const states = frames.map(
    (f) => stateAt(baseFrame(f))
  );

  const tx = states.map(
    (s) => round(s.drift)
  );

  const ty = states.map(
    (s) => round(FLOOR - s.altitude)
  );

  // ==========================================================
  // Scene helpers
  // ==========================================================

  function group(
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
      points,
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
      points,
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

  function addTrack(
    target: string,
    property: Property,
    values: readonly number[]
  ): void {
    if (values.length !== frames.length) {
      throw new Error(
        `Slime: invalid track length ${target}.${property}`
      );
    }

    const keyframes: Keyframe[] = frames.map(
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

  function track(
    target: string,
    property: Property,
    fn: (f: number) => number
  ): void {
    const first = fn(0);

    addTrack(
      target,
      property,

      frames.map(
        (f) => f === duration
          ? first
          : fn(baseFrame(f))
      )
    );
  }

  function makePoses(
    points: Point[]
  ): Pose[][] {
    return states.map(
      (s) => points.map(
        (p) => deformVertex(p, s)
      )
    );
  }

  function elastic(
    id: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {},
    cached?: Pose[][],
    minimumHeight = false
  ): void {
    const poses =
      cached ?? makePoses(points);

    path(
      id,
      "slime-body",

      poses[0].map(toPoint),

      fill,
      extra
    );

    elasticPaths.push({
      id,
      poses,
      closed: extra.closed ?? true,

      strokeWidth:
        extra.stroke?.thickness ?? 0,

      minimumHeight
    });
  }

  function elasticLine(
    id: string,
    points: Point[],
    color: string,
    thickness: number,
    opacity = 1
  ): void {
    const poses = makePoses(points);

    line(
      id,
      "slime-body",

      poses[0].map(toPoint),

      color,
      thickness,

      { opacity }
    );

    elasticPaths.push({
      id,
      poses,
      closed: false,
      strokeWidth: thickness,
      minimumHeight: false
    });
  }

  // ==========================================================
  // Body geometry
  // ==========================================================

  const subdivisions = 3;

  const body = subdivideOuter(
    subdivisions
  );

  const bodyPoses = makePoses(body);

  const crownIndex = 0;

  const floorIndex =
    9 * subdivisions;

  // ==========================================================
  // Strict continuous validation
  // ==========================================================

  function validateGeometry(
    p: ElasticPath
  ): void {
    const margin =
      p.strokeWidth * 0.5 + MARGIN;

    // Exact cubic extrema at every authored key.

    for (let i = 0; i < frames.length; i++) {
      const b = contourBounds(
        p.poses[i],
        p.closed
      );

      assertCanvas(
        {
          minX: b.minX + tx[i] - margin,
          maxX: b.maxX + tx[i] + margin,
          minY: b.minY + ty[i] - margin,
          maxY: b.maxY + ty[i] + margin
        },

        `${p.id} at frame ${frames[i]}`
      );

      if (
        p.minimumHeight &&
        b.maxY - b.minY < MIN_BODY_HEIGHT
      ) {
        throw new Error(
          "Slime: silhouette height below 55% " +
          `at frame ${frames[i]}`
        );
      }
    }

    // Conservative bounds for every interpolated
    // frame interval, including subframe playback.

    for (let i = 0; i < frames.length - 1; i++) {
      const a = p.poses[i];
      const b = p.poses[i + 1];

      const envelope =
        intervalControlBounds(a, b);

      assertCanvas(
        {
          minX:
            envelope.minX +
            Math.min(tx[i], tx[i + 1]) -
            margin,

          maxX:
            envelope.maxX +
            Math.max(tx[i], tx[i + 1]) +
            margin,

          minY:
            envelope.minY +
            Math.min(ty[i], ty[i + 1]) -
            margin,

          maxY:
            envelope.maxY +
            Math.max(ty[i], ty[i + 1]) +
            margin
        },

        `${p.id} between frames ` +
        `${frames[i]} and ${frames[i + 1]}`
      );

      if (p.minimumHeight) {
        const ha =
          a[floorIndex].y -
          a[crownIndex].y;

        const hb =
          b[floorIndex].y -
          b[crownIndex].y;

        // Anchor separation interpolates linearly.
        //
        // Its minimum over the complete interval
        // is therefore attained at an endpoint.
        //
        // This separation is a conservative lower
        // bound for the complete contour height.

        const guaranteedHeight =
          Math.min(ha, hb);

        if (
          guaranteedHeight <
          MIN_BODY_HEIGHT + MARGIN
        ) {
          throw new Error(
            "Slime: continuous silhouette height below 55% " +

            `between frames ${frames[i]} and ` +
            `${frames[i + 1]}; ` +

            `height=${guaranteedHeight.toFixed(3)}`
          );
        }
      }
    }
  }

  validateGeometry({
    id: "slime-shell",
    poses: bodyPoses,
    closed: true,
    strokeWidth: W.outline,
    minimumHeight: true
  });

  // ==========================================================
  // Hierarchy
  // ==========================================================

  group(
    "slime-shadow",
    "root",
    0,
    FLOOR + 3
  );

  group(
    "slime-jump",
    "root",
    0,
    FLOOR
  );

  group(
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

  group(
    "slime-face",
    "slime-body",
    faceX,
    faceY
  );

  for (const [side, sign] of [
    ["L", -1],
    ["R", 1]
  ] as const) {
    group(
      "slime-eye-" + side,
      "slime-face",
      sign * 24,
      -6
    );

    group(
      "slime-eye-open-" + side,
      "slime-eye-" + side
    );

    group(
      "slime-eye-closed-" + side,
      "slime-eye-" + side,
      0,
      0.8,

      { opacity: 0 }
    );

    group(
      "slime-cheek-" + side,
      "slime-face",
      sign * 43,
      10
    );
  }

  group(
    "slime-mouth",
    "slime-face",
    0,
    14
  );

  group(
    "slime-inner-bubbles",
    "slime-body"
  );

  // ==========================================================
  // Ground shadow
  // ==========================================================

  oval(
    "slime-shadow-soft",
    "slime-shadow",

    0, 0,
    198, 25,

    gradient(
      0, 0,
      99, 0,

      [
        [0.00, alpha(C.shadow, 0.29)],
        [0.45, alpha(C.shadow, 0.16)],
        [1.00, alpha(C.shadow, 0)]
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

    0, -1,
    158, 15,

    solid(C.shadow),

    {
      opacity:
        dark ? 0.17 : 0.11
    }
  );

  oval(
    "slime-shadow-contact",
    "slime-shadow",

    0, -3,
    129, 8,

    solid(C.shadow),

    {
      opacity:
        dark ? 0.43 : 0.26
    }
  );

  // ==========================================================
  // Primary shell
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

    bodyPoses
  );

  // ==========================================================
  // Internal optical volume
  // ==========================================================

  elastic(
    "slime-upper-volume",

    roundedVolume(
      -12, -108,
      55, 40,
      24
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
      -1, -67,
      64, 46,
      24
    ),

    gradient(
      -14, -76,
       64, -23,

      [
        [0.00, alpha("#E0FFE2", 0.38)],
        [0.52, alpha("#B1FFD1", 0.20)],
        [1.00, alpha("#B1FFD1", 0)]
      ],

      "radial"
    )
  );

  // ==========================================================
  // Lower optical density
  // ==========================================================
  //
  // The dark lower optical layer follows the
  // authored skirt instead of an ellipse.
  //
  // Its response makes local spreading easier
  // to perceive during impact.

  elastic(
    "slime-lower-density",

    ribbon(
      Math.PI * 0.63,
      Math.PI * 1.37,
      0.957,
      0.70,
      32
    ),

    gradient(
      0, -49,
      0,  -3,

      [
        [0.00, alpha(C.deep, 0.04)],
        [0.52, alpha(C.deep, 0.30)],
        [1.00, alpha(C.base, 0.58)]
      ]
    )
  );

  elastic(
    "slime-base-reflection",

    ribbon(
      Math.PI * 0.77,
      Math.PI * 1.23,
      0.955,
      0.885,
      28
    ),

    gradient(
      -40, -15,
       48,  -6,

      [
        [0.00, alpha(C.rim, 0.09)],
        [0.48, alpha(C.rim, 0.62)],
        [1.00, alpha(C.rim, 0.04)]
      ]
    )
  );

  // ==========================================================
  // Side refraction
  // ==========================================================

  elastic(
    "slime-left-rim",

    ribbon(
      Math.PI * 1.23,
      Math.PI * 1.80,
      0.958,
      0.875,
      28
    ),

    gradient(
      -56, -128,
      -79,  -29,

      [
        [0.00, alpha("#E8FFE6", 0.12)],
        [0.37, alpha("#D6FFDC", 0.76)],
        [1.00, alpha("#B7FFDB", 0.04)]
      ]
    )
  );

  elastic(
    "slime-right-refraction",

    ribbon(
      Math.PI * 0.20,
      Math.PI * 0.77,
      0.958,
      0.875,
      28
    ),

    gradient(
      56, -128,
      79,  -22,

      [
        [0.00, alpha(C.deep, 0.06)],
        [0.51, alpha(C.deep, 0.33)],
        [1.00, alpha(C.deep, 0.13)]
      ]
    )
  );

  // ==========================================================
  // Internal bubbles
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
    group(
      b.id,
      "slime-inner-bubbles",
      b.x,
      b.y
    );

    oval(
      b.id + "-core",
      b.id,

      0, 0,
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
  // Main gloss
  // ==========================================================

  const glossX = -31;
  const glossY = -119;

  const mainGloss = anchors([
    [-25,   7, -65,  3,  9],
    [-12, -11, -29, 10, 10],
    [  9, -14,   8, 10,  8],
    [ 20,  -6,  75,  6,  5],
    [ 11,  -2, 180,  6,  8],
    [ -5,   0, 155,  8,  8],
    [-17,  10, 132,  6,  4],
    [-24,  13, 230,  4,  4]
  ]).map(
    (p) => ({
      ...p,

      x: p.x + glossX,
      y: p.y + glossY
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
        [0.00, alpha(C.reflection, 0.98)],
        [0.62, alpha(C.reflection, 0.78)],
        [1.00, alpha(C.reflectionSoft, 0.23)]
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

      tangent(
        glossX - 9,
        glossY - 7,
        -23,
        5.5,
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
  // Small reflections
  // ==========================================================

  const smallGlossX = 35;
  const smallGlossY = -125;

  group(
    "slime-small-gloss",
    "slime-body",
    smallGlossX,
    smallGlossY
  );

  oval(
    "slime-crown-glint",
    "slime-small-gloss",

    0, 0,
    13, 6.8,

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

    10, 10,
    4.5, 3.8,

    solid(C.reflection),

    {
      opacity: 0.52,
      rotation: 35
    }
  );

  // ==========================================================
  // Outer outline
  // ==========================================================
  //
  // Reuse the same rounded material poses as
  // the shell, without a separate deformation pass.

  shapes.push({
    id: "slime-outline",
    parent: "slime-body",
    type: "polygon",
    x: 0,
    y: 0,

    points:
      bodyPoses[0].map(toPoint),

    closed: true,
    stroke: inkStroke()
  });

  elasticPaths.push({
    id: "slime-outline",

    poses: bodyPoses,

    closed: true,
    strokeWidth: W.outline,
    minimumHeight: true
  });

  // ==========================================================
  // Eyes — preserve existing open-eye artwork
  // ==========================================================

  for (const side of ["L", "R"] as const) {
    const parent =
      "slime-eye-open-" + side;

    oval(
      "slime-eye-dark-" + side,
      parent,

      0, 0,
      16.5, 23,

      solid(C.eyeDepth)
    );

    oval(
      "slime-eye-color-" + side,
      parent,

      0, 0.5,
      13.7, 20.2,

      gradient(
        0, -11,
        0,  11,

        [
          [0.00, C.eyeDepth],
          [0.55, C.eye],
          [1.00, C.eyeLower]
        ]
      )
    );

    oval(
      "slime-eye-reflected-" + side,
      parent,

      1.5, 6.9,
      7.4, 3.6,

      solid("#72CBBF"),

      {
        opacity: 0.50,
        rotation: -12
      }
    );

    oval(
      "slime-eye-shine-" + side,
      parent,

      -3.0, -5.2,
      5.8, 7.3,

      solid("#FFFFFF"),

      { rotation: -19 }
    );

    oval(
      "slime-eye-dot-" + side,
      parent,

      3.7, 1.0,
      2.8, 2.8,

      solid("#EEFFF5"),

      { opacity: 0.90 }
    );

    // Preserve r7's curved eyelid.

    line(
      "slime-eyelid-" + side,

      "slime-eye-closed-" + side,

      [
        tangent(
          -8.1, 1.8,
          -32,
          0, 3.4
        ),

        tangent(
          0, -1.6,
          0,
          3.2, 3.2
        ),

        tangent(
          8.1, 1.8,
          32,
          3.4, 0
        )
      ],

      C.eyeDepth,
      W.face
    );
  }

  // ==========================================================
  // Cheeks — preserved
  // ==========================================================

  for (const [side, sign] of [
    ["L", -1],
    ["R", 1]
  ] as const) {
    const parent =
      "slime-cheek-" + side;

    oval(
      "slime-cheek-halo-" + side,
      parent,

      0, 0,
      23, 13,

      gradient(
        0, 0,
        11.5, 0,

        [
          [0.00, alpha(C.cheek, 0.70)],
          [0.44, alpha(C.cheek, 0.39)],
          [1.00, alpha(C.cheek, 0)]
        ],

        "radial"
      ),

      { rotation: sign * 7 }
    );

    oval(
      "slime-cheek-center-" + side,
      parent,

      0, 0,
      15, 7.2,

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
        `slime-cheek-mark-${side}-${i}`,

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

        mix(C.cheek, C.mouth, 0.18),

        0.95,

        { opacity: 0.44 }
      );
    }
  }

  // ==========================================================
  // Mouth — preserved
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

    -1.5, 5.6,
    4.0, 1.4,

    solid("#FFC1C1"),

    { opacity: 0.55 }
  );

  // ==========================================================
  // Validate every animated optical path
  // ==========================================================

  for (const p of elasticPaths) {
    if (
      p.id === "slime-shell" ||
      p.id === "slime-outline"
    ) {
      continue;
    }

    validateGeometry(p);
  }

  // ==========================================================
  // Primary root motion
  // ==========================================================

  addTrack(
    "slime-jump",
    "x",
    tx
  );

  addTrack(
    "slime-jump",
    "y",
    ty
  );

  // No uniform animated slime-body scale.

  // ==========================================================
  // Cubic vertex animation
  // ==========================================================

  for (const p of elasticPaths) {
    for (
      let i = 0;
      i < p.poses[0].length;
      i++
    ) {
      const target = vertexTarget(
        p.id,
        i
      );

      for (const property of PROPERTIES) {
        const values = p.poses.map(
          (frame) => frame[i][property]
        );

        const first = values[0];

        let variation = 0;

        for (const value of values) {
          variation = Math.max(
            variation,
            Math.abs(value - first)
          );
        }

        if (variation < 0.00001) {
          continue;
        }

        addTrack(
          target,
          property,
          values
        );
      }
    }
  }

  // ==========================================================
  // Shadow response
  // ==========================================================

  function shadowResponse(f: number): number {
    const air = airborneAmount(f);

    return (
      air * 0.40 +
      smootherstep(air) * 0.60
    );
  }

  track(
    "slime-shadow",
    "x",
    drift
  );

  track(
    "slime-shadow",
    "scaleX",

    (f) => {
      const air = shadowResponse(f);

      return clamp(
        1 -

        air * 0.16 +

        Math.max(0, compression(f)) *
        0.38 *
        (1 - air),

        0.84,
        1.10
      );
    }
  );

  track(
    "slime-shadow",
    "scaleY",

    (f) => {
      const air = shadowResponse(f);

      return clamp(
        1 -

        air * 0.20 +

        Math.max(0, compression(f)) *
        0.14 *
        (1 - air),

        0.80,
        1.08
      );
    }
  );

  track(
    "slime-shadow",
    "opacity",

    (f) =>
      1 - shadowResponse(f) * 0.36
  );

  track(
    "slime-shadow-contact",
    "opacity",

    (f) =>
      (dark ? 0.43 : 0.26) *
      Math.exp(-altitude(f) / 2)
  );

  // ==========================================================
  // Facial follow-through
  // ==========================================================
  //
  // The face remains embedded in the middle material.
  //
  // The crown has a larger displacement than the
  // face, making local deformation visible relative
  // to the facial features.
  //
  // Face distortion remains modest.

  function facePosition(f: number): Vec {
    const a = materialPoint(
      faceX,
      faceY,
      stateAt(f)
    );

    const b = materialPoint(
      faceX,
      faceY,
      stateAt(f - 3)
    );

    const rebound =
      wave(
        f,
        MAIN_LANDING + 3, 65,
        1.8, 25, 0.3, 23
      ) +

      wave(
        f,
        SMALL_LANDING + 2, 32,
        1.1, 19, 0.2, 16
      );

    return {
      x: lerp(a.x, b.x, 0.20),

      y:
        lerp(a.y, b.y, 0.22) +
        softLimit(rebound, 1.5)
    };
  }

  track(
    "slime-face",
    "x",

    (f) => facePosition(f).x
  );

  track(
    "slime-face",
    "y",

    (f) => facePosition(f).y
  );

  track(
    "slime-face",
    "rotation",

    (f) =>
      softLimit(
        lean(f - 4) * 0.24,
        2.0
      )
  );

  track(
    "slime-face",
    "scaleX",

    (f) =>
      clamp(
        Math.pow(
          horizontalScaleAt(
            -faceY / BODY_HEIGHT,
            stateAt(f)
          ),
          0.48
        ),
        0.96,
        1.06
      )
  );

  track(
    "slime-face",
    "scaleY",

    (f) =>
      clamp(
        Math.pow(
          verticalLoadAt(
            -faceY / BODY_HEIGHT,
            stateAt(f)
          ),
          0.48
        ),
        0.94,
        1.05
      )
  );

  // ==========================================================
  // Eye reaction
  // ==========================================================

  const EYE_REACTION: readonly ScalarKey[] = [
    [0, 1],
    [38, 1],

    [52, 0.92],
    [62, 1.045],
    [72, 1.015],
    [80, 1],

    [89, 0.92],
    [101, 1.035],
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

    const aperture = (
      f: number
    ): number =>
      blinkAperture(f);

    const closure = (
      f: number
    ): number =>
      1 - aperture(f);

    track(
      eye,
      "scaleY",

      (f) =>
        sample(EYE_REACTION, f)
    );

    track(
      open,
      "scaleY",
      aperture
    );

    track(
      open,
      "scaleX",

      (f) =>
        1 + closure(f) * 0.025
    );

    track(
      open,
      "y",

      (f) =>
        closure(f) * 2.0
    );

    track(
      open,
      "opacity",

      (f) =>
        1 - closedEyeOpacity(aperture(f))
    );

    track(
      closed,
      "opacity",

      (f) =>
        closedEyeOpacity(aperture(f))
    );

    track(
      closed,
      "scaleX",

      (f) =>
        1 + closure(f) * 0.025
    );

    track(
      closed,
      "y",

      (f) =>
        0.8 + closure(f) * 0.45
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

      track(
        prefix + side,
        "opacity",

        (f) =>
          baseOpacity *
          eyeHighlightOpacity(aperture(f))
      );
    }
  }

  // ==========================================================
  // Mouth expression
  // ==========================================================

  const MOUTH_X: readonly ScalarKey[] = [
    [0, 1],
    [18, 1],
    [38, 0.97],

    [52, 0.88],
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

  const MOUTH_Y: readonly ScalarKey[] = [
    [0, 1],
    [18, 1],
    [38, 0.92],

    [52, 0.76],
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

  track(
    "slime-mouth",
    "scaleX",

    (f) => sample(MOUTH_X, f)
  );

  track(
    "slime-mouth",
    "scaleY",

    (f) => sample(MOUTH_Y, f)
  );

  track(
    "slime-mouth",
    "y",

    (f) =>
      14 +
      softLimit(
        (load(f) - load(f - 3)) * 5,
        0.8
      )
  );

  // ==========================================================
  // Cheek follow-through
  // ==========================================================

  for (const [side, sign] of [
    ["L", -1],
    ["R", 1]
  ] as const) {
    const parent =
      "slime-cheek-" + side;

    track(
      parent,
      "x",

      (f) =>
        sign *
        (
          43 +
          compression(f - 3) * 4.5
        )
    );

    track(
      parent,
      "y",

      (f) =>
        10 +

        softLimit(
          wave(
            f,
            MAIN_LANDING + 3, 66,
            1.6, 24, 0.2, 23
          ) +

          wave(
            f,
            SMALL_LANDING + 2, 26,
            1.2, 17, 0, 15
          ),

          1.2
        )
    );

    track(
      parent,
      "scaleY",

      (f) =>
        1 - compression(f - 3) * 0.35
    );
  }

  // ==========================================================
  // Gloss response
  // ==========================================================

  track(
    "slime-main-gloss",
    "opacity",

    (f) =>
      0.93 + airborneAmount(f) * 0.07
  );

  track(
    "slime-gloss-hotspot",
    "opacity",

    (f) =>
      0.83 + airborneAmount(f) * 0.05
  );

  track(
    "slime-small-gloss",
    "x",

    (f) =>
      materialPoint(
        smallGlossX,
        smallGlossY,
        stateAt(f)
      ).x
  );

  track(
    "slime-small-gloss",
    "y",

    (f) =>
      materialPoint(
        smallGlossX,
        smallGlossY,
        stateAt(f)
      ).y
  );

  track(
    "slime-small-gloss",
    "scaleX",

    (f) =>
      horizontalScaleAt(
        -smallGlossY / BODY_HEIGHT,
        stateAt(f)
      )
  );

  track(
    "slime-small-gloss",
    "scaleY",

    (f) =>
      verticalLoadAt(
        -smallGlossY / BODY_HEIGHT,
        stateAt(f)
      )
  );

  track(
    "slime-small-gloss",
    "rotation",

    (f) =>
      softLimit(
        lean(f - 3) * 0.40,
        3.0
      )
  );

  track(
    "slime-small-gloss",
    "opacity",

    (f) =>
      0.94 +
      0.06 *
      Math.sin(TAU * wrap(f) / BASE)
  );

  // ==========================================================
  // Subsurface bubble inertia
  // ==========================================================
  //
  // These bubbles follow the local material field
  // with a small delayed response.
  //
  // Their delayed motion provides an additional
  // visual reference for deformation inside the gel.

  for (const b of bubbles) {
    track(
      b.id,
      "x",

      (f) => {
        const t = TAU * wrap(f) / BASE;

        const current = materialPoint(
          b.x,
          b.y,
          stateAt(f)
        );

        const delayed = materialPoint(
          b.x,
          b.y,
          stateAt(f - 6)
        );

        return (
          lerp(
            current.x,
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

    track(
      b.id,
      "y",

      (f) => {
        const t = TAU * wrap(f) / BASE;

        const current = materialPoint(
          b.x,
          b.y,
          stateAt(f)
        );

        const delayed = materialPoint(
          b.x,
          b.y,
          stateAt(f - 7)
        );

        return (
          lerp(
            current.y,
            delayed.y,
            0.30
          ) +

          0.90 *
          (
            Math.sin(t + b.phase) -
            Math.sin(b.phase)
          )
        );
      }
    );

    track(
      b.id,
      "scaleX",

      (f) =>
        horizontalScaleAt(
          -b.y / BODY_HEIGHT,
          stateAt(f - 3)
        )
    );

    track(
      b.id,
      "scaleY",

      (f) =>
        verticalLoadAt(
          -b.y / BODY_HEIGHT,
          stateAt(f - 3)
        )
    );
  }

  // ==========================================================
  // Initial pose synchronization
  // ==========================================================

  const groupMap = new Map(
    groups.map(
      (g) => [g.id, g] as const
    )
  );

  const shapeMap = new Map(
    shapes.map(
      (s) => [s.id, s] as const
    )
  );

  for (const t of tracks) {
    if (t.target.includes("#p")) {
      continue;
    }

    const node =
      groupMap.get(t.target) ??
      shapeMap.get(t.target);

    const value =
      t.keyframes[0]?.value;

    if (!node || value === undefined) {
      continue;
    }

    switch (t.property) {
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
  // Track validation
  // ==========================================================

  const trackMap = new Map<string, TrackSpec>();

  const vertexProperties =
    new Set<Property>(PROPERTIES);

  for (const t of tracks) {
    const label =
      `${t.target}.${t.property}`;

    if (trackMap.has(label)) {
      throw new Error(
        `Slime: duplicate animation track ${label}`
      );
    }

    trackMap.set(label, t);

    if (t.target.includes("#p")) {
      const match =
        /^(.*)#p(\d+)_(\d+)$/.exec(
          t.target
        );

      if (!match) {
        throw new Error(
          `Slime: invalid vertex target ${label}`
        );
      }

      const shape =
        shapeMap.get(match[1]);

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
        subpaths[Number(match[2])]
          ?.points[Number(match[3])];

      if (!point?.cubic) {
        throw new Error(
          `Slime: missing cubic vertex ${label}`
        );
      }

      if (!vertexProperties.has(t.property)) {
        throw new Error(
          `Slime: unsupported vertex property ${label}`
        );
      }

      if (point.cubic.inRotation !== undefined) {
        throw new Error(
          `Slime: unexpected detached vertex ${label}`
        );
      }

      const incoming =
        point.cubic.inDistance ??
        point.cubic.distance ??
        0;

      const outgoing =
        point.cubic.outDistance ??
        point.cubic.distance ??
        0;

      if (
        incoming === outgoing &&

        (
          t.property === "inDistance" ||
          t.property === "outDistance"
        )
      ) {
        throw new Error(
          `Slime: mirrored handle animation ${label}`
        );
      }

    } else if (
      !groupMap.has(t.target) &&
      !shapeMap.has(t.target)
    ) {
      throw new Error(
        `Slime: missing animation target ${label}`
      );
    }

    const keys = t.keyframes;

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
        `Slime: incomplete animation loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||

      Math.abs(first.value - last.value) >
      0.00001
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

      const value = key.value;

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
          t.property === "inDistance" ||
          t.property === "outDistance"
        ) &&
        value < 0
      ) {
        throw new Error(
          `Slime: negative cubic handle ${label}`
        );
      }

      if (
        t.property === "opacity" &&
        (value < 0 || value > 1)
      ) {
        throw new Error(
          `Slime: invalid opacity ${label}`
        );
      }

      if (
        (
          t.property === "scaleX" ||
          t.property === "scaleY"
        ) &&
        value <= 0
      ) {
        throw new Error(
          `Slime: invalid scale ${label}`
        );
      }

      if (key.easing !== "linear") {
        throw new Error(
          `Slime: unexpected interpolation ${label}`
        );
      }
    }
  }

  // ==========================================================
  // Evaluate actual emitted geometry
  // ==========================================================
  //
  // Review-pose regressions use the rounded emitted
  // geometry, including interpolation between keys.
  //
  // They do not rely on nominal load coefficients.

  function emittedPoseAt(
    referenceFrame: number
  ): {
    poses: Pose[];
    x: number;
    y: number;
  } {
    const outputFrame = clamp(
      referenceFrame * duration / BASE,
      0,
      duration
    );

    const index = Math.min(
      duration - 1,
      Math.floor(outputFrame)
    );

    const t = outputFrame - index;

    const a = bodyPoses[index];
    const b = bodyPoses[index + 1];

    return {
      poses:
        a.map(
          (p, i) =>
            interpolatePose(
              p,
              b[i],
              t
            )
        ),

      x: lerp(tx[index], tx[index + 1], t),
      y: lerp(ty[index], ty[index + 1], t)
    };
  }

  function emittedBoundsAt(
    referenceFrame: number
  ): {
    width: number;
    height: number;
    aspect: number;
    top: number;
    bottom: number;
  } {
    const p =
      emittedPoseAt(referenceFrame);

    const b =
      contourBounds(p.poses);

    const width =
      b.maxX - b.minX;

    const height =
      b.maxY - b.minY;

    return {
      width,
      height,

      aspect: height / width,

      top: b.minY + p.y,
      bottom: b.maxY + p.y
    };
  }

  const anticipation =
    emittedBoundsAt(18);

  const flight =
    emittedBoundsAt(72);

  const recovery =
    emittedBoundsAt(144);

  const heightRatio =
    flight.height / anticipation.height;

  const widthRatio =
    flight.width / anticipation.width;

  // Retain r7's existing contrast thresholds.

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

  if (flight.aspect > 0.95) {
    throw new Error(
      "Slime: airborne silhouette became too narrow; " +
      `aspect=${flight.aspect.toFixed(4)}`
    );
  }

  const flightGap =
    FLOOR - flight.bottom;

  if (flightGap < 0 || flightGap > 8) {
    throw new Error(
      "Slime: invalid airborne ground separation; " +
      `gap=${flightGap.toFixed(4)}`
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

  if (recovery.height <= anticipation.height) {
    throw new Error(
      "Slime: recovery indistinguishable from anticipation"
    );
  }

  // ==========================================================
  // Distinct silhouette regressions
  // ==========================================================
  //
  // The new explicitly authored contour uses
  // structural checks rather than nominal ellipse
  // fullness coefficients.

  const crown = poseOf(
    body[crownIndex]
  );

  const floor = poseOf(
    body[floorIndex]
  );

  if (Math.abs(floor.y) > 0.00001) {
    throw new Error(
      "Slime: invalid floor anchor"
    );
  }

  if (crown.x < -10 || crown.x > -5) {
    throw new Error(
      "Slime: invalid crown offset"
    );
  }

  const leftNearCrown = outerPosition(
    -Math.PI / 8
  );

  const rightNearCrown = outerPosition(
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

  const skirtLeft = outerPosition(
    Math.PI + 0.55
  );

  const skirtRight = outerPosition(
    Math.PI - 0.55
  );

  if (
    skirtRight.x - skirtLeft.x < 70 ||

    Math.abs(skirtLeft.y) > 10 ||
    Math.abs(skirtRight.y) > 10
  ) {
    throw new Error(
      "Slime: insufficient rounded contact skirt"
    );
  }

  const skirtWideLeft = outerPosition(
    Math.PI + 0.80
  );

  const skirtWideRight = outerPosition(
    Math.PI - 0.80
  );

  if (
    skirtWideRight.x - skirtWideLeft.x <
    100
  ) {
    throw new Error(
      "Slime: lower skirt insufficiently broad"
    );
  }

  // The lower sides must remain substantial in
  // every emitted pose.
  //
  // This is an additional structural regression
  // specific to the authored pudding silhouette.

  const lowerRightIndex =
    7 * subdivisions;

  const lowerLeftIndex =
    11 * subdivisions;

  for (let i = 0; i < bodyPoses.length; i++) {
    const poses = bodyPoses[i];

    const span =
      poses[lowerRightIndex].x -
      poses[lowerLeftIndex].x;

    const b = contourBounds(poses);

    const width = b.maxX - b.minX;

    if (span / width < 0.60) {
      throw new Error(
        "Slime: lower skirt lost its broad silhouette " +

        `at frame ${frames[i]}; ` +

        `ratio=${(span / width).toFixed(4)}`
      );
    }
  }

  // ==========================================================
  // Spatial lag regression
  // ==========================================================

  const releaseState = stateAt(58);
  const impactState = stateAt(89);

  const releaseLower = verticalLoadAt(
    0.15,
    releaseState
  );

  const releaseUpper = verticalLoadAt(
    1,
    releaseState
  );

  const impactLower = verticalLoadAt(
    0.15,
    impactState
  );

  const impactUpper = verticalLoadAt(
    1,
    impactState
  );

  if (releaseLower - releaseUpper < 0.04) {
    throw new Error(
      "Slime: insufficient spatial release delay"
    );
  }

  if (impactUpper - impactLower < 0.04) {
    throw new Error(
      "Slime: insufficient spatial impact delay"
    );
  }

  const releaseCrown = materialPoint(
    crown.x,
    crown.y,
    releaseState
  );

  const uniformReleaseCrown = materialPoint(
    crown.x,
    crown.y,

    {
      ...releaseState,

      middle: releaseState.lower,
      crown: releaseState.lower
    }
  );

  const impactCrown = materialPoint(
    crown.x,
    crown.y,
    impactState
  );

  const uniformImpactCrown = materialPoint(
    crown.x,
    crown.y,

    {
      ...impactState,

      middle: impactState.lower,
      crown: impactState.lower
    }
  );

  if (
    releaseCrown.y -
    uniformReleaseCrown.y <
    1
  ) {
    throw new Error(
      "Slime: crown release follow-through too weak"
    );
  }

  if (
    impactCrown.y -
    uniformImpactCrown.y >
    -1
  ) {
    throw new Error(
      "Slime: crown impact follow-through too weak"
    );
  }

  // Verify actual lateral displacement of the crown
  // relative to the grounded floor anchor.
  //
  // Stronger threshold than r7's 3-unit difference.

  const aPose = emittedPoseAt(18);
  const fPose = emittedPoseAt(72);

  const aLean =
    aPose.poses[crownIndex].x -
    aPose.poses[floorIndex].x;

  const fLean =
    fPose.poses[crownIndex].x -
    fPose.poses[floorIndex].x;

  if (fLean - aLean < 6) {
    throw new Error(
      "Slime: insufficient asymmetric crown follow-through"
    );
  }

  // Verify that the lower body expands at impact.

  const lowerSide = poseOf(
    body[6 * subdivisions]
  );

  const idleSide = materialPoint(
    lowerSide.x,
    lowerSide.y,
    stateAt(0)
  );

  const impactSide = materialPoint(
    lowerSide.x,
    lowerSide.y,
    impactState
  );

  if (impactSide.x <= idleSide.x) {
    throw new Error(
      "Slime: missing lower-body impact expansion"
    );
  }

  // ==========================================================
  // Damped landing regression
  // ==========================================================

  const compressionExtrema = [
    1 - load(89),
    1 - load(112),
    1 - load(136)
  ];

  const reboundExtrema = [
    load(100) - 1,
    load(124) - 1,
    load(144) - 1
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
    89, 91, 100, 112, 124, 136, 144
  ]) {
    if (altitude(f) !== 0) {
      throw new Error(
        `Slime: recovery left ground at frame ${f}`
      );
    }
  }

  // ==========================================================
  // Blink regression
  // ==========================================================

  const reviewAperture =
    blinkAperture(144);

  if (
    reviewAperture < 0.25 ||
    reviewAperture > 0.65
  ) {
    throw new Error(
      "Slime: recovery blink not visible at frame144"
    );
  }

  for (const e of BLINK_EVENTS) {
    if (
      !(
        e.start < e.prepare &&
        e.prepare < e.narrow &&
        e.narrow < e.closed &&
        e.closed < e.release &&
        e.release < e.reopen &&
        e.reopen < e.end
      )
    ) {
      throw new Error(
        "Slime: invalid blink timing"
      );
    }

    if (blinkAperture(e.closed) > 0.08) {
      throw new Error(
        "Slime: incomplete blink closure"
      );
    }

    if (blinkAperture(e.end) < 0.99) {
      throw new Error(
        "Slime: incomplete eye reopening"
      );
    }

    if (
      e.end - e.release <=
      (e.closed - e.narrow) * 2
    ) {
      throw new Error(
        "Slime: blink lacks timing contrast"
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
  // Material safety regression
  // ==========================================================

  for (let f = 0; f <= BASE; f++) {
    const s = stateAt(f);

    if (
      s.altitude < 0 ||
      s.altitude > MAIN_HOP + 0.0001
    ) {
      throw new Error(
        `Slime: invalid altitude at frame ${f}`
      );
    }

    const contact = materialPoint(
      0,
      0,
      s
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
        horizontalScaleAt(h, s);

      const sy =
        verticalLoadAt(h, s);

      if (
        sx < 0.97 ||
        sx > 1.105 ||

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
  // Shell / outline synchronization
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

  function compareTracks(
    a: TrackSpec | undefined,
    b: TrackSpec | undefined,
    label: string
  ): void {
    if (
      !a ||
      !b ||

      a.keyframes.length !==
      b.keyframes.length
    ) {
      throw new Error(
        `Slime: synchronized track mismatch ${label}`
      );
    }

    for (let i = 0; i < a.keyframes.length; i++) {
      const ak = a.keyframes[i];
      const bk = b.keyframes[i];

      if (
        ak.frame !== bk.frame ||
        ak.value !== bk.value ||
        ak.easing !== bk.easing
      ) {
        throw new Error(
          `Slime: synchronized track divergence ${label}; ` +
          `frame=${ak.frame}`
        );
      }
    }
  }

  for (let i = 0; i < body.length; i++) {
    const a = poseOf(shell.points[i]);
    const b = poseOf(outline.points[i]);

    for (const property of PROPERTIES) {
      if (
        Math.abs(a[property] - b[property]) >
        0.00001
      ) {
        throw new Error(
          "Slime: initial shell/outline mismatch " +
          `at vertex ${i}`
        );
      }

      const aTrack = trackMap.get(
        `${vertexTarget("slime-shell", i)}.${property}`
      );

      const bTrack = trackMap.get(
        `${vertexTarget("slime-outline", i)}.${property}`
      );

      if (!aTrack && !bTrack) {
        continue;
      }

      compareTracks(
        aTrack,
        bTrack,
        `shell/outline vertex${i}.${property}`
      );
    }
  }

  // ==========================================================
  // Synchronized eye-track regression
  // ==========================================================

  for (const representation of [
    "open",
    "closed"
  ] as const) {
    const properties:
      readonly Property[] =
        representation === "open"
          ? [
              "scaleX",
              "scaleY",
              "y",
              "opacity"
            ]
          : [
              "scaleX",
              "y",
              "opacity"
            ];

    for (const property of properties) {
      compareTracks(
        trackMap.get(
          `slime-eye-${representation}-L.${property}`
        ),

        trackMap.get(
          `slime-eye-${representation}-R.${property}`
        ),

        `eye-${representation}.${property}`
      );
    }
  }

  for (const prefix of [
    "slime-eye-shine-",
    "slime-eye-dot-",
    "slime-eye-reflected-"
  ]) {
    compareTracks(
      trackMap.get(`${prefix}L.opacity`),
      trackMap.get(`${prefix}R.opacity`),
      `${prefix}opacity`
    );
  }

  // ==========================================================
  // Final animation
  // ==========================================================
  //
  // R8 motion sequence:
  //
  //   broad asymmetric pudding silhouette
  //     -> grounded anticipation
  //     -> lower skirt spreads
  //     -> small pressure redistribution
  //     -> stronger final preparation
  //     -> rapid lower-body release
  //     -> delayed shoulders
  //     -> delayed crown
  //     -> asymmetric broad flight
  //     -> low ground separation
  //     -> immediate skirt expansion
  //     -> delayed belly expansion
  //     -> delayed shoulder response
  //     -> delayed crown compression
  //     -> lateral crown recoil
  //     -> progressively damped elastic recovery
  //     -> synchronized natural closed eyelids
  //     -> smaller secondary hop
  //     -> secondary elastic recovery
  //     -> seamless loop
  //
  // Standard reference frames, speed=1:
  //
  // f18 / t0.30:
  //   Grounded compression.
  //   Broad base, leftward crown lean.
  //
  // f72 / t1.20:
  //   Low airborne pose.
  //   Broader skirt and rightward crown follow-through.
  //
  // f144 / t2.40:
  //   Synchronized curved closed-eye transition.
  //
  // f216 / t3.60:
  //   Secondary descent.
  //
  // Additional motion-review frames:
  //
  // f46 / t0.767:
  //   Maximum stored pressure.
  //
  // f57 / t0.950:
  //   Lower body released.
  //   Upper material still compressed.
  //
  // f64 / t1.067:
  //   Shoulders and crown following the lower body.
  //
  // f84 / t1.400:
  //   Ground contact.
  //
  // f89 / t1.483:
  //   Immediate spreading of the lower skirt.
  //
  // f97 / t1.617:
  //   Delayed crown compression and lateral recoil.
  //
  // f100 / t1.667:
  //   Lower material rebounding.
  //
  // f112 / t1.867:
  //   Secondary compression.
  //
  // f124 / t2.067:
  //   Smaller rebound.
  //
  // f136 / t2.267:
  //   Final small compression.
  //
  // f147 / t2.450:
  //   Fully visible curved eyelids.
  //
  // f152 / t2.533:
  //   Gradual reopening.
  //
  // The stricter local-motion and silhouette
  // regressions establish geometric conditions,
  // not a verified subjective quality score.
  //
  // Continuous Rive playback remains necessary
  // to assess whether motion and silhouette have
  // actually reached the requested 4.5/5 target.
  //
  // No canvas threshold was enlarged.
  // No minimum-height threshold was lowered.
  // No exception is caught or suppressed.
  // No clipping is used to conceal overflowing paths.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
