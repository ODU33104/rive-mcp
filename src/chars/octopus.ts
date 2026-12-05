// rive-mcp by ODU33104. Original vector octopus.
// See LICENSE and AGENTS.md.
//
// Octopus r2.1 — Coral Drifter
//
// Based exclusively on the r2 implementation supplied
// in the preceding conversation.
//
// Palette audit retained from r2:
//   primary
//   primaryStrong
//   accent
//
// External palette keys consumed: none.
//
// Verification:
//   The replacement arm centerlines were numerically
//   evaluated for curvature and fitted to the r2 rest poses.
//   Full TypeScript compilation, binary generation and
//   actual Rive runtime playback remain unverified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;

type Group = NonNullable<SceneSpec["groups"]>[number];
type Keyframe = TrackSpec["keyframes"][number];

type TransformProperty =
  | "x"
  | "y"
  | "rotation"
  | "scaleX"
  | "scaleY"
  | "opacity";

type VertexProperty =
  | "x"
  | "y"
  | "rotation";

type Vec = {
  x: number;
  y: number;
};

type Pose = {
  x: number;
  y: number;
  rotation: number;
  distance: number;
};

type MotionState = {
  x: number;
  y: number;
  rotation: number;
  sx: number;
  sy: number;
};

type ArmSpec = {
  name: string;
  side: -1 | 1;
  rear: boolean;
  phase: number;
  amplitude: number;
  rootRadius: number;
  tipRadius: number;
  root: Vec;

  length: number;
  startAngle: number;
  endAngle: number;
  turnPower: number;

  cups: number[];
};

type ArmSample = {
  center: Vec;
  tangent: Vec;
  normal: Vec;
  radius: number;
};

type ArmField = {
  arm: ArmSpec;
  f: number;
  centers: Vec[];
  tangents: Vec[];
  length: number;
};

type RibbonSpec = {
  start: number;
  end: number;
  segments: number;
  inset: boolean;
};

type RibbonVertex = {
  position: Vec;
  tangent: Vec;
  capDistance?: number;
};

type BlinkEvent = {
  start: number;
  narrow: number;
  closed: number;
  release: number;
  halfOpen: number;
  end: number;
};

type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

const FPS = 60;
const BASE = 288;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const KAPPA = 0.5523;

const MANTLE_PIVOT_Y = 16;
const MANTLE_CY = -49;
const MANTLE_RX = 66;
const MANTLE_RY = 61;

const VERTEX_PROPERTIES = [
  "x",
  "y",
  "rotation"
] as const satisfies readonly VertexProperty[];

const ARM_FIELD_STEPS = 192;

const MAX_OFFSET_CURVATURE = 0.72;
const MAX_NEIGHBOR_TANGENT_CHANGE = 85;

// ============================================================
// NUMERIC UTILITIES
// ============================================================

function clamp(
  n: number,
  lo: number,
  hi: number
): number {
  return Math.max(lo, Math.min(hi, n));
}

