// rive-mcp by ODU33104. Original vector ghost.
// See LICENSE and AGENTS.md.
//
// Ghost r7 — Soft Spirit
//
// Based on:
// ODU33104/rive-mcp
// chars-wip/src/chars/ghost.ts
// Commit: abf05eb
// Blob: 4ce6664bc3549749535812338c1f067f2e34a2ec
//
// r7 improvements:
// - Smooth, broad crown with fewer curvature transitions.
// - Rounded, substantial hands rather than pointed wings.
// - Slightly asymmetric raised-arm gesture.
// - Integrated body/arm silhouette without attachment seams.
// - Root-to-tip arm deformation with delayed bending.
// - Traveling hem waves with independent phase offsets.
// - Reciprocal squash/stretch.
// - Damped startled shiver.
// - Stable, layered glossy eyes.
// - Fast blink closure and slower reopening.
// - Continuous smile-to-surprise mouth morph.
// - Soft radial ground shadow.
// - Periodic interpolation with matching endpoint slopes.
// - Frame-zero synchronization.
// - Full-loop nominal geometry diagnostics.
//
// Contract:
// - One self-contained TypeScript file.
// - Type-only import from ../rivWriter.js.
// - Nominal 256 x 256 coordinate space.
// - 240–300 frames at 60 fps.
// - Character-specific palette intentionally overrides pal.
//
// Repository compilation and actual Rive runtime rendering
// of this revision have not been verified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

// ============================================================
// TYPES
// ============================================================

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Gradient = NonNullable<Fill["gradient"]>;

type Keyframe = TrackSpec["keyframes"][number];
type Property = TrackSpec["property"];
type Easing = NonNullable<Keyframe["easing"]>;

type Vec = {
  x: number;
  y: number;
};

type Segment = [
  Vec,
  Vec,
  Vec
];

type MotionKey = [
  number,
  number,
  Easing?
];

type Node = {
  id: string;
  x: number;
  y: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
};

type VertexPose = {
  x: number;
  y: number;
  inRotation: number;
  outRotation: number;
  inDistance: number;
  outDistance: number;
};

type Field = (
  x: number,
  y: number,
  phase: number
) => Vec;

type FlexiblePath = {
  target: string;
  points: Point[];
  field: Field;
};

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type Matrix = {
  xx: number;
  xy: number;
  yx: number;
  yy: number;
  tx: number;
  ty: number;
};

// ============================================================
// CONSTANTS
// ============================================================

const FPS = 60;
const BASE = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const EASE = {
  smooth: [0.42, 0, 0.58, 1],
  close: [0.48, 0.02, 0.82, 0.48],
  open: [0.12, 0.75, 0.30, 1],
  accel: [0.55, 0.02, 0.82, 0.45],
  decel: [0.15, 0.65, 0.32, 1],
  settle: [0.22, 0.74, 0.38, 1],
  linear: "linear",
  hold: "hold"
} satisfies Record<string, Easing>;

const VERTEX_PROPERTIES = [
  "x",
  "y",
  "inRotation",
  "outRotation",
  "inDistance",
  "outDistance"
] as const;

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

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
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

function magnitude(a: Vec): number {
  return Math.hypot(a.x, a.y);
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

function copyPoints(points: Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  }));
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
      inRotation: rotation + 180,
      inDistance,
      outDistance
    }
  };
}

function anchors(data: Anchor[]): Point[] {
  return data.map((a) => tangent(...a));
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

function bezier(
  start: Vec,
  segments: Segment[],
  closed = true
): Point[] {
  if (!segments.length) {
    throw new Error("Ghost: empty cubic path");
  }

  const points = [
    start,
    ...segments.map((s) => s[2])
  ];

  if (closed) {
    const last = points[points.length - 1];

    if (
      Math.abs(last.x - start.x) > 1e-6 ||
      Math.abs(last.y - start.y) > 1e-6
    ) {
      throw new Error(
        "Ghost: unclosed cubic contour"
      );
    }

    points.pop();
  }

  return points.map((p, i): Point => {
    const incoming =
      i > 0
        ? segments[i - 1]
        : closed
          ? segments[segments.length - 1]
          : undefined;

    const outgoing =
      i < segments.length
        ? segments[i]
        : undefined;

    const ih = incoming
      ? sub(incoming[1], p)
      : v(0, 0);

    const oh = outgoing
      ? sub(outgoing[0], p)
      : v(0, 0);

    const inDistance = magnitude(ih);
    const outDistance = magnitude(oh);

    const rotation =
      outDistance > 1e-8
        ? angle(oh)
        : inDistance > 1e-8
          ? angle(ih) + 180
          : 0;

    return {
      x: p.x,
      y: p.y,
      cubic: {
        rotation,
        inRotation:
          inDistance > 1e-8
            ? angle(ih)
            : rotation + 180,
        inDistance,
        outDistance
      }
    };
  });
}

// Compact explicit cubic path constructor.
// Each segment contains:
// c1x, c1y, c2x, c2y, endX, endY.

function curve(
  x: number,
  y: number,
  data: Array<
    [number, number, number, number, number, number]
  >,
  closed = true
): Point[] {
  return bezier(
    v(x, y),
    data.map((s): Segment => [
      v(s[0], s[1]),
      v(s[2], s[3]),
      v(s[4], s[5])
    ]),
    closed
  );
}

function mirror(points: Point[]): Point[] {
  return points.map((p): Point => ({
    ...p,
    x: -p.x,
    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic,
            rotation: 180 - p.cubic.rotation,
            ...(p.cubic.inRotation !== undefined
              ? {
                  inRotation:
                    180 - p.cubic.inRotation
                }
              : {})
          }
        }
      : {})
  }));
}

function translatePoints(
  points: Point[],
  dx: number,
  dy: number
): Point[] {
  return copyPoints(points).map((p) => ({
    ...p,
    x: p.x + dx,
    y: p.y + dy
  }));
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
    u * u * u * a.x
      + 3 * u * u * t * b.x
      + 3 * u * t * t * c.x
      + t * t * t * d.x,

    u * u * u * a.y
      + 3 * u * u * t * b.y
      + 3 * u * t * t * c.y
      + t * t * t * d.y
  );
}

function sampleContour(
  points: Point[],
  resolution = 24
): Vec[] {
  const result: Vec[] = [];

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const d = points[(i + 1) % points.length];

    if (!a.cubic || !d.cubic) {
      throw new Error(
        "Ghost: expected cubic vertices"
      );
    }

    const b = add(
      a,
      polar(
        a.cubic.rotation,
        a.cubic.outDistance ??
          a.cubic.distance ??
          0
      )
    );

    const c = add(
      d,
      polar(
        d.cubic.inRotation ??
          d.cubic.rotation + 180,
        d.cubic.inDistance ??
          d.cubic.distance ??
          0
      )
    );

    for (let j = 0; j < resolution; j++) {
      result.push(
        cubicAt(
          a,
          b,
          c,
          d,
          j / resolution
        )
      );
    }
  }

  return result;
}

// ============================================================
// TRANSFORM UTILITIES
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

function multiply(
  a: Matrix,
  b: Matrix
): Matrix {
  return {
    xx: a.xx * b.xx + a.xy * b.yx,
    xy: a.xx * b.xy + a.xy * b.yy,

    yx: a.yx * b.xx + a.yy * b.yx,
    yy: a.yx * b.xy + a.yy * b.yy,

    tx:
      a.xx * b.tx
      + a.xy * b.ty
      + a.tx,

    ty:
      a.yx * b.tx
      + a.yy * b.ty
      + a.ty
  };
}

function transform(
  m: Matrix,
  p: Vec
): Vec {
  return v(
    m.xx * p.x + m.xy * p.y + m.tx,
    m.yx * p.x + m.yy * p.y + m.ty
  );
}

// ============================================================
// PAINT
// ============================================================