function round(n: number): number {
  return Math.round(n * 100000) / 100000;
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function smoothstep(n: number): number {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * t * (
    t * (6 * t - 15) + 10
  );
}

function easeIn(n: number): number {
  const t = clamp(n, 0, 1);
  return t * t;
}

function easeOut(n: number): number {
  const t = 1 - clamp(n, 0, 1);
  return 1 - t * t * t;
}

function wrapFrame(f: number): number {
  return ((f % BASE) + BASE) % BASE;
}

function v(x: number, y: number): Vec {
  return { x, y };
}

function add(a: Vec, b: Vec): Vec {
  return v(a.x + b.x, a.y + b.y);
}

function sub(a: Vec, b: Vec): Vec {
  return v(a.x - b.x, a.y - b.y);
}

function mul(a: Vec, n: number): Vec {
  return v(a.x * n, a.y * n);
}

function mixVec(
  a: Vec,
  b: Vec,
  t: number
): Vec {
  return v(
    lerp(a.x, b.x, t),
    lerp(a.y, b.y, t)
  );
}

function length(a: Vec): number {
  return Math.hypot(a.x, a.y);
}

function dot(a: Vec, b: Vec): number {
  return a.x * b.x + a.y * b.y;
}

function cross(a: Vec, b: Vec): number {
  return a.x * b.y - a.y * b.x;
}

function unit(a: Vec): Vec {
  const d = length(a);

  if (
    !Number.isFinite(d) ||
    d < 1e-9
  ) {
    throw new Error(
      "Octopus: degenerate direction vector"
    );
  }

  return mul(a, 1 / d);
}

function normal(a: Vec): Vec {
  return v(-a.y, a.x);
}

function angle(a: Vec): number {
  return Math.atan2(a.y, a.x) / DEG;
}

function polar(
  rotation: number,
  distance: number
): Vec {
  return v(
    Math.cos(rotation * DEG) * distance,
    Math.sin(rotation * DEG) * distance
  );
}

function rotate(
  p: Vec,
  rotation: number
): Vec {
  const c = Math.cos(rotation * DEG);
  const s = Math.sin(rotation * DEG);

  return v(
    p.x * c - p.y * s,
    p.x * s + p.y * c
  );
}

function unwrap(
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

function angleDifference(
  a: Vec,
  b: Vec
): number {
  return Math.atan2(
    cross(a, b),
    dot(a, b)
  ) / DEG;
}

function pulse(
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

function periodicPulse(
  f: number,
  start: number,
  peak: number,
  end: number
): number {
  const t = wrapFrame(f);

  return (
    pulse(t - BASE, start, peak, end) +
    pulse(t, start, peak, end) +
    pulse(t + BASE, start, peak, end)
  );
}

function envelope(
  f: number,
  start: number,
  attack: number,
  release: number,
  end: number
): number {
  if (f <= start || f >= end) {
    return 0;
  }

  if (f < attack) {
    return smoothstep(
      (f - start) / (attack - start)
    );
  }

  if (f <= release) {
    return 1;
  }

  return 1 - smoothstep(
    (f - release) / (end - release)
  );
}

// ============================================================
// PAINT
// ============================================================

function solid(color: string): Fill {
  return { color };
}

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
// MIRRORED CUBIC GEOMETRY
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

function pointFromPose(p: Pose): Point {
  return smooth(
    p.x,
    p.y,
    p.rotation,
    p.distance
  );
}

function copyPoints(
  points: Point[]
): Point[] {
  return points.map((p) => ({
    ...p,

    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic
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

function periodicContour(
  evaluate: (theta: number) => Vec,
  count = 16
): Point[] {
  const step = TAU / count;
  const epsilon = 0.0001;

  const result: Point[] = [];

  for (let i = 0; i < count; i++) {
    const theta =
      -Math.PI / 2 + i * step;

    const p = evaluate(theta);

    const derivative = mul(
      sub(
        evaluate(theta + epsilon),
        evaluate(theta - epsilon)
      ),
      1 / (2 * epsilon)
    );

    const distance =
      length(derivative) *
      (4 / 3) *
      Math.tan(step / 4);

    result.push(
      smooth(
        p.x,
        p.y,
        angle(derivative),
        distance
      )
    );
  }

  return result;
}

function rotatedEllipse(
  rx: number,
  ry: number,
  cx: number,
  cy: number,
  rotation: number
): Point[] {
  return ellipsePoints(rx, ry).map(
    (p) => {
      const q = add(
        rotate(p, rotation),
        v(cx, cy)
      );

      return smooth(
        q.x,
        q.y,
        p.cubic!.rotation + rotation,
        p.cubic!.distance!
      );
    }
  );
}

function cubicAt(
  a: Vec,
  b: Vec,
  c: Vec,
  d: Vec,
  t: number
): Vec {
  const u = 1 - t;

  return v(
    u * u * u * a.x +
      3 * u * u * t * b.x +
      3 * u * t * t * c.x +
      t * t * t * d.x,

    u * u * u * a.y +
      3 * u * u * t * b.y +
      3 * u * t * t * c.y +
      t * t * t * d.y
  );
}

function vertexTarget(
  shapeId: string,
  index: number
): string {
  return `${shapeId}#p0_${index}`;
}

// ============================================================
// MANTLE DYNAMICS — UNCHANGED FROM R2
// ============================================================

function anticipationAt(f: number): number {
  return (
    periodicPulse(f, -2, 27, 45) +
    0.72 *
      periodicPulse(f, 186, 203, 218)
  );
}

function thrustAt(f: number): number {
  return (
    periodicPulse(f, 37, 67, 113) +
    0.68 *
      periodicPulse(f, 209, 229, 266)
  );
}

function recoveryAt(f: number): number {
  return (
    periodicPulse(f, 83, 105, 128) -
    0.32 *
      periodicPulse(f, 117, 130, 141) +
    0.62 *
      periodicPulse(f, 241, 258, 279)
  );
}

function inkPreparationAt(
  f: number
): number {
  return periodicPulse(
    f,
    119,
    137,
    145
  );
}

function inkRecoilAt(f: number): number {
  return (
    periodicPulse(f, 140, 149, 171) -
    0.26 *
      periodicPulse(f, 164, 175, 186)
  );
}

function motionState(
  f: number
): MotionState {
  const t = wrapFrame(f);
  const phase = t / BASE * TAU;

  const anticipation = anticipationAt(t);
  const thrust = thrustAt(t);
  const recovery = recoveryAt(t);
  const prepare = inkPreparationAt(t);
  const recoil = inkRecoilAt(t);

  const sy =
    1 +
    0.007 *
      Math.sin(phase * 2 + 0.25) -
    0.092 * anticipation +
    0.057 * thrust -
    0.020 * recovery -
    0.026 * prepare +
    0.012 * recoil;

  const sx = Math.pow(sy, -0.76);

  return {
    x:
      1.35 * Math.sin(phase) -
      1.8 * recoil,

    y:
      0.8 * Math.sin(phase + 0.4) +
      3.3 * anticipation -
      7.4 * thrust +
      1.6 * recovery -
      1.1 * recoil,

    rotation:
      0.85 *
        Math.sin(phase - 0.2) +
      0.7 * anticipation -
      0.65 * thrust -
      0.8 * recoil,

    sx,
    sy
  };
}

function mantlePoint(
  p: Vec,
  state: MotionState
): Vec {
  return v(
    p.x * state.sx,

    MANTLE_PIVOT_Y +
      (p.y - MANTLE_PIVOT_Y) *
        state.sy
  );
}

function carrierPoint(
  p: Vec,
  state: MotionState
): Vec {
  const q = rotate(
    p,
    state.rotation
  );

  return v(
    q.x + state.x,
    q.y + state.y
  );
}

// ============================================================
// ARM CENTERLINES
// ============================================================
//
// Each arm is defined in tangent-angle space:
//
//   dC/du = L * [cos(theta), sin(theta)]
//
// The centerline is obtained by integrating this
// nonzero derivative.
//
// Unlike a deforming Cartesian spline, this
// construction cannot develop a stationary
// centerline derivative when its control points
// move closer together.
//
// Curvature is controlled before the visible
// ribbon is constructed.
//
// The initial parameters approximate the original
// r2 arm silhouettes while avoiding tight spline
// turns at the distal knots.
//
// All eight arms use the same geometric method.

function armRadius(
  arm: ArmSpec,
  u: number
): number {
  const q = clamp(u, 0, 1);

  // Zero taper derivative at the two cap junctions.
  //
  // The principal taper retains the r2 profile.
  // Only short endpoint intervals are eased.

  const edge = 0.10;

  let t = q;

  if (q < edge) {
    const h = q / edge;

    t =
      edge *
      h * h *
      (2 - h);
  } else if (q > 1 - edge) {
    const h = (1 - q) / edge;

    t =
      1 -
      edge *
      h * h *
      (2 - h);
  }

  return (
    arm.tipRadius +
    (arm.rootRadius - arm.tipRadius) *
      Math.pow(1 - t, 1.36)
  );
}

function armLength(
  arm: ArmSpec,
  f: number
): number {
  const delayed = f - 12;

  return (
    arm.length *
    (
      1 -
      0.023 *
        anticipationAt(delayed) +
      0.027 *
        thrustAt(delayed) -
      0.009 *
        recoveryAt(delayed)
    )
  );
}

function restArmAngle(
  arm: ArmSpec,
  u: number
): number {
  const q = clamp(u, 0, 1);

  return lerp(
    arm.startAngle,
    arm.endAngle,
    Math.pow(q, arm.turnPower)
  );
}

function armAngle(
  arm: ArmSpec,
  u: number,
  f: number
): number {
  const q = clamp(u, 0, 1);
  const t = wrapFrame(f);

  const lag =
    26 * Math.pow(q, 1.12);

  const delayed = t - lag;

  const phase =
    wrapFrame(delayed) /
    BASE *
    TAU;

  const traveling =
    phase * 2 -
    2.15 * q +
    arm.phase;

  const secondary =
    phase * 4 -
    3.1 * q +
    arm.phase * 0.57;

  const weight =
    smootherstep(q);

  const wave =
    arm.amplitude *
    1.05 *
    weight *
    (
      Math.sin(traveling) +
      0.12 * Math.sin(secondary)
    );

  const spread =
    weight *
    (
      3.2 *
        anticipationAt(delayed) -
      3.6 *
        thrustAt(delayed) +
      1.4 *
        recoveryAt(delayed)
    );

  const recoil =
    1.1 *
    weight *
    inkRecoilAt(delayed);

  const rest =
    restArmAngle(arm, q);

  // Root direction is transformed by the current
  // mantle deformation, keeping its material
  // attachment and departure direction coherent.

  const current = motionState(t);

  const rootDirection = polar(
    arm.startAngle,
    1
  );

  const transformedRootDirection = unit(
    v(
      rootDirection.x * current.sx,
      rootDirection.y * current.sy
    )
  );

  const rootCorrection =
    angle(transformedRootDirection) -
    arm.startAngle;

  const proximal =
    (
      1 -
      smootherstep(q / 0.72)
    ) *
    rootCorrection;

  return (
    rest +
    proximal +
    wave +
    spread +
    recoil
  );
}

function armDirection(
  arm: ArmSpec,
  u: number,
  f: number
): Vec {
  const a =
    armAngle(arm, u, f) *
    DEG;

  return v(
    arm.side * Math.cos(a),
    Math.sin(a)
  );
}

// ============================================================
// ARC-LENGTH FIELD
// ============================================================
//
// Simpson integration is applied to each short
// interval of the tangent field.
//
// The same field is subsequently used for:
//   - external arm contour
//   - underside contour
//   - suction cups
//   - surface reflections
//
// The field is continuous across the animation
// loop and has a nonzero centerline derivative.

function makeArmField(
  arm: ArmSpec,
  f: number
): ArmField {
  const t = wrapFrame(f);

  const state = motionState(t);

  const L = armLength(arm, t);

  const centers: Vec[] = [
    mantlePoint(arm.root, state)
  ];

  const tangents: Vec[] = [
    armDirection(arm, 0, t)
  ];

  const du = 1 / ARM_FIELD_STEPS;

  for (
    let i = 0;
    i < ARM_FIELD_STEPS;
    i++
  ) {
    const a = i * du;
    const b = (i + 1) * du;
    const m = (a + b) / 2;

    const d0 = armDirection(
      arm,
      a,
      t
    );

    const dm = armDirection(
      arm,
      m,
      t
    );

    const d1 = armDirection(
      arm,
      b,
      t
    );

    const displacement = mul(
      add(
        add(d0, mul(dm, 4)),
        d1
      ),
      L * du / 6
    );

    centers.push(
      add(
        centers[i],
        displacement
      )
    );

    tangents.push(d1);
  }

  return {
    arm,
    f: t,
    centers,
    tangents,
    length: L
  };
}

function fieldCenter(
  field: ArmField,
  u: number
): Vec {
  const q = clamp(u, 0, 1);

  if (q <= 0) {
    return field.centers[0];
  }

  if (q >= 1) {
    return field.centers[
      ARM_FIELD_STEPS
    ];
  }

  const scaled =
    q * ARM_FIELD_STEPS;

  const i = Math.min(
    ARM_FIELD_STEPS - 1,
    Math.floor(scaled)
  );

  const a =
    i / ARM_FIELD_STEPS;

  const du = q - a;

  if (du <= 1e-10) {
    return field.centers[i];
  }

  const d0 = field.tangents[i];

  const dm = armDirection(
    field.arm,
    a + du / 2,
    field.f
  );

  const d1 = armDirection(
    field.arm,
    q,
    field.f
  );

  const displacement = mul(
    add(
      add(d0, mul(dm, 4)),
      d1
    ),
    field.length * du / 6
  );

  return add(
    field.centers[i],
    displacement
  );
}

function fieldSample(
  field: ArmField,
  u: number
): ArmSample {
  const q = clamp(u, 0, 1);

  const tangent = armDirection(
    field.arm,
    q,
    field.f
  );

  return {
    center: fieldCenter(field, q),
    tangent,
    normal: normal(tangent),
    radius: armRadius(field.arm, q)
  };
}

// ============================================================
// CURVATURE SAFETY
// ============================================================
//
// For an offset curve:
//
//   Q(u) = C(u) + r(u) * N(u)
//
// its tangential derivative contains:
//
//   1 - r * curvature
//
// When this quantity changes sign, an inner
// offset may reverse direction and form a cusp.
//
// Every generated arm field must stay below
// the conservative curvature-radius limit.
//
// This validation is independent of the original
// accumulated-rotation validation.

function validateArmField(
  field: ArmField
): void {
  for (
    let i = 0;
    i <= ARM_FIELD_STEPS;
    i++
  ) {
    const u =
      i / ARM_FIELD_STEPS;

    const e = 0.0002;

    const a = Math.max(
      0,
      u - e
    );

    const b = Math.min(
      1,
      u + e
    );

    const da = armAngle(
      field.arm,
      a,
      field.f
    );

    const db = armAngle(
      field.arm,
      b,
      field.f
    );

    const curvature =
      Math.abs(
        (db - da) * DEG
      ) /
      (
        (b - a) *
        field.length
      );

    const offsetCurvature =
      curvature *
      armRadius(field.arm, u);

    if (
      !Number.isFinite(
        offsetCurvature
      ) ||

      offsetCurvature >=
        MAX_OFFSET_CURVATURE
    ) {
      throw new Error(
        "Octopus: unsafe arm offset curvature " +
        `${field.arm.name}; ` +
        `frame=${field.f.toFixed(3)}; ` +
        `u=${u.toFixed(4)}; ` +
        `r*k=${offsetCurvature.toFixed(5)}`
      );
    }
  }
}

// ============================================================
// TAPERED RIBBONS
// ============================================================

const SHELL_RIBBON: RibbonSpec = {
  start: 0,
  end: 1,
  segments: 24,
  inset: false
};

const INSET_RIBBON: RibbonSpec = {
  start: 0.23,
  end: 0.93,
  segments: 18,
  inset: true
};

function ribbonCenter(
  field: ArmField,
  u: number,
  spec: RibbonSpec
): Vec {
  const s = fieldSample(
    field,
    u
  );

  if (!spec.inset) {
    return s.center;
  }

  return add(
    s.center,

    mul(
      s.normal,
      field.arm.side *
        s.radius *
        0.27
    )
  );
}

function ribbonRadius(
  field: ArmField,
  u: number,
  spec: RibbonSpec
): number {
  const radius = armRadius(
    field.arm,
    u
  );

  if (!spec.inset) {
    return radius;
  }

  const q = clamp(
    (u - spec.start) /
    (spec.end - spec.start),
    0,
    1
  );

  const entry =
    smoothstep(q / 0.18);

  const exit =
    smoothstep(
      (1 - q) / 0.18
    );

  return (
    radius *
    lerp(
      0.26,
      0.48,
      entry * exit
    )
  );
}

function ribbonSample(
  field: ArmField,
  u: number,
  spec: RibbonSpec
): ArmSample {
  if (!spec.inset) {
    return fieldSample(
      field,
      u
    );
  }

  const e = 0.0002;

  const a = Math.max(
    0,
    u - e
  );

  const b = Math.min(
    1,
    u + e
  );

  const before = ribbonCenter(
    field,
    a,
    spec
  );

  const after = ribbonCenter(
    field,
    b,
    spec
  );

  const tangent = unit(
    sub(after, before)
  );

  const original = fieldSample(
    field,
    u
  );

  if (
    dot(
      tangent,
      original.tangent
    ) <= 0
  ) {
    throw new Error(
      "Octopus: reversed underside centerline " +
      field.arm.name
    );
  }

  return {
    center: ribbonCenter(
      field,
      u,
      spec
    ),

    tangent,
    normal: normal(tangent),

    radius: ribbonRadius(
      field,
      u,
      spec
    )
  };
}

function ribbonSide(
  field: ArmField,
  u: number,
  spec: RibbonSpec,
  side: -1 | 1
): Vec {
  const s = ribbonSample(
    field,
    u,
    spec
  );

  return add(
    s.center,

    mul(
      s.normal,
      side * s.radius
    )
  );
}

function sideTangent(
  field: ArmField,
  u: number,
  spec: RibbonSpec,
  side: -1 | 1
): Vec {
  const e = 0.0002;

  const a = Math.max(
    spec.start,
    u - e
  );

  const b = Math.min(
    spec.end,
    u + e
  );

  const before = ribbonSide(
    field,
    a,
    spec,
    side
  );

  const after = ribbonSide(
    field,
    b,
    spec,
    side
  );

  const forward = unit(
    sub(after, before)
  );

  const centerDirection =
    ribbonSample(
      field,
      u,
      spec
    ).tangent;

  if (
    dot(
      forward,
      centerDirection
    ) <= 0
  ) {
    throw new Error(
      "Octopus: reversed arm side tangent " +
      `${field.arm.name}; ` +
      `u=${u.toFixed(5)}`
    );
  }

  // Both offset sides use a forward derivative
  // in material coordinates.
  //
  // The negative side is traversed in reverse
  // when constructing the closed contour.

  const traversal =
    side === 1
      ? forward
      : mul(forward, -1);

  // Smoothly match the circular cap tangents
  // over the short terminal intervals.

  const capBlend = Math.max(
    1 -
      smootherstep(
        (u - spec.start) /
        0.08
      ),

    1 -
      smootherstep(
        (spec.end - u) /
        0.08
      )
  );

  const capDirection =
    side === 1
      ? centerDirection
      : mul(centerDirection, -1);

  return unit(
    mixVec(
      traversal,
      capDirection,
      capBlend
    )
  );
}

// ============================================================
// CIRCULAR CAPS
// ============================================================
//
// A cap is represented by four 45-degree
// circular cubic segments.
//
// All five cap anchors have the same symmetric
// circular handle length:
//
//   d = 4/3 * tan(pi/16) * radius
//
// Subdividing the semicircle avoids abrupt
// 90-degree differences between consecutive
// cap anchors while preserving its circular
// geometry.

const CAP_SEGMENTS = 4;
const CAP_STEP = Math.PI / CAP_SEGMENTS;

const CAP_HANDLE_FACTOR =
  (4 / 3) *
  Math.tan(CAP_STEP / 4);

function capHandle(
  radius: number
): number {
  return radius *
    CAP_HANDLE_FACTOR;
}

function capVertex(
  sample: ArmSample,
  theta: number,
  distal: boolean
): RibbonVertex {
  const c = Math.cos(theta);
  const s = Math.sin(theta);

  const direction =
    distal ? 1 : -1;

  const offset = add(
    mul(
      sample.normal,
      direction *
      sample.radius *
      c
    ),

    mul(
      sample.tangent,
      direction *
      sample.radius *
      s
    )
  );

  const tangent = add(
    mul(
      sample.normal,
      -direction * s
    ),

    mul(
      sample.tangent,
      direction * c
    )
  );

  return {
    position: add(
      sample.center,
      offset
    ),

    tangent: unit(tangent),

    capDistance:
      capHandle(sample.radius)
  };
}

// ============================================================
// CLOSED RIBBON TOPOLOGY
// ============================================================

function ribbonVertices(
  field: ArmField,
  spec: RibbonSpec
): RibbonVertex[] {
  const result: RibbonVertex[] = [];

  const first = ribbonSample(
    field,
    spec.start,
    spec
  );

  const last = ribbonSample(
    field,
    spec.end,
    spec
  );

  // Positive-normal side.

  for (
    let i = 0;
    i <= spec.segments;
    i++
  ) {
    const u = lerp(
      spec.start,
      spec.end,
      i / spec.segments
    );

    const s = ribbonSample(
      field,
      u,
      spec
    );

    const endpoint =
      i === 0 ||
      i === spec.segments;

    result.push({
      position: add(
        s.center,
        mul(s.normal, s.radius)
      ),

      tangent: endpoint
        ? s.tangent
        : sideTangent(
            field,
            u,
            spec,
            1
          ),

      ...(endpoint
        ? {
            capDistance:
              capHandle(s.radius)
          }
        : {})
    });
  }

  // Three intermediate anchors on distal cap.
  //
  // The first and last cap anchors are supplied
  // by the two sides of the ribbon.

  for (
    let i = 1;
    i < CAP_SEGMENTS;
    i++
  ) {
    result.push(
      capVertex(
        last,
        i * CAP_STEP,
        true
      )
    );
  }

  // Negative-normal side.

  for (
    let i = spec.segments;
    i >= 0;
    i--
  ) {
    const u = lerp(
      spec.start,
      spec.end,
      i / spec.segments
    );

    const s = ribbonSample(
      field,
      u,
      spec
    );

    const endpoint =
      i === 0 ||
      i === spec.segments;

    result.push({
      position: sub(
        s.center,
        mul(s.normal, s.radius)
      ),

      tangent: endpoint
        ? mul(s.tangent, -1)
        : sideTangent(
            field,
            u,
            spec,
            -1
          ),

      ...(endpoint
        ? {
            capDistance:
              capHandle(s.radius)
          }
        : {})
    });
  }

  // Three intermediate anchors on proximal cap.

  for (
    let i = 1;
    i < CAP_SEGMENTS;
    i++
  ) {
    result.push(
      capVertex(
        first,
        i * CAP_STEP,
        false
      )
    );
  }

  return result;
}

// ============================================================
// FIXED MIRRORED HANDLE LENGTHS
// ============================================================
//
// Mirrored vertices have only one shared
// handle length.
//
// Because the contract excludes distance
// animation, handle lengths are chosen from
// the minimum adjacent chord lengths over
// the entire sampled animation.
//
// The cap handles are kept exact and constant.
//
// The interior handles are conservative,
// strictly positive and identical on both
// sides of each anchor.

function ribbonDistances(
  allVertices: RibbonVertex[][]
): number[] {
  const initial = allVertices[0];

  const count = initial.length;

  return initial.map((vertex, i) => {
    if (
      vertex.capDistance !==
      undefined
    ) {
      const d =
        vertex.capDistance;

      for (
        const vertices of allVertices
      ) {
        const current =
          vertices[i].capDistance;

        if (
          current === undefined ||

          Math.abs(current - d) >
            1e-7
        ) {
          throw new Error(
            "Octopus: changing cap handle radius"
          );
        }
      }

      return round(d);
    }

    let shortest = Infinity;

    for (
      const vertices of allVertices
    ) {
      const p =
        vertices[i].position;

      const previous =
        vertices[
          (i + count - 1) % count
        ].position;

      const next =
        vertices[
          (i + 1) % count
        ].position;

      shortest = Math.min(
        shortest,

        length(
          sub(p, previous)
        ),

        length(
          sub(next, p)
        )
      );
    }

    if (
      !Number.isFinite(shortest) ||
      shortest < 0.05
    ) {
      throw new Error(
        "Octopus: collapsed ribbon chord"
      );
    }

    return round(
      shortest * 0.32
    );
  });
}

function ribbonPoses(
  vertices: RibbonVertex[],
  distances: number[]
): Pose[] {
  return vertices.map(
    (vertex, i) => ({
      x: round(
        vertex.position.x
      ),

      y: round(
        vertex.position.y
      ),

      rotation: round(
        angle(vertex.tangent)
      ),

      distance: distances[i]
    })
  );
}

function validateRibbon(
  vertices: RibbonVertex[],
  label: string
): void {
  const count = vertices.length;

  for (let i = 0; i < count; i++) {
    const a = vertices[i];

    const b =
      vertices[(i + 1) % count];

    const delta = Math.abs(
      angleDifference(
        a.tangent,
        b.tangent
      )
    );

    if (
      !Number.isFinite(delta) ||

      delta >
        MAX_NEIGHBOR_TANGENT_CHANGE
    ) {
      throw new Error(
        "Octopus: abrupt neighboring tangents " +
        `${label}; vertex=${i}; ` +
        `delta=${delta.toFixed(4)}`
      );
    }

    if (
      length(
        sub(
          b.position,
          a.position
        )
      ) < 0.05
    ) {
      throw new Error(
        "Octopus: degenerate ribbon edge " +
        label
      );
    }
  }
}

// ============================================================
// BLINK DYNAMICS — UNCHANGED FROM R2
// ============================================================

const BLINKS: BlinkEvent[] = [
  {
    start: 43,
    narrow: 47,
    closed: 50,
    release: 52,
    halfOpen: 56,
    end: 61
  },

  {
    start: 132,
    narrow: 136,
    closed: 140,
    release: 146,
    halfOpen: 151,
    end: 158
  },

  {
    start: 245,
    narrow: 248,
    closed: 251,
    release: 253,
    halfOpen: 257,
    end: 262
  }
];

function blinkAperture(
  f: number
): number {
  const t = wrapFrame(f);

  for (const b of BLINKS) {
    if (
      t <= b.start ||
      t >= b.end
    ) {
      continue;
    }

    if (t < b.narrow) {
      return lerp(
        1,
        0.68,

        smoothstep(
          (t - b.start) /
          (b.narrow - b.start)
        )
      );
    }

    if (t < b.closed) {
      return lerp(
        0.68,
        0.035,

        easeIn(
          (t - b.narrow) /
          (b.closed - b.narrow)
        )
      );
    }

    if (t <= b.release) {
      return 0.035;
    }

    if (t < b.halfOpen) {
      return lerp(
        0.035,
        0.65,

        easeOut(
          (t - b.release) /
          (b.halfOpen - b.release)
        )
      );
    }

    return lerp(
      0.65,
      1,

      smoothstep(
        (t - b.halfOpen) /
        (b.end - b.halfOpen)
      )
    );
  }

  return 1;
}

function openEyeOpacity(
  aperture: number
): number {
  return smoothstep(
    (aperture - 0.10) / 0.30
  );
}

function closedEyeOpacity(
  aperture: number
): number {
  return 1 -
    openEyeOpacity(aperture);
}

function highlightOpacity(
  aperture: number
): number {
  return smoothstep(
    (aperture - 0.32) / 0.58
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

  // ==========================================================
  // CHARACTER PALETTE — UNCHANGED
  // ==========================================================

  const C = {
    ink: dark
      ? "#50374C"
      : "#54364B",

    inkSoft: "#B47782",

    crown: "#FFD8BD",
    crownLight: "#FFE9D3",

    coralLight: "#FFBBA4",
    coral: "#FA9C8B",
    coralMid: "#EE887F",
    coralDeep: "#D97780",

    rearLight: "#EDABA8",
    rearMid: "#D88A96",
    rearDeep: "#B16E89",

    plum: "#A96780",
    plumDeep: "#8E506D",

    undersideLight: "#FFE3C8",
    underside: "#FFD0B2",
    undersideDeep: "#EDA49D",

    cupOuter: "#FFF0D8",
    cupRim: "#D48A91",
    cupInner: "#BA7787",
    cupDeep: "#A8657D",

    reflected: "#FFD1D9",
    white: "#FFFDF7",

    blush: "#E87383",
    blushLight: "#FFD3C5",
    blushDeep: "#D87787",

    eyeDark: "#342C40",
    eyeMid: "#514058",
    eyeLight: "#8C6C82",
    eyeReflect: "#E6C0CA",

    mouth: "#623A50",
    mouthDeep: "#493044",

    tongue: "#F5A6B1",
    tongueLight: "#FFD0CC",

    cloud: dark
      ? "#9883AB"
      : "#746281",

    cloudLight: dark
      ? "#C2B1D0"
      : "#A18DAC",

    cloudDeep: dark
      ? "#6F6084"
      : "#51445F",

    shadow: dark
      ? "#100B20"
      : "#82627C"
  };

  const W = {
    outline: 2.65,
    face: 1.85,
    eyelid: 2.75,
    brow: 2.05,
    cup: 0.72,
    fine: 1.05,
    highlight: 2.4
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

  const occupied = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id)
  ]);

  const groupIds = new Set<string>([
    "root",
    ...groups.map((g) => g.id)
  ]);

  const nodes = new Map<
    string,
    Group | ShapeSpec
  >();

  const shapeMap = new Map<
    string,
    ShapeSpec
  >();

  const trackIds =
    new Set<string>();

  const id = (name: string): string =>
    `octopus-${name}`;

  function register(
    node: Group | ShapeSpec
  ): void {
    if (
      occupied.has(node.id)
    ) {
      throw new Error(
        `Octopus: duplicate node ${node.id}`
      );
    }

    occupied.add(node.id);
    nodes.set(node.id, node);
  }

  function group(
    name: string,
    parent = "root",
    x = 0,
    y = 0,

    extra: Partial<Group> = {}
  ): string {
    if (
      !groupIds.has(parent)
    ) {
      throw new Error(
        `Octopus: unknown parent ${parent}`
      );
    }

    const node: Group = {
      id: id(name),
      parent,
      x,
      y,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      ...extra
    };

    register(node);

    groups.push(node);
    groupIds.add(node.id);

    return node.id;
  }

  function addShape(
    shape: ShapeSpec
  ): string {
    if (
      shape.parent &&
      !groupIds.has(shape.parent)
    ) {
      throw new Error(
        `Octopus: unknown shape parent ${shape.parent}`
      );
    }

    register(shape);

    shapes.push(shape);
    shapeMap.set(
      shape.id,
      shape
    );

    return shape.id;
  }

  function path(
    name: string,
    parent: string,
    points: Point[],
    fill: Fill,

    extra: Partial<ShapeSpec> = {}
  ): string {
    return addShape({
      id: id(name),
      type: "polygon",
      parent,
      x: 0,
      y: 0,
      closed: true,
      points: copyPoints(points),
      fill,
      ...extra
    });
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
    opacity = 1
  ): string {
    return addShape({
      id: id(name),
      type: "polygon",
      parent,
      x: 0,
      y: 0,
      closed: false,
      points: copyPoints(points),

      stroke: stroke(
        color,
        thickness
      ),

      opacity
    });
  }

  // ==========================================================
  // TIMING
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) &&
    speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  function sourceFrame(
    f: number
  ): number {
    return f * BASE / duration;
  }

  function makeFrames(
    step: number
  ): number[] {
    const result: number[] = [];

    for (
      let f = 0;
      f < duration;
      f += step
    ) {
      result.push(f);
    }

    result.push(duration);

    return result;
  }

  const geometryFrames =
    makeFrames(3);

  const denseFrames =
    makeFrames(1);

  function addTrack(
    target: string,
    property: TrackSpec["property"],
    keys: Keyframe[]
  ): void {
    const label =
      `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Octopus: duplicate track ${label}`
      );
    }

    if (keys.length < 2) {
      throw new Error(
        `Octopus: insufficient keys ${label}`
      );
    }

    trackIds.add(label);

    tracks.push({
      target,
      property,
      keyframes: keys
    });
  }

  function sampledTrack(
    target: string,
    property: TransformProperty,
    frames: number[],
    evaluate: (f: number) => number
  ): void {
    const node =
      nodes.get(target);

    if (!node) {
      throw new Error(
        `Octopus: missing node ${target}`
      );
    }

    let first = round(
      evaluate(0)
    );

    let previous = first;

    const keys = frames.map(
      (f, index): Keyframe => {
        let value = round(
          evaluate(
            sourceFrame(f)
          )
        );

        if (
          property === "rotation" &&
          index > 0
        ) {
          value = round(
            unwrap(
              value,
              previous
            )
          );
        }

        if (index === 0) {
          first = value;
        }

        if (f === duration) {
          value = first;
        }

        previous = value;

        return {
          frame: f,
          value,
          easing: "linear"
        };
      }
    );

    node[property] = first;

    if (
      keys.every(
        (k) =>
          Math.abs(
            k.value! - first
          ) < 1e-5
      )
    ) {
      return;
    }

    addTrack(
      target,
      property,
      keys
    );
  }

  // ==========================================================
  // VERTEX ANIMATION
  // ==========================================================
  //
  // The original accumulated-rotation threshold
  // remains unchanged.
  //
  // Angles are unwrapped before the endpoint
  // comparison.
  //
  // A second check rejects excessive per-sample
  // tangent movement.
  //
  // The final frame is synchronized only after
  // validating the genuine evaluated endpoint.

  function animateVertices(
    target: string,
    poses: Pose[][]
  ): void {
    if (
      poses.length !==
      geometryFrames.length
    ) {
      throw new Error(
        "Octopus: geometry sample count mismatch"
      );
    }

    const vertexCount =
      poses[0].length;

    for (
      let j = 0;
      j < vertexCount;
      j++
    ) {
      const first =
        poses[0][j];

      let previous =
        first.rotation;

      for (
        let i = 1;
        i < poses.length;
        i++
      ) {
        const current =
          poses[i][j];

        current.rotation =
          round(
            unwrap(
              current.rotation,
              previous
            )
          );

        if (
          Math.abs(
            current.rotation -
            previous
          ) > 45
        ) {
          throw new Error(
            "Octopus: excessive tangent velocity " +
            `${target}; vertex=${j}; ` +
            `frame=${geometryFrames[i]}`
          );
        }

        previous =
          current.rotation;
      }

      const final =
        poses[
          poses.length - 1
        ][j];

      // Original threshold retained.

      if (
        Math.abs(
          final.rotation -
          first.rotation
        ) > 180
      ) {
        throw new Error(
          `Octopus: accumulated tangent rotation ${target}`
        );
      }

      // Require the actual endpoint to return
      // to the initial position and direction.

      if (
        Math.abs(
          final.rotation -
          first.rotation
        ) > 0.001 ||

        Math.hypot(
          final.x - first.x,
          final.y - first.y
        ) > 0.001 ||

        Math.abs(
          final.distance -
          first.distance
        ) > 1e-5
      ) {
        throw new Error(
          "Octopus: nonperiodic arm geometry " +
          `${target}; vertex=${j}`
        );
      }

      poses[
        poses.length - 1
      ][j] = {
        ...first
      };

      for (
        const property of
        VERTEX_PROPERTIES
      ) {
        const values = poses.map(
          (p) =>
            round(
              p[j][property]
            )
        );

        if (
          values.every(
            (value) =>
              Math.abs(
                value -
                values[0]
              ) < 1e-5
          )
        ) {
          continue;
        }

        addTrack(
          vertexTarget(target, j),

          property,

          geometryFrames.map(
            (frame, i): Keyframe => ({
              frame,
              value: values[i],
              easing: "linear"
            })
          )
        );
      }
    }
  }

  // ==========================================================
  // AMBIENT SHADOW — UNCHANGED
  // ==========================================================

  const shadow = group(
    "shadow",
    "root",
    0,
    102
  );

  oval(
    "shadow-soft",
    shadow,
    0,
    0,
    182,
    23,

    gradient(
      0, -11.5,
      0, 11.5,
      [
        [0, alpha(C.shadow, 0)],
        [0.35, alpha(C.shadow, 0.09)],
        [0.55, alpha(C.shadow, 0.13)],
        [1, alpha(C.shadow, 0)]
      ]
    )
  );

  oval(
    "shadow-middle",
    shadow,
    0,
    -0.5,
    142,
    12,

    gradient(
      0, -6,
      0, 6,
      [
        [0, alpha(C.shadow, 0)],
        [0.48, alpha(C.shadow, 0.15)],
        [1, alpha(C.shadow, 0)]
      ]
    )
  );

  oval(
    "shadow-contact",
    shadow,
    0,
    -1.2,
    94,
    6.5,

    solid(C.shadow),

    {
      opacity: 0.095
    }
  );

  sampledTrack(
    shadow,
    "scaleX",
    geometryFrames,

    (f) =>
      1 +
      0.045 *
        anticipationAt(f) -
      0.085 *
        thrustAt(f)
  );

  sampledTrack(
    shadow,
    "scaleY",
    geometryFrames,

    (f) =>
      1 -
      0.045 *
        thrustAt(f)
  );

  sampledTrack(
    shadow,
    "opacity",
    geometryFrames,

    (f) =>
      0.96 -
      0.21 *
        thrustAt(f)
  );

  // ==========================================================
  // CHARACTER HIERARCHY — UNCHANGED
  // ==========================================================

  const carrier =
    group("carrier");

  const rearArms =
    group(
      "rear-arms",
      carrier
    );

  const frontArms =
    group(
      "front-arms",
      carrier
    );

  const mantle =
    group(
      "mantle",
      carrier,
      0,
      MANTLE_PIVOT_Y
    );

  const head =
    group(
      "head",
      mantle,
      0,
      MANTLE_CY
    );

  const inkFx =
    group("ink-fx");

  sampledTrack(
    carrier,
    "x",
    geometryFrames,

    (f) =>
      motionState(f).x
  );

  sampledTrack(
    carrier,
    "y",
    geometryFrames,

    (f) =>
      motionState(f).y
  );

  sampledTrack(
    carrier,
    "rotation",
    geometryFrames,

    (f) =>
      motionState(f).rotation
  );

  sampledTrack(
    mantle,
    "scaleX",
    geometryFrames,

    (f) =>
      motionState(f).sx
  );

  sampledTrack(
    mantle,
    "scaleY",
    geometryFrames,

    (f) =>
      motionState(f).sy
  );

  // ==========================================================
  // EIGHT CURVATURE-CONTROLLED ARMS
  // ==========================================================
  //
  // Root coordinates, root radii, tip radii,
  // colors and cup counts retain the r2 values.
  //
  // Only the centerline representation and
  // associated contour construction are replaced.

  const ARMS: ArmSpec[] = [
    {
      name: "rear-upper-L",
      side: -1,
      rear: true,

      phase: 0.32,
      amplitude: 4.1,

      rootRadius: 12.5,
      tipRadius: 4.2,

      root: v(-43, -5),

      length: 91.83,
      startAngle: 47.49,
      endAngle: -147.74,
      turnPower: 2.29,

      cups: [
        0.47,
        0.62,
        0.77,
        0.90
      ]
    },

    {
      name: "rear-upper-R",
      side: 1,
      rear: true,

      phase: 0.84,
      amplitude: 4.0,

      rootRadius: 12.5,
      tipRadius: 4.2,

      root: v(43, -5),

      length: 92.74,
      startAngle: 45.74,
      endAngle: -146.02,
      turnPower: 2.21,

      cups: [
        0.46,
        0.62,
        0.77,
        0.90
      ]
    },

    {
      name: "rear-middle-L",
      side: -1,
      rear: true,

      phase: 1.18,
      amplitude: 3.7,

      rootRadius: 12.8,
      tipRadius: 4.15,

      root: v(-35, 4),

      length: 99.75,
      startAngle: 52.58,
      endAngle: -131.90,
      turnPower: 3.2,

      cups: [
        0.48,
        0.63,
        0.78,
        0.91
      ]
    },

    {
      name: "rear-middle-R",
      side: 1,
      rear: true,

      phase: 1.65,
      amplitude: 3.6,

      rootRadius: 12.8,
      tipRadius: 4.15,

      root: v(35, 4),

      length: 101.65,
      startAngle: 53.54,
      endAngle: -129.00,
      turnPower: 3.2,

      cups: [
        0.47,
        0.63,
        0.78,
        0.91
      ]
    },

    {
      name: "front-outer-L",
      side: -1,
      rear: false,

      phase: 2.13,
      amplitude: 3.9,

      rootRadius: 15.0,
      tipRadius: 4.5,

      root: v(-29, 9),

      length: 104.80,
      startAngle: 65.85,
      endAngle: -90.84,
      turnPower: 3.2,

      cups: [
        0.35,
        0.49,
        0.63,
        0.77,
        0.90
      ]
    },

    {
      name: "front-outer-R",
      side: 1,
      rear: false,

      phase: 2.68,
      amplitude: 3.8,

      rootRadius: 15.0,
      tipRadius: 4.5,

      root: v(29, 9),

      length: 106.58,
      startAngle: 66.30,
      endAngle: -88.40,
      turnPower: 3.2,

      cups: [
        0.35,
        0.50,
        0.64,
        0.78,
        0.90
      ]
    },

    {
      name: "front-inner-L",
      side: -1,
      rear: false,

      phase: 3.22,
      amplitude: 3.2,

      rootRadius: 15.2,
      tipRadius: 4.6,

      root: v(-11, 12),

      length: 111.38,
      startAngle: 77.56,
      endAngle: -53.93,
      turnPower: 3.2,

      cups: [
        0.34,
        0.48,
        0.62,
        0.76,
        0.89
      ]
    },

    {
      name: "front-inner-R",
      side: 1,
      rear: false,

      phase: 3.79,
      amplitude: 3.3,

      rootRadius: 15.2,
      tipRadius: 4.6,

      root: v(11, 12),

      length: 114.57,
      startAngle: 77.19,
      endAngle: -55.88,
      turnPower: 3.2,

      cups: [
        0.34,
        0.48,
        0.63,
        0.77,
        0.90
      ]
    }
  ];

  // ==========================================================
  // ARM FIELD CACHE
  // ==========================================================

  const fieldCache = new Map<
    string,
    Map<number, ArmField>
  >();

  function getArmField(
    arm: ArmSpec,
    f: number
  ): ArmField {
    let cache =
      fieldCache.get(arm.name);

    if (!cache) {
      cache = new Map<
        number,
        ArmField
      >();

      fieldCache.set(
        arm.name,
        cache
      );
    }

    const key = wrapFrame(f);

    let field =
      cache.get(key);

    if (!field) {
      field = makeArmField(
        arm,
        key
      );

      validateArmField(field);

      cache.set(
        key,
        field
      );
    }

    return field;
  }

  function armSample(
    arm: ArmSpec,
    u: number,
    f: number
  ): ArmSample {
    return fieldSample(
      getArmField(arm, f),
      u
    );
  }

  const emittedArmPoses = new Map<
    string,
    Pose[][]
  >();

  // ==========================================================
  // ARM GEOMETRY GENERATION
  // ==========================================================

  function makeRibbonAnimation(
    arm: ArmSpec,
    spec: RibbonSpec
  ): Pose[][] {
    const vertices =
      geometryFrames.map((f) => {
        const field =
          getArmField(
            arm,
            sourceFrame(f)
          );

        const result =
          ribbonVertices(
            field,
            spec
          );

        validateRibbon(
          result,

          `${arm.name}; ` +
          `frame=${f}; ` +
          `inset=${spec.inset}`
        );

        return result;
      });

    const distances =
      ribbonDistances(vertices);

    // Do not replace the final pose here.
    //
    // animateVertices must examine the genuine
    // final evaluated tangent before synchronizing
    // the animation endpoint.

    return vertices.map(
      (frame) =>
        ribbonPoses(
          frame,
          distances
        )
    );
  }

  function clonePoses(
    poses: Pose[][]
  ): Pose[][] {
    return poses.map(
      (frame) =>
        frame.map(
          (p) => ({
            ...p
          })
        )
    );
  }

  // ==========================================================
  // ARM RENDERING
  // ==========================================================

  function buildArm(
    arm: ArmSpec
  ): void {
    const name =
      `arm-${arm.name}`;

    const parent = group(
      name,

      arm.rear
        ? rearArms
        : frontArms
    );

    const shellPoses =
      makeRibbonAnimation(
        arm,
        SHELL_RIBBON
      );

    const undersidePoses =
      makeRibbonAnimation(
        arm,
        INSET_RIBBON
      );

    emittedArmPoses.set(
      arm.name,
      shellPoses
    );

    const bodyFill = arm.rear
      ? gradient(
          -18, 0,
          arm.side * 90, 85,
          [
            [0, C.rearLight],
            [0.48, C.rearMid],
            [1, C.rearDeep]
          ]
        )

      : gradient(
          -23, 4,
          arm.side * 65, 98,
          [
            [0, C.coralLight],
            [0.40, C.coral],
            [0.76, C.coralMid],
            [1, C.coralDeep]
          ]
        );

    const shell = path(
      `${name}-shell`,
      parent,

      shellPoses[0].map(
        pointFromPose
      ),

      bodyFill
    );

    animateVertices(
      shell,
      clonePoses(shellPoses)
    );

    const underside = path(
      `${name}-underside`,
      parent,

      undersidePoses[0].map(
        pointFromPose
      ),

      gradient(
        0, 20,
        arm.side * 60, 95,
        [
          [0, C.undersideLight],
          [0.55, C.underside],
          [1, C.undersideDeep]
        ]
      ),

      {
        opacity:
          arm.rear
            ? 0.72
            : 0.96
      }
    );

    animateVertices(
      underside,
      undersidePoses
    );

    // --------------------------------------------------------
    // SUCTION CUPS
    // --------------------------------------------------------

    arm.cups.forEach((u, i) => {
      const cupName =
        `${name}-cup-${i}`;

      const placement = (
        f: number
      ): {
        center: Vec;
        rotation: number;
      } => {
        const s = armSample(
          arm,
          u,
          f
        );

        return {
          center: add(
            s.center,

            mul(
              s.normal,
              arm.side *
                s.radius *
                0.27
            )
          ),

          rotation:
            angle(s.tangent)
        };
      };

      const initial =
        placement(0);

      const cup = group(
        cupName,
        parent,
        initial.center.x,
        initial.center.y,

        {
          rotation:
            initial.rotation
        }
      );

      const r = clamp(
        armRadius(arm, u) *
          0.40,

        1.7,
        4.1
      );

      oval(
        `${cupName}-shadow`,
        cup,
        0.1,
        0.48,
        r * 2.15,
        r * 1.70,

        solid(C.cupDeep),

        {
          opacity: 0.27
        }
      );

      oval(
        `${cupName}-rim`,
        cup,
        0,
        0,
        r * 2.05,
        r * 1.57,

        gradient(
          -r, -r,
          r, r,
          [
            [0, C.cupOuter],
            [0.55, C.undersideLight],
            [1, C.undersideDeep]
          ]
        ),

        {
          stroke: stroke(
            C.cupRim,
            W.cup
          ),

          opacity:
            arm.rear
              ? 0.83
              : 1
        }
      );

      oval(
        `${cupName}-well`,
        cup,
        0.12,
        0.10,
        r * 1.03,
        r * 0.77,

        gradient(
          0, -r * 0.45,
          0, r * 0.45,
          [
            [0, C.cupDeep],
            [1, C.cupInner]
          ]
        )
      );

      oval(
        `${cupName}-highlight`,
        cup,
        -r * 0.34,
        -r * 0.40,
        r * 0.64,
        r * 0.27,

        solid(C.white),

        {
          rotation: -13,

          opacity:
            arm.rear
              ? 0.52
              : 0.85
        }
      );

      sampledTrack(
        cup,
        "x",
        geometryFrames,

        (f) =>
          placement(f).center.x
      );

      sampledTrack(
        cup,
        "y",
        geometryFrames,

        (f) =>
          placement(f).center.y
      );

      sampledTrack(
        cup,
        "rotation",
        geometryFrames,

        (f) =>
          placement(f).rotation
      );

      sampledTrack(
        cup,
        "scaleY",
        geometryFrames,

        (f) => {
          const phase =
            wrapFrame(f) /
            BASE *
            TAU;

          return (
            1 +
            0.055 *
              Math.sin(
                phase * 2 -
                u * 3.5 +
                arm.phase
              )
          );
        }
      );
    });

    // --------------------------------------------------------
    // ARM SURFACE REFLECTION
    // --------------------------------------------------------

    if (!arm.rear) {
      const u = 0.29;

      const placement = (
        f: number
      ) => {
        const s = armSample(
          arm,
          u,
          f
        );

        return {
          center: sub(
            s.center,

            mul(
              s.normal,
              arm.side *
                s.radius *
                0.47
            )
          ),

          rotation:
            angle(s.tangent)
        };
      };

      const initial =
        placement(0);

      const highlight = oval(
        `${name}-surface-glint`,
        parent,
        initial.center.x,
        initial.center.y,
        11,
        2.6,

        solid(C.crownLight),

        {
          rotation:
            initial.rotation,

          opacity: 0.37
        }
      );

      sampledTrack(
        highlight,
        "x",
        geometryFrames,

        (f) =>
          placement(f).center.x
      );

      sampledTrack(
        highlight,
        "y",
        geometryFrames,

        (f) =>
          placement(f).center.y
      );

      sampledTrack(
        highlight,
        "rotation",
        geometryFrames,

        (f) =>
          placement(f).rotation
      );
    }

    // --------------------------------------------------------
    // SYNCHRONIZED EXTERNAL OUTLINE
    // --------------------------------------------------------

    const outline =
      addShape({
        id: id(
          `${name}-outline`
        ),

        parent,
        type: "polygon",
        x: 0,
        y: 0,
        closed: true,

        points:
          shellPoses[0].map(
            pointFromPose
          ),

        stroke: stroke()
      });

    animateVertices(
      outline,
      clonePoses(shellPoses)
    );
  }

  for (const arm of ARMS) {
    if (arm.rear) {
      buildArm(arm);
    }
  }

  for (const arm of ARMS) {
    if (!arm.rear) {
      buildArm(arm);
    }
  }

  // ==========================================================
  // MANTLE — UNCHANGED FROM R2
  // ==========================================================

  const mantleContour =
    ellipsePoints(
      MANTLE_RX,
      MANTLE_RY
    );

  path(
    "mantle-shell",
    head,
    mantleContour,

    gradient(
      -39, -58,
      37, 61,
      [
        [0, C.crown],
        [0.18, C.coralLight],
        [0.48, C.coral],
        [0.77, C.coralMid],
        [1, C.coralDeep]
      ]
    )
  );

  oval(
    "mantle-crown-light",
    head,
    -18,
    -27,
    84,
    55,

    gradient(
      -6, -8,
      39, 0,
      [
        [0, alpha(C.crownLight, 0.48)],
        [0.42, alpha(C.crownLight, 0.27)],
        [0.82, alpha(C.crownLight, 0.07)],
        [1, alpha(C.crownLight, 0)]
      ],
      "radial"
    ),

    {
      rotation: -17
    }
  );

  oval(
    "mantle-face-light",
    head,
    -4,
    20,
    105,
    62,

    gradient(
      0, -31,
      0, 31,
      [
        [0, alpha(C.undersideLight, 0)],
        [0.30, alpha(C.undersideLight, 0.15)],
        [0.62, alpha(C.undersideLight, 0.25)],
        [1, alpha(C.undersideLight, 0)]
      ]
    )
  );

  path(
    "mantle-lower-shading",
    head,

    periodicContour(
      (theta) => {
        const c =
          Math.cos(theta);

        const s =
          Math.sin(theta);

        return v(
          53 * c,

          28 +
            24 * s +
            1.7 *
              Math.cos(
                theta * 2
              )
        );
      },

      16
    ),

    gradient(
      0, 8,
      0, 53,
      [
        [0, alpha(C.plum, 0)],
        [0.55, alpha(C.plum, 0.055)],
        [0.83, alpha(C.plum, 0.15)],
        [1, alpha(C.plum, 0.20)]
      ]
    )
  );

  path(
    "mantle-side-reflection",
    head,

    rotatedEllipse(
      5.5,
      25,
      47,
      13,
      24
    ),

    gradient(
      38, -10,
      56, 38,
      [
        [0, alpha(C.reflected, 0)],
        [0.46, alpha(C.reflected, 0.28)],
        [0.76, alpha(C.reflected, 0.16)],
        [1, alpha(C.reflected, 0)]
      ]
    )
  );

  // ==========================================================
  // CROWN SPECULAR REFLECTIONS — UNCHANGED
  // ==========================================================

  const highlightArc: Point[] = [];

  const highlightStart =
    205 * DEG;

  const highlightEnd =
    254 * DEG;

  const highlightCount = 5;

  const highlightStep =
    (
      highlightEnd -
      highlightStart
    ) /
    (highlightCount - 1);

  for (
    let i = 0;
    i < highlightCount;
    i++
  ) {
    const theta =
      highlightStart +
      highlightStep * i;

    const p = v(
      -3 +
        47 * Math.cos(theta),

      -1 +
        47 * Math.sin(theta)
    );

    const tangent = v(
      -47 * Math.sin(theta),
      47 * Math.cos(theta)
    );

    highlightArc.push(
      smooth(
        p.x,
        p.y,
        angle(tangent),

        length(tangent) *
          (4 / 3) *
          Math.tan(
            highlightStep / 4
          )
      )
    );
  }

  line(
    "mantle-primary-glint",
    head,
    highlightArc,
    C.white,
    3.7,
    0.86
  );

  line(
    "mantle-secondary-glint",
    head,

    [
      smooth(
        -9,
        -47.7,
        -1,
        1.8
      ),

      smooth(
        -3.5,
        -47.3,
        8,
        1.8
      )
    ],

    C.white,
    W.highlight,
    0.76
  );

  // ==========================================================
  // CHROMATOPHORES — UNCHANGED
  // ==========================================================

  const freckles: Array<
    [number, number, number, number]
  > = [
    [-48, -9, 2.9, 0.23],
    [-43, -16, 2.2, 0.19],
    [-39, -8, 1.7, 0.17],

    [45, -11, 2.6, 0.20],
    [50, -4, 2.1, 0.22],
    [41, -3, 1.7, 0.16]
  ];

  freckles.forEach(
    ([x, y, size, opacity], i) => {
      oval(
        `mantle-freckle-${i}`,
        head,
        x,
        y,
        size,
        size * 0.90,

        solid(C.plum),

        {
          opacity
        }
      );
    }
  );

  addShape({
    id: id("mantle-outline"),
    parent: head,
    type: "polygon",
    x: 0,
    y: 0,
    closed: true,

    points:
      copyPoints(mantleContour),

    stroke: stroke()
  });

  // ==========================================================
  // CHEEKS — UNCHANGED
  // ==========================================================

  for (
    const side of
    [-1, 1] as const
  ) {
    const suffix =
      side < 0 ? "L" : "R";

    const cheek = group(
      `cheek-${suffix}`,
      head,
      side * 38,
      27,

      {
        rotation: -side * 9
      }
    );

    oval(
      `cheek-${suffix}-halo`,
      cheek,
      0,
      0,
      24,
      16,

      gradient(
        0, 0,
        12, 0,
        [
          [0, alpha(C.blush, 0.47)],
          [0.50, alpha(C.blush, 0.30)],
          [1, alpha(C.blush, 0)]
        ],
        "radial"
      )
    );

    oval(
      `cheek-${suffix}-core`,
      cheek,
      0,
      0,
      17.6,
      9.0,

      solid(C.blush),

      {
        opacity: 0.39
      }
    );

    oval(
      `cheek-${suffix}-glint`,
      cheek,
      -3.2,
      -2.0,
      6.5,
      2.7,

      solid(C.blushLight),

      {
        rotation: -11,
        opacity: 0.77
      }
    );

    for (
      let i = 0;
      i < 3;
      i++
    ) {
      const x =
        -3.8 + i * 4;

      line(
        `cheek-${suffix}-mark-${i}`,
        cheek,

        [
          smooth(
            x - 0.8,
            1.35,
            -57,
            0.48
          ),

          smooth(
            x + 0.8,
            -1.1,
            -57,
            0.48
          )
        ],

        C.blushDeep,
        W.fine,
        0.53
      );
    }

    sampledTrack(
      cheek,
      "scaleX",
      geometryFrames,

      (f) =>
        1 +
        0.12 *
          inkPreparationAt(f) +
        0.018 *
          anticipationAt(f)
    );

    sampledTrack(
      cheek,
      "scaleY",
      geometryFrames,

      (f) =>
        1 +
        0.16 *
          inkPreparationAt(f) -
        0.018 *
          thrustAt(f)
    );
  }

  // ==========================================================
  // EYE RIG — UNCHANGED
  // ==========================================================

  for (
    const side of
    [-1, 1] as const
  ) {
    const suffix =
      side < 0 ? "L" : "R";

    const socket = group(
      `eye-socket-${suffix}`,
      head,
      side * 23.3,
      6.8,

      {
        rotation: side * 2
      }
    );

    const brow = group(
      `eye-${suffix}-brow`,
      socket,
      0,
      -22
    );

    line(
      `eye-${suffix}-brow-line`,
      brow,

      [
        smooth(
          -6.5,
          1.9,
          -35,
          2.1
        ),

        smooth(
          0,
          -0.9,
          0,
          2.4
        ),

        smooth(
          6.5,
          1.9,
          35,
          2.1
        )
      ],

      C.inkSoft,
      W.brow,
      0.92
    );

    const open = group(
      `eye-open-${suffix}`,
      socket
    );

    oval(
      `eye-${suffix}-socket-shadow`,
      open,
      0,
      0.9,
      21.6,
      29.0,

      solid(C.plum),

      {
        opacity: 0.19
      }
    );

    oval(
      `eye-${suffix}-shell`,
      open,
      0,
      0,
      19.3,
      27.0,

      gradient(
        -4.5, -13.5,
        5, 13.5,
        [
          [0, C.eyeDark],
          [0.55, C.eyeMid],
          [1, C.eyeLight]
        ]
      ),

      {
        stroke: stroke(
          C.ink,
          1.45
        )
      }
    );

    const gaze = group(
      `eye-${suffix}-gaze`,
      open
    );

    oval(
      `eye-${suffix}-pupil`,
      gaze,
      0,
      -0.8,
      13.9,
      21.4,

      solid(C.eyeDark)
    );

    oval(
      `eye-${suffix}-lower-reflection`,
      gaze,
      0.3,
      8.0,
      10.8,
      5.7,

      gradient(
        0, -3,
        0, 3,
        [
          [0, alpha(C.eyeReflect, 0)],
          [1, alpha(C.eyeReflect, 0.58)]
        ]
      )
    );

    const catchlights = group(
      `eye-${suffix}-catchlights`,
      gaze
    );

    oval(
      `eye-${suffix}-main-shine`,
      catchlights,
      -3.15,
      -6.1,
      6.0,
      8.0,

      solid(C.white),

      {
        rotation: 22
      }
    );

    oval(
      `eye-${suffix}-small-shine`,
      catchlights,
      3.6,
      2.8,
      3.1,
      3.1,

      solid(C.white),

      {
        opacity: 0.94
      }
    );

    oval(
      `eye-${suffix}-rim-shine`,
      catchlights,
      -4.1,
      7.9,
      2.4,
      1.5,

      solid(C.eyeReflect),

      {
        rotation: 31,
        opacity: 0.58
      }
    );

    // --------------------------------------------------------
    // CLOSED EYE
    // --------------------------------------------------------

    const closed = group(
      `eye-closed-${suffix}`,
      socket,
      0,
      2.1,

      {
        opacity: 0
      }
    );

    const lid: Point[] = [
      smooth(
        -9,
        2.5,
        -54,
        2.55
      ),

      smooth(
        -5.1,
        -2.05,
        -29,
        2.0
      ),

      smooth(
        0,
        -3.5,
        0,
        2.3
      ),

      smooth(
        5.1,
        -2.05,
        29,
        2.0
      ),

      smooth(
        9,
        2.5,
        54,
        2.55
      )
    ];

    line(
      `eye-${suffix}-closed-shadow`,
      closed,

      lid.map((p) => ({
        ...p,
        y: p.y + 0.9,

        cubic: {
          ...p.cubic!
        }
      })),

      C.plum,
      W.eyelid + 0.75,
      0.22
    );

    line(
      `eye-${suffix}-closed-lid`,
      closed,
      lid,
      C.ink,
      W.eyelid
    );

    const lashX =
      side * 8.5;

    line(
      `eye-${suffix}-closed-corner`,
      closed,

      [
        smooth(
          lashX,
          1.7,

          side < 0
            ? 158
            : 22,

          0.85
        ),

        smooth(
          lashX + side * 2.4,
          2.7,

          side < 0
            ? 158
            : 22,

          0.85
        )
      ],

      C.ink,
      1.55
    );

    // --------------------------------------------------------
    // EYE ANIMATION
    // --------------------------------------------------------

    sampledTrack(
      open,
      "scaleY",
      denseFrames,

      (f) =>
        blinkAperture(f)
    );

    sampledTrack(
      open,
      "scaleX",
      denseFrames,

      (f) =>
        1 +
        0.025 *
          (
            1 -
            blinkAperture(f)
          )
    );

    sampledTrack(
      open,
      "y",
      denseFrames,

      (f) =>
        2.1 *
          (
            1 -
            blinkAperture(f)
          )
    );

    sampledTrack(
      open,
      "opacity",
      denseFrames,

      (f) =>
        openEyeOpacity(
          blinkAperture(f)
        )
    );

    sampledTrack(
      closed,
      "opacity",
      denseFrames,

      (f) =>
        closedEyeOpacity(
          blinkAperture(f)
        )
    );

    sampledTrack(
      catchlights,
      "opacity",
      denseFrames,

      (f) =>
        highlightOpacity(
          blinkAperture(f)
        )
    );

    sampledTrack(
      brow,
      "y",
      denseFrames,

      (f) =>
        -22 +
        1.5 *
          (
            1 -
            blinkAperture(f)
          ) -
        1.8 *
          inkPreparationAt(f) +
        0.6 *
          inkRecoilAt(f)
    );

    sampledTrack(
      brow,
      "rotation",
      geometryFrames,

      (f) =>
        side *
        (
          -4.2 *
            inkPreparationAt(f) +
          1.3 *
            inkRecoilAt(f)
        )
    );

    sampledTrack(
      gaze,
      "x",
      denseFrames,

      (f) =>
        1.15 *
          envelope(
            f,
            105,
            127,
            158,
            189
          )
    );

    sampledTrack(
      gaze,
      "y",
      denseFrames,

      (f) =>
        0.7 *
          envelope(
            f,
            108,
            130,
            160,
            192
          )
    );
  }

  // ==========================================================
  // MOUTH — UNCHANGED
  // ==========================================================

  const MOUTH_X = 0;
  const MOUTH_Y = 31.8;

  const mouth = group(
    "mouth",
    head,
    MOUTH_X,
    MOUTH_Y
  );

  const smile = group(
    "smile",
    mouth
  );

  const smileContour =
    periodicContour(
      (theta) => {
        const c =
          Math.cos(theta);

        const s =
          Math.sin(theta);

        const x =
          10.4 * c;

        const upperBend =
          2.5 *
          c * c *
          Math.max(0, -s);

        const y =
          2.4 +
          5.7 * s -
          upperBend;

        return v(x, y);
      },

      16
    );

  path(
    "smile-body",
    smile,
    smileContour,

    gradient(
      0, -4,
      0, 9,
      [
        [0, C.mouthDeep],
        [1, C.mouth]
      ]
    )
  );

  oval(
    "smile-tongue",
    smile,
    0,
    5.3,
    9.5,
    3.8,

    gradient(
      0, -2,
      0, 2,
      [
        [0, C.tongueLight],
        [1, C.tongue]
      ]
    )
  );

  const nozzle = group(
    "ink-mouth",
    mouth,
    0,
    1.8,

    {
      scaleX: 0.76,
      scaleY: 0.76,
      opacity: 0
    }
  );

  oval(
    "ink-mouth-rim",
    nozzle,
    0,
    0,
    15.6,
    15.1,

    gradient(
      -5, -7,
      5, 7,
      [
        [0, C.undersideLight],
        [0.42, C.coralLight],
        [1, C.coralDeep]
      ]
    ),

    {
      stroke: stroke(
        C.ink,
        1.45
      )
    }
  );

  oval(
    "ink-mouth-opening",
    nozzle,
    0,
    0,
    10.1,
    9.4,

    gradient(
      0, -4.7,
      0, 4.7,
      [
        [0, C.mouthDeep],
        [1, C.mouth]
      ]
    )
  );

  oval(
    "ink-mouth-rim-light",
    nozzle,
    -1.6,
    5.3,
    5.2,
    1.45,

    solid(C.crownLight),

    {
      rotation: -8,
      opacity: 0.68
    }
  );

  function mouthExpression(
    f: number
  ): number {
    return envelope(
      f,
      119,
      135,
      155,
      179
    );
  }

  sampledTrack(
    smile,
    "opacity",
    denseFrames,

    (f) =>
      1 -
      mouthExpression(f)
  );

  sampledTrack(
    smile,
    "scaleX",
    denseFrames,

    (f) =>
      1 -
      0.58 *
        mouthExpression(f) +
      0.055 *
        pulse(
          f,
          172,
          184,
          197
        )
  );

  sampledTrack(
    smile,
    "scaleY",
    denseFrames,

    (f) =>
      1 -
      0.08 *
        mouthExpression(f)
  );

  sampledTrack(
    nozzle,
    "opacity",
    denseFrames,

    (f) =>
      mouthExpression(f)
  );

  sampledTrack(
    nozzle,
    "scaleX",
    denseFrames,

    (f) =>
      0.76 +
      0.25 *
        mouthExpression(f) -
      0.17 *
        inkPreparationAt(f) +
      0.22 *
        pulse(
          f,
          139,
          143,
          153
        )
  );

  sampledTrack(
    nozzle,
    "scaleY",
    denseFrames,

    (f) =>
      0.76 +
      0.24 *
        mouthExpression(f) +
      0.10 *
        inkPreparationAt(f) -
      0.12 *
        pulse(
          f,
          139,
          143,
          153
        )
  );

  // ==========================================================
  // INK EFFECT — UNCHANGED
  // ==========================================================

  const RELEASE = 142;
  const CLOUD_END = 186;

  const DIRECTION = unit(
    v(0.57, 0.82)
  );

  const DIRECTION_ANGLE =
    angle(DIRECTION);

  function mouthWorld(
    f: number
  ): Vec {
    const state =
      motionState(f);

    const p = v(
      MOUTH_X,

      MANTLE_PIVOT_Y +
        MANTLE_CY +
        MOUTH_Y +
        1.8
    );

    return carrierPoint(
      mantlePoint(
        p,
        state
      ),

      state
    );
  }

  const releaseOrigin =
    mouthWorld(RELEASE);

  // ----------------------------------------------------------
  // CONNECTED JET
  // ----------------------------------------------------------

  const jet = group(
    "ink-jet",
    inkFx,
    releaseOrigin.x,
    releaseOrigin.y,

    {
      rotation: DIRECTION_ANGLE,
      scaleX: 0.05,
      scaleY: 0.05,
      opacity: 0
    }
  );

  const jetContour =
    periodicContour(
      (theta) => {
        const c =
          Math.cos(theta);

        const s =
          Math.sin(theta);

        return v(
          7.0 + 7.0 * c,

          2.7 *
            s *
            (
              0.72 +
              0.28 * c
            )
        );
      },

      12
    );

  path(
    "ink-jet-body",
    jet,
    jetContour,

    gradient(
      0, 0,
      14, 0,
      [
        [0, alpha(C.cloudDeep, 0.88)],
        [0.47, C.cloud],
        [1, C.cloudLight]
      ]
    )
  );

  sampledTrack(
    jet,
    "x",
    denseFrames,

    (f) =>
      mouthWorld(f).x
  );

  sampledTrack(
    jet,
    "y",
    denseFrames,

    (f) =>
      mouthWorld(f).y
  );

  sampledTrack(
    jet,
    "rotation",
    denseFrames,

    (f) =>
      DIRECTION_ANGLE +
      motionState(f).rotation
  );

  sampledTrack(
    jet,
    "opacity",
    denseFrames,

    (f) =>
      envelope(
        f,
        139,
        143,
        147,
        153
      ) * 0.91
  );

  sampledTrack(
    jet,
    "scaleX",
    denseFrames,

    (f) =>
      0.05 +
      1.30 *
        pulse(
          f,
          139,
          146,
          154
        )
  );

  sampledTrack(
    jet,
    "scaleY",
    denseFrames,

    (f) =>
      0.05 +
      0.95 *
        pulse(
          f,
          139,
          144,
          153
        )
  );

  // ----------------------------------------------------------
  // DETACHED INK PLUME
  // ----------------------------------------------------------

  function cloudProgress(
    f: number
  ): number {
    return clamp(
      (f - RELEASE) /
      (CLOUD_END - RELEASE),

      0,
      1
    );
  }

  function cloudCenter(
    f: number
  ): Vec {
    if (
      f < RELEASE ||
      f > CLOUD_END
    ) {
      return releaseOrigin;
    }

    const t =
      cloudProgress(f);

    const travel =
      4 +
      42 *
        (
          1 -
          Math.pow(
            1 - t,
            1.85
          )
        );

    const curl =
      3.8 *
      Math.sin(t * Math.PI) *
      t;

    return add(
      add(
        releaseOrigin,

        mul(
          DIRECTION,
          travel
        )
      ),

      mul(
        normal(DIRECTION),
        curl
      )
    );
  }

  const cloud = group(
    "ink-cloud",
    inkFx,
    releaseOrigin.x,
    releaseOrigin.y,

    {
      rotation: -12,
      scaleX: 0.08,
      scaleY: 0.08,
      opacity: 0
    }
  );

  const cloudContour =
    periodicContour(
      (theta) => {
        const radius =
          1 +
          0.085 *
            Math.cos(
              theta * 3 + 0.4
            ) +
          0.043 *
            Math.sin(
              theta * 5 - 0.6
            );

        return v(
          14.2 *
            radius *
            Math.cos(theta),

          10.8 *
            radius *
            Math.sin(theta)
        );
      },

      24
    );

  path(
    "ink-cloud-shell",
    cloud,
    cloudContour,

    gradient(
      -10, -10,
      11, 10,
      [
        [0, C.cloudLight],
        [0.42, C.cloud],
        [1, C.cloudDeep]
      ]
    ),

    {
      stroke: stroke(
        C.cloudDeep,
        1.05
      )
    }
  );

  oval(
    "ink-cloud-inner-light",
    cloud,
    -3,
    -3.0,
    15,
    9,

    gradient(
      0, -4.5,
      0, 4.5,
      [
        [0, alpha(C.cloudLight, 0.58)],
        [1, alpha(C.cloudLight, 0)]
      ]
    ),

    {
      rotation: -16
    }
  );

  line(
    "ink-cloud-glint",
    cloud,

    [
      smooth(
        -8,
        -4.5,
        -36,
        1.7
      ),

      smooth(
        -4.2,
        -6.1,
        -8,
        1.6
      ),

      smooth(
        0.1,
        -5.8,
        17,
        1.7
      )
    ],

    C.cloudLight,
    1.6,
    0.48
  );

  sampledTrack(
    cloud,
    "x",
    denseFrames,

    (f) =>
      cloudCenter(f).x
  );

  sampledTrack(
    cloud,
    "y",
    denseFrames,

    (f) =>
      cloudCenter(f).y
  );

  sampledTrack(
    cloud,
    "opacity",
    denseFrames,

    (f) =>
      0.87 *
        envelope(
          f,
          RELEASE,
          150,
          157,
          CLOUD_END
        )
  );

  sampledTrack(
    cloud,
    "scaleX",
    denseFrames,

    (f) => {
      if (
        f < RELEASE ||
        f > CLOUD_END
      ) {
        return 0.08;
      }

      const t =
        cloudProgress(f);

      return lerp(
        0.08,
        1.10,
        easeOut(t)
      );
    }
  );

  sampledTrack(
    cloud,
    "scaleY",
    denseFrames,

    (f) => {
      if (
        f < RELEASE ||
        f > CLOUD_END
      ) {
        return 0.08;
      }

      const t =
        cloudProgress(f);

      return lerp(
        0.08,
        0.96,
        easeOut(t)
      );
    }
  );

  sampledTrack(
    cloud,
    "rotation",
    denseFrames,

    (f) => {
      if (
        f < RELEASE ||
        f > CLOUD_END
      ) {
        return -12;
      }

      return (
        -12 +
        27 *
          cloudProgress(f)
      );
    }
  );

  // ----------------------------------------------------------
  // SATELLITE DROPLETS
  // ----------------------------------------------------------

  const droplets = [
    {
      delay: 3,
      life: 27,
      size: 5.1,
      forward: 37,
      lateral: -12
    },

    {
      delay: 6,
      life: 30,
      size: 4.0,
      forward: 47,
      lateral: 10
    },

    {
      delay: 9,
      life: 31,
      size: 3.0,
      forward: 53,
      lateral: -6
    },

    {
      delay: 12,
      life: 25,
      size: 2.7,
      forward: 34,
      lateral: 18
    }
  ];

  droplets.forEach((d, i) => {
    const start =
      RELEASE + d.delay;

    const end =
      start + d.life;

    const origin =
      cloudCenter(start);

    const drop = group(
      `ink-drop-${i}`,
      inkFx,
      origin.x,
      origin.y,

      {
        scaleX: 0.08,
        scaleY: 0.08,
        opacity: 0
      }
    );

    oval(
      `ink-drop-${i}-body`,
      drop,
      0,
      0,
      d.size,
      d.size * 0.86,

      gradient(
        -d.size * 0.4,
        -d.size * 0.4,
        d.size * 0.4,
        d.size * 0.4,
        [
          [0, C.cloudLight],
          [1, C.cloud]
        ]
      )
    );

    oval(
      `ink-drop-${i}-shine`,
      drop,
      -d.size * 0.15,
      -d.size * 0.18,
      d.size * 0.28,
      d.size * 0.19,

      solid(C.cloudLight),

      {
        opacity: 0.63
      }
    );

    function progress(
      f: number
    ): number {
      return clamp(
        (f - start) / d.life,
        0,
        1
      );
    }

    function position(
      f: number
    ): Vec {
      if (
        f < start ||
        f > end
      ) {
        return origin;
      }

      const t =
        progress(f);

      return add(
        add(
          origin,

          mul(
            DIRECTION,

            d.forward *
              easeOut(t) *
              0.67
          )
        ),

        mul(
          normal(DIRECTION),

          d.lateral *
            smoothstep(t)
        )
      );
    }

    sampledTrack(
      drop,
      "x",
      denseFrames,

      (f) =>
        position(f).x
    );

    sampledTrack(
      drop,
      "y",
      denseFrames,

      (f) =>
        position(f).y
    );

    sampledTrack(
      drop,
      "opacity",
      denseFrames,

      (f) =>
        0.76 *
          envelope(
            f,
            start,
            start + 4,
            start + 9,
            end
          )
    );

    for (
      const property of
      [
        "scaleX",
        "scaleY"
      ] as const
    ) {
      sampledTrack(
        drop,
        property,
        denseFrames,

        (f) => {
          if (
            f < start ||
            f > end
          ) {
            return 0.08;
          }

          return lerp(
            0.08,
            1.04,

            easeOut(
              progress(f)
            )
          );
        }
      );
    }
  });

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================

  if (
    ARMS.length !== 8 ||

    ARMS.filter(
      (a) => a.rear
    ).length !== 4
  ) {
    throw new Error(
      "Octopus: invalid arm count"
    );
  }

  const allowedVertexProperties =
    new Set<string>(
      VERTEX_PROPERTIES
    );

  const trackMap = new Map<
    string,
    TrackSpec
  >();

  for (const t of tracks) {
    const label =
      `${t.target}.${t.property}`;

    if (trackMap.has(label)) {
      throw new Error(
        `Octopus: duplicate track ${label}`
      );
    }

    trackMap.set(label, t);

    if (t.target.includes("#p")) {
      const match =
        t.target.match(
          /^(.*)#p0_(\d+)$/
        );

      if (!match) {
        throw new Error(
          `Octopus: invalid vertex target ${label}`
        );
      }

      const point =
        shapeMap
          .get(match[1])
          ?.points?.[
            Number(match[2])
          ];

      if (!point?.cubic) {
        throw new Error(
          `Octopus: missing cubic vertex ${label}`
        );
      }

      if (
        !allowedVertexProperties.has(
          t.property
        )
      ) {
        throw new Error(
          `Octopus: unsupported mirrored property ${label}`
        );
      }

      if (
        point.cubic.inRotation !==
          undefined ||

        point.cubic.inDistance !==
          undefined ||

        point.cubic.outDistance !==
          undefined ||

        point.cubic.distance ===
          undefined
      ) {
        throw new Error(
          `Octopus: unexpected vertex representation ${label}`
        );
      }
    } else if (
      !nodes.has(t.target)
    ) {
      throw new Error(
        `Octopus: missing target ${label}`
      );
    }

    const keys =
      t.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `Octopus: insufficient keys ${label}`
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
        `Octopus: incomplete loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||

      Math.abs(
        first.value -
        last.value
      ) > 1e-5
    ) {
      throw new Error(
        `Octopus: loop seam mismatch ${label}`
      );
    }

    let previous = -1;

    for (const key of keys) {
      if (
        !Number.isInteger(
          key.frame
        ) ||

        key.frame <= previous ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Octopus: invalid frame order ${label}`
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
          `Octopus: invalid key value ${label}`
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
          `Octopus: non-positive scale ${label}`
        );
      }

      if (
        t.property === "opacity" &&

        (
          value < 0 ||
          value > 1
        )
      ) {
        throw new Error(
          `Octopus: invalid opacity ${label}`
        );
      }

      if (
        key.easing !== "linear"
      ) {
        throw new Error(
          `Octopus: unexpected sampled easing ${label}`
        );
      }
    }
  }

  // ==========================================================
  // MIRRORED HANDLE VALIDATION
  // ==========================================================

  for (
    const shape of
    shapeMap.values()
  ) {
    if (
      shape.type !== "polygon"
    ) {
      throw new Error(
        `Octopus: non-cubic shape ${shape.id}`
      );
    }

    for (
      const point of
      shape.points ?? []
    ) {
      const cubic =
        point.cubic;

      if (!cubic) {
        throw new Error(
          `Octopus: straight vertex ${shape.id}`
        );
      }

      if (
        cubic.distance ===
          undefined ||

        cubic.distance <= 0 ||

        !Number.isFinite(
          cubic.distance
        ) ||

        !Number.isFinite(
          cubic.rotation
        )
      ) {
        throw new Error(
          `Octopus: invalid handle ${shape.id}`
        );
      }

      if (
        cubic.inRotation !==
          undefined ||

        cubic.inDistance !==
          undefined ||

        cubic.outDistance !==
          undefined
      ) {
        throw new Error(
          `Octopus: non-mirrored handle ${shape.id}`
        );
      }
    }
  }

  // ==========================================================
  // SHELL / OUTLINE SYNCHRONIZATION
  // ==========================================================

  function compareTracks(
    a: TrackSpec | undefined,
    b: TrackSpec | undefined,
    label: string
  ): void {
    if (!a && !b) {
      return;
    }

    if (
      !a ||
      !b ||

      a.keyframes.length !==
        b.keyframes.length
    ) {
      throw new Error(
        `Octopus: track topology mismatch ${label}`
      );
    }

    for (
      let i = 0;
      i < a.keyframes.length;
      i++
    ) {
      const ak =
        a.keyframes[i];

      const bk =
        b.keyframes[i];

      if (
        ak.frame !== bk.frame ||
        ak.value !== bk.value ||
        ak.easing !== bk.easing
      ) {
        throw new Error(
          `Octopus: synchronized track divergence ${label}`
        );
      }
    }
  }

  for (const arm of ARMS) {
    const shellId = id(
      `arm-${arm.name}-shell`
    );

    const outlineId = id(
      `arm-${arm.name}-outline`
    );

    const shell =
      shapeMap.get(shellId);

    const outline =
      shapeMap.get(outlineId);

    if (
      !shell?.points ||
      !outline?.points ||

      shell.points.length !==
        outline.points.length
    ) {
      throw new Error(
        `Octopus: outline mismatch ${arm.name}`
      );
    }

    for (
      let i = 0;
      i < shell.points.length;
      i++
    ) {
      const a =
        shell.points[i];

      const b =
        outline.points[i];

      if (
        a.x !== b.x ||
        a.y !== b.y ||

        a.cubic?.rotation !==
          b.cubic?.rotation ||

        a.cubic?.distance !==
          b.cubic?.distance
      ) {
        throw new Error(
          `Octopus: initial contour divergence ${arm.name}`
        );
      }

      for (
        const property of
        VERTEX_PROPERTIES
      ) {
        compareTracks(
          trackMap.get(
            `${vertexTarget(shellId, i)}.${property}`
          ),

          trackMap.get(
            `${vertexTarget(outlineId, i)}.${property}`
          ),

          `${arm.name}.${i}.${property}`
        );
      }
    }
  }

  // ==========================================================
  // MANTLE ELLIPSE REGRESSION
  // ==========================================================

  if (
    mantleContour.length !== 4
  ) {
    throw new Error(
      "Octopus: invalid mantle topology"
    );
  }

  for (
    let i = 0;
    i < 4;
    i++
  ) {
    const p =
      mantleContour[i];

    const expectedRotation =
      i * 90;

    const expectedDistance =
      i % 2 === 0
        ? MANTLE_RX * KAPPA
        : MANTLE_RY * KAPPA;

    if (
      !p.cubic ||

      Math.abs(
        p.cubic.rotation -
        expectedRotation
      ) > 1e-5 ||

      Math.abs(
        p.cubic.distance! -
        expectedDistance
      ) > 1e-5
    ) {
      throw new Error(
        "Octopus: invalid mantle tangent geometry"
      );
    }
  }

  // ==========================================================
  // ARM ROOT ATTACHMENT
  // ==========================================================

  for (const arm of ARMS) {
    const restRoot =
      arm.root;

    const restNormalized =
      Math.pow(
        restRoot.x /
          MANTLE_RX,

        2
      ) +

      Math.pow(
        (
          restRoot.y -
          MANTLE_PIVOT_Y -
          MANTLE_CY
        ) /
        MANTLE_RY,

        2
      );

    if (
      restNormalized >= 0.90
    ) {
      throw new Error(
        `Octopus: shallow root attachment ${arm.name}`
      );
    }

    let tipMovement = 0;

    const initialTip =
      armSample(
        arm,
        1,
        0
      ).center;

    for (
      let f = 0;
      f <= BASE;
      f += 4
    ) {
      const state =
        motionState(f);

      const actual =
        armSample(
          arm,
          0,
          f
        ).center;

      const expected =
        mantlePoint(
          restRoot,
          state
        );

      if (
        length(
          sub(
            actual,
            expected
          )
        ) > 1e-5
      ) {
        throw new Error(
          `Octopus: detached root ${arm.name}`
        );
      }

      const normalized =
        Math.pow(
          actual.x /
          (
            MANTLE_RX *
            state.sx
          ),

          2
        ) +

        Math.pow(
          (
            (
              actual.y -
              MANTLE_PIVOT_Y
            ) /
            state.sy -
            MANTLE_CY
          ) /
          MANTLE_RY,

          2
        );

      if (
        Math.abs(
          normalized -
          restNormalized
        ) > 1e-5
      ) {
        throw new Error(
          `Octopus: drifting root ${arm.name}`
        );
      }

      tipMovement = Math.max(
        tipMovement,

        length(
          sub(
            armSample(
              arm,
              1,
              f
            ).center,

            initialTip
          )
        )
      );
    }

    if (tipMovement < 3.5) {
      throw new Error(
        `Octopus: insufficient distal motion ${arm.name}`
      );
    }
  }

  // ==========================================================
  // ROUND TIP REGRESSION
  // ==========================================================
  //
  // All five distal cap anchors must lie on
  // the same circle.
  //
  // The original radius and diameter tolerances
  // are preserved.
  //
  // Consecutive cap tangent changes must equal
  // 45 degrees, and all handles must have the
  // exact mirrored circular length.

  for (const arm of ARMS) {
    const poses =
      emittedArmPoses.get(
        arm.name
      );

    if (!poses) {
      throw new Error(
        `Octopus: missing emitted arm ${arm.name}`
      );
    }

    const capStart =
      SHELL_RIBBON.segments;

    const capMiddle =
      capStart +
      CAP_SEGMENTS / 2;

    const capEnd =
      capStart +
      CAP_SEGMENTS;

    const expectedDistance =
      capHandle(
        arm.tipRadius
      );

    for (
      let i = 0;
      i < poses.length;
      i++
    ) {
      const frame =
        poses[i];

      const a =
        frame[capStart];

      const b =
        frame[capMiddle];

      const c =
        frame[capEnd];

      const center = mul(
        add(a, c),
        0.5
      );

      const diameter =
        length(sub(a, c));

      const radius =
        length(
          sub(b, center)
        );

      if (
        Math.abs(
          diameter -
          arm.tipRadius * 2
        ) > 0.001 ||

        Math.abs(
          radius -
          arm.tipRadius
        ) > 0.001
      ) {
        throw new Error(
          `Octopus: distorted round cap ${arm.name}`
        );
      }

      for (
        let j = capStart;
        j <= capEnd;
        j++
      ) {
        const p =
          frame[j];

        if (
          Math.abs(
            length(
              sub(
                p,
                center
              )
            ) -
            arm.tipRadius
          ) > 0.001
        ) {
          throw new Error(
            `Octopus: noncircular cap anchor ${arm.name}`
          );
        }

        if (
          Math.abs(
            p.distance -
            expectedDistance
          ) > 1e-5
        ) {
          throw new Error(
            `Octopus: invalid cap handle ${arm.name}`
          );
        }

        const tangent = polar(
          p.rotation,
          1
        );

        const radial = unit(
          sub(
            p,
            center
          )
        );

        if (
          Math.abs(
            dot(
              tangent,
              radial
            )
          ) > 0.001
        ) {
          throw new Error(
            `Octopus: non-tangent circular handle ${arm.name}`
          );
        }

        if (j > capStart) {
          const previous =
            frame[j - 1];

          const delta =
            Math.abs(
              unwrap(
                p.rotation,
                previous.rotation
              ) -
              previous.rotation
            );

          if (
            Math.abs(
              delta - 45
            ) > 0.001
          ) {
            throw new Error(
              `Octopus: invalid cap tangent interval ${arm.name}`
            );
          }
        }
      }
    }
  }

  // ==========================================================
  // ACTUAL EMITTED GEOMETRY
  // ==========================================================

  function emptyBounds(): Bounds {
    return {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity
    };
  }

  function include(
    bounds: Bounds,
    p: Vec
  ): void {
    bounds.minX = Math.min(
      bounds.minX,
      p.x
    );

    bounds.minY = Math.min(
      bounds.minY,
      p.y
    );

    bounds.maxX = Math.max(
      bounds.maxX,
      p.x
    );

    bounds.maxY = Math.max(
      bounds.maxY,
      p.y
    );
  }

  function sampleContour(
    points: Point[],
    bounds: Bounds,

    transform: (p: Vec) => Vec
  ): void {
    for (
      let i = 0;
      i < points.length;
      i++
    ) {
      const a =
        points[i];

      const d =
        points[
          (i + 1) %
          points.length
        ];

      if (!a.cubic || !d.cubic) {
        throw new Error(
          "Octopus: invalid contour sample"
        );
      }

      const b = add(
        a,

        polar(
          a.cubic.rotation,
          a.cubic.distance!
        )
      );

      const c = add(
        d,

        polar(
          d.cubic.rotation + 180,
          d.cubic.distance!
        )
      );

      for (
        let j = 0;
        j <= 16;
        j++
      ) {
        include(
          bounds,

          transform(
            cubicAt(
              a,
              b,
              c,
              d,
              j / 16
            )
          )
        );
      }
    }
  }

  function emittedPoseAt(
    poses: Pose[][],
    outputFrame: number
  ): Pose[] {
    if (outputFrame <= 0) {
      return poses[0];
    }

    if (outputFrame >= duration) {
      return poses[
        poses.length - 1
      ];
    }

    let index = 0;

    while (
      index + 1 <
        geometryFrames.length &&

      geometryFrames[index + 1] <
        outputFrame
    ) {
      index++;
    }

    const a =
      poses[index];

    const b =
      poses[index + 1];

    const t = clamp(
      (
        outputFrame -
        geometryFrames[index]
      ) /

      (
        geometryFrames[index + 1] -
        geometryFrames[index]
      ),

      0,
      1
    );

    return a.map(
      (p, i) => ({
        x: lerp(
          p.x,
          b[i].x,
          t
        ),

        y: lerp(
          p.y,
          b[i].y,
          t
        ),

        rotation: lerp(
          p.rotation,

          unwrap(
            b[i].rotation,
            p.rotation
          ),

          t
        ),

        distance:
          p.distance
      })
    );
  }

  function emittedTransform(
    target: string,
    property: TransformProperty,
    outputFrame: number
  ): number {
    const track =
      trackMap.get(
        `${target}.${property}`
      );

    if (!track) {
      const node =
        nodes.get(target);

      if (!node) {
        throw new Error(
          `Octopus: missing transform ${target}`
        );
      }

      return (
        node[property] ??

        (
          property === "scaleX" ||
          property === "scaleY" ||
          property === "opacity"
            ? 1
            : 0
        )
      );
    }

    const keys =
      track.keyframes;

    if (outputFrame <= 0) {
      return keys[0].value!;
    }

    if (outputFrame >= duration) {
      return keys[
        keys.length - 1
      ].value!;
    }

    let lo = 0;

    let hi =
      keys.length - 1;

    while (hi - lo > 1) {
      const middle =
        (lo + hi) >> 1;

      if (
        keys[middle].frame <=
          outputFrame
      ) {
        lo = middle;
      } else {
        hi = middle;
      }
    }

    const a =
      keys[lo];

    const b =
      keys[hi];

    const t =
      (outputFrame - a.frame) /
      (b.frame - a.frame);

    return lerp(
      a.value!,
      b.value!,
      t
    );
  }

  function emittedState(
    outputFrame: number
  ): MotionState {
    return {
      x: emittedTransform(
        carrier,
        "x",
        outputFrame
      ),

      y: emittedTransform(
        carrier,
        "y",
        outputFrame
      ),

      rotation: emittedTransform(
        carrier,
        "rotation",
        outputFrame
      ),

      sx: emittedTransform(
        mantle,
        "scaleX",
        outputFrame
      ),

      sy: emittedTransform(
        mantle,
        "scaleY",
        outputFrame
      )
    };
  }

  function silhouetteBounds(
    outputFrame: number
  ): Bounds {
    const bounds =
      emptyBounds();

    const state =
      emittedState(
        outputFrame
      );

    sampleContour(
      mantleContour,
      bounds,

      (p) =>
        carrierPoint(
          mantlePoint(
            v(
              p.x,

              p.y +
                MANTLE_PIVOT_Y +
                MANTLE_CY
            ),

            state
          ),

          state
        )
    );

    for (const arm of ARMS) {
      const poses =
        emittedArmPoses.get(
          arm.name
        )!;

      const current =
        emittedPoseAt(
          poses,
          outputFrame
        );

      sampleContour(
        current.map(
          pointFromPose
        ),

        bounds,

        (p) =>
          carrierPoint(
            p,
            state
          )
      );
    }

    return bounds;
  }

  // ==========================================================
  // EMITTED ARM TANGENT REGRESSION
  // ==========================================================
  //
  // Verify the actual interpolated tangent field,
  // including frames between geometry keys.
  //
  // No tangent winding is removed or normalized
  // to conceal a geometric reversal.

  for (const arm of ARMS) {
    const poses =
      emittedArmPoses.get(
        arm.name
      )!;

    for (
      let f = 0;
      f <= duration;
      f++
    ) {
      const current =
        emittedPoseAt(
          poses,
          f
        );

      for (
        let i = 0;
        i < current.length;
        i++
      ) {
        const a =
          current[i];

        const b =
          current[
            (i + 1) %
            current.length
          ];

        const delta =
          Math.abs(
            unwrap(
              b.rotation,
              a.rotation
            ) -
            a.rotation
          );

        if (
          delta >
            MAX_NEIGHBOR_TANGENT_CHANGE
        ) {
          throw new Error(
            "Octopus: abrupt emitted tangent " +
            `${arm.name}; ` +
            `frame=${f}; ` +
            `vertex=${i}`
          );
        }

        if (
          a.distance <= 0 ||

          !Number.isFinite(
            a.rotation
          )
        ) {
          throw new Error(
            `Octopus: invalid emitted tangent ${arm.name}`
          );
        }
      }
    }
  }

  // ==========================================================
  // SILHOUETTE ENVELOPE REGRESSION
  // ==========================================================
  //
  // All r2 silhouette limits remain unchanged.

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const b =
      silhouetteBounds(f);

    const width =
      b.maxX - b.minX;

    const height =
      b.maxY - b.minY;

    const margin =
      W.outline * 0.60;

    if (
      height < 256 * 0.55
    ) {
      throw new Error(
        "Octopus: silhouette below 55 percent " +
        `at frame ${f}; ` +
        `height=${height.toFixed(3)}`
      );
    }

    if (width < 160) {
      throw new Error(
        "Octopus: arm fan collapsed " +
        `at frame ${f}`
      );
    }

    if (
      b.minX - margin < -128 ||
      b.maxX + margin > 128 ||
      b.minY - margin < -128 ||
      b.maxY + margin > 128
    ) {
      throw new Error(
        "Octopus: silhouette outside canvas " +
        `at frame ${f}; ` +
        `bounds=${JSON.stringify(b)}`
      );
    }
  }

  // ==========================================================
  // SQUASH / STRETCH REGRESSION — UNCHANGED
  // ==========================================================

  const reviewCompression =
    motionState(18);

  const reviewExtension =
    motionState(72);

  if (
    reviewExtension.sy /
      reviewCompression.sy <
        1.10
  ) {
    throw new Error(
      "Octopus: insufficient review-pose height contrast"
    );
  }

  if (
    reviewCompression.sx <=
      reviewExtension.sx
  ) {
    throw new Error(
      "Octopus: missing reciprocal horizontal deformation"
    );
  }

  if (
    reviewExtension.sy >
      1.075
  ) {
    throw new Error(
      "Octopus: excessive mantle elongation"
    );
  }

  if (
    reviewCompression.y -
      reviewExtension.y <
        6
  ) {
    throw new Error(
      "Octopus: insufficient propulsion displacement"
    );
  }

  if (
    anticipationAt(27) < 0.95 ||
    thrustAt(67) < 0.95 ||
    recoveryAt(105) < 0.85
  ) {
    throw new Error(
      "Octopus: invalid swimming phase separation"
    );
  }

  // ==========================================================
  // BLINK REGRESSION — UNCHANGED
  // ==========================================================

  for (const blink of BLINKS) {
    if (
      !(
        blink.start <
          blink.narrow &&

        blink.narrow <
          blink.closed &&

        blink.closed <
          blink.release &&

        blink.release <
          blink.halfOpen &&

        blink.halfOpen <
          blink.end
      )
    ) {
      throw new Error(
        "Octopus: invalid blink timing"
      );
    }

    if (
      blinkAperture(
        blink.closed
      ) > 0.05
    ) {
      throw new Error(
        "Octopus: incomplete blink closure"
      );
    }

    if (
      blinkAperture(
        blink.end
      ) < 0.99
    ) {
      throw new Error(
        "Octopus: incomplete blink reopening"
      );
    }

    const closingDuration =
      blink.closed -
      blink.narrow;

    const reopeningDuration =
      blink.end -
      blink.release;

    if (
      reopeningDuration <=
        closingDuration * 2
    ) {
      throw new Error(
        "Octopus: insufficient blink timing contrast"
      );
    }
  }

  const inkBlink =
    blinkAperture(144);

  if (
    inkBlink > 0.05 ||

    closedEyeOpacity(
      inkBlink
    ) < 0.99 ||

    highlightOpacity(
      inkBlink
    ) > 0.001
  ) {
    throw new Error(
      "Octopus: ink expression lost closed-eye geometry"
    );
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // The accumulated tangent rotation threshold
  // remains 180 degrees.
  //
  // No exceptions are caught or suppressed.
  // No bounds thresholds are relaxed.
  // No mirrored handle distances are animated.
  //
  // Mantle, face, blink, mouth, ink effect,
  // shadow, palette and carrier animation
  // retain their r2 definitions.
  //
  // The eight arms use integrated tangent fields,
  // bounded offset curvature, fixed symmetric
  // handles and subdivided circular caps.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