function alpha(
  color: string,
  opacity: number
): string {
  return (
    "#" +
    Math.round(clamp(opacity, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0") +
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
): Gradient {
  return {
    type,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    stops: stops.map(([position, color]) => ({
      position,
      color
    }))
  };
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
    gradient: gradient(
      x1,
      y1,
      x2,
      y2,
      stops,
      type
    )
  };
}

// ============================================================
// VERTEX POSES AND DEFORMATION
// ============================================================

function poseFromPoint(
  point: Point,
  reference = point
): VertexPose {
  const c = point.cubic;
  const r = reference.cubic;

  if (!c || !r) {
    throw new Error(
      "Ghost: cubic vertex required"
    );
  }

  return {
    x: point.x,
    y: point.y,

    inRotation: unwrap(
      c.inRotation ?? c.rotation + 180,
      r.inRotation ?? r.rotation + 180
    ),

    outRotation: unwrap(
      c.rotation,
      r.rotation
    ),

    inDistance:
      c.inDistance ?? c.distance ?? 0,

    outDistance:
      c.outDistance ?? c.distance ?? 0
  };
}

function pointFromPose(
  p: VertexPose
): Point {
  return {
    x: p.x,
    y: p.y,
    cubic: {
      rotation: p.outRotation,
      inRotation: p.inRotation,
      inDistance: p.inDistance,
      outDistance: p.outDistance
    }
  };
}

function applyPose(
  point: Point,
  pose: VertexPose
): void {
  point.x = round(pose.x);
  point.y = round(pose.y);

  point.cubic = {
    rotation: round(pose.outRotation),
    inRotation: round(pose.inRotation),
    inDistance: round(pose.inDistance),
    outDistance: round(pose.outDistance)
  };

  delete point.radius;
}

// The shared deformation field is applied to anchors.
// Control handles use the local Jacobian.
//
// This preserves tangent direction continuity rather than
// independently dragging anchors and control handles.

function deformVertex(
  point: Point,
  phase: number,
  field: Field
): VertexPose {
  const base = poseFromPoint(point);

  const map = (x: number, y: number): Vec =>
    add(v(x, y), field(x, y, phase));

  const e = 0.04;

  const xl = map(point.x - e, point.y);
  const xr = map(point.x + e, point.y);
  const yt = map(point.x, point.y - e);
  const yb = map(point.x, point.y + e);

  const jxx = (xr.x - xl.x) / (2 * e);
  const jyx = (xr.y - xl.y) / (2 * e);
  const jxy = (yb.x - yt.x) / (2 * e);
  const jyy = (yb.y - yt.y) / (2 * e);

  const apply = (h: Vec): Vec => v(
    jxx * h.x + jxy * h.y,
    jyx * h.x + jyy * h.y
  );

  const ih = apply(
    polar(base.inRotation, base.inDistance)
  );

  const oh = apply(
    polar(base.outRotation, base.outDistance)
  );

  const anchor = map(point.x, point.y);

  const inDistance = magnitude(ih);
  const outDistance = magnitude(oh);

  return {
    x: anchor.x,
    y: anchor.y,

    inRotation:
      inDistance > 1e-8
        ? unwrap(angle(ih), base.inRotation)
        : base.inRotation,

    outRotation:
      outDistance > 1e-8
        ? unwrap(angle(oh), base.outRotation)
        : base.outRotation,

    inDistance,
    outDistance
  };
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

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];
  const nodes = new Map<string, Node>();
  const shapeNodes = new Map<string, ShapeSpec>();

  const flexiblePaths: FlexiblePath[] = [];
  const trackIds = new Set<string>();

  const occupiedIds = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id)
  ]);

  const dark = theme === "dark";

  // ==========================================================
  // CHARACTER PALETTE
  // ==========================================================

  const C = {
    ink: dark ? "#363D59" : "#404A63",
    inkSoft: "#76839E",

    white: "#FFFFFF",
    porcelain: "#FFFDF6",
    ivory: "#FAFCF7",

    mintLight: "#EAF8F2",
    mint: "#D5EFE8",
    mintDeep: "#B9DFDA",

    aqua: "#9CCACE",
    aquaDeep: "#7FB5C3",

    lavenderLight: "#E4E8F5",
    lavender: "#C6D0EC",
    lavenderDeep: "#A4B1D1",

    fold: "#91ACBE",
    reflected: "#D8FFF2",

    eyeDark: "#30364F",
    eyeMid: "#414E68",
    eyeLight: "#60778D",
    eyeReflection: "#B3DEE0",

    blush: "#F1A7B8",
    blushLight: "#FFDEDB",
    blushDeep: "#DB91A9",

    mouth: "#373F59",
    tongue: "#ECA7BB",
    tongueLight: "#FFD1D8",

    shadow: dark ? "#080D22" : "#596B83",

    sparkle: dark ? "#D0FFF4" : "#91C9C8",
    sparkleWarm: dark ? "#FFF0CD" : "#D9B788"
  };

  const W = {
    outline: 2.85,
    face: 2.05,
    eyelid: 2.55,
    fold: 1.55,
    fine: 1.10,
    highlight: 2.60
  };

  const stroke = (
    color = C.ink,
    thickness = W.outline
  ): Stroke => ({
    color,
    thickness,
    cap: "round",
    join: "round"
  });

  // ==========================================================
  // SCENE CONSTRUCTION HELPERS
  // ==========================================================

  const id = (name: string): string =>
    `ghost-${name}`;

  const register = (node: Node): void => {
    if (occupiedIds.has(node.id)) {
      throw new Error(
        `Ghost: duplicate node ${node.id}`
      );
    }

    occupiedIds.add(node.id);
    nodes.set(node.id, node);
  };

  const g = (
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    opacity = 1
  ): string => {
    const group = {
      id: id(name),
      parent,
      x,
      y,
      rotation,
      scaleX,
      scaleY,
      opacity
    };

    register(group);
    groups.push(group);

    return group.id;
  };

  const addShape = (
    shape: ShapeSpec
  ): string => {
    register(shape);
    shapes.push(shape);
    shapeNodes.set(shape.id, shape);

    return shape.id;
  };

  const oval = (
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
    id: id(name),
    parent,
    type: "ellipse",
    x,
    y,
    width,
    height,
    fill,
    ...extra
  });

  const path = (
    name: string,
    parent: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
    id: id(name),
    parent,
    type: "polygon",
    x: 0,
    y: 0,
    closed: true,
    points: copyPoints(points),
    fill,
    ...extra
  });

  const line = (
    name: string,
    parent: string,
    points: Point[],
    color = C.ink,
    thickness = W.face,
    opacity = 1,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
    id: id(name),
    parent,
    type: "polygon",
    x: 0,
    y: 0,
    closed: false,
    points: copyPoints(points),
    stroke: stroke(color, thickness),
    opacity,
    ...extra
  });

  const flexible = (
    target: string,
    points: Point[],
    field: Field
  ): string => {
    flexiblePaths.push({
      target,
      points: copyPoints(points),
      field
    });

    return target;
  };

  // ==========================================================
  // TIMING
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  const frame = (f: number): number =>
    clamp(
      Math.round(f * duration / BASE),
      0,
      duration
    );

  const phaseAt = (f: number): number =>
    f / BASE * TAU;

  const sourceFrame = (p: number): number =>
    p / TAU * BASE;

  const addTrack = (
    target: string,
    property: Property,
    keyframes: Keyframe[]
  ): void => {
    const label = `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Ghost: duplicate track ${label}`
      );
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Ghost: insufficient keys ${label}`
      );
    }

    delete keyframes[keyframes.length - 1].easing;

    trackIds.add(label);

    tracks.push({
      target,
      property,
      keyframes
    });
  };

  const tr = (
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void => {
    const keyframes: Keyframe[] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value, easing] = keys[i];

      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Ghost: invalid key ${target}.${property}`
        );
      }

      const key: Keyframe = {
        frame: frame(f),
        value: round(value)
      };

      if (i < keys.length - 1) {
        key.easing = easing ?? EASE.smooth;
      }

      const previous =
        keyframes[keyframes.length - 1];

      if (
        previous &&
        previous.frame === key.frame
      ) {
        keyframes[keyframes.length - 1] = key;
      } else {
        keyframes.push(key);
      }
    }

    addTrack(target, property, keyframes);
  };

  const samples = (
    step: number,
    denseStart = 0,
    denseEnd = -1,
    denseStep = 2
  ): number[] => {
    const result = new Set<number>();

    for (let f = 0; f < BASE; f += step) {
      result.add(f);
    }

    result.add(BASE);

    for (
      let f = denseStart;
      f <= denseEnd;
      f += denseStep
    ) {
      result.add(f);
    }

    return [...result].sort((a, b) => a - b);
  };

  const slowSamples = samples(6);

  const motionSamples =
    samples(6, 118, 216, 2);

  const geometrySamples =
    samples(6, 128, 204, 2);

  // ==========================================================
  // PERIODIC MONOTONE CUBIC INTERPOLATION
  //
  // Periodic weighted harmonic slopes prevent overshoot.
  // The first and final samples share their derivative.
  //
  // This avoids the stop/start artifact created by assigning
  // ease-in-out independently to every sampled interval.
  // ==========================================================

  const cyclic = (
    target: string,
    property: Property,
    fn: (p: number) => number,
    sourceSamples = slowSamples
  ): void => {
    const map = new Map<number, number>();

    for (const f of sourceSamples) {
      map.set(frame(f), f);
    }

    map.set(0, 0);
    map.set(duration, BASE);

    const times = [...map.keys()]
      .sort((a, b) => a - b);

    const initial = fn(0);

    const values = times.map((time) =>
      time === duration
        ? initial
        : fn(phaseAt(map.get(time)!))
    );

    const n = times.length - 1;

    const h: number[] = [];
    const d: number[] = [];
    const m: number[] = [];

    for (let i = 0; i < n; i++) {
      const dt = times[i + 1] - times[i];

      if (dt <= 0) {
        throw new Error(
          "Ghost: invalid periodic interval"
        );
      }

      h.push(dt);

      d.push(
        (values[i + 1] - values[i]) / dt
      );
    }

    for (let i = 0; i < n; i++) {
      const prev = (i - 1 + n) % n;

      const a = d[prev];
      const b = d[i];

      if (
        Math.abs(a) < 1e-10 ||
        Math.abs(b) < 1e-10 ||
        a * b <= 0
      ) {
        m.push(0);
        continue;
      }

      const w1 = 2 * h[i] + h[prev];
      const w2 = h[i] + 2 * h[prev];

      m.push(
        (w1 + w2) /
        (w1 / a + w2 / b)
      );
    }

    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;

      if (Math.abs(d[i]) < 1e-10) {
        m[i] = 0;
        m[next] = 0;
        continue;
      }

      if (m[i] / d[i] < 0) {
        m[i] = 0;
      }

      if (m[next] / d[i] < 0) {
        m[next] = 0;
      }

      const a = m[i] / d[i];
      const b = m[next] / d[i];

      const norm = Math.hypot(a, b);

      if (norm > 3) {
        const factor = 3 / norm;

        m[i] *= factor;
        m[next] *= factor;
      }
    }

    m.push(m[0]);

    const keyframes: Keyframe[] = [];

    for (let i = 0; i <= n; i++) {
      const key: Keyframe = {
        frame: times[i],
        value: round(values[i])
      };

      if (i < n) {
        key.easing =
          Math.abs(d[i]) < 1e-10
            ? EASE.linear
            : [
                1 / 3,
                clamp(m[i] / d[i], 0, 3) / 3,
                2 / 3,
                1 - clamp(
                  m[i + 1] / d[i],
                  0,
                  3
                ) / 3
              ];
      }

      keyframes.push(key);
    }

    addTrack(target, property, keyframes);
  };

  // ==========================================================
  // MOTION MODEL
  //
  // Two slightly unequal floating cycles.
  //
  // The body, arms and hem have distinct phases.
  // The startle reaction is a short event embedded within
  // an otherwise calm continuous hover.
  // ==========================================================

  const floatX = (p: number): number =>
    1.10 * Math.sin(p)
    + 0.32 * Math.sin(2 * p);

  const floatY = (p: number): number =>
    -5
    - 7.2 * Math.sin(2 * p)
    - 0.85 * Math.sin(p - 0.4);

  const sway = (p: number): number =>
    0.95 * Math.sin(2 * p - 0.70)
    + 0.18 * Math.sin(p - 0.3);

  const stretch = (p: number): number =>
    1
    + 0.028 * Math.sin(2 * p - 0.92)
    + 0.003 * Math.sin(4 * p - 0.4);

  const startled = (f: number): number =>
    smootherstep((f - 122) / 17)
    * (
      1 - smootherstep(
        (f - 155) / 47
      )
    );

  const shiverEnvelope = (
    f: number
  ): number => {
    if (f <= 132 || f >= 188) {
      return 0;
    }

    return (
      smootherstep((f - 132) / 10)
      * (
        1 - smootherstep(
          (f - 149) / 39
        )
      )
      * Math.exp(
        -Math.max(0, f - 144) / 24
      )
    );
  };

  const shiverWave = (
    f: number,
    delay = 0
  ): number => {
    const t = f - delay;

    return (
      shiverEnvelope(t)
      * Math.sin(TAU * (t - 140) / 9.2)
    );
  };

  const shakeX = (p: number): number =>
    1.8 * shiverWave(sourceFrame(p));

  const shakeY = (p: number): number => {
    const f = sourceFrame(p);

    return (
      0.65 * shiverWave(f, 1.5)
      - 0.85 * startled(f)
    );
  };

  const shakeRotation = (p: number): number =>
    0.78 * shiverWave(
      sourceFrame(p),
      1.1
    );

  const shakeScale = (p: number): number => {
    const f = sourceFrame(p);

    return (
      1
      - 0.023 * startled(f)
      + 0.010 * shiverWave(f, 1.5)
    );
  };

  // ==========================================================
  // SHARED BODY DEFORMATION
  //
  // r7 uses an arm-root-to-tip bending model rather than
  // an almost purely vertical tip displacement.
  //
  // Asymmetric roots:
  // left  (-89, 1)
  // right ( 90, 9)
  //
  // Arm motion combines:
  // - progressive local bending;
  // - delayed vertical follow-through;
  // - damped shiver;
  // - a brief startled inward curl.
  //
  // All integrated arm artwork shares this field.
  // ==========================================================

  const bodyField: Field = (
    x,
    y,
    p
  ) => {
    const f = sourceFrame(p);

    const side = x < 0 ? -1 : 1;

    const absX = Math.abs(x);

    const rootX = side < 0 ? 89 : 90;
    const rootY = side < 0 ? 1 : 9;

    const localX = absX - rootX;
    const localY = y - rootY;

    const outerWeight = smootherstep(
      (absX - 79) / 38
    );

    const verticalWeight =
      smootherstep((rootY + 6 - y) / 49)
      * (
        1 - smootherstep(
          (-y - 65) / 32
        )
      );

    const armWeight =
      outerWeight * verticalWeight;

    const lag = side < 0 ? 1.23 : 1.78;
    const delay = side < 0 ? 3 : 7;

    const reaction = startled(f - delay);

    const tremor = shiverWave(
      f,
      delay
    );

    const bend =
      armWeight * (
        2.7 * Math.sin(2 * p - lag - 0.26)
        - 1.6 * reaction
        + 0.35 * tremor
      ) * DEG;

    const c = Math.cos(bend);
    const s = Math.sin(bend);

    const bendX =
      localX * c
      - localY * s
      - localX;

    const bendY =
      localX * s
      + localY * c
      - localY;

    const armDX =
      side * (
        bendX
        + armWeight * (
          0.35 * Math.sin(2 * p - lag - 0.6)
          - 0.65 * reaction
        )
      );

    const armDY =
      bendY
      + armWeight * (
        4.65 * Math.sin(2 * p - lag)
        + 1.8 * reaction
        + 1.15 * tremor
      );

    const hemWeight = smootherstep(
      (y - 12) / 88
    );

    const horizontal = clamp(
      (x + 110) / 220,
      0,
      1
    );

    const hemLag =
      1.04 + horizontal * 1.48;

    const ripple = Math.sin(
      4 * p - hemLag * 1.30 + 0.3
    );

    const hemTremor = shiverWave(
      f,
      5 + horizontal * 7
    );

    const hemDX =
      hemWeight * (
        2.30 * Math.sin(2 * p - hemLag)
        + 0.42 * ripple
        + 0.65 * hemTremor
      );

    const hemDY =
      hemWeight * (
        3.50 * Math.sin(
          2 * p - hemLag - 0.62
        )
        + 0.52 * ripple
        + 0.65 * hemTremor
      );

    return v(
      armDX + hemDX,
      armDY + hemDY
    );
  };

  // ==========================================================
  // GROUP HIERARCHY
  // ==========================================================

  const shadow = g(
    "shadow",
    "root",
    0,
    107
  );

  const shadowSoft = g(
    "shadow-soft",
    shadow,
    0,
    0,
    0,
    1,
    0.145
  );

  const shadowCore = g(
    "shadow-core",
    shadow,
    0,
    0,
    0,
    1,
    0.105
  );

  const floating = g("float");
  const swaying = g("sway", floating);
  const shaking = g("shiver", swaying);
  const deform = g("deform", shaking);
  const cloth = g("cloth", deform);

  const face = g(
    "face",
    deform,
    0,
    -15
  );

  // ==========================================================
  // SOFT GROUND SHADOW
  //
  // Two circular gradients are flattened by their groups.
  // This produces elliptical falloff without hard rings.
  // ==========================================================

  oval(
    "shadow-soft-gradient",
    shadowSoft,
    0,
    0,
    166,
    166,
    paint(
      0, 0,
      83, 0,
      [
        [0.00, alpha(C.shadow, dark ? 0.46 : 0.25)],
        [0.24, alpha(C.shadow, dark ? 0.35 : 0.19)],
        [0.50, alpha(C.shadow, dark ? 0.20 : 0.11)],
        [0.76, alpha(C.shadow, dark ? 0.07 : 0.035)],
        [1.00, alpha(C.shadow, 0)]
      ],
      "radial"
    )
  );

  oval(
    "shadow-core-gradient",
    shadowCore,
    0,
    0,
    100,
    100,
    paint(
      0, 0,
      50, 0,
      [
        [0.00, alpha(C.shadow, dark ? 0.34 : 0.18)],
        [0.35, alpha(C.shadow, dark ? 0.22 : 0.12)],
        [0.68, alpha(C.shadow, dark ? 0.07 : 0.04)],
        [1.00, alpha(C.shadow, 0)]
      ],
      "radial"
    )
  );

  // ==========================================================
  // MAIN SILHOUETTE
  //
  // r7 crown:
  // Fewer principal anchors with broad control handles.
  //
  // r7 hands:
  // Rounded caps with meaningful width perpendicular to
  // the arm shaft, rather than a narrow pointed end.
  //
  // The left hand is slightly higher than the right.
  // The arms remain part of one continuous external path.
  //
  // Anchor format:
  // [x, y, tangent angle, incoming length, outgoing length]
  // ==========================================================

  const bodyPoints = anchors([
    // Crown apex and broad right dome.
    [-3, -105, 0, 42, 42],
    [76, -67, 57, 25, 18],

    // Right head-to-shoulder transition.
    [87, -34, 79, 12, 7],
    [94, -25, 0, 5.5, 6.5],

    // Right inner forearm.
    [105, -32, -48, 6.5, 7],

    // Broad rounded right hand.
    [112, -43, -32, 5.5, 5],
    [119, -43, 35, 4, 4.2],
    [122, -35, 92, 4.8, 6.8],

    // Right outer forearm.
    [113, -13, 126, 9, 9],

    // Lower root transitions gently into torso.
    [99, 8, 107, 9, 8],
    [98, 30, 87, 9, 11],

    // Full lower-right volume.
    [104, 60, 73, 12, 10],
    [110, 79, 99, 8, 8],

    // Right trailing hem.
    [100, 92, 180, 8, 12],

    // Right hem valley.
    [62, 76, 180, 15, 14],

    // Central hanging lobe.
    [19, 102, 180, 17, 18],

    // Left hem valley.
    [-28, 79, 180, 14, 14],

    // Left hanging lobe.
    [-69, 94, 195, 15, 17],

    // Broad rounded left torso.
    [-102, 53, 250, 20, 14],
    [-104, 25, 274, 11, 10],

    // Left underarm.
    [-99, 3, 270, 8, 7],

    // Left outer forearm.
    [-111, -19, 237, 9.5, 9],

    // Broad rounded left hand.
    [-121, -42, 260, 8, 5.8],
    [-119, -50, -48, 4.4, 4.5],
    [-111, -50, 25, 4.5, 5.5],

    // Left inner forearm.
    [-102, -37, 53, 6.5, 7],

    // Left shoulder valley.
    [-93, -30, 0, 6, 5.5],

    // Left shoulder and broad dome.
    [-86, -39, -79, 7, 12],
    [-75, -68, -57, 18, 25]
  ]);

  const bodyId = flexible(
    path(
      "body",
      cloth,
      bodyPoints,
      paint(
        -69, -99,
        86, 109,
        [
          [0.00, C.white],
          [0.14, C.porcelain],
          [0.35, C.ivory],
          [0.56, C.mintLight],
          [0.75, C.mint],
          [0.89, C.lavenderLight],
          [1.00, C.lavender]
        ]
      )
    ),
    bodyPoints,
    bodyField
  );

  const bodyMask = {
    clipBy: bodyId
  };

  const clothPath = (
    name: string,
    points: Point[],
    fill: Fill,
    opacity = 1
  ): string => flexible(
    path(
      name,
      cloth,
      points,
      fill,
      {
        ...bodyMask,
        opacity
      }
    ),
    points,
    bodyField
  );

  const clothLine = (
    name: string,
    points: Point[],
    color: string,
    thickness: number,
    opacity: number
  ): string => flexible(
    line(
      name,
      cloth,
      points,
      color,
      thickness,
      opacity,
      bodyMask
    ),
    points,
    bodyField
  );

  // ==========================================================
  // MAIN BODY VOLUME
  // ==========================================================

  const sideShade = clothPath(
    "body-side-shade",
    curve(22, -99, [
      [57, -91, 76, -67, 82, -39],
      [89, -12, 87, 21, 94, 50],
      [101, 75, 113, 85, 100, 88],
      [87, 90, 77, 72, 62, 71],
      [47, 70, 55, 38, 62, 10],
      [72, -33, 54, -76, 22, -99]
    ]),
    paint(
      18, -94,
      104, 104,
      [
        [0.00, alpha(C.lavenderDeep, 0)],
        [0.26, alpha(C.lavenderDeep, 0.035)],
        [0.53, alpha(C.lavenderDeep, 0.13)],
        [0.77, alpha(C.lavenderDeep, 0.29)],
        [1.00, alpha(C.lavenderDeep, 0.47)]
      ]
    ),
    0.84
  );

  oval(
    "body-diffuse-light",
    cloth,
    -21,
    -27,
    155,
    150,
    paint(
      -16, -12,
      78, 0,
      [
        [0.00, alpha(C.white, 0.78)],
        [0.35, alpha(C.white, 0.46)],
        [0.68, alpha(C.white, 0.15)],
        [1.00, alpha(C.white, 0)]
      ],
      "radial"
    ),
    {
      ...bodyMask,
      rotation: -12,
      opacity: 0.60
    }
  );

  const bounce = clothPath(
    "body-bounce",
    curve(-97, 17, [
      [-106, 38, -94, 64, -79, 80],
      [-65, 93, -53, 92, -47, 83],
      [-57, 73, -69, 57, -78, 38],
      [-85, 20, -82, 9, -89, 3],
      [-94, -1, -95, 7, -97, 17]
    ]),
    paint(
      -98, 4,
      -48, 96,
      [
        [0.00, alpha(C.reflected, 0)],
        [0.35, alpha(C.reflected, 0.18)],
        [0.72, alpha(C.reflected, 0.48)],
        [1.00, alpha(C.reflected, 0.78)]
      ]
    ),
    0.76
  );

  // ==========================================================
  // INTEGRATED ARM PAINT
  //
  // The arm silhouettes are already contained in bodyPoints.
  //
  // Internal paint creates:
  // - broad hand surfaces;
  // - a soft underside;
  // - a continuous forearm highlight;
  // - a small attachment crease.
  //
  // The left arm is shifted upward to match its asymmetric
  // authored geometry.
  // ==========================================================

  const armShadePoints = curve(119, -36, [
    [121, -27, 113, -12, 105, 1],
    [99, 11, 96, 19, 91, 24],
    [93, 11, 97, -4, 103, -15],
    [110, -28, 115, -35, 119, -36]
  ]);

  const armLightPoints = curve(
    116,
    -37,
    [
      [119, -28, 111, -15, 105, -6],
      [101, 0, 98, 5, 95, 9]
    ],
    false
  );

  const handLightPoints = curve(110, -36, [
    [111, -40, 116, -42, 118, -38],
    [120, -33, 117, -29, 113, -29],
    [110, -29, 108, -32, 110, -36]
  ]);

  const armCreasePoints = curve(
    97,
    -3,
    [
      [94, 3, 91, 12, 93, 18]
    ],
    false
  );

  for (const side of [-1, 1] as const) {
    const suffix = side < 0 ? "left" : "right";
    const dy = side < 0 ? -7 : 0;

    const local = (points: Point[]): Point[] =>
      translatePoints(
        side < 0 ? mirror(points) : points,
        0,
        dy
      );

    clothPath(
      `arm-${suffix}-shade`,
      local(armShadePoints),
      paint(
        side * 118, -37 + dy,
        side * 91, 24 + dy,
        [
          [0.00, alpha(C.lavenderDeep, 0.08)],
          [0.30, alpha(C.lavenderDeep, 0.22)],
          [0.63, alpha(C.lavenderDeep, 0.13)],
          [1.00, alpha(C.lavenderDeep, 0)]
        ]
      ),
      side < 0 ? 0.70 : 0.87
    );

    clothPath(
      `arm-${suffix}-hand-light`,
      local(handLightPoints),
      paint(
        side * 113, -42 + dy,
        side * 113, -28 + dy,
        [
          [0.00, alpha(C.white, 0.90)],
          [0.46, alpha(C.white, 0.65)],
          [1.00, alpha(C.white, 0)]
        ]
      ),
      0.68
    );

    clothLine(
      `arm-${suffix}-highlight`,
      local(armLightPoints),
      C.white,
      W.highlight,
      side < 0 ? 0.82 : 0.73
    );

    clothLine(
      `arm-${suffix}-crease`,
      local(armCreasePoints),
      C.fold,
      W.fine,
      0.25
    );
  }

  // ==========================================================
  // THREE LOWER CLOTH FOLDS
  // ==========================================================

  const foldData = [
    {
      name: "left",
      opacity: 0.68,
      start: v(-46, 32),
      end: v(-58, 97),
      shade: curve(-47, 35, [
        [-40, 52, -47, 71, -63, 85],
        [-69, 90, -61, 94, -52, 87],
        [-33, 72, -31, 50, -40, 37],
        [-43, 33, -45, 31, -47, 35]
      ]),
      crease: curve(
        -47, 45,
        [
          [-43, 59, -50, 75, -59, 84]
        ],
        false
      )
    },
    {
      name: "center",
      opacity: 0.72,
      start: v(8, 38),
      end: v(28, 104),
      shade: curve(7, 39, [
        [20, 55, 24, 76, 12, 92],
        [6, 100, 20, 98, 29, 93],
        [46, 82, 39, 60, 22, 43],
        [16, 37, 10, 36, 7, 39]
      ]),
      crease: curve(
        12, 48,
        [
          [22, 64, 23, 80, 16, 90]
        ],
        false
      )
    },
    {
      name: "right",
      opacity: 0.55,
      start: v(65, 30),
      end: v(100, 95),
      shade: curve(68, 32, [
        [73, 51, 84, 68, 98, 81],
        [106, 87, 99, 89, 91, 84],
        [72, 72, 58, 51, 61, 38],
        [62, 34, 65, 30, 68, 32]
      ]),
      crease: curve(
        69, 45,
        [
          [75, 59, 84, 72, 94, 79]
        ],
        false
      )
    }
  ];

  for (const fold of foldData) {
    clothPath(
      `fold-${fold.name}-shade`,
      fold.shade,
      paint(
        fold.start.x,
        fold.start.y,
        fold.end.x,
        fold.end.y,
        [
          [0.00, alpha(C.fold, 0)],
          [0.32, alpha(C.fold, 0.055)],
          [0.65, alpha(C.fold, 0.22)],
          [1.00, alpha(C.fold, 0.46)]
        ]
      ),
      fold.opacity
    );

    clothLine(
      `fold-${fold.name}-crease`,
      fold.crease,
      C.fold,
      W.fold,
      0.41
    );
  }

  // ==========================================================
  // REFLECTED HEM LIGHT
  // ==========================================================

  const hemLights = [
    {
      name: "left",
      opacity: 0.76,
      points: curve(
        -94, 57,
        [
          [-88, 73, -77, 84, -67, 88]
        ],
        false
      )
    },
    {
      name: "center",
      opacity: 0.72,
      points: curve(
        3, 90,
        [
          [9, 97, 18, 99, 26, 96]
        ],
        false
      )
    },
    {
      name: "right",
      opacity: 0.48,
      points: curve(
        89, 82,
        [
          [96, 87, 103, 88, 106, 84]
        ],
        false
      )
    }
  ];

  for (const light of hemLights) {
    clothLine(
      `hem-${light.name}-light`,
      light.points,
      C.reflected,
      W.face,
      light.opacity
    );
  }

  // ==========================================================
  // CROWN HIGHLIGHT
  //
  // Broad, tapered highlight follows the round crown.
  // Keep the glint restrained to retain a fabric-like
  // surface instead of a glossy plastic shell.
  // ==========================================================

  const crown = clothPath(
    "crown-highlight",
    curve(-67, -65, [
      [-57, -84, -34, -96, -10, -96],
      [3, -96, 9, -90, -4, -86],
      [-24, -82, -44, -72, -55, -58],
      [-63, -48, -73, -54, -67, -65]
    ]),
    paint(
      -51, -96,
      -36, -50,
      [
        [0.00, C.white],
        [0.42, alpha(C.white, 0.86)],
        [1.00, alpha(C.white, 0.10)]
      ]
    ),
    0.90
  );

  line(
    "crown-glint",
    cloth,
    curve(
      -53, -79,
      [
        [-42, -89, -29, -93, -16, -94]
      ],
      false
    ),
    C.white,
    W.highlight,
    0.74,
    bodyMask
  );

  oval(
    "crown-glint-dot",
    cloth,
    -6.5,
    -93.3,
    4.8,
    3.4,
    solid(C.white),
    {
      ...bodyMask,
      rotation: -8,
      opacity: 0.84
    }
  );

  oval(
    "shoulder-glint",
    cloth,
    -73,
    -48,
    4.4,
    12.0,
    solid(C.white),
    {
      ...bodyMask,
      rotation: 24,
      opacity: 0.48
    }
  );

  // ==========================================================
  // EXTERIOR OUTLINE
  //
  // Exactly the same points and deformation as the fill.
  // The outline is drawn after the internal painted layers.
  // ==========================================================

  const outlineId = flexible(
    addShape({
      id: id("body-outline"),
      parent: cloth,
      type: "polygon",
      x: 0,
      y: 0,
      closed: true,
      points: copyPoints(bodyPoints),
      stroke: stroke()
    }),
    bodyPoints,
    bodyField
  );

  // ==========================================================
  // FACE GROUPS
  // ==========================================================

  const eyes: Array<{
    name: string;
    side: -1 | 1;
    delay: number;
    position: string;
    eye: string;
    pupil: string;
    lid: string;
    brow: string;
    cheek: string;
    cheekCore: string;
  }> = [];

  // ==========================================================
  // CHEEKS, BROWS AND EYES
  // ==========================================================

  const browPoints = curve(
    -9, 2,
    [
      [-5.5, -3.6, 1.5, -5, 8, -1]
    ],
    false
  );

  const lidPoints = curve(
    -12, -0.7,
    [
      [-6.5, 3.7, 6.5, 3.7, 12, -0.7]
    ],
    false
  );

  const reflectionPoints = curve(-8.7, 6, [
    [-7.8, 11.5, -4, 14, 0, 14],
    [4, 14, 8, 10, 9, 6],
    [4, 10.5, -3.2, 11, -8.7, 6]
  ]);

  const reflections: Array<{
    target: string;
    opacity: number;
    delay: number;
  }> = [];

  for (const side of [-1, 1] as const) {
    const name = side < 0 ? "left" : "right";
    const delay = side < 0 ? 0 : 1;

    const cheek = g(
      `cheek-${name}`,
      face,
      side * 48,
      15
    );

    oval(
      `cheek-${name}-diffuse`,
      cheek,
      0,
      0,
      34,
      22,
      paint(
        0, 0,
        17, 0,
        [
          [0.00, alpha(C.blush, 0.67)],
          [0.35, alpha(C.blush, 0.47)],
          [0.72, alpha(C.blush, 0.17)],
          [1.00, alpha(C.blush, 0)]
        ],
        "radial"
      ),
      {
        rotation: -side * 7
      }
    );

    const cheekCore = oval(
      `cheek-${name}-core`,
      cheek,
      0,
      0,
      18,
      8.2,
      paint(
        -7, -4,
        8, 4,
        [
          [0.00, C.blushLight],
          [1.00, C.blush]
        ]
      ),
      {
        opacity: 0.75,
        rotation: -side * 7
      }
    );

    for (let i = 0; i < 2; i++) {
      const x = -3 + i * 5.5;

      line(
        `cheek-${name}-mark-${i}`,
        cheek,
        curve(
          x + 1, -2.2,
          [
            [
              x + 0.5, -0.6,
              x, 1.1,
              x - 0.8, 2.8
            ]
          ],
          false
        ),
        C.blushDeep,
        W.fine,
        0.55
      );
    }

    const brow = g(
      `brow-${name}`,
      face,
      side * 29,
      -34
    );

    line(
      `brow-${name}-shape`,
      brow,
      side < 0
        ? browPoints
        : mirror(browPoints),
      C.inkSoft,
      W.face,
      0.88
    );

    const position = g(
      `eye-position-${name}`,
      face,
      side * 29,
      -5
    );

    const eye = g(
      `eye-${name}`,
      position
    );

    const pupil = g(
      `pupil-${name}`,
      eye
    );

    const width = side < 0 ? 25.8 : 25.4;
    const height = side < 0 ? 34 : 33.5;

    const socket = oval(
      `eye-${name}-socket`,
      eye,
      0,
      1,
      width + 4,
      height + 4,
      solid(C.aquaDeep),
      {
        opacity: 0.17
      }
    );

    const cavity = oval(
      `eye-${name}-cavity`,
      eye,
      0,
      0,
      width,
      height,
      paint(
        -5, -17,
        6, 18,
        [
          [0.00, C.eyeDark],
          [0.43, C.eyeDark],
          [0.73, C.eyeMid],
          [1.00, C.eyeLight]
        ]
      )
    );

    const eyeMask = {
      clipBy: cavity
    };

    oval(
      `eye-${name}-inner-depth`,
      pupil,
      0,
      -1,
      19,
      25,
      paint(
        -3, -12,
        4, 12,
        [
          [0.00, alpha(C.eyeDark, 0.76)],
          [0.65, alpha(C.eyeDark, 0.32)],
          [1.00, alpha(C.eyeDark, 0)]
        ]
      ),
      {
        ...eyeMask,
        opacity: 0.72
      }
    );

    const reflection = path(
      `eye-${name}-lower-reflection`,
      eye,
      reflectionPoints,
      paint(
        0, 5,
        0, 14,
        [
          [0.00, alpha(C.eyeReflection, 0.15)],
          [1.00, alpha(C.eyeReflection, 0.58)]
        ]
      ),
      {
        ...eyeMask,
        opacity: 0.65
      }
    );

    const mainLight = oval(
      `eye-${name}-main-catchlight`,
      eye,
      -4.7,
      -7.2,
      8.1,
      9.8,
      solid(C.white),
      {
        ...eyeMask,
        rotation: -16
      }
    );

    const smallLight = oval(
      `eye-${name}-small-catchlight`,
      eye,
      4.6,
      5.8,
      3.8,
      4.4,
      solid(C.mintLight),
      {
        ...eyeMask,
        opacity: 0.94
      }
    );

    const microLight = oval(
      `eye-${name}-micro-glint`,
      eye,
      -0.7,
      -12.2,
      1.8,
      1.6,
      solid(C.white),
      {
        ...eyeMask,
        opacity: 0.72
      }
    );

    reflections.push(
      {
        target: socket,
        opacity: 0.17,
        delay
      },
      {
        target: reflection,
        opacity: 0.65,
        delay
      },
      {
        target: mainLight,
        opacity: 1,
        delay
      },
      {
        target: smallLight,
        opacity: 0.94,
        delay
      },
      {
        target: microLight,
        opacity: 0.72,
        delay
      }
    );

    const lid = g(
      `lid-${name}`,
      position,
      0,
      0,
      0,
      1,
      1,
      0
    );

    line(
      `lid-${name}-shape`,
      lid,
      lidPoints,
      C.eyeDark,
      W.eyelid
    );

    eyes.push({
      name,
      side,
      delay,
      position,
      eye,
      pupil,
      lid,
      brow,
      cheek,
      cheekCore
    });
  }

  // ==========================================================
  // MOUTH
  //
  // Both expressions share four cubic anchors.
  //
  // r7 morphs tangent direction and handle lengths directly,
  // keeping tangent continuity throughout the transition.
  //
  // There is one opaque mouth cavity, not two overlapping
  // partially transparent expressions.
  // ==========================================================

  const mouth = g(
    "mouth",
    face,
    0,
    23
  );

  const smileData: Anchor[] = [
    [0, -5.4, 0, 5.5, 5.5],
    [11.5, -1.0, 101, 4.3, 6.0],
    [0, 9.2, 180, 6.2, 6.2],
    [-11.5, -1.0, 259, 6.0, 4.3]
  ];

  const surpriseData: Anchor[] = [
    [0, -8.5, 0, 5.5, 5.5],
    [7.0, 1.8, 99, 5.9, 6.1],
    [0, 12, 180, 3.5, 3.5],
    [-7.0, 1.8, 261, 6.1, 5.9]
  ];

  const mouthGeometry = (
    amount: number
  ): Point[] => {
    const t = clamp(amount, 0, 1);

    return smileData.map((a, i) => {
      const b = surpriseData[i];

      return tangent(
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t),
        lerp(a[2], unwrap(b[2], a[2]), t),
        lerp(a[3], b[3], t),
        lerp(a[4], b[4], t)
      );
    });
  };

  const mouthPoints = mouthGeometry(0);

  const mouthId = path(
    "mouth-cavity",
    mouth,
    mouthPoints,
    paint(
      0, -8,
      0, 12,
      [
        [0.00, C.eyeDark],
        [1.00, C.mouth]
      ]
    )
  );

  // Keep tongue and its highlight under one transform.

  const tongueGroup = g(
    "tongue",
    mouth,
    0,
    6
  );

  const tongue = oval(
    "mouth-tongue",
    tongueGroup,
    0,
    0,
    11.6,
    5.1,
    paint(
      0, -2.5,
      0, 2.5,
      [
        [0.00, C.tongueLight],
        [1.00, C.tongue]
      ]
    ),
    {
      opacity: 0.96,
      clipBy: mouthId
    }
  );

  const tongueLight = oval(
    "mouth-tongue-light",
    tongueGroup,
    -1.2,
    -0.9,
    4,
    1.3,
    solid(C.tongueLight),
    {
      opacity: 0.67,
      clipBy: mouthId
    }
  );

  // ==========================================================
  // MINIMAL SPIRIT PARTICLES
  //
  // Only four small accents.
  // No aura or inflated background coverage.
  // ==========================================================

  const sparkLeft = g(
    "spark-left",
    "root",
    -108,
    -84,
    0,
    1,
    1,
    0
  );

  const sparkRight = g(
    "spark-right",
    "root",
    108,
    -82,
    0,
    1,
    1,
    0
  );

  const moteLeft = g(
    "mote-left",
    "root",
    -118,
    51,
    0,
    1,
    1,
    0
  );

  const moteRight = g(
    "mote-right",
    "root",
    118,
    29,
    0,
    1,
    1,
    0
  );

  const sparkle = (
    name: string,
    parent: string,
    s: number,
    color: string
  ): void => {
    const q = s * 0.25;
    const tip = s * 0.055;
    const valley = s * 0.19;

    path(
      name,
      parent,
      [
        smooth(0, -s, 0, tip),
        smooth(q, -q, 45, valley),
        smooth(s, 0, 90, tip),
        smooth(q, q, 135, valley),
        smooth(0, s, 180, tip),
        smooth(-q, q, 225, valley),
        smooth(-s, 0, 270, tip),
        smooth(-q, -q, 315, valley)
      ],
      solid(color)
    );
  };

  sparkle(
    "spark-left-shape",
    sparkLeft,
    4.5,
    C.sparkle
  );

  sparkle(
    "spark-right-shape",
    sparkRight,
    4.2,
    C.sparkleWarm
  );

  oval(
    "mote-left-shape",
    moteLeft,
    0, 0,
    3.7, 3.7,
    solid(C.sparkle)
  );

  oval(
    "mote-right-shape",
    moteRight,
    0, 0,
    2.8, 2.8,
    solid(C.sparkleWarm)
  );

  // ==========================================================
  // PRIMARY ANIMATION
  // ==========================================================

  cyclic(floating, "x", floatX);
  cyclic(floating, "y", floatY);

  cyclic(swaying, "rotation", sway);

  cyclic(deform, "scaleY", stretch);

  cyclic(
    deform,
    "scaleX",
    (p) => 1 / stretch(p)
  );

  cyclic(
    shaking,
    "x",
    shakeX,
    motionSamples
  );

  cyclic(
    shaking,
    "y",
    shakeY,
    motionSamples
  );

  cyclic(
    shaking,
    "rotation",
    shakeRotation,
    motionSamples
  );

  cyclic(
    shaking,
    "scaleY",
    shakeScale,
    motionSamples
  );

  cyclic(
    shaking,
    "scaleX",
    (p) => 1 / shakeScale(p),
    motionSamples
  );

  // ==========================================================
  // VERTEX ANIMATION
  // ==========================================================

  const resolveVertex = (
    target: string
  ): Point | undefined => {
    const match =
      /^(.*)#p(\d+)_(\d+)$/.exec(target);

    if (!match) {
      return undefined;
    }

    const shape = shapeNodes.get(match[1]);

    if (!shape) {
      return undefined;
    }

    const pathIndex = Number(match[2]);
    const pointIndex = Number(match[3]);

    if (shape.subpaths) {
      return shape.subpaths[pathIndex]
        ?.points[pointIndex];
    }

    if (pathIndex !== 0) {
      return undefined;
    }

    return shape.points?.[pointIndex];
  };

  const animateVertex = (
    target: string,
    poseAt: (p: number) => VertexPose,
    sourceSamples: number[]
  ): void => {
    const point = resolveVertex(target);

    if (!point) {
      throw new Error(
        `Ghost: missing vertex ${target}`
      );
    }

    const cache = new Map<number, VertexPose>();

    const cachedPose = (
      p: number
    ): VertexPose => {
      const key = Math.round(p * 1e8);

      const existing = cache.get(key);

      if (existing) {
        return existing;
      }

      const pose = poseAt(p);

      cache.set(key, pose);

      return pose;
    };

    applyPose(point, cachedPose(0));

    const poses = sourceSamples.map((f) =>
      cachedPose(phaseAt(f))
    );

    for (const property of VERTEX_PROPERTIES) {
      let lo = Infinity;
      let hi = -Infinity;

      for (const pose of poses) {
        lo = Math.min(lo, pose[property]);
        hi = Math.max(hi, pose[property]);
      }

      if (hi - lo < 1e-5) {
        continue;
      }

      cyclic(
        target,
        property,
        (p) => cachedPose(p)[property],
        sourceSamples
      );
    }
  };

  // Animate the main body first.
  // The exterior outline receives exact copies of the
  // generated vertex tracks instead of recomputing them.

  for (const item of flexiblePaths) {
    if (item.target === outlineId) {
      continue;
    }

    for (let i = 0; i < item.points.length; i++) {
      const point = item.points[i];

      animateVertex(
        `${item.target}#p0_${i}`,
        (p) => deformVertex(
          point,
          p,
          item.field
        ),
        geometrySamples
      );
    }
  }

  const actualBody =
    shapeNodes.get(bodyId);

  const actualOutline =
    shapeNodes.get(outlineId);

  if (
    !actualBody?.points ||
    !actualOutline?.points
  ) {
    throw new Error(
      "Ghost: missing exterior geometry"
    );
  }

  actualOutline.points = copyPoints(
    actualBody.points
  );

  const bodyVertexTracks = tracks.filter(
    (track) =>
      track.target.startsWith(`${bodyId}#p`)
  );

  for (const track of bodyVertexTracks) {
    addTrack(
      outlineId + track.target.slice(bodyId.length),
      track.property,
      track.keyframes.map((key): Keyframe => ({
        ...key,
        ...(Array.isArray(key.easing)
          ? {
              easing: [
                key.easing[0],
                key.easing[1],
                key.easing[2],
                key.easing[3]
              ]
            }
          : {})
      }))
    );
  }

  // ==========================================================
  // FACIAL INERTIA
  // ==========================================================

  cyclic(
    face,
    "x",
    (p) => 0.42 * Math.sin(p - 0.87)
  );

  cyclic(
    face,
    "y",
    (p) =>
      -15
      + 0.72 * Math.sin(2 * p - 1.10)
  );

  cyclic(
    face,
    "rotation",
    (p) =>
      -0.30 * Math.sin(2 * p - 0.56)
  );

  // ==========================================================
  // GAZE
  //
  // The eye cavities move only slightly.
  // The internal depth layer moves more than the cavity.
  // Principal catchlights remain tied to the eye surface.
  // ==========================================================

  const gazeX: MotionKey[] = [
    [0, 0, EASE.hold],
    [25, 0, EASE.decel],
    [32, -1.65, EASE.settle],
    [38, -1.45, EASE.hold],
    [61, -1.45, EASE.smooth],
    [71, 0, EASE.hold],

    [104, 0, EASE.decel],
    [112, 1.55, EASE.settle],
    [119, 1.35, EASE.hold],
    [132, 1.35, EASE.smooth],
    [144, 0, EASE.hold],

    [200, 0, EASE.decel],
    [209, 0.85, EASE.hold],
    [225, 0.85, EASE.smooth],
    [239, 0, EASE.hold],

    [288, 0]
  ];

  const gazeY: MotionKey[] = [
    [0, 0, EASE.hold],
    [25, 0, EASE.decel],
    [34, -0.85, EASE.hold],
    [61, -0.85, EASE.smooth],
    [71, 0, EASE.hold],

    [104, 0, EASE.decel],
    [114, -0.35, EASE.hold],
    [132, -0.35, EASE.smooth],
    [145, 0.55, EASE.settle],
    [172, 0, EASE.hold],

    [200, 0, EASE.decel],
    [210, -0.65, EASE.hold],
    [225, -0.65, EASE.smooth],
    [239, 0, EASE.hold],

    [288, 0]
  ];

  // ==========================================================
  // BLINK GENERATOR
  //
  // Three nonuniform events.
  //
  // Closure: 5–6 base frames.
  // Closed hold: 2 base frames.
  // Reopening: 10–12 base frames.
  //
  // The reflex blink has a small opening overshoot.
  // ==========================================================

  const blinkEvents = [
    {
      start: 54,
      close: 6,
      hold: 2,
      open: 10,
      overshoot: false
    },
    {
      start: 135,
      close: 5,
      hold: 2,
      open: 12,
      overshoot: true
    },
    {
      start: 224,
      close: 6,
      hold: 2,
      open: 12,
      overshoot: false
    }
  ];

  const blinkTracks = (
    delay: number
  ): {
    height: MotionKey[];
    width: MotionKey[];
    opacity: MotionKey[];
    reflection: MotionKey[];
  } => {
    const height: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const width: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const opacity: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const reflection: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    for (const event of blinkEvents) {
      const a = event.start + delay;
      const b = a + event.close;
      const c = b + event.hold;
      const d = c + event.open;

      const halfway = a + Math.round(
        event.close * 0.5
      );

      const recover = c + Math.round(
        event.open * 0.45
      );

      height.push(
        [a, 1, EASE.close],
        [halfway, 0.38, EASE.accel],
        [b, 0.045, EASE.hold],
        [c, 0.045, EASE.open],
        [
          recover,
          event.overshoot ? 0.92 : 0.72,
          EASE.settle
        ],
        [
          d,
          event.overshoot ? 1.065 : 1,
          event.overshoot
            ? EASE.smooth
            : EASE.hold
        ]
      );

      width.push(
        [a, 1, EASE.smooth],
        [b, 1.04, EASE.hold],
        [c, 1.04, EASE.open],
        [
          d,
          event.overshoot ? 0.982 : 1,
          event.overshoot
            ? EASE.settle
            : EASE.hold
        ]
      );

      if (event.overshoot) {
        height.push([
          d + 16,
          1,
          EASE.hold
        ]);

        width.push([
          d + 16,
          1,
          EASE.hold
        ]);
      }

      opacity.push(
        [halfway, 1, EASE.smooth],
        [b, 0, EASE.hold],
        [c, 0, EASE.open],
        [
          c + Math.round(event.open * 0.4),
          1,
          EASE.hold
        ]
      );

      reflection.push(
        [a + 1, 1, EASE.accel],
        [b - 1, 0, EASE.hold],
        [c + 1, 0, EASE.open],
        [d - 2, 1, EASE.hold]
      );
    }

    height.push([288, 1]);
    width.push([288, 1]);
    opacity.push([288, 1]);
    reflection.push([288, 1]);

    return {
      height,
      width,
      opacity,
      reflection
    };
  };

  // ==========================================================
  // EYE, BROW AND CHEEK ANIMATION
  // ==========================================================

  for (const eye of eyes) {
    const side = eye.side;
    const delay = eye.delay;

    tr(eye.pupil, "x", gazeX);
    tr(eye.pupil, "y", gazeY);

    tr(
      eye.position,
      "x",
      gazeX.map(
        ([f, value, easing]): MotionKey => [
          f,
          side * 29 + value * 0.68,
          easing
        ]
      )
    );

    tr(
      eye.position,
      "y",
      gazeY.map(
        ([f, value, easing]): MotionKey => [
          f,
          -5 + value * 0.42,
          easing
        ]
      )
    );

    const blink = blinkTracks(delay);

    tr(eye.eye, "scaleY", blink.height);
    tr(eye.eye, "scaleX", blink.width);
    tr(eye.eye, "opacity", blink.opacity);

    tr(
      eye.lid,
      "opacity",
      blink.opacity.map(
        ([f, value, easing]): MotionKey => [
          f,
          1 - value,
          easing
        ]
      )
    );

    const browDelay =
      side < 0 ? 0 : 3;

    tr(
      eye.brow,
      "rotation",
      [
        [0, 0, EASE.hold],

        [25 + browDelay, 0, EASE.smooth],
        [
          37 + browDelay,
          side * 3.8,
          EASE.settle
        ],
        [
          51 + browDelay,
          side * 2.1,
          EASE.smooth
        ],
        [75 + browDelay, 0, EASE.hold],

        [119 + browDelay, 0, EASE.smooth],
        [
          136 + browDelay,
          side * 9.8,
          EASE.decel
        ],
        [
          149 + browDelay,
          side * 7,
          EASE.smooth
        ],
        [
          168 + browDelay,
          side * 3.6,
          EASE.settle
        ],
        [198 + browDelay, 0, EASE.hold],

        [212 + browDelay, 0, EASE.smooth],
        [
          224 + browDelay,
          side * 2.6,
          EASE.settle
        ],
        [246 + browDelay, 0, EASE.hold],

        [288, 0]
      ]
    );

    tr(
      eye.brow,
      "y",
      [
        [0, -34, EASE.hold],

        [25 + browDelay, -34, EASE.smooth],
        [
          37 + browDelay,
          side < 0 ? -36.1 : -35.2,
          EASE.settle
        ],
        [75 + browDelay, -34, EASE.hold],

        [119 + browDelay, -34, EASE.smooth],
        [
          137 + browDelay,
          side < 0 ? -38.8 : -38.2,
          EASE.decel
        ],
        [
          151 + browDelay,
          -37.2,
          EASE.smooth
        ],
        [
          174 + browDelay,
          -35,
          EASE.settle
        ],
        [198 + browDelay, -34, EASE.hold],

        [288, -34]
      ]
    );

    const cheekDelay =
      side < 0 ? 0 : 2;

    tr(
      eye.cheek,
      "y",
      [
        [0, 15, EASE.hold],
        [124 + cheekDelay, 15, EASE.smooth],
        [144 + cheekDelay, 13.6, EASE.decel],
        [163 + cheekDelay, 14.1, EASE.settle],
        [198 + cheekDelay, 15, EASE.hold],
        [288, 15]
      ]
    );

    tr(
      eye.cheek,
      "scaleY",
      [
        [0, 1, EASE.hold],
        [124 + cheekDelay, 1, EASE.smooth],
        [144 + cheekDelay, 0.92, EASE.decel],
        [164 + cheekDelay, 0.96, EASE.settle],
        [198 + cheekDelay, 1, EASE.hold],
        [288, 1]
      ]
    );

    tr(
      eye.cheekCore,
      "opacity",
      [
        [0, 0.75, EASE.hold],
        [126, 0.75, EASE.smooth],
        [148, 0.91, EASE.decel],
        [178, 0.84, EASE.settle],
        [212, 0.75, EASE.hold],
        [288, 0.75]
      ]
    );
  }

  for (const reflection of reflections) {
    tr(
      reflection.target,
      "opacity",
      blinkTracks(
        reflection.delay
      ).reflection.map(
        ([f, value, easing]): MotionKey => [
          f,
          value * reflection.opacity,
          easing
        ]
      )
    );
  }

  // ==========================================================
  // CONTINUOUS MOUTH MORPH
  // ==========================================================

  const surprise = (
    p: number
  ): number => {
    const f = sourceFrame(p);

    return (
      smootherstep((f - 122) / 15)
      * (
        1 - smootherstep(
          (f - 157) / 39
        )
      )
    );
  };

  const mouthCache = new Map<number, Point[]>();

  const mouthAt = (
    p: number
  ): Point[] => {
    const key = Math.round(p * 1e8);

    const cached = mouthCache.get(key);

    if (cached) {
      return cached;
    }

    const points = mouthGeometry(
      surprise(p)
    );

    mouthCache.set(key, points);

    return points;
  };

  for (let i = 0; i < mouthPoints.length; i++) {
    animateVertex(
      `${mouthId}#p0_${i}`,
      (p) =>
        poseFromPoint(
          mouthAt(p)[i],
          mouthPoints[i]
        ),
      motionSamples
    );
  }

  cyclic(
    mouth,
    "scaleX",
    (p) =>
      1
      + 0.032 * Math.sin(2 * p - 0.2)
      + 0.020 * shiverWave(
        sourceFrame(p),
        2
      ),
    motionSamples
  );

  cyclic(
    mouth,
    "scaleY",
    (p) =>
      1
      - 0.020 * Math.sin(2 * p - 0.2)
      + 0.035 * startled(sourceFrame(p))
      + 0.022 * shiverWave(
        sourceFrame(p),
        3
      ),
    motionSamples
  );

  cyclic(
    mouth,
    "y",
    (p) => 23 + 1.6 * surprise(p),
    motionSamples
  );

  cyclic(
    tongueGroup,
    "x",
    (p) =>
      0.22 * shiverWave(
        sourceFrame(p),
        4
      ),
    motionSamples
  );

  cyclic(
    tongueGroup,
    "y",
    (p) =>
      lerp(6, 7.8, surprise(p)),
    motionSamples
  );

  cyclic(
    tongueGroup,
    "scaleX",
    (p) =>
      lerp(1, 8.3 / 11.6, surprise(p)),
    motionSamples
  );

  cyclic(
    tongueGroup,
    "scaleY",
    (p) =>
      lerp(1, 6 / 5.1, surprise(p)),
    motionSamples
  );

  cyclic(
    tongue,
    "opacity",
    (p) =>
      lerp(0.96, 0.85, surprise(p)),
    motionSamples
  );

  cyclic(
    tongueLight,
    "opacity",
    (p) =>
      lerp(0.67, 0.18, surprise(p)),
    motionSamples
  );

  // ==========================================================
  // ALTITUDE-DEPENDENT SHADOW
  //
  // The ground plane remains fixed.
  //
  // Higher ghost:
  // larger and softer shadow.
  //
  // Lower ghost:
  // smaller and more concentrated shadow.
  // ==========================================================

  const altitude = (
    p: number
  ): number => clamp(
    (-floatY(p) + 2) / 15,
    0,
    1
  );

  cyclic(
    shadow,
    "x",
    (p) =>
      (floatX(p) + shakeX(p) * 0.30) * 0.86,
    motionSamples
  );

  cyclic(
    shadow,
    "scaleX",
    (p) => 0.93 + 0.14 * altitude(p)
  );

  cyclic(
    shadow,
    "scaleY",
    (p) => 0.94 + 0.10 * altitude(p)
  );

  cyclic(
    shadow,
    "opacity",
    (p) => 1 - 0.18 * altitude(p)
  );

  cyclic(
    shadowSoft,
    "opacity",
    (p) => 0.96 - 0.12 * altitude(p)
  );

  cyclic(
    shadowCore,
    "opacity",
    (p) => 1 - 0.38 * altitude(p)
  );

  // ==========================================================
  // SUBTLE INTERNAL LIGHT RESPONSE
  // ==========================================================

  cyclic(
    crown,
    "opacity",
    (p) =>
      0.89
      + 0.024 * Math.sin(2 * p - 0.38)
  );

  cyclic(
    bounce,
    "opacity",
    (p) =>
      0.76
      + 0.036 * Math.sin(2 * p - 1.22)
  );

  cyclic(
    sideShade,
    "opacity",
    (p) =>
      0.84
      + 0.020 * Math.sin(2 * p - 0.90)
  );

  // ==========================================================
  // PARTICLE ANIMATION
  // ==========================================================

  const particle = (
    target: string,
    x: number,
    y: number,
    start: number,
    end: number,
    rise: number,
    drift: number,
    peak: number,
    rotation = 0
  ): void => {
    const span = end - start;

    const fadeIn =
      Math.round(start + span * 0.25);

    const fadeOut =
      Math.round(start + span * 0.68);

    const reset = end + 3;

    tr(
      target,
      "opacity",
      [
        [0, 0, EASE.hold],
        [start, 0, EASE.decel],
        [fadeIn, peak, EASE.smooth],
        [fadeOut, peak * 0.62, EASE.accel],
        [end, 0, EASE.hold],
        [288, 0]
      ]
    );

    tr(
      target,
      "x",
      [
        [0, x, EASE.hold],
        [start, x, EASE.smooth],
        [end, x + drift, EASE.hold],
        [reset, x, EASE.hold],
        [288, x]
      ]
    );

    tr(
      target,
      "y",
      [
        [0, y, EASE.hold],
        [start, y, EASE.smooth],
        [end, y - rise, EASE.hold],
        [reset, y, EASE.hold],
        [288, y]
      ]
    );

    tr(
      target,
      "rotation",
      [
        [0, rotation, EASE.hold],
        [start, rotation, EASE.smooth],
        [end, rotation + 24, EASE.hold],
        [reset, rotation, EASE.hold],
        [288, rotation]
      ]
    );

    const scale: MotionKey[] = [
      [0, 0.48, EASE.hold],
      [start, 0.48, EASE.decel],
      [fadeIn, 1, EASE.settle],
      [fadeOut, 0.79, EASE.smooth],
      [end, 0.32, EASE.hold],
      [reset, 0.48, EASE.hold],
      [288, 0.48]
    ];

    tr(target, "scaleX", scale);
    tr(target, "scaleY", scale);
  };

  particle(
    sparkLeft,
    -108, -84,
    12, 98,
    16, -1,
    0.80,
    -12
  );

  particle(
    sparkRight,
    108, -82,
    181, 265,
    15, 1,
    0.81,
    9
  );

  particle(
    moteLeft,
    -118, 51,
    34, 153,
    20, 1,
    0.62
  );

  particle(
    moteRight,
    118, 29,
    105, 194,
    13, 1,
    0.52
  );

  // ==========================================================
  // FRAME-ZERO SYNCHRONIZATION
  //
  // The first animation pose and static scene are identical.
  // ==========================================================

  for (const track of tracks) {
    const first = track.keyframes[0];

    if (
      !first ||
      first.frame !== 0 ||
      typeof first.value !== "number"
    ) {
      throw new Error(
        `Ghost: invalid initial key ${track.target}`
      );
    }

    const value = first.value;

    if (track.target.includes("#p")) {
      const point = resolveVertex(track.target);

      if (!point?.cubic) {
        throw new Error(
          `Ghost: missing vertex ${track.target}`
        );
      }

      switch (track.property) {
        case "x":
          point.x = value;
          break;

        case "y":
          point.y = value;
          break;

        case "inRotation":
          point.cubic.inRotation = value;
          break;

        case "outRotation":
          point.cubic.rotation = value;
          break;

        case "inDistance":
          point.cubic.inDistance = value;
          break;

        case "outDistance":
          point.cubic.outDistance = value;
          break;

        case "distance":
          point.cubic.distance = value;
          break;

        default:
          throw new Error(
            `Ghost: unsupported vertex property ${track.property}`
          );
      }

      continue;
    }

    const node = nodes.get(track.target);

    if (!node) {
      throw new Error(
        `Ghost: missing transform ${track.target}`
      );
    }

    switch (track.property) {
      case "x":
      case "y":
      case "rotation":
      case "scaleX":
      case "scaleY":
      case "opacity":
        node[track.property] = value;
        break;

      case "width":
      case "height": {
        const shape = shapeNodes.get(track.target);

        if (!shape) {
          throw new Error(
            `Ghost: invalid dimension target ${track.target}`
          );
        }

        shape[track.property] = value;
        break;
      }

      default:
        throw new Error(
          `Ghost: unsupported property ${track.property}`
        );
    }
  }

  // ==========================================================
  // GEOMETRY DIAGNOSTICS
  //
  // Evaluate the nominal character geometry across the loop.
  //
  // Unlike r6's simplified combined TRS approximation,
  // the matrix composition here follows the actual nested
  // transform hierarchy, including nonuniform scaling.
  //
  // The measurement excludes shadow and particles.
  // It measures bounding-box height, not occupied area.
  //
  // These analytical poses are not a substitute for actual
  // Rive runtime interpolation and raster testing.
  // ==========================================================

  let minimumHeight = Infinity;
  let maximumHeight = -Infinity;

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;

  let globalMinY = Infinity;
  let globalMaxY = -Infinity;

  for (let f = 0; f <= BASE; f++) {
    const p = phaseAt(f);

    const animatedPoints = bodyPoints.map(
      (point) => pointFromPose(
        deformVertex(
          point,
          p,
          bodyField
        )
      )
    );

    const world = multiply(
      matrix(floatX(p), floatY(p)),
      multiply(
        matrix(0, 0, sway(p)),
        multiply(
          matrix(
            shakeX(p),
            shakeY(p),
            shakeRotation(p),
            1 / shakeScale(p),
            shakeScale(p)
          ),
          matrix(
            0,
            0,
            0,
            1 / stretch(p),
            stretch(p)
          )
        )
      )
    );

    const contour = sampleContour(
      animatedPoints,
      24
    );

    let minY = Infinity;
    let maxY = -Infinity;

    for (const point of contour) {
      const q = transform(world, point);

      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);

      globalMinX = Math.min(globalMinX, q.x);
      globalMaxX = Math.max(globalMaxX, q.x);

      globalMinY = Math.min(globalMinY, q.y);
      globalMaxY = Math.max(globalMaxY, q.y);
    }

    minimumHeight = Math.min(
      minimumHeight,
      maxY - minY
    );

    maximumHeight = Math.max(
      maximumHeight,
      maxY - minY
    );
  }

  const nominalHeightRatio =
    minimumHeight / 256;

  if (
    !Number.isFinite(minimumHeight) ||
    !Number.isFinite(maximumHeight) ||
    nominalHeightRatio < 0.55
  ) {
    throw new Error(
      "Ghost: silhouette height below 55%"
    );
  }

  // Nominal clipping tolerance includes the outline.
  // Final artboard placement still depends on caller root.

  const geometryLimit = 130.5;

  if (
    globalMinX < -geometryLimit ||
    globalMaxX > geometryLimit ||
    globalMinY < -geometryLimit ||
    globalMaxY > geometryLimit
  ) {
    throw new Error(
      "Ghost: silhouette exceeds nominal canvas"
    );
  }

  // ==========================================================
  // ARM GEOMETRY DIAGNOSTICS
  //
  // Explicitly check length, outward extension and cap width.
  //
  // The cap-width test guards against a long but pointed arm.
  // It measures the authored anchors, not rendered perception.
  // ==========================================================

  const armDiagnostics = [
    {
      name: "right",
      upperRoot: bodyPoints[3],
      lowerRoot: bodyPoints[9],
      tip: bodyPoints[6],
      capA: bodyPoints[5],
      capB: bodyPoints[7]
    },
    {
      name: "left",
      upperRoot: bodyPoints[26],
      lowerRoot: bodyPoints[20],
      tip: bodyPoints[23],
      capA: bodyPoints[22],
      capB: bodyPoints[24]
    }
  ];

  for (const arm of armDiagnostics) {
    const span = magnitude(
      sub(arm.tip, arm.lowerRoot)
    );

    const extension = Math.abs(
      arm.tip.x - arm.upperRoot.x
    );

    const capWidth = magnitude(
      sub(arm.capA, arm.capB)
    );

    if (
      span < 48 ||
      extension < 24 ||
      capWidth < 10
    ) {
      throw new Error(
        `Ghost: undersized ${arm.name} arm geometry`
      );
    }
  }

  // ==========================================================
  // TANGENT CONTINUITY
  //
  // Every exterior anchor must have nondegenerate,
  // opposite-direction incoming/outgoing tangent handles.
  // ==========================================================

  for (const point of bodyPoints) {
    const c = point.cubic;

    if (!c) {
      throw new Error(
        "Ghost: non-cubic exterior vertex"
      );
    }

    const expected = c.rotation + 180;

    const actual = unwrap(
      c.inRotation ?? expected,
      expected
    );

    if (
      Math.abs(actual - expected) > 1e-5 ||
      (c.inDistance ?? 0) <= 0 ||
      (c.outDistance ?? 0) <= 0
    ) {
      throw new Error(
        "Ghost: discontinuous exterior tangent"
      );
    }
  }

  // ==========================================================
  // BODY / OUTLINE CONSISTENCY
  // ==========================================================

  if (
    JSON.stringify(actualBody.points) !==
    JSON.stringify(actualOutline.points)
  ) {
    throw new Error(
      "Ghost: fill/outline geometry mismatch"
    );
  }

  const trackMap = new Map(
    tracks.map((track) => [
      `${track.target}.${track.property}`,
      track
    ])
  );

  for (let i = 0; i < bodyPoints.length; i++) {
    for (const property of VERTEX_PROPERTIES) {
      const a = trackMap.get(
        `${bodyId}#p0_${i}.${property}`
      );

      const b = trackMap.get(
        `${outlineId}#p0_${i}.${property}`
      );

      if (
        Boolean(a) !== Boolean(b) ||
        JSON.stringify(a?.keyframes) !==
          JSON.stringify(b?.keyframes)
      ) {
        throw new Error(
          "Ghost: fill/outline animation mismatch"
        );
      }
    }
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================

  if (
    duration < 240 ||
    duration > 300
  ) {
    throw new Error(
      "Ghost: invalid loop duration"
    );
  }

  for (const node of nodes.values()) {
    for (const value of [
      node.x,
      node.y,
      node.rotation,
      node.scaleX,
      node.scaleY,
      node.opacity
    ]) {
      if (
        value !== undefined &&
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Ghost: invalid transform ${node.id}`
        );
      }
    }

    if (
      node.opacity !== undefined &&
      (
        node.opacity < 0 ||
        node.opacity > 1
      )
    ) {
      throw new Error(
        `Ghost: invalid opacity ${node.id}`
      );
    }

    if (
      (
        node.scaleX !== undefined &&
        node.scaleX <= 0
      ) ||
      (
        node.scaleY !== undefined &&
        node.scaleY <= 0
      )
    ) {
      throw new Error(
        `Ghost: invalid scale ${node.id}`
      );
    }
  }

  for (const group of groups) {
    if (
      nodes.has(group.id) &&
      group.parent &&
      group.parent !== "root" &&
      !occupiedIds.has(group.parent)
    ) {
      throw new Error(
        `Ghost: missing parent ${group.parent}`
      );
    }
  }

  for (const shape of shapeNodes.values()) {
    if (
      shape.parent &&
      shape.parent !== "root" &&
      !occupiedIds.has(shape.parent)
    ) {
      throw new Error(
        `Ghost: missing shape parent ${shape.parent}`
      );
    }

    if (
      shape.clipBy &&
      !shapeNodes.has(shape.clipBy)
    ) {
      throw new Error(
        `Ghost: invalid clip source ${shape.clipBy}`
      );
    }

    if (shape.type === "ellipse") {
      if (
        shape.width === undefined ||
        shape.height === undefined ||
        !Number.isFinite(shape.width) ||
        !Number.isFinite(shape.height) ||
        shape.width <= 0 ||
        shape.height <= 0
      ) {
        throw new Error(
          `Ghost: invalid ellipse ${shape.id}`
        );
      }
    }

    if (
      shape.stroke &&
      (
        !Number.isFinite(shape.stroke.thickness) ||
        shape.stroke.thickness <= 0
      )
    ) {
      throw new Error(
        `Ghost: invalid stroke ${shape.id}`
      );
    }

    const paths = shape.subpaths
      ? shape.subpaths.map((p) => p.points)
      : shape.points
        ? [shape.points]
        : [];

    for (const points of paths) {
      if (points.length < 2) {
        throw new Error(
          `Ghost: insufficient vertices ${shape.id}`
        );
      }

      for (const point of points) {
        if (
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y)
        ) {
          throw new Error(
            `Ghost: invalid vertex ${shape.id}`
          );
        }

        const c = point.cubic;

        if (!c) {
          throw new Error(
            `Ghost: non-cubic vertex ${shape.id}`
          );
        }

        if (
          !Number.isFinite(c.rotation) ||
          (
            c.inRotation !== undefined &&
            !Number.isFinite(c.inRotation)
          )
        ) {
          throw new Error(
            `Ghost: invalid tangent ${shape.id}`
          );
        }

        for (const distance of [
          c.distance,
          c.inDistance,
          c.outDistance
        ]) {
          if (
            distance !== undefined &&
            (
              !Number.isFinite(distance) ||
              distance < 0
            )
          ) {
            throw new Error(
              `Ghost: invalid handle ${shape.id}`
            );
          }
        }
      }
    }

    if (shape.fill?.gradient) {
      let previous = -Infinity;

      for (const stop of shape.fill.gradient.stops) {
        const position = stop.position ?? 0;

        if (
          !Number.isFinite(position) ||
          position < 0 ||
          position > 1 ||
          position < previous
        ) {
          throw new Error(
            `Ghost: invalid gradient ${shape.id}`
          );
        }

        previous = position;
      }
    }
  }

  // ==========================================================
  // ANIMATION VALIDATION
  //
  // Every track must:
  // - have an existing target;
  // - start at frame zero;
  // - finish at the exact loop duration;
  // - contain ordered integer frames;
  // - contain finite values;
  // - return to its initial value.
  // ==========================================================

  const positiveProperties = new Set<Property>([
    "scaleX",
    "scaleY",
    "width",
    "height"
  ]);

  const handleProperties = new Set<Property>([
    "distance",
    "inDistance",
    "outDistance"
  ]);

  for (const track of tracks) {
    const label =
      `${track.target}.${track.property}`;

    const keys = track.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `Ghost: insufficient keyframes ${label}`
      );
    }

    if (track.target.includes("#p")) {
      if (!resolveVertex(track.target)) {
        throw new Error(
          `Ghost: missing animated vertex ${label}`
        );
      }
    } else if (!nodes.has(track.target)) {
      throw new Error(
        `Ghost: missing animated node ${label}`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Ghost: invalid loop bounds ${label}`
      );
    }

    if (
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(first.value - last.value) > 1e-6
    ) {
      throw new Error(
        `Ghost: discontinuous loop ${label}`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Ghost: invalid frame ${label}`
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1].frame
      ) {
        throw new Error(
          `Ghost: unordered keys ${label}`
        );
      }

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Ghost: invalid value ${label}`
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
          `Ghost: invalid opacity ${label}`
        );
      }

      if (
        positiveProperties.has(track.property) &&
        key.value <= 0
      ) {
        throw new Error(
          `Ghost: invalid dimension ${label}`
        );
      }

      if (
        handleProperties.has(track.property) &&
        key.value < 0
      ) {
        throw new Error(
          `Ghost: invalid handle ${label}`
        );
      }

      if (Array.isArray(key.easing)) {
        if (
          key.easing.length !== 4 ||
          !key.easing.every(
            (value) => Number.isFinite(value)
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `Ghost: invalid easing ${label}`
          );
        }
      }
    }
  }

  // ==========================================================
  // FINAL LOOP
  //
  // One complete idle animation:
  // floating -> curious glance -> blink -> floating ->
  // anticipation -> startled shiver -> recovery ->
  // relaxed blink -> original pose.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
