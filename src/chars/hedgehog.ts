// rive-mcp by ODU33104. Original vector hedgehog.
// See LICENSE and AGENTS.md.
//
// Hedgehog r3 — Chestnut & Honey
//
// r3 correction:
// All path vertex references use the writer's required format:
//   <shapeId>#p<subpathIndex>_<pointIndex>
//
// Single-contour polygons use subpath index 0.
// Examples:
//   hedgehog-quill-outer-0-shell#p0_1
//   hedgehog-quill-outer-0-shell#p0_2
//   hedgehog-quill-outer-0-ridge#p0_1
//
// Both vertexTarget() and the structural validation parser
// have been corrected.
//
// All geometry evaluation and animation lookup functions
// use the same vertexTarget() helper.
//
// Geometry, colors, gradients, stroke weights, animation
// timing, amplitudes, easing, and the r2 canvas correction
// are retained.
//
// Palette audit:
// bg, bgDeep, surface,
// primary, primaryStrong, primarySoft,
// accent, accentSoft,
// text, textMuted, outline.
//
// Referenced palette keys: none.
// Authored character-specific colors are retained.
//
// Verification:
// The reported writer error establishes the vertex syntax.
// Repository compilation and actual Rive runtime playback
// have not been executed for r3.
//
// ============================================================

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

type Segment = [
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x: number,
  y: number
];

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing
];

type VertexProperty =
  | "x"
  | "y"
  | "rotation"
  | "inDistance"
  | "outDistance";

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type QuillSpec = {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  delay: number;
  tone: number;
  amplitude: number;
};

type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

type Interval = {
  lo: number;
  hi: number;
};

type IntervalVec = {
  x: Interval;
  y: Interval;
};

type Matrix = {
  xx: number;
  xy: number;
  yx: number;
  yy: number;
  tx: number;
  ty: number;
};

const FPS = 60;
const BASE = 288;
const FLOOR = 86;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const CANVAS_LIMIT = 126;
const SAFETY_MARGIN = 0.35;
const MIN_HEIGHT = 256 * 0.55;

// ============================================================
// Easing
// ============================================================

const EASE = {
  smooth: [0.42, 0, 0.58, 1],
  anticipate: [0.45, 0.02, 0.78, 0.65],
  release: [0.16, 0.75, 0.30, 1],
  settle: [0.22, 0.65, 0.36, 1],
  close: [0.48, 0.02, 0.82, 0.48],
  open: [0.12, 0.72, 0.30, 1],
  hold: "hold",
  linear: "linear"
} satisfies Record<string, Easing>;

// ============================================================
// Original material palette
// ============================================================

const COLOR = {
  ink: "#39272B",
  inkDark: "#2B2026",

  quillDeep: "#503037",
  quillShadow: "#684047",
  quillBase: "#885442",
  quillMiddle: "#AA6B4C",
  quillLight: "#C58B60",
  quillTip: "#E1AD7A",
  quillGlint: "#F1C99A",

  skinShadow: "#B87851",
  skinMiddle: "#E6AA72",
  skinLight: "#F7D5A1",
  skinGlow: "#FFEBC9",

  bellyShadow: "#E5BD8C",
  bellyBase: "#F7DFC0",
  bellyLight: "#FFF2D9",

  earShadow: "#B56F5A",
  earInner: "#D98D80",
  earLight: "#F4B39F",

  pawShadow: "#A56850",
  pawBase: "#D4976C",
  pawLight: "#F0C397",

  blush: "#E58C83",
  blushLight: "#F3B7A2",

  noseDeep: "#281F26",
  noseMiddle: "#4B353B",
  noseLight: "#82605E",

  eyeDeep: "#251D24",
  eyeMiddle: "#483238",
  eyeReflection: "#A67661",

  white: "#FFFDF5"
} as const;

const WEIGHT = {
  outer: 3.6,
  inner: 2.6,
  detail: 1.8,
  hairline: 1.35
} as const;

// ============================================================
// Numeric utilities
// ============================================================

function clamp(
  n: number,
  lo: number,
  hi: number
): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function round(n: number): number {
  return Math.round(n * 100000) / 100000;
}

function smoothstep(n: number): number {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function wrap(
  n: number,
  period = BASE
): number {
  return ((n % period) + period) % period;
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

function mix(
  a: string,
  b: string,
  t: number
): string {
  const w = clamp(t, 0, 1);

  const parse = (c: string): number[] =>
    [1, 3, 5].map(i =>
      parseInt(c.slice(i, i + 2), 16)
    );

  const aa = parse(a);
  const bb = parse(b);

  return "#" + aa.map((n, i) =>
    Math.round(lerp(n, bb[i], w))
      .toString(16)
      .padStart(2, "0")
  ).join("");
}

function bump(
  frame: number,
  start: number,
  peak: number,
  end: number
): number {
  if (frame <= start || frame >= end) {
    return 0;
  }

  if (frame <= peak) {
    return smootherstep(
      (frame - start) /
      (peak - start)
    );
  }

  return 1 - smootherstep(
    (frame - peak) /
    (end - peak)
  );
}

function damped(
  frame: number,
  start: number,
  duration: number,
  cycles: number,
  decay: number
): number {
  const t = frame - start;

  if (t <= 0 || t >= duration) {
    return 0;
  }

  const u = t / duration;

  const attack =
    smootherstep(t / 4);

  const release =
    1 - smootherstep(
      (u - 0.76) / 0.24
    );

  return (
    attack *
    release *
    Math.exp(-decay * u) *
    Math.sin(TAU * cycles * u)
  );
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
  return data.map(a => tangent(...a));
}

function curve(
  x: number,
  y: number,
  data: Segment[],
  closed = true
): Point[] {
  if (!data.length) {
    throw new Error(
      "Hedgehog: empty cubic path"
    );
  }

  const positions: Vec[] = [
    v(x, y),
    ...data.map(s => v(s[4], s[5]))
  ];

  if (closed) {
    const last =
      positions[positions.length - 1];

    if (
      Math.abs(last.x - x) > 1e-6 ||
      Math.abs(last.y - y) > 1e-6
    ) {
      throw new Error(
        "Hedgehog: unclosed cubic contour"
      );
    }

    positions.pop();
  }

  return positions.map((p, i): Point => {
    const incoming =
      i > 0
        ? data[i - 1]
        : closed
          ? data[data.length - 1]
          : undefined;

    const outgoing =
      i < data.length
        ? data[i]
        : undefined;

    const ih = incoming
      ? sub(v(incoming[2], incoming[3]), p)
      : v(0, 0);

    const oh = outgoing
      ? sub(v(outgoing[0], outgoing[1]), p)
      : v(0, 0);

    const id = magnitude(ih);
    const od = magnitude(oh);

    const rotation =
      od > 1e-8
        ? angle(oh)
        : id > 1e-8
          ? angle(ih) + 180
          : 0;

    return {
      x: p.x,
      y: p.y,
      cubic: {
        rotation,
        inRotation:
          id > 1e-8
            ? angle(ih)
            : rotation + 180,
        inDistance: id,
        outDistance: od
      }
    };
  });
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

function cubicControls(
  a: Point,
  d: Point
): [Vec, Vec, Vec, Vec] {
  const ac = a.cubic;
  const dc = d.cubic;

  const b = ac
    ? add(
        a,
        polar(
          ac.rotation,
          ac.outDistance ??
            ac.distance ??
            0
        )
      )
    : v(a.x, a.y);

  const c = dc
    ? add(
        d,
        polar(
          dc.inRotation ??
            dc.rotation + 180,
          dc.inDistance ??
            dc.distance ??
            0
        )
      )
    : v(d.x, d.y);

  return [
    v(a.x, a.y),
    b,
    c,
    v(d.x, d.y)
  ];
}

// ============================================================
// r3: canonical path vertex addressing
// ============================================================
//
// Writer format:
//   <shapeId>#p<subpathIndex>_<pointIndex>
//
// All polygons authored by this builder use a single
// contour in ShapeSpec.points, therefore subpathIndex=0.
//
// This helper is the sole source of vertex target IDs.
// Animation emission, geometry evaluation and continuous
// bounds evaluation all use it.

const VERTEX_TARGET_PATTERN =
  /^(.*)#p(\d+)_(\d+)$/;

function vertexTarget(
  shape: string,
  pointIndex: number,
  subpathIndex = 0
): string {
  if (
    !Number.isInteger(pointIndex) ||
    pointIndex < 0 ||
    !Number.isInteger(subpathIndex) ||
    subpathIndex < 0
  ) {
    throw new Error(
      "Hedgehog: invalid vertex indices; " +
      `shape=${shape}, ` +
      `subpath=${subpathIndex}, ` +
      `point=${pointIndex}`
    );
  }

  return `${shape}#p${subpathIndex}_${pointIndex}`;
}

function resolveVertex(
  shape: ShapeSpec,
  subpathIndex: number,
  pointIndex: number
): Point | undefined {
  if (
    !Number.isInteger(subpathIndex) ||
    subpathIndex < 0 ||
    !Number.isInteger(pointIndex) ||
    pointIndex < 0
  ) {
    return undefined;
  }

  if (shape.subpaths?.length) {
    return shape.subpaths[subpathIndex]
      ?.points[pointIndex];
  }

  if (subpathIndex !== 0) {
    return undefined;
  }

  return shape.points?.[pointIndex];
}

// ============================================================
// Exact cubic extrema
// ============================================================

function cubicExtrema(
  a: number,
  b: number,
  c: number,
  d: number
): number[] {
  const A =
    -a + 3 * b - 3 * c + d;

  const B =
    3 * a - 6 * b + 3 * c;

  const C =
    -3 * a + 3 * b;

  const qa = 3 * A;
  const qb = 2 * B;
  const qc = C;

  const roots: number[] = [];

  if (Math.abs(qa) < 1e-12) {
    if (Math.abs(qb) > 1e-12) {
      const t = -qc / qb;

      if (t > 0 && t < 1) {
        roots.push(t);
      }
    }

    return roots;
  }

  const disc =
    qb * qb - 4 * qa * qc;

  if (disc < 0) {
    return roots;
  }

  const s = Math.sqrt(disc);

  const t1 =
    (-qb - s) / (2 * qa);

  const t2 =
    (-qb + s) / (2 * qa);

  if (t1 > 0 && t1 < 1) {
    roots.push(t1);
  }

  if (
    t2 > 0 &&
    t2 < 1 &&
    Math.abs(t2 - t1) > 1e-12
  ) {
    roots.push(t2);
  }

  return roots;
}

// ============================================================
// Matrix utilities
// ============================================================

function matrix(
  x = 0,
  y = 0,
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
    m.xx * p.x + m.xy * p.y + m.tx,
    m.yx * p.x + m.yy * p.y + m.ty
  );
}

// ============================================================
// Bounds utilities
// ============================================================

function emptyBounds(): Bounds {
  return {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    width: 0,
    height: 0
  };
}

function finishBounds(b: Bounds): Bounds {
  b.width = b.maxX - b.minX;
  b.height = b.maxY - b.minY;

  return b;
}

function includePoint(
  b: Bounds,
  p: Vec,
  padX = 0,
  padY = padX
): void {
  b.minX = Math.min(b.minX, p.x - padX);
  b.minY = Math.min(b.minY, p.y - padY);
  b.maxX = Math.max(b.maxX, p.x + padX);
  b.maxY = Math.max(b.maxY, p.y + padY);
}

function includeBounds(
  a: Bounds,
  b: Bounds
): void {
  a.minX = Math.min(a.minX, b.minX);
  a.minY = Math.min(a.minY, b.minY);
  a.maxX = Math.max(a.maxX, b.maxX);
  a.maxY = Math.max(a.maxY, b.maxY);
}

function shiftedBounds(
  b: Bounds,
  x: number,
  y: number
): Bounds {
  return {
    minX: b.minX + x,
    minY: b.minY + y,
    maxX: b.maxX + x,
    maxY: b.maxY + y,
    width: b.width,
    height: b.height
  };
}

function assertFiniteBounds(
  b: Bounds,
  label: string
): void {
  if (
    !Number.isFinite(b.minX) ||
    !Number.isFinite(b.minY) ||
    !Number.isFinite(b.maxX) ||
    !Number.isFinite(b.maxY) ||
    b.maxX < b.minX ||
    b.maxY < b.minY
  ) {
    throw new Error(
      `Hedgehog: invalid bounds ${label}`
    );
  }
}

function assertCanvas(
  b: Bounds,
  label: string
): void {
  assertFiniteBounds(b, label);

  if (
    b.minX < -CANVAS_LIMIT ||
    b.maxX > CANVAS_LIMIT ||
    b.minY < -CANVAS_LIMIT ||
    b.maxY > CANVAS_LIMIT
  ) {
    throw new Error(
      "Hedgehog: silhouette outside safe canvas; " +
      `${label}, ` +
      `bounds=${JSON.stringify(b)}`
    );
  }
}

// ============================================================
// Interval arithmetic
// ============================================================

function interval(
  a: number,
  b = a
): Interval {
  return {
    lo: Math.min(a, b),
    hi: Math.max(a, b)
  };
}

function iadd(
  a: Interval,
  b: Interval
): Interval {
  return {
    lo: a.lo + b.lo,
    hi: a.hi + b.hi
  };
}

function ineg(a: Interval): Interval {
  return {
    lo: -a.hi,
    hi: -a.lo
  };
}

function imul(
  a: Interval,
  b: Interval
): Interval {
  const values = [
    a.lo * b.lo,
    a.lo * b.hi,
    a.hi * b.lo,
    a.hi * b.hi
  ];

  return {
    lo: Math.min(...values),
    hi: Math.max(...values)
  };
}

function ihull(
  a: Interval,
  b: Interval
): Interval {
  return {
    lo: Math.min(a.lo, b.lo),
    hi: Math.max(a.hi, b.hi)
  };
}

function iabsMax(a: Interval): number {
  return Math.max(
    Math.abs(a.lo),
    Math.abs(a.hi)
  );
}

function iscale(
  a: Interval,
  k: number
): Interval {
  return imul(a, interval(k));
}

function isin(a: Interval): Interval {
  if (a.hi - a.lo >= TAU) {
    return interval(-1, 1);
  }

  let lo = Math.min(
    Math.sin(a.lo),
    Math.sin(a.hi)
  );

  let hi = Math.max(
    Math.sin(a.lo),
    Math.sin(a.hi)
  );

  const start = Math.ceil(
    (a.lo - Math.PI / 2) / Math.PI
  );

  const end = Math.floor(
    (a.hi - Math.PI / 2) / Math.PI
  );

  for (let k = start; k <= end; k++) {
    const value = k % 2 === 0 ? 1 : -1;

    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
  }

  return interval(lo, hi);
}

function icos(a: Interval): Interval {
  return isin(
    iadd(a, interval(Math.PI / 2))
  );
}

function imid(
  a: Interval,
  b: Interval
): Interval {
  return iscale(iadd(a, b), 0.5);
}

function ivmid(
  a: IntervalVec,
  b: IntervalVec
): IntervalVec {
  return {
    x: imid(a.x, b.x),
    y: imid(a.y, b.y)
  };
}

function includeIntervalPoint(
  b: Bounds,
  p: IntervalVec,
  pad = 0
): void {
  b.minX = Math.min(
    b.minX,
    p.x.lo - pad
  );

  b.maxX = Math.max(
    b.maxX,
    p.x.hi + pad
  );

  b.minY = Math.min(
    b.minY,
    p.y.lo - pad
  );

  b.maxY = Math.max(
    b.maxY,
    p.y.hi + pad
  );
}

function includeCubicHull(
  b: Bounds,
  p0: IntervalVec,
  p1: IntervalVec,
  p2: IntervalVec,
  p3: IntervalVec,
  pad: number,
  depth: number
): void {
  if (depth <= 0) {
    includeIntervalPoint(b, p0, pad);
    includeIntervalPoint(b, p1, pad);
    includeIntervalPoint(b, p2, pad);
    includeIntervalPoint(b, p3, pad);

    return;
  }

  const a = ivmid(p0, p1);
  const c = ivmid(p1, p2);
  const e = ivmid(p2, p3);

  const d = ivmid(a, c);
  const f = ivmid(c, e);

  const m = ivmid(d, f);

  includeCubicHull(
    b,
    p0, a, d, m,
    pad,
    depth - 1
  );

  includeCubicHull(
    b,
    m, f, e, p3,
    pad,
    depth - 1
  );
}

// ============================================================
// Paint utilities
// ============================================================

function solid(color: string): Fill {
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
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      stops: stops.map(([position, color]) => ({
        position,
        color
      }))
    }
  };
}

function outline(
  thickness: number = WEIGHT.outer,
  color: string = COLOR.ink
): Stroke {
  return {
    color,
    thickness,
    cap: "round",
    join: "round"
  };
}

// ============================================================
// Original quill geometry
// ============================================================

function quillContour(
  length: number,
  width: number,
  sweep = 0
): Point[] {
  const w = width;
  const l = length;

  return anchors([
    [
      -w * 0.54, 3,
      -92,
      w * 0.24,
      l * 0.25
    ],
    [
      -w * 0.43, -l * 0.48,
      -68,
      l * 0.18,
      l * 0.15
    ],
    [
      sweep, -l,
      0,
      1.8,
      2.1
    ],
    [
      w * 0.39, -l * 0.49,
      65,
      l * 0.15,
      l * 0.19
    ],
    [
      w * 0.54, 3,
      91,
      l * 0.25,
      w * 0.24
    ],
    [
      0, 9,
      180,
      w * 0.30,
      w * 0.30
    ]
  ]);
}

// ============================================================
// Original motion functions
// ============================================================

function bodyLoad(frame: number): number {
  const f = wrap(frame);

  const breathing =
    0.013 *
    Math.sin(TAU * f / BASE * 2) +
    0.005 *
    Math.sin(TAU * f / BASE);

  const gather =
    -0.072 * bump(f, 28, 49, 60);

  const extend =
    0.066 * bump(f, 51, 68, 87);

  const recovery =
    -0.037 * bump(f, 79, 89, 104) +
     0.018 * bump(f, 98, 110, 125) -
     0.008 * bump(f, 119, 130, 145);

  const second =
    -0.043 * bump(f, 171, 187, 198) +
     0.045 * bump(f, 191, 207, 224) -
     0.018 * bump(f, 219, 229, 245);

  return (
    1 +
    breathing +
    gather +
    extend +
    recovery +
    second
  );
}

function sniff(frame: number): number {
  const f = wrap(frame);

  return (
    0.93 * bump(f, 56, 61, 67) +
    1.00 * bump(f, 69, 74, 81) +
    0.65 * bump(f, 83, 87, 94) +

    0.82 * bump(f, 199, 204, 210) +
    0.56 * bump(f, 212, 217, 224)
  );
}

function quillMotion(
  frame: number,
  delay: number
): number {
  const f = wrap(frame);

  const primary =
    0.75 * bump(
      f,
      54 + delay,
      65 + delay,
      83 + delay
    );

  const recoil =
    0.85 * damped(
      f,
      70 + delay,
      55,
      2.6,
      2.0
    );

  const secondary =
    0.62 * bump(
      f,
      193 + delay,
      202 + delay,
      217 + delay
    );

  const secondaryRecoil =
    0.48 * damped(
      f,
      207 + delay,
      42,
      2.1,
      2.2
    );

  const breathing =
    0.085 *
    Math.sin(TAU * f / BASE * 2) *
    Math.cos(delay * 0.14);

  return (
    primary +
    recoil +
    secondary +
    secondaryRecoil +
    breathing
  );
}

type BlinkEvent = {
  start: number;
  prepare: number;
  narrow: number;
  closed: number;
  release: number;
  reopen: number;
  end: number;
};

const BLINKS: BlinkEvent[] = [
  {
    start: 39,
    prepare: 42,
    narrow: 45,
    closed: 47,
    release: 49,
    reopen: 55,
    end: 60
  },
  {
    start: 136,
    prepare: 139,
    narrow: 143,
    closed: 145,
    release: 148,
    reopen: 154,
    end: 160
  },
  {
    start: 241,
    prepare: 244,
    narrow: 247,
    closed: 249,
    release: 250,
    reopen: 256,
    end: 262
  }
];

function blinkAperture(frame: number): number {
  const f = wrap(frame);

  for (const e of BLINKS) {
    if (f < e.start || f > e.end) {
      continue;
    }

    if (f <= e.prepare) {
      return lerp(
        1,
        1.045,
        smoothstep(
          (f - e.start) /
          (e.prepare - e.start)
        )
      );
    }

    if (f <= e.narrow) {
      return lerp(
        1.045,
        0.68,
        smoothstep(
          (f - e.prepare) /
          (e.narrow - e.prepare)
        )
      );
    }

    if (f <= e.closed) {
      const t =
        (f - e.narrow) /
        (e.closed - e.narrow);

      return lerp(
        0.68,
        0.055,
        Math.pow(t, 1.4)
      );
    }

    if (f <= e.release) {
      return 0.055;
    }

    if (f <= e.reopen) {
      const t =
        (f - e.release) /
        (e.reopen - e.release);

      return lerp(
        0.055,
        0.94,
        1 - Math.pow(1 - t, 2.4)
      );
    }

    return lerp(
      0.94,
      1,
      smootherstep(
        (f - e.reopen) /
        (e.end - e.reopen)
      )
    );
  }

  return 1;
}

// ============================================================
// Easing evaluation
// ============================================================

function bezierUnit(
  t: number,
  p1: number,
  p2: number
): number {
  const u = 1 - t;

  return (
    3 * u * u * t * p1 +
    3 * u * t * t * p2 +
    t * t * t
  );
}

function cubicEase(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  let lo = 0;
  let hi = 1;

  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;

    const x =
      bezierUnit(mid, x1, x2);

    if (x < t) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bezierUnit(
    (lo + hi) * 0.5,
    y1,
    y2
  );
}

function evaluateEase(
  t: number,
  easing: Keyframe["easing"]
): number {
  const u = clamp(t, 0, 1);

  if (Array.isArray(easing)) {
    return cubicEase(
      u,
      easing[0],
      easing[1],
      easing[2],
      easing[3]
    );
  }

  switch (easing) {
    case "hold":
      return u >= 1 ? 1 : 0;

    case "ease-in":
      return cubicEase(
        u, 0.42, 0, 1, 1
      );

    case "ease-out":
      return cubicEase(
        u, 0, 0, 0.58, 1
      );

    case "ease":
      return cubicEase(
        u, 0.25, 0.1, 0.25, 1
      );

    case "smooth":
    case "ease-in-out":
      return cubicEase(
        u, 0.42, 0, 0.58, 1
      );

    default:
      return u;
  }
}

// ============================================================
// Character builder
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  void pal;

  const groups =
    scene.groups ?? (scene.groups = []);

  const shapes =
    scene.shapes ?? (scene.shapes = []);

  const animations =
    scene.animations ?? (scene.animations = []);

  const tracks: TrackSpec[] = [];

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  const dark = theme === "dark";

  const groupMap =
    new Map<string, Group>();

  const shapeMap =
    new Map<string, ShapeSpec>();

  const trackMap =
    new Map<string, TrackSpec>();

  const existingIds = new Set<string>([
    ...groups.map(g => g.id),
    ...shapes.map(s => s.id)
  ]);

  const id = (name: string): string =>
    `hedgehog-${name}`;

  function reserve(name: string): void {
    if (existingIds.has(name)) {
      throw new Error(
        `Hedgehog: duplicate object id ${name}`
      );
    }

    existingIds.add(name);
  }

  function g(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): string {
    const target = id(name);

    reserve(target);

    const node: Group = {
      id: target,
      parent,
      x,
      y,
      ...extra
    };

    groups.push(node);
    groupMap.set(target, node);

    return target;
  }

  function pushShape(
    name: string,
    shape: Omit<ShapeSpec, "id">
  ): string {
    const target = id(name);

    reserve(target);

    const spec: ShapeSpec = {
      ...shape,
      id: target
    };

    shapes.push(spec);
    shapeMap.set(target, spec);

    return target;
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string | Fill,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return pushShape(name, {
      parent,
      type: "ellipse",
      x,
      y,
      width,
      height,

      fill:
        typeof fill === "string"
          ? solid(fill)
          : fill,

      ...extra
    });
  }

  function path(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    fill: string | Fill,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return pushShape(name, {
      parent,
      type: "polygon",
      x,
      y,
      points,
      closed: true,

      fill:
        typeof fill === "string"
          ? solid(fill)
          : fill,

      ...extra
    });
  }

  function line(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color = COLOR.ink as string,
    thickness: number = WEIGHT.detail,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return pushShape(name, {
      parent,
      type: "polygon",
      x,
      y,
      points,
      closed: false,
      stroke: outline(thickness, color),
      ...extra
    });
  }

  // ==========================================================
  // Animation emission
  // ==========================================================

  function addTrack(
    target: string,
    property: Property,
    keyframes: Keyframe[]
  ): void {
    const label =
      `${target}.${property}`;

    // r3: reject malformed path references before emission.
    if (
      target.includes("#p") &&
      !VERTEX_TARGET_PATTERN.test(target)
    ) {
      throw new Error(
        "Hedgehog: invalid path vertex reference; " +
        `target=${target}; ` +
        "expected <shapeId>#p<subpathIndex>_<pointIndex>"
      );
    }

    if (trackMap.has(label)) {
      throw new Error(
        `Hedgehog: duplicate track ${label}`
      );
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Hedgehog: insufficient keyframes ${label}`
      );
    }

    const track: TrackSpec = {
      target,
      property,
      keyframes
    };

    tracks.push(track);
    trackMap.set(label, track);
  }

  function tr(
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void {
    const mapped =
      new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const outputFrame = clamp(
        Math.round(f * duration / BASE),
        0,
        duration
      );

      mapped.set(outputFrame, {
        frame: outputFrame,
        value: round(value),
        easing: easing ?? EASE.smooth
      });
    }

    const result =
      [...mapped.values()].sort(
        (a, b) => a.frame - b.frame
      );

    addTrack(
      target,
      property,
      result
    );
  }

  function sampled(
    target: string,
    property: Property,
    fn: (frame: number) => number,
    step = 1
  ): void {
    const keyframes: Keyframe[] = [];

    const first = round(fn(0));

    for (
      let frame = 0;
      frame < duration;
      frame += step
    ) {
      keyframes.push({
        frame,

        value: round(
          fn(frame * BASE / duration)
        ),

        easing: EASE.linear
      });
    }

    keyframes.push({
      frame: duration,
      value: first,
      easing: EASE.linear
    });

    addTrack(
      target,
      property,
      keyframes
    );
  }

  function vertexTrack(
    target: string,
    index: number,
    property: VertexProperty,
    fn: (frame: number) => number
  ): void {
    // r3: every animated vertex belongs to subpath zero.
    sampled(
      vertexTarget(target, index, 0),
      property,
      fn,
      2
    );
  }

  // ==========================================================
  // Hierarchy
  // ==========================================================

  const placement = g(
    "placement",
    "root",
    0,
    0
  );

  const shadow = g(
    "shadow",
    placement,
    -5,
    FLOOR
  );

  const body = g(
    "body",
    placement,
    -5,
    FLOOR
  );

  const material = g(
    "material",
    body,
    0,
    0
  );

  const back = g(
    "back",
    material,
    -9,
    -82
  );

  const rearFeet = g(
    "rear-feet",
    body,
    0,
    0
  );

  const chest = g(
    "chest",
    material,
    12,
    -62
  );

  const face = g(
    "face",
    material,
    25,
    -99
  );

  const earFar = g(
    "ear-far",
    face,
    29,
    -33
  );

  const earNear = g(
    "ear-near",
    face,
    -27,
    -31
  );

  const muzzle = g(
    "muzzle",
    face,
    32,
    23
  );

  const nose = g(
    "nose",
    muzzle,
    30,
    -5
  );

  const pawL = g(
    "paw-L",
    material,
    -19,
    -40
  );

  const pawR = g(
    "paw-R",
    material,
    44,
    -39
  );

  const footL = g(
    "foot-L",
    body,
    -29,
    -8
  );

  const footR = g(
    "foot-R",
    body,
    43,
    -8
  );

  // ==========================================================
  // Ground shadow
  // ==========================================================

  const shadowColor = dark
    ? "#08050B"
    : "#69504A";

  oval(
    "shadow-ambient",
    shadow,
    0,
    2,
    174,
    25,
    shadowColor,
    {
      z: 0,
      opacity: dark ? 0.29 : 0.11
    }
  );

  oval(
    "shadow-middle",
    shadow,
    1,
    1,
    142,
    17,
    shadowColor,
    {
      z: 1,
      opacity: dark ? 0.26 : 0.13
    }
  );

  oval(
    "shadow-contact",
    shadow,
    5,
    0,
    104,
    9,
    shadowColor,
    {
      z: 2,
      opacity: dark ? 0.30 : 0.16
    }
  );

  // ==========================================================
  // Far feet
  // ==========================================================

  for (const [suffix, x] of [
    ["L", -50],
    ["R", 24]
  ] as const) {
    oval(
      `rear-foot-${suffix}`,
      rearFeet,
      x,
      -9,
      31,
      17,

      paint(
        -8, -7,
        9, 8,
        [
          [0, COLOR.pawBase],
          [1, COLOR.pawShadow]
        ]
      ),

      {
        z: 10,
        stroke: outline(WEIGHT.inner)
      }
    );
  }

  // ==========================================================
  // Continuous dorsal silhouette
  // ==========================================================

  const backContour = curve(
    -71,
    42,
    [
      [-84, 25, -88, 5, -84, -17],
      [-80, -39, -65, -58, -46, -68],
      [-28, -80, -7, -82, 12, -76],
      [35, -71, 55, -55, 66, -37],
      [78, -18, 84, 7, 77, 31],
      [72, 53, 58, 69, 36, 75],
      [15, 82, -13, 81, -37, 74],
      [-54, 69, -66, 57, -71, 42]
    ]
  );

  path(
    "back-core",
    back,
    0,
    0,
    backContour,

    paint(
      -48, -65,
      51, 70,
      [
        [0.00, COLOR.quillLight],
        [0.24, COLOR.quillMiddle],
        [0.58, COLOR.quillBase],
        [1.00, COLOR.quillDeep]
      ]
    ),

    {
      z: 30,
      stroke: outline()
    }
  );

  path(
    "back-underside",
    back,
    0,
    0,

    curve(
      -80,
      17,
      [
        [-55, 36, -29, 47, 0, 45],
        [31, 45, 55, 30, 78, 13],
        [78, 37, 62, 64, 37, 74],
        [12, 83, -21, 80, -43, 71],
        [-66, 61, -77, 39, -80, 17]
      ]
    ),

    paint(
      0, 10,
      5, 80,
      [
        [0, COLOR.quillBase],
        [1, COLOR.quillDeep]
      ]
    ),

    {
      z: 31,
      opacity: 0.82
    }
  );

  // ==========================================================
  // Original outer quills
  // ==========================================================

  const outerQuills: QuillSpec[] = [
    {
      x: -54, y: -45,
      angle: -51,
      length: 34, width: 31,
      delay: 9, tone: 0.30,
      amplitude: 7.1
    },
    {
      x: -33, y: -59,
      angle: -30,
      length: 36, width: 32,
      delay: 6, tone: 0.56,
      amplitude: 8.4
    },
    {
      x: -8, y: -63,
      angle: -12,
      length: 35, width: 34,
      delay: 3, tone: 0.70,
      amplitude: 9.0
    },
    {
      x: 18, y: -60,
      angle: 15,
      length: 32, width: 31,
      delay: 0, tone: 0.63,
      amplitude: 8.1
    },
    {
      x: 42, y: -45,
      angle: 36,
      length: 29, width: 29,
      delay: 2, tone: 0.46,
      amplitude: 6.8
    },
    {
      x: 61, y: -22,
      angle: 64,
      length: 27, width: 29,
      delay: 5, tone: 0.30,
      amplitude: 6.5
    },
    {
      x: -71, y: -23,
      angle: -73,
      length: 32, width: 30,
      delay: 12, tone: 0.37,
      amplitude: 8.0
    },
    {
      x: -76, y: 4,
      angle: -96,
      length: 29, width: 32,
      delay: 15, tone: 0.24,
      amplitude: 8.7
    },
    {
      x: -71, y: 30,
      angle: -119,
      length: 29, width: 31,
      delay: 18, tone: 0.12,
      amplitude: 7.5
    },
    {
      x: -55, y: 51,
      angle: -137,
      length: 25, width: 29,
      delay: 21, tone: 0.05,
      amplitude: 6.3
    },
    {
      x: -32, y: 64,
      angle: -157,
      length: 18, width: 29,
      delay: 24, tone: 0.02,
      amplitude: 4.6
    }
  ];

  // ==========================================================
  // Original middle quills
  // ==========================================================

  const middleQuills: QuillSpec[] = [
    {
      x: -47, y: 33,
      angle: -67,
      length: 38, width: 32,
      delay: 18, tone: 0.12,
      amplitude: 5.2
    },
    {
      x: -26, y: 42,
      angle: -55,
      length: 36, width: 32,
      delay: 21, tone: 0.19,
      amplitude: 4.6
    },
    {
      x: -44, y: 7,
      angle: -54,
      length: 43, width: 35,
      delay: 13, tone: 0.42,
      amplitude: 6.7
    },
    {
      x: -17, y: 14,
      angle: -42,
      length: 43, width: 36,
      delay: 11, tone: 0.45,
      amplitude: 6.1
    },
    {
      x: 9, y: 20,
      angle: -24,
      length: 36, width: 33,
      delay: 12, tone: 0.26,
      amplitude: 4.9
    },
    {
      x: -31, y: -21,
      angle: -43,
      length: 42, width: 37,
      delay: 7, tone: 0.67,
      amplitude: 7.2
    },
    {
      x: -3, y: -16,
      angle: -27,
      length: 43, width: 36,
      delay: 5, tone: 0.80,
      amplitude: 6.6
    },
    {
      x: 24, y: -13,
      angle: -4,
      length: 39, width: 35,
      delay: 3, tone: 0.59,
      amplitude: 5.8
    }
  ];

  const quillBounds: Array<{
    spec: QuillSpec;
    sweep: number;
    points: Point[];
  }> = [];

  function addQuill(
    q: QuillSpec,
    index: number,
    outer: boolean
  ): void {
    const prefix =
      outer
        ? "quill-outer"
        : "quill-middle";

    const name =
      `${prefix}-${index}`;

    const parent = g(
      name,
      back,
      q.x,
      q.y,
      {
        rotation: q.angle
      }
    );

    const sweep =
      outer
        ? -2.8 + (index % 3) * 1.5
        : -4.5 + (index % 3) * 1.3;

    const points = quillContour(
      q.length,
      q.width,
      sweep
    );

    const tipColor = mix(
      COLOR.quillMiddle,
      COLOR.quillTip,
      q.tone
    );

    const midColor = mix(
      COLOR.quillBase,
      COLOR.quillLight,
      q.tone * 0.74
    );

    const baseColor = mix(
      COLOR.quillDeep,
      COLOR.quillBase,
      q.tone * 0.45
    );

    const z =
      outer
        ? 20 + index * 0.6
        : 40 + index * 2;

    const shape = path(
      `${name}-shell`,
      parent,
      0,
      0,
      points,

      paint(
        sweep - 5,
        -q.length,
        6,
        8,
        [
          [0.00, tipColor],
          [0.24, midColor],
          [0.68, COLOR.quillBase],
          [1.00, baseColor]
        ]
      ),

      {
        z,
        stroke: outline(
          outer
            ? WEIGHT.outer
            : WEIGHT.inner
        )
      }
    );

    const ridgePoints: Point[] = [
      tangent(
        -q.width * 0.12,
        -4,
        -99,
        0,
        q.length * 0.22
      ),

      smooth(
        sweep - 1.4,
        -q.length * 0.55,
        -94,
        q.length * 0.16
      ),

      tangent(
        sweep - 0.6,
        -q.length * 0.86,
        -91,
        q.length * 0.11,
        0
      )
    ];

    const ridge = line(
      `${name}-ridge`,
      parent,
      0,
      0,
      ridgePoints,

      mix(
        COLOR.quillLight,
        COLOR.quillGlint,
        q.tone
      ),

      outer ? 1.7 : 2.0,

      {
        z: z + 0.2,
        opacity: outer ? 0.40 : 0.62
      }
    );

    if (!outer && q.tone > 0.58) {
      const gleam = line(
        `${name}-edge-glint`,
        parent,
        0,
        0,

        curve(
          -q.width * 0.34,
          -q.length * 0.40,
          [
            [
              -q.width * 0.33,
              -q.length * 0.51,
              sweep - 3.8,
              -q.length * 0.68,
              sweep - 2.3,
              -q.length * 0.75
            ]
          ],
          false
        ),

        COLOR.quillGlint,
        WEIGHT.hairline,

        {
          z: z + 0.3,
          opacity: 0.42
        }
      );

      sampled(
        gleam,
        "opacity",
        f => clamp(
          0.42 +
            0.12 * quillMotion(f, q.delay),
          0.12,
          0.72
        ),
        2
      );
    }

    const motion = (f: number): number =>
      quillMotion(f, q.delay);

    const lagged = (f: number): number =>
      quillMotion(f - 3, q.delay);

    sampled(
      parent,
      "rotation",
      f =>
        q.angle +
        q.amplitude * motion(f),
      2
    );

    sampled(
      parent,
      "scaleY",
      f =>
        1 +
        0.032 * motion(f) +
        0.014 * lagged(f),
      2
    );

    sampled(
      parent,
      "scaleX",
      f => 1 - 0.018 * motion(f),
      2
    );

    // Original tip motion.
    // Targets resolve to subpath 0, points 1, 2 and 3.

    for (const [vertex, influence] of [
      [1, 0.38],
      [2, 1.00],
      [3, 0.46]
    ] as const) {
      const p = points[vertex];

      vertexTrack(
        shape,
        vertex,
        "x",
        f =>
          p.x +
          3.8 * influence * lagged(f)
      );

      vertexTrack(
        shape,
        vertex,
        "y",
        f =>
          p.y -
          1.9 * influence * lagged(f)
      );
    }

    // Original ridge motion.
    // Targets resolve to subpath 0, points 1 and 2.

    for (const [vertex, influence] of [
      [1, 0.52],
      [2, 0.86]
    ] as const) {
      const p = ridgePoints[vertex];

      vertexTrack(
        ridge,
        vertex,
        "x",
        f =>
          p.x +
          3.8 * influence * lagged(f)
      );

      vertexTrack(
        ridge,
        vertex,
        "y",
        f =>
          p.y -
          1.9 * influence * lagged(f)
      );
    }

    quillBounds.push({
      spec: q,
      sweep,
      points
    });
  }

  outerQuills.forEach(
    (q, i) => addQuill(q, i, true)
  );

  middleQuills.forEach(
    (q, i) => addQuill(q, i, false)
  );

  // ==========================================================
  // Fur collar
  // ==========================================================

  path(
    "collar",
    face,
    0,
    0,

    curve(
      -43,
      -32,
      [
        [-54, -16, -55, 5, -47, 24],
        [-40, 42, -25, 56, -6, 59],
        [14, 62, 38, 52, 47, 34],
        [57, 16, 54, -8, 39, -23],
        [25, -38, 4, -44, -17, -42],
        [-27, -42, -38, -38, -43, -32]
      ]
    ),

    paint(
      -25, -35,
      25, 50,
      [
        [0, COLOR.quillMiddle],
        [0.48, COLOR.quillBase],
        [1, COLOR.quillShadow]
      ]
    ),

    {
      z: 65,
      stroke: outline(WEIGHT.inner)
    }
  );

  // ==========================================================
  // Belly
  // ==========================================================

  const bellyContour = curve(
    -43,
    -25,
    [
      [-54, -12, -54, 8, -44, 24],
      [-34, 43, -12, 53, 10, 53],
      [33, 54, 52, 44, 59, 25],
      [67, 7, 62, -18, 45, -30],
      [26, -44, -2, -46, -22, -39],
      [-32, -36, -39, -32, -43, -25]
    ]
  );

  path(
    "belly-base",
    chest,
    0,
    0,
    bellyContour,

    paint(
      -19, -39,
      31, 54,
      [
        [0.00, COLOR.skinLight],
        [0.38, COLOR.skinMiddle],
        [1.00, COLOR.skinShadow]
      ]
    ),

    {
      z: 68,
      stroke: outline()
    }
  );

  path(
    "belly-ivory",
    chest,
    0,
    0,

    curve(
      -29,
      -16,
      [
        [-37, -4, -36, 13, -27, 27],
        [-17, 40, -3, 44, 12, 44],
        [29, 44, 45, 35, 49, 19],
        [53, 5, 48, -12, 37, -20],
        [25, -29, 7, -31, -9, -28],
        [-18, -26, -25, -22, -29, -16]
      ]
    ),

    paint(
      -10, -27,
      25, 44,
      [
        [0.00, COLOR.bellyLight],
        [0.55, COLOR.bellyBase],
        [1.00, COLOR.bellyShadow]
      ]
    ),

    {
      z: 69
    }
  );

  path(
    "belly-reflected-light",
    chest,
    0,
    0,

    curve(
      -20,
      29,
      [
        [-4, 36, 18, 38, 35, 26],
        [29, 37, 20, 41, 7, 41],
        [-5, 41, -15, 36, -20, 29]
      ]
    ),

    COLOR.skinGlow,

    {
      z: 70,
      opacity: 0.32
    }
  );

  // ==========================================================
  // Feet
  // ==========================================================

  for (const [suffix, parent, scale] of [
    ["L", footL, 1],
    ["R", footR, 0.90]
  ] as const) {
    path(
      `foot-${suffix}-shell`,
      parent,
      0,
      0,

      curve(
        -19 * scale,
        1,
        [
          [
            -22 * scale, -6,
            -15 * scale, -14,
            -5 * scale, -15
          ],
          [
            5 * scale, -16,
            18 * scale, -11,
            22 * scale, -4
          ],
          [
            26 * scale, 3,
            18 * scale, 8,
            7 * scale, 8
          ],
          [
            -5 * scale, 8,
            -16 * scale, 8,
            -19 * scale, 1
          ]
        ]
      ),

      paint(
        -10, -14,
        12, 9,
        [
          [0.00, COLOR.pawLight],
          [0.44, COLOR.pawBase],
          [1.00, COLOR.pawShadow]
        ]
      ),

      {
        z: 72,
        stroke: outline(WEIGHT.inner)
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `foot-${suffix}-toe-${i}`,
        parent,
        (-1 + i * 7) * scale,
        2,

        curve(
          0,
          -3,
          [
            [1.1, -1.7, 1.2, 0.2, 0.5, 2.1]
          ],
          false
        ),

        COLOR.ink,
        WEIGHT.hairline,

        {
          z: 73,
          opacity: 0.62
        }
      );
    }

    oval(
      `foot-${suffix}-glow`,
      parent,
      -5,
      -8,
      16 * scale,
      3.5,
      COLOR.skinGlow,

      {
        z: 73,
        opacity: 0.32,
        rotation: -7
      }
    );
  }

  // ==========================================================
  // Rounded ears
  // ==========================================================

  function addEar(
    suffix: string,
    parent: string,
    near: boolean
  ): void {
    const scale =
      near ? 1 : 0.82;

    const earPoints = curve(
      -14 * scale,
      14 * scale,
      [
        [
          -25 * scale, 4 * scale,
          -25 * scale, -14 * scale,
          -14 * scale, -22 * scale
        ],
        [
          -3 * scale, -30 * scale,
          12 * scale, -27 * scale,
          19 * scale, -15 * scale
        ],
        [
          26 * scale, -3 * scale,
          18 * scale, 11 * scale,
          7 * scale, 17 * scale
        ],
        [
          -1 * scale, 22 * scale,
          -9 * scale, 19 * scale,
          -14 * scale, 14 * scale
        ]
      ]
    );

    const z = near ? 78 : 75;

    path(
      `ear-${suffix}-outer`,
      parent,
      0,
      0,
      earPoints,

      paint(
        -12, -23,
        11, 17,
        [
          [0, COLOR.skinLight],
          [0.52, COLOR.skinMiddle],
          [1, COLOR.skinShadow]
        ]
      ),

      {
        z,
        stroke: outline(WEIGHT.outer)
      }
    );

    path(
      `ear-${suffix}-inner`,
      parent,
      0,
      0,

      curve(
        -10 * scale,
        8 * scale,
        [
          [
            -17 * scale, 0,
            -17 * scale, -12 * scale,
            -8 * scale, -17 * scale
          ],
          [
            0, -22 * scale,
            10 * scale, -18 * scale,
            13 * scale, -10 * scale
          ],
          [
            16 * scale, -1 * scale,
            10 * scale, 8 * scale,
            3 * scale, 11 * scale
          ],
          [
            -2 * scale, 13 * scale,
            -7 * scale, 12 * scale,
            -10 * scale, 8 * scale
          ]
        ]
      ),

      paint(
        -8, -17,
        8, 12,
        [
          [0, COLOR.earLight],
          [0.48, COLOR.earInner],
          [1, COLOR.earShadow]
        ]
      ),

      {
        z: z + 0.1,
        stroke: outline(
          WEIGHT.hairline,
          COLOR.earShadow
        )
      }
    );

    line(
      `ear-${suffix}-rim-glow`,
      parent,
      0,
      0,

      curve(
        -16 * scale,
        -6 * scale,
        [
          [
            -17 * scale, -13 * scale,
            -10 * scale, -20 * scale,
            -4 * scale, -21 * scale
          ]
        ],
        false
      ),

      COLOR.skinGlow,
      2.0,

      {
        z: z + 0.2,
        opacity: 0.67
      }
    );
  }

  addEar("far", earFar, false);
  addEar("near", earNear, true);

  // ==========================================================
  // Face silhouette
  // ==========================================================

  const faceContour = curve(
    -38,
    -27,
    [
      [-26, -40, -10, -45, 8, -42],
      [27, -40, 42, -29, 48, -13],
      [54, 1, 54, 10, 63, 15],
      [70, 19, 76, 22, 74, 29],
      [71, 39, 53, 45, 38, 48],
      [20, 55, -2, 57, -22, 48],
      [-40, 40, -49, 24, -48, 7],
      [-48, -9, -45, -20, -38, -27]
    ]
  );

  path(
    "face-shell",
    face,
    0,
    0,
    faceContour,

    paint(
      -28, -37,
      39, 51,
      [
        [0.00, COLOR.skinGlow],
        [0.26, COLOR.skinLight],
        [0.60, COLOR.skinMiddle],
        [1.00, COLOR.skinShadow]
      ]
    ),

    {
      z: 80,
      stroke: outline()
    }
  );

  path(
    "face-mask",
    face,
    0,
    0,

    curve(
      -36,
      10,
      [
        [-31, -1, -21, -4, -9, 4],
        [0, 10, 8, 12, 17, 6],
        [30, -2, 40, 0, 49, 11],
        [54, 19, 64, 20, 68, 27],
        [63, 38, 43, 44, 27, 47],
        [8, 51, -12, 48, -24, 37],
        [-34, 29, -40, 19, -36, 10]
      ]
    ),

    paint(
      -17, 3,
      34, 48,
      [
        [0.00, COLOR.bellyLight],
        [0.56, COLOR.bellyBase],
        [1.00, COLOR.bellyShadow]
      ]
    ),

    {
      z: 81
    }
  );

  path(
    "forehead-sheen",
    face,
    0,
    0,

    curve(
      -28,
      -23,
      [
        [-17, -35, 5, -36, 18, -28],
        [24, -24, 17, -20, 9, -22],
        [-4, -27, -17, -22, -24, -18],
        [-29, -15, -32, -19, -28, -23]
      ]
    ),

    COLOR.skinGlow,

    {
      z: 82,
      opacity: 0.59
    }
  );

  for (const [i, x, y, rotation] of [
    [0, -32, -14, -22],
    [1, -35, -5, -17],
    [2, -28, -25, -29]
  ] as const) {
    line(
      `face-fur-detail-${i}`,
      face,
      x,
      y,

      curve(
        -3,
        1,
        [
          [-1, -1.5, 2.5, -2, 5, -1]
        ],
        false
      ),

      COLOR.skinShadow,
      WEIGHT.hairline,

      {
        z: 83,
        opacity: 0.52,
        rotation
      }
    );
  }

  // ==========================================================
  // Cheeks
  // ==========================================================

  oval(
    "cheek-near-soft",
    face,
    -24,
    24,
    25,
    14,

    paint(
      0, 0,
      13, 0,
      [
        [0, COLOR.blush],
        [0.75, COLOR.blushLight],
        [1, COLOR.bellyBase]
      ],
      "radial"
    ),

    {
      z: 84,
      opacity: 0.74,
      rotation: -10
    }
  );

  oval(
    "cheek-near-core",
    face,
    -24,
    24,
    15,
    7.5,
    COLOR.blush,

    {
      z: 85,
      opacity: 0.30,
      rotation: -10
    }
  );

  oval(
    "cheek-far",
    face,
    39,
    17,
    15,
    8.5,
    COLOR.blush,

    {
      z: 84,
      opacity: 0.46,
      rotation: 15
    }
  );

  for (const [i, x, y, size] of [
    [0, -16, 26, 2.2],
    [1, -10, 24, 1.6],
    [2, -12, 30, 1.8]
  ] as const) {
    oval(
      `freckle-${i}`,
      face,
      x,
      y,
      size,
      size,
      COLOR.skinShadow,

      {
        z: 86,
        opacity: 0.58
      }
    );
  }

  // ==========================================================
  // Muzzle and nose
  // ==========================================================

  path(
    "muzzle-shell",
    muzzle,
    0,
    0,

    curve(
      -15,
      -7,
      [
        [-5, -13, 9, -13, 20, -10],
        [29, -8, 36, -5, 37, 2],
        [39, 11, 25, 17, 13, 17],
        [0, 19, -12, 16, -18, 9],
        [-23, 3, -21, -3, -15, -7]
      ]
    ),

    paint(
      -7, -12,
      22, 17,
      [
        [0.00, COLOR.bellyLight],
        [0.42, COLOR.skinGlow],
        [1.00, COLOR.bellyShadow]
      ]
    ),

    {
      z: 88
    }
  );

  line(
    "muzzle-bridge-glow",
    muzzle,
    0,
    0,

    curve(
      2,
      -7,
      [
        [10, -10, 17, -8, 22, -6]
      ],
      false
    ),

    COLOR.white,
    2.7,

    {
      z: 89,
      opacity: 0.54
    }
  );

  line(
    "muzzle-philtrum",
    muzzle,
    25,
    4,

    curve(
      0,
      -2,
      [
        [0.5, 1.5, -0.5, 4, -3, 6]
      ],
      false
    ),

    COLOR.ink,
    1.7,

    {
      z: 90
    }
  );

  line(
    "smile-near",
    muzzle,
    0,
    0,

    curve(
      22,
      10,
      [
        [17, 16, 9, 15, 5, 10],
        [4, 9, 3, 8, 3, 7]
      ],
      false
    ),

    COLOR.ink,
    2.3,

    {
      z: 90
    }
  );

  line(
    "smile-far",
    muzzle,
    0,
    0,

    curve(
      22,
      10,
      [
        [26, 13, 30, 11, 31, 8]
      ],
      false
    ),

    COLOR.ink,
    1.8,

    {
      z: 90
    }
  );

  const noseContour = curve(
    -12,
    -5,
    [
      [-12, -11, -5, -14, 2, -13],
      [11, -12, 16, -7, 15, -1],
      [14, 5, 6, 11, 1, 11],
      [-5, 11, -12, 2, -12, -5]
    ]
  );

  path(
    "nose-shell",
    nose,
    0,
    0,
    noseContour,

    paint(
      -7, -12,
      9, 11,
      [
        [0.00, COLOR.noseLight],
        [0.28, COLOR.noseMiddle],
        [0.66, COLOR.noseDeep],
        [1.00, COLOR.eyeDeep]
      ]
    ),

    {
      z: 93,
      stroke: outline(
        WEIGHT.inner,
        COLOR.inkDark
      )
    }
  );

  oval(
    "nose-glint",
    nose,
    -4,
    -7,
    10,
    5.1,
    COLOR.white,

    {
      z: 94,
      opacity: 0.82,
      rotation: -18
    }
  );

  oval(
    "nose-glint-dot",
    nose,
    3,
    -8,
    3,
    2.8,
    COLOR.white,

    {
      z: 94,
      opacity: 0.53
    }
  );

  line(
    "nose-reflection",
    nose,
    0,
    0,

    curve(
      -3,
      6,
      [
        [0, 8, 5, 7, 8, 4]
      ],
      false
    ),

    COLOR.noseLight,
    1.4,

    {
      z: 94,
      opacity: 0.54
    }
  );

  // ==========================================================
  // Eyes
  // ==========================================================

  const eyeNodes: Array<{
    open: string;
    closed: string;
    shine: string[];
    brow: string;
    x: number;
    y: number;
    scale: number;
  }> = [];

  function addEye(
    suffix: string,
    x: number,
    y: number,
    size: number
  ): void {
    const eyeRoot = g(
      `eye-${suffix}`,
      face,
      x,
      y
    );

    const open = g(
      `eye-${suffix}-open`,
      eyeRoot,
      0,
      0
    );

    const closed = g(
      `eye-${suffix}-closed`,
      eyeRoot,
      0,
      2,
      {
        opacity: 0
      }
    );

    const brow = g(
      `brow-${suffix}`,
      face,
      x,
      y - 20 * size
    );

    oval(
      `eye-${suffix}-rim`,
      open,
      0,
      0,
      18.5 * size,
      25.5 * size,
      COLOR.skinShadow,

      {
        z: 95,
        opacity: 0.43
      }
    );

    oval(
      `eye-${suffix}-shell`,
      open,
      0,
      0,
      15.8 * size,
      23.5 * size,

      paint(
        -5 * size,
        -10 * size,
        5 * size,
        11 * size,
        [
          [0.00, COLOR.eyeMiddle],
          [0.40, COLOR.eyeDeep],
          [0.80, COLOR.eyeDeep],
          [1.00, COLOR.eyeMiddle]
        ]
      ),

      {
        z: 96,
        stroke: outline(
          1.5,
          COLOR.inkDark
        )
      }
    );

    const shine: string[] = [];

    shine.push(
      oval(
        `eye-${suffix}-shine`,
        open,
        -3.2 * size,
        -5.6 * size,
        6.4 * size,
        7.8 * size,
        COLOR.white,

        {
          z: 97,
          rotation: -16
        }
      )
    );

    shine.push(
      oval(
        `eye-${suffix}-dot`,
        open,
        3.1 * size,
        1.0 * size,
        2.9 * size,
        3.0 * size,
        COLOR.white,

        {
          z: 97,
          opacity: 0.83
        }
      )
    );

    shine.push(
      line(
        `eye-${suffix}-reflection`,
        open,
        0,
        0,

        curve(
          -3.8 * size,
          7.8 * size,
          [
            [
              -1.4 * size,
              10.1 * size,
              3.0 * size,
              9.6 * size,
              4.9 * size,
              6.5 * size
            ]
          ],
          false
        ),

        COLOR.eyeReflection,
        1.65 * size,

        {
          z: 97,
          opacity: 0.62
        }
      )
    );

    line(
      `eye-${suffix}-lid`,
      closed,
      0,
      0,

      curve(
        -7.8 * size,
        -1.5 * size,
        [
          [
            -4.4 * size,
            3.4 * size,
            3.4 * size,
            4.1 * size,
            7.8 * size,
            -1.3 * size
          ]
        ],
        false
      ),

      COLOR.inkDark,
      2.8 * size,

      {
        z: 98
      }
    );

    line(
      `brow-${suffix}-arc`,
      brow,
      0,
      0,

      curve(
        -6.5 * size,
        1.0,
        [
          [
            -3.5 * size,
            -2.9 * size,
            3.0 * size,
            -3.5 * size,
            6.3 * size,
            -0.6
          ]
        ],
        false
      ),

      COLOR.ink,
      2.1 * size,

      {
        z: 98,
        opacity: 0.76
      }
    );

    eyeNodes.push({
      open,
      closed,
      shine,
      brow,
      x,
      y: y - 20 * size,
      scale: size
    });
  }

  addEye("near", -14, 2, 1.0);
  addEye("far", 28, -1, 0.83);

  // ==========================================================
  // Forepaws
  // ==========================================================

  function addPaw(
    suffix: string,
    parent: string,
    side: number
  ): void {
    const near = side < 0;

    const scale =
      near ? 1.0 : 0.88;

    path(
      `paw-${suffix}-shell`,
      parent,
      0,
      0,

      curve(
        -11 * scale,
        -12 * scale,
        [
          [
            -4 * scale, -17 * scale,
            8 * scale, -15 * scale,
            12 * scale, -6 * scale
          ],
          [
            16 * scale, 3 * scale,
            12 * scale, 15 * scale,
            4 * scale, 19 * scale
          ],
          [
            -3 * scale, 23 * scale,
            -12 * scale, 20 * scale,
            -15 * scale, 11 * scale
          ],
          [
            -18 * scale, 1 * scale,
            -16 * scale, -7 * scale,
            -11 * scale, -12 * scale
          ]
        ]
      ),

      paint(
        -10, -15,
        11, 20,
        [
          [0, COLOR.pawLight],
          [0.46, COLOR.pawBase],
          [1, COLOR.pawShadow]
        ]
      ),

      {
        z: 101,
        stroke: outline(WEIGHT.inner)
      }
    );

    path(
      `paw-${suffix}-light`,
      parent,
      0,
      0,

      curve(
        -9 * scale,
        -7 * scale,
        [
          [
            -7 * scale, -12 * scale,
            -1 * scale, -13 * scale,
            3 * scale, -9 * scale
          ],
          [
            5 * scale, -5 * scale,
            -1 * scale, 3 * scale,
            -6 * scale, 3 * scale
          ],
          [
            -11 * scale, 3 * scale,
            -11 * scale, -3 * scale,
            -9 * scale, -7 * scale
          ]
        ]
      ),

      COLOR.skinGlow,

      {
        z: 102,
        opacity: 0.31
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `paw-${suffix}-toe-${i}`,
        parent,
        (-4 + i * 6) * scale,
        15 * scale,

        curve(
          0,
          -2.4,
          [
            [0.8, -1, 1.0, 1, 0.4, 2.7]
          ],
          false
        ),

        COLOR.ink,
        WEIGHT.hairline,

        {
          z: 103,
          opacity: 0.59
        }
      );
    }
  }

  addPaw("L", pawL, -1);
  addPaw("R", pawR, 1);

  // ==========================================================
  // Original body motion
  // ==========================================================

  const load = (f: number): number =>
    bodyLoad(f);

  sampled(
    material,
    "scaleY",
    load
  );

  sampled(
    material,
    "scaleX",
    f => Math.pow(load(f), -0.58)
  );

  sampled(
    body,
    "x",
    f =>
      -5 +
      1.8 * Math.sin(TAU * f / BASE) +
      2.6 * bump(wrap(f), 49, 69, 98) +
      1.8 * bump(wrap(f), 190, 209, 238)
  );

  sampled(
    back,
    "rotation",
    f =>
      -0.9 * Math.sin(TAU * f / BASE) -
      2.5 * bump(wrap(f), 58, 77, 105) +
      1.5 * damped(wrap(f), 83, 47, 2.1, 2.2) -
      1.6 * bump(wrap(f), 200, 218, 244)
  );

  sampled(
    back,
    "x",
    f =>
      -9 -
      1.8 * bump(wrap(f), 58, 78, 109) -
      1.1 * bump(wrap(f), 200, 219, 245)
  );

  // ==========================================================
  // Original head motion
  // ==========================================================

  tr(
    face,
    "rotation",
    [
      [0, 0],
      [26, -1.2, EASE.anticipate],
      [46, -3.8, EASE.anticipate],
      [52, -4.4, EASE.release],

      [65, 3.2, EASE.settle],
      [77, 1.9, EASE.smooth],
      [92, -1.7, EASE.release],
      [107, 0.9, EASE.settle],
      [125, 0],

      [160, -0.8],
      [185, -2.5, EASE.anticipate],
      [193, -3.0, EASE.release],
      [206, 2.6, EASE.settle],
      [220, 1.0],
      [231, -1.1, EASE.release],
      [249, 0.2],
      [270, 0],
      [BASE, 0]
    ]
  );

  sampled(
    face,
    "x",
    f =>
      25 -
      2.0 * bump(wrap(f), 28, 49, 59) +
      4.2 * bump(wrap(f), 51, 72, 95) +
      2.4 * bump(wrap(f), 191, 210, 233)
  );

  sampled(
    face,
    "y",
    f =>
      -99 +
      2.4 * bump(wrap(f), 29, 49, 60) -
      2.7 * bump(wrap(f), 53, 69, 90) -
      1.4 * bump(wrap(f), 194, 208, 229)
  );

  // ==========================================================
  // Original nose twitch / sniff
  // ==========================================================

  sampled(
    muzzle,
    "x",
    f =>
      32 +
      1.85 * sniff(f) +
      0.7 * bump(wrap(f), 51, 72, 96)
  );

  sampled(
    muzzle,
    "y",
    f => 23 - 0.85 * sniff(f)
  );

  sampled(
    muzzle,
    "scaleX",
    f => 1 + 0.035 * sniff(f)
  );

  sampled(
    muzzle,
    "scaleY",
    f => 1 - 0.025 * sniff(f)
  );

  sampled(
    nose,
    "x",
    f => 30 + 1.8 * sniff(f - 1)
  );

  sampled(
    nose,
    "y",
    f => -5 - 2.4 * sniff(f - 1)
  );

  sampled(
    nose,
    "rotation",
    f =>
      -7.0 * sniff(f - 1) +
      1.8 * damped(
        wrap(f),
        86,
        16,
        1.8,
        2.0
      )
  );

  sampled(
    nose,
    "scaleX",
    f => 1 + 0.065 * sniff(f - 1)
  );

  sampled(
    nose,
    "scaleY",
    f => 1 - 0.085 * sniff(f - 1)
  );

  // ==========================================================
  // Original ear follow-through
  // ==========================================================

  tr(
    earNear,
    "rotation",
    [
      [0, 0],
      [42, -1.5, EASE.anticipate],
      [60, 0.5, EASE.release],
      [77, 5.8, EASE.settle],
      [90, -3.1, EASE.release],
      [102, 1.6, EASE.settle],
      [120, 0],

      [181, -1.4],
      [210, 4.0, EASE.release],
      [223, -1.8, EASE.settle],
      [246, 0],
      [BASE, 0]
    ]
  );

  tr(
    earFar,
    "rotation",
    [
      [0, 0],
      [51, 0],
      [68, -2.6, EASE.release],
      [84, 3.4, EASE.settle],
      [98, -1.2],
      [120, 0],

      [198, 0],
      [216, 2.8, EASE.release],
      [231, -0.9],
      [252, 0],
      [BASE, 0]
    ]
  );

  // ==========================================================
  // Original paw and foot motion
  // ==========================================================

  for (const [parent, side, baseY] of [
    [pawL, -1, -40],
    [pawR, 1, -39]
  ] as const) {
    sampled(
      parent,
      "rotation",
      f =>
        side * (
          2.1 *
          Math.sin(TAU * f / BASE) +

          6.8 * bump(
            wrap(f),
            47,
            69,
            101
          ) +

          3.2 * bump(
            wrap(f),
            190,
            211,
            239
          )
        )
    );

    sampled(
      parent,
      "y",
      f =>
        baseY -
        2.3 * bump(
          wrap(f),
          48,
          70,
          101
        ) -
        1.3 * bump(
          wrap(f),
          193,
          211,
          237
        )
    );
  }

  for (const parent of [footL, footR]) {
    sampled(
      parent,
      "scaleX",
      f =>
        1 +
        (1 - bodyLoad(f)) * 0.28
    );
  }

  // ==========================================================
  // Original shadow animation
  // ==========================================================

  sampled(
    shadow,
    "scaleX",
    f =>
      1 +
      (1 - bodyLoad(f)) * 0.52
  );

  sampled(
    shadow,
    "scaleY",
    f =>
      1 +
      (1 - bodyLoad(f)) * 0.19
  );

  sampled(
    shadow,
    "x",
    f =>
      -5 +
      0.9 * Math.sin(TAU * f / BASE) +
      1.3 * bump(
        wrap(f),
        49,
        69,
        98
      )
  );

  // ==========================================================
  // Original blink animation
  // ==========================================================

  for (const eye of eyeNodes) {
    const aperture = (f: number): number =>
      blinkAperture(f);

    const closedOpacity = (
      f: number
    ): number =>
      1 - smoothstep(
        (aperture(f) - 0.065) / 0.20
      );

    sampled(
      eye.open,
      "scaleY",
      f => Math.max(
        0.055,
        aperture(f)
      )
    );

    sampled(
      eye.open,
      "scaleX",
      f =>
        1 +
        0.075 *
        (1 - Math.min(1, aperture(f)))
    );

    sampled(
      eye.open,
      "y",
      f =>
        2.0 *
        (1 - Math.min(1, aperture(f)))
    );

    sampled(
      eye.open,
      "opacity",
      f => 1 - closedOpacity(f)
    );

    sampled(
      eye.closed,
      "opacity",
      closedOpacity
    );

    sampled(
      eye.closed,
      "scaleX",
      f =>
        1 +
        0.04 *
        (1 - Math.min(1, aperture(f)))
    );

    for (const target of eye.shine) {
      const baseOpacity =
        shapeMap.get(target)?.opacity ?? 1;

      sampled(
        target,
        "opacity",
        f =>
          baseOpacity *
          smoothstep(
            (aperture(f) - 0.22) / 0.48
          )
      );
    }

    sampled(
      eye.brow,
      "y",
      f =>
        eye.y -

        1.8 * eye.scale *
        bump(wrap(f), 41, 62, 94) -

        1.2 * eye.scale *
        bump(wrap(f), 185, 204, 231) +

        0.75 *
        (1 - Math.min(1, aperture(f)))
    );
  }

  // ==========================================================
  // Structural validation
  // ==========================================================

  const validVertexProperties =
    new Set<string>([
      "x",
      "y",
      "rotation",
      "inDistance",
      "outDistance"
    ]);

  let validatedVertexTrackCount = 0;

  for (const track of tracks) {
    const label =
      `${track.target}.${track.property}`;

    // r3: parse both subpath and point indices.
    //
    // Capture 1: shape ID
    // Capture 2: subpath index
    // Capture 3: point index

    const vertex =
      track.target.match(
        VERTEX_TARGET_PATTERN
      );

    if (vertex) {
      const targetShape =
        shapeMap.get(vertex[1]);

      const subpathIndex =
        Number(vertex[2]);

      const pointIndex =
        Number(vertex[3]);

      if (!targetShape) {
        throw new Error(
          `Hedgehog: missing vertex shape ${label}`
        );
      }

      if (targetShape.type !== "polygon") {
        throw new Error(
          `Hedgehog: vertex target is not a polygon ${label}`
        );
      }

      const point = resolveVertex(
        targetShape,
        subpathIndex,
        pointIndex
      );

      if (!point?.cubic) {
        throw new Error(
          `Hedgehog: invalid cubic vertex ${label}`
        );
      }

      if (
        !validVertexProperties.has(
          track.property
        )
      ) {
        throw new Error(
          `Hedgehog: unsupported vertex property ${label}`
        );
      }

      if (
        track.property === "inDistance" &&
        point.cubic.distance !== undefined
      ) {
        throw new Error(
          `Hedgehog: mirrored vertex inDistance ${label}`
        );
      }

      // Verify that the parsed address reconstructs
      // exactly the canonical writer-compatible address.

      const canonicalTarget = vertexTarget(
        targetShape.id,
        pointIndex,
        subpathIndex
      );

      if (canonicalTarget !== track.target) {
        throw new Error(
          `Hedgehog: noncanonical vertex reference ${label}`
        );
      }

      validatedVertexTrackCount++;

    } else if (track.target.includes("#p")) {
      throw new Error(
        "Hedgehog: malformed path vertex target; " +
        `target=${track.target}; ` +
        "expected <shapeId>#p<subpathIndex>_<pointIndex>"
      );

    } else if (
      !groupMap.has(track.target) &&
      !shapeMap.has(track.target)
    ) {
      throw new Error(
        `Hedgehog: missing animation target ${label}`
      );
    }

    const keys = track.keyframes;

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Hedgehog: incomplete loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||
      Math.abs(first.value - last.value) >
        0.00001
    ) {
      throw new Error(
        `Hedgehog: mismatched loop endpoints ${label}`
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
          `Hedgehog: invalid frame order ${label}`
        );
      }

      previous = key.frame;

      if (
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Hedgehog: invalid numeric key ${label}`
        );
      }

      if (
        track.property === "opacity" &&
        (key.value < 0 || key.value > 1)
      ) {
        throw new Error(
          `Hedgehog: invalid opacity ${label}`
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
          `Hedgehog: invalid scale ${label}`
        );
      }

      if (
        (
          track.property === "inDistance" ||
          track.property === "outDistance"
        ) &&
        key.value < 0
      ) {
        throw new Error(
          `Hedgehog: negative handle ${label}`
        );
      }

      if (Array.isArray(key.easing)) {
        const [x1, y1, x2, y2] =
          key.easing;

        if (
          x1 < 0 || x1 > 1 ||
          x2 < 0 || x2 > 1 ||
          y1 < 0 || y1 > 1 ||
          y2 < 0 || y2 > 1 ||
          y1 > y2
        ) {
          throw new Error(
            `Hedgehog: unsupported envelope easing ${label}`
          );
        }
      } else if (
        key.easing !== undefined &&
        key.easing !== "linear" &&
        key.easing !== "hold" &&
        key.easing !== "ease" &&
        key.easing !== "ease-in" &&
        key.easing !== "ease-out" &&
        key.easing !== "ease-in-out" &&
        key.easing !== "smooth"
      ) {
        throw new Error(
          `Hedgehog: unsupported envelope easing ${label}`
        );
      }
    }
  }

  // ==========================================================
  // r3: vertex address regression
  // ==========================================================
  //
  // Every quill retains:
  //   shell: 3 vertices * 2 properties = 6 tracks
  //   ridge: 2 vertices * 2 properties = 4 tracks
  //
  // 19 quills * 10 tracks = 190 vertex tracks.
  //
  // Verify the complete set rather than checking only
  // the first vertex mentioned in the reported error.

  const expectedVertexTrackCount =
    (outerQuills.length + middleQuills.length) * 10;

  if (
    validatedVertexTrackCount !==
    expectedVertexTrackCount
  ) {
    throw new Error(
      "Hedgehog: unexpected vertex track count; " +
      `expected=${expectedVertexTrackCount}, ` +
      `actual=${validatedVertexTrackCount}`
    );
  }

  function assertQuillVertexTracks(
    prefix: string,
    count: number
  ): void {
    for (let i = 0; i < count; i++) {
      const shell =
        id(`${prefix}-${i}-shell`);

      const ridge =
        id(`${prefix}-${i}-ridge`);

      for (const pointIndex of [1, 2, 3]) {
        const target =
          vertexTarget(shell, pointIndex, 0);

        for (const property of [
          "x", "y"
        ] as const) {
          if (
            !trackMap.has(
              `${target}.${property}`
            )
          ) {
            throw new Error(
              "Hedgehog: missing shell vertex track; " +
              `${target}.${property}`
            );
          }
        }
      }

      for (const pointIndex of [1, 2]) {
        const target =
          vertexTarget(ridge, pointIndex, 0);

        for (const property of [
          "x", "y"
        ] as const) {
          if (
            !trackMap.has(
              `${target}.${property}`
            )
          ) {
            throw new Error(
              "Hedgehog: missing ridge vertex track; " +
              `${target}.${property}`
            );
          }
        }
      }
    }
  }

  assertQuillVertexTracks(
    "quill-outer",
    outerQuills.length
  );

  assertQuillVertexTracks(
    "quill-middle",
    middleQuills.length
  );

  const reportedVertex = vertexTarget(
    id("quill-outer-0-shell"),
    1,
    0
  );

  if (
    reportedVertex !==
      "hedgehog-quill-outer-0-shell#p0_1" ||
    !trackMap.has(`${reportedVertex}.x`) ||
    !trackMap.has(`${reportedVertex}.y`)
  ) {
    throw new Error(
      "Hedgehog: reported vertex address regression"
    );
  }

  // ==========================================================
  // Geometry evaluation
  // ==========================================================

  function valueAt(
    target: string,
    property: Property,
    frame: number,
    fallback: number
  ): number {
    const track =
      trackMap.get(`${target}.${property}`);

    if (!track) {
      return fallback;
    }

    const keys = track.keyframes;

    if (frame <= keys[0].frame) {
      return keys[0].value ?? fallback;
    }

    const last =
      keys[keys.length - 1];

    if (frame >= last.frame) {
      return last.value ?? fallback;
    }

    let lo = 0;
    let hi = keys.length - 1;

    while (hi - lo > 1) {
      const mid =
        (lo + hi) >> 1;

      if (keys[mid].frame <= frame) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const a = keys[lo];
    const b = keys[hi];

    const t =
      (frame - a.frame) /
      (b.frame - a.frame);

    return lerp(
      a.value ?? fallback,
      b.value ?? fallback,
      evaluateEase(t, a.easing)
    );
  }

  function animatedPoints(
    target: string,
    frame: number
  ): Point[] {
    const shape =
      shapeMap.get(target);

    if (!shape?.points) {
      throw new Error(
        `Hedgehog: missing contour ${target}`
      );
    }

    return shape.points.map(
      (p, i): Point => {
        // r3: lookup uses the same canonical address
        // that was emitted by vertexTrack().

        const vertex =
          vertexTarget(target, i, 0);

        if (!p.cubic) {
          return {
            ...p,
            x: valueAt(
              vertex, "x", frame, p.x
            ),
            y: valueAt(
              vertex, "y", frame, p.y
            )
          };
        }

        return {
          ...p,

          x: valueAt(
            vertex, "x", frame, p.x
          ),

          y: valueAt(
            vertex, "y", frame, p.y
          ),

          cubic: {
            ...p.cubic
          }
        };
      }
    );
  }

  function groupMatrix(
    target: string,
    frame: number,
    cache: Map<string, Matrix>
  ): Matrix {
    if (target === "root") {
      return matrix();
    }

    const cached = cache.get(target);

    if (cached) {
      return cached;
    }

    const node =
      groupMap.get(target);

    if (!node) {
      throw new Error(
        `Hedgehog: missing parent ${target}`
      );
    }

    const local = matrix(
      valueAt(
        target, "x", frame, node.x
      ),

      valueAt(
        target, "y", frame, node.y
      ),

      valueAt(
        target,
        "rotation",
        frame,
        node.rotation ?? 0
      ),

      valueAt(
        target,
        "scaleX",
        frame,
        node.scaleX ?? 1
      ),

      valueAt(
        target,
        "scaleY",
        frame,
        node.scaleY ?? 1
      )
    );

    const result =
      node.parent
        ? multiply(
            groupMatrix(
              node.parent,
              frame,
              cache
            ),
            local
          )
        : local;

    cache.set(target, result);

    return result;
  }

  function shapeMatrix(
    shape: ShapeSpec,
    frame: number,
    cache: Map<string, Matrix>
  ): Matrix {
    const target = shape.id;

    const local = matrix(
      valueAt(
        target, "x", frame, shape.x
      ),

      valueAt(
        target, "y", frame, shape.y
      ),

      valueAt(
        target,
        "rotation",
        frame,
        shape.rotation ?? 0
      ),

      valueAt(
        target,
        "scaleX",
        frame,
        shape.scaleX ?? 1
      ),

      valueAt(
        target,
        "scaleY",
        frame,
        shape.scaleY ?? 1
      )
    );

    return shape.parent
      ? multiply(
          groupMatrix(
            shape.parent,
            frame,
            cache
          ),
          local
        )
      : local;
  }

  // ==========================================================
  // Exact per-pose bounds
  // ==========================================================

  function exactShapeBounds(
    shape: ShapeSpec,
    frame: number,
    cache: Map<string, Matrix>
  ): Bounds {
    const result = emptyBounds();

    const m = shapeMatrix(
      shape,
      frame,
      cache
    );

    const stroke =
      shape.stroke?.thickness ?? 0;

    const padX = Math.max(
      stroke * 0.60,
      stroke * 0.5 *
        Math.hypot(m.xx, m.xy)
    );

    const padY = Math.max(
      stroke * 0.60,
      stroke * 0.5 *
        Math.hypot(m.yx, m.yy)
    );

    if (shape.type === "ellipse") {
      const width = valueAt(
        shape.id,
        "width",
        frame,
        shape.width ?? 0
      );

      const height = valueAt(
        shape.id,
        "height",
        frame,
        shape.height ?? 0
      );

      const rx = width * 0.5;
      const ry = height * 0.5;

      const center = transform(
        m,
        v(
          shape.pathX ?? 0,
          shape.pathY ?? 0
        )
      );

      const ex = Math.hypot(
        m.xx * rx,
        m.xy * ry
      );

      const ey = Math.hypot(
        m.yx * rx,
        m.yy * ry
      );

      includePoint(
        result,
        center,
        ex + padX,
        ey + padY
      );

      return finishBounds(result);
    }

    if (
      shape.type !== "polygon" ||
      !shape.points?.length
    ) {
      throw new Error(
        `Hedgehog: unsupported bounds geometry ${shape.id}`
      );
    }

    const points = animatedPoints(
      shape.id,
      frame
    );

    const count =
      shape.closed === false
        ? points.length - 1
        : points.length;

    for (let i = 0; i < count; i++) {
      const local = cubicControls(
        points[i],
        points[(i + 1) % points.length]
      );

      const a = transform(m, local[0]);
      const b = transform(m, local[1]);
      const c = transform(m, local[2]);
      const d = transform(m, local[3]);

      const parameters = [
        0,
        1,

        ...cubicExtrema(
          a.x, b.x, c.x, d.x
        ),

        ...cubicExtrema(
          a.y, b.y, c.y, d.y
        )
      ];

      for (const t of parameters) {
        includePoint(
          result,
          cubicAt(a, b, c, d, t),
          padX,
          padY
        );
      }
    }

    return finishBounds(result);
  }

  const allShapes =
    [...shapeMap.values()];

  const silhouetteShapes = [
    id("back-core"),
    id("belly-base"),
    id("face-shell"),
    id("nose-shell"),
    id("ear-near-outer"),
    id("ear-far-outer"),
    id("foot-L-shell"),
    id("foot-R-shell"),

    ...outerQuills.map(
      (_, i) => id(`quill-outer-${i}-shell`)
    ),

    ...middleQuills.map(
      (_, i) => id(`quill-middle-${i}-shell`)
    )
  ].map(target => {
    const shape = shapeMap.get(target);

    if (!shape) {
      throw new Error(
        `Hedgehog: missing silhouette ${target}`
      );
    }

    return shape;
  });

  function boundsAt(
    frame: number,
    targets: ShapeSpec[] = silhouetteShapes
  ): Bounds {
    const result = emptyBounds();

    const cache =
      new Map<string, Matrix>();

    for (const shape of targets) {
      includeBounds(
        result,
        exactShapeBounds(
          shape,
          frame,
          cache
        )
      );
    }

    return finishBounds(result);
  }

  // ==========================================================
  // Continuous-time envelope evaluation
  // ==========================================================

  type IntervalTransform = {
    x: Interval;
    y: Interval;
    sx: Interval;
    sy: Interval;
    cos: Interval;
    sin: Interval;
  };

  type EnvelopeContext = {
    start: number;
    end: number;
    values: Map<string, Interval>;
    transforms: Map<string, IntervalTransform>;
  };

  function rangeAt(
    target: string,
    property: Property,
    fallback: number,
    ctx: EnvelopeContext
  ): Interval {
    const label =
      `${target}.${property}`;

    const cached =
      ctx.values.get(label);

    if (cached) {
      return cached;
    }

    const track =
      trackMap.get(label);

    if (!track) {
      const result =
        interval(fallback);

      ctx.values.set(
        label,
        result
      );

      return result;
    }

    let result = interval(
      valueAt(
        target,
        property,
        ctx.start,
        fallback
      ),

      valueAt(
        target,
        property,
        ctx.end,
        fallback
      )
    );

    const keys = track.keyframes;

    let lo = 0;
    let hi = keys.length;

    while (lo < hi) {
      const mid = (lo + hi) >> 1;

      if (keys[mid].frame <= ctx.start) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }

    for (
      let i = lo;
      i < keys.length &&
        keys[i].frame < ctx.end;
      i++
    ) {
      const key = keys[i];

      result = ihull(
        result,
        interval(key.value ?? fallback)
      );
    }

    result = {
      lo: result.lo - 1e-8,
      hi: result.hi + 1e-8
    };

    ctx.values.set(
      label,
      result
    );

    return result;
  }

  function transformRange(
    node: Group | ShapeSpec,
    ctx: EnvelopeContext
  ): IntervalTransform {
    const cached =
      ctx.transforms.get(node.id);

    if (cached) {
      return cached;
    }

    const rotation = iscale(
      rangeAt(
        node.id,
        "rotation",
        node.rotation ?? 0,
        ctx
      ),
      DEG
    );

    const result: IntervalTransform = {
      x: rangeAt(
        node.id,
        "x",
        node.x,
        ctx
      ),

      y: rangeAt(
        node.id,
        "y",
        node.y,
        ctx
      ),

      sx: rangeAt(
        node.id,
        "scaleX",
        node.scaleX ?? 1,
        ctx
      ),

      sy: rangeAt(
        node.id,
        "scaleY",
        node.scaleY ?? 1,
        ctx
      ),

      cos: icos(rotation),
      sin: isin(rotation)
    };

    ctx.transforms.set(
      node.id,
      result
    );

    return result;
  }

  function applyIntervalTransform(
    p: IntervalVec,
    t: IntervalTransform
  ): IntervalVec {
    const px = imul(p.x, t.sx);
    const py = imul(p.y, t.sy);

    return {
      x: iadd(
        t.x,
        iadd(
          imul(px, t.cos),
          ineg(imul(py, t.sin))
        )
      ),

      y: iadd(
        t.y,
        iadd(
          imul(px, t.sin),
          imul(py, t.cos)
        )
      )
    };
  }

  function transformChain(
    shape: ShapeSpec,
    ctx: EnvelopeContext
  ): IntervalTransform[] {
    const chain: IntervalTransform[] = [
      transformRange(shape, ctx)
    ];

    let parent = shape.parent;

    while (parent && parent !== "root") {
      const node =
        groupMap.get(parent);

      if (!node) {
        throw new Error(
          `Hedgehog: missing envelope parent ${parent}`
        );
      }

      chain.push(
        transformRange(node, ctx)
      );

      parent = node.parent;
    }

    return chain;
  }

  function applyChain(
    p: IntervalVec,
    chain: IntervalTransform[]
  ): IntervalVec {
    let result = p;

    for (const transform of chain) {
      result = applyIntervalTransform(
        result,
        transform
      );
    }

    return result;
  }

  function strokeEnvelope(
    shape: ShapeSpec,
    chain: IntervalTransform[]
  ): number {
    const stroke =
      shape.stroke?.thickness ?? 0;

    if (stroke === 0) {
      return 0;
    }

    let scale = 1;

    for (const t of chain) {
      scale *= Math.max(
        iabsMax(t.sx),
        iabsMax(t.sy)
      );
    }

    return Math.max(
      stroke * 0.60,
      stroke * 0.5 * scale
    );
  }

  function vertexRange(
    shape: ShapeSpec,
    index: number,
    ctx: EnvelopeContext
  ): IntervalVec {
    const p = shape.points![index];

    // r3: interval geometry uses canonical vertex IDs.
    // This preserves the r2 bounds calculation exactly.

    const target =
      vertexTarget(shape.id, index, 0);

    return {
      x: rangeAt(
        target,
        "x",
        p.x,
        ctx
      ),

      y: rangeAt(
        target,
        "y",
        p.y,
        ctx
      )
    };
  }

  function controlRange(
    shape: ShapeSpec,
    index: number,
    incoming: boolean,
    ctx: EnvelopeContext
  ): IntervalVec {
    const point =
      shape.points![index];

    const position =
      vertexRange(shape, index, ctx);

    const cubic = point.cubic;

    if (!cubic) {
      return position;
    }

    const rotation = incoming
      ? cubic.inRotation ??
        cubic.rotation + 180
      : cubic.rotation;

    const distance = incoming
      ? cubic.inDistance ??
        cubic.distance ??
        0
      : cubic.outDistance ??
        cubic.distance ??
        0;

    const handle = polar(
      rotation,
      distance
    );

    return {
      x: iadd(
        position.x,
        interval(handle.x)
      ),

      y: iadd(
        position.y,
        interval(handle.y)
      )
    };
  }

  function continuousShapeBounds(
    shape: ShapeSpec,
    ctx: EnvelopeContext,
    spatialDepth: number
  ): Bounds {
    const result = emptyBounds();

    const chain = transformChain(
      shape,
      ctx
    );

    const pad = strokeEnvelope(
      shape,
      chain
    );

    if (shape.type === "ellipse") {
      const rx = iscale(
        rangeAt(
          shape.id,
          "width",
          shape.width ?? 0,
          ctx
        ),
        0.5
      );

      const ry = iscale(
        rangeAt(
          shape.id,
          "height",
          shape.height ?? 0,
          ctx
        ),
        0.5
      );

      const p: IntervalVec = {
        x: iadd(
          interval(shape.pathX ?? 0),
          interval(
            -iabsMax(rx),
            iabsMax(rx)
          )
        ),

        y: iadd(
          interval(shape.pathY ?? 0),
          interval(
            -iabsMax(ry),
            iabsMax(ry)
          )
        )
      };

      includeIntervalPoint(
        result,
        applyChain(p, chain),
        pad
      );

      return finishBounds(result);
    }

    if (
      shape.type !== "polygon" ||
      !shape.points?.length
    ) {
      throw new Error(
        `Hedgehog: unsupported continuous geometry ${shape.id}`
      );
    }

    const points = shape.points;

    const count =
      shape.closed === false
        ? points.length - 1
        : points.length;

    for (let i = 0; i < count; i++) {
      const j =
        (i + 1) % points.length;

      const p0 = applyChain(
        vertexRange(shape, i, ctx),
        chain
      );

      const p1 = applyChain(
        controlRange(
          shape,
          i,
          false,
          ctx
        ),
        chain
      );

      const p2 = applyChain(
        controlRange(
          shape,
          j,
          true,
          ctx
        ),
        chain
      );

      const p3 = applyChain(
        vertexRange(shape, j, ctx),
        chain
      );

      includeCubicHull(
        result,
        p0,
        p1,
        p2,
        p3,
        pad,
        spatialDepth
      );
    }

    return finishBounds(result);
  }

  // ==========================================================
  // Complete motion envelope — retained from r2
  // ==========================================================

  const discreteEnvelope = emptyBounds();

  for (
    let frame = 0;
    frame <= duration;
    frame++
  ) {
    includeBounds(
      discreteEnvelope,
      boundsAt(frame, allShapes)
    );
  }

  finishBounds(discreteEnvelope);

  assertFiniteBounds(
    discreteEnvelope,
    "discrete envelope"
  );

  const continuousEnvelope =
    emptyBounds();

  includeBounds(
    continuousEnvelope,
    discreteEnvelope
  );

  const ENVELOPE_TOLERANCE = 0.08;
  const MAX_TEMPORAL_DEPTH = 3;
  const SPATIAL_DEPTH = 3;

  function intervalIsNearKnownEnvelope(
    b: Bounds
  ): boolean {
    return (
      b.minX >=
        discreteEnvelope.minX -
        ENVELOPE_TOLERANCE &&

      b.maxX <=
        discreteEnvelope.maxX +
        ENVELOPE_TOLERANCE &&

      b.minY >=
        discreteEnvelope.minY -
        ENVELOPE_TOLERANCE &&

      b.maxY <=
        discreteEnvelope.maxY +
        ENVELOPE_TOLERANCE
    );
  }

  function accumulateContinuousEnvelope(
    start: number,
    end: number,
    depth: number,
    targets: ShapeSpec[]
  ): void {
    const ctx: EnvelopeContext = {
      start,
      end,
      values:
        new Map<string, Interval>(),
      transforms:
        new Map<string, IntervalTransform>()
    };

    const needsSubdivision: ShapeSpec[] = [];

    for (const shape of targets) {
      const b = continuousShapeBounds(
        shape,
        ctx,
        SPATIAL_DEPTH
      );

      if (
        depth >= MAX_TEMPORAL_DEPTH ||
        intervalIsNearKnownEnvelope(b)
      ) {
        includeBounds(
          continuousEnvelope,
          b
        );
      } else {
        needsSubdivision.push(shape);
      }
    }

    if (
      needsSubdivision.length === 0
    ) {
      return;
    }

    const mid =
      (start + end) * 0.5;

    accumulateContinuousEnvelope(
      start,
      mid,
      depth + 1,
      needsSubdivision
    );

    accumulateContinuousEnvelope(
      mid,
      end,
      depth + 1,
      needsSubdivision
    );
  }

  for (
    let frame = 0;
    frame < duration;
    frame++
  ) {
    accumulateContinuousEnvelope(
      frame,
      frame + 1,
      0,
      allShapes
    );
  }

  finishBounds(continuousEnvelope);

  assertFiniteBounds(
    continuousEnvelope,
    "continuous envelope"
  );

  // ==========================================================
  // Minimal constant placement correction — retained from r2
  // ==========================================================

  const safeLimit =
    CANVAS_LIMIT - SAFETY_MARGIN;

  function minimalOffset(
    min: number,
    max: number,
    axis: string
  ): number {
    const lower =
      -safeLimit - min;

    const upper =
      safeLimit - max;

    if (lower > upper) {
      throw new Error(
        "Hedgehog: motion envelope cannot fit " +
        "by translation alone; " +
        `axis=${axis}, ` +
        `min=${min.toFixed(5)}, ` +
        `max=${max.toFixed(5)}`
      );
    }

    if (lower > 0) {
      return (
        Math.ceil(lower * 100000) /
        100000
      );
    }

    if (upper < 0) {
      return (
        Math.floor(upper * 100000) /
        100000
      );
    }

    return 0;
  }

  const offsetX = minimalOffset(
    continuousEnvelope.minX,
    continuousEnvelope.maxX,
    "x"
  );

  const offsetY = minimalOffset(
    continuousEnvelope.minY,
    continuousEnvelope.maxY,
    "y"
  );

  const placementNode =
    groupMap.get(placement);

  if (!placementNode) {
    throw new Error(
      "Hedgehog: missing placement group"
    );
  }

  placementNode.x = offsetX;
  placementNode.y = offsetY;

  const correctedEnvelope = shiftedBounds(
    continuousEnvelope,
    offsetX,
    offsetY
  );

  assertCanvas(
    correctedEnvelope,
    "corrected continuous envelope"
  );

  if (
    placementNode.rotation !== undefined ||
    placementNode.scaleX !== undefined ||
    placementNode.scaleY !== undefined
  ) {
    throw new Error(
      "Hedgehog: placement must remain translation-only"
    );
  }

  if (
    trackMap.has(`${placement}.x`) ||
    trackMap.has(`${placement}.y`) ||
    trackMap.has(`${placement}.rotation`) ||
    trackMap.has(`${placement}.scaleX`) ||
    trackMap.has(`${placement}.scaleY`)
  ) {
    throw new Error(
      "Hedgehog: placement must remain static"
    );
  }

  if (
    correctedEnvelope.minX < -safeLimit - 1e-6 ||
    correctedEnvelope.maxX > safeLimit + 1e-6 ||
    correctedEnvelope.minY < -safeLimit - 1e-6 ||
    correctedEnvelope.maxY > safeLimit + 1e-6
  ) {
    throw new Error(
      "Hedgehog: placement safety margin not preserved"
    );
  }

  // ==========================================================
  // Validate every frame after placement correction
  // ==========================================================

  for (
    let frame = 0;
    frame <= duration;
    frame += 0.5
  ) {
    const bounds =
      boundsAt(frame);

    assertCanvas(
      bounds,
      `frame=${frame}`
    );

    if (bounds.height < MIN_HEIGHT) {
      throw new Error(
        "Hedgehog: silhouette below minimum height; " +
        `frame=${frame}, ` +
        `height=${bounds.height.toFixed(3)}`
      );
    }

    if (
      bounds.height /
      bounds.width < 0.69
    ) {
      throw new Error(
        "Hedgehog: silhouette lost round body mass; " +
        `frame=${frame}`
      );
    }

    const fullBounds =
      boundsAt(frame, allShapes);

    assertCanvas(
      fullBounds,
      `all geometry frame=${frame}`
    );

    const tolerance = 1e-5;

    if (
      fullBounds.minX <
        correctedEnvelope.minX - tolerance ||

      fullBounds.maxX >
        correctedEnvelope.maxX + tolerance ||

      fullBounds.minY <
        correctedEnvelope.minY - tolerance ||

      fullBounds.maxY >
        correctedEnvelope.maxY + tolerance
    ) {
      throw new Error(
        "Hedgehog: pose escaped continuous envelope; " +
        `frame=${frame}, ` +
        `bounds=${JSON.stringify(fullBounds)}`
      );
    }
  }

  // ==========================================================
  // Original frame-225 canvas regression
  // ==========================================================

  if (duration >= 225) {
    assertCanvas(
      boundsAt(225),
      "reported regression frame=225"
    );
  }

  const normalizedRegressionFrame =
    225 * duration / BASE;

  assertCanvas(
    boundsAt(normalizedRegressionFrame),
    "normalized regression frame=225"
  );

  // ==========================================================
  // Original motion-specific regressions
  // ==========================================================

  const compressed = bodyLoad(49);
  const extended = bodyLoad(68);

  if (extended - compressed < 0.09) {
    throw new Error(
      "Hedgehog: insufficient squash/stretch contrast"
    );
  }

  function peakFrame(
    delay: number,
    start: number,
    end: number
  ): number {
    let bestFrame = start;
    let bestValue = -Infinity;

    for (
      let frame = start;
      frame <= end;
      frame += 0.25
    ) {
      const value =
        quillMotion(frame, delay);

      if (value > bestValue) {
        bestValue = value;
        bestFrame = frame;
      }
    }

    return bestFrame;
  }

  const crownPeak =
    peakFrame(0, 54, 90);

  const rearPeak =
    peakFrame(21, 75, 111);

  if (rearPeak - crownPeak < 14) {
    throw new Error(
      "Hedgehog: quill ripple lacks spatial delay"
    );
  }

  const localTipTravel =
    3.8 *
    Math.abs(
      quillMotion(crownPeak, 0)
    );

  if (localTipTravel < 1.5) {
    throw new Error(
      "Hedgehog: quill tip deformation too weak"
    );
  }

  if (
    sniff(61) < 0.8 ||
    sniff(74) < 0.8 ||
    sniff(68) > 0.15
  ) {
    throw new Error(
      "Hedgehog: nose twitch lacks pulse separation"
    );
  }

  for (const event of BLINKS) {
    if (
      blinkAperture(event.closed) > 0.08 ||
      blinkAperture(event.release) > 0.08
    ) {
      throw new Error(
        "Hedgehog: incomplete blink closure"
      );
    }

    if (
      blinkAperture(event.end) < 0.99
    ) {
      throw new Error(
        "Hedgehog: incomplete blink reopening"
      );
    }

    if (
      event.end - event.release <=
      event.closed - event.narrow
    ) {
      throw new Error(
        "Hedgehog: insufficient blink timing contrast"
      );
    }
  }

  for (
    let f = 0;
    f <= BASE;
    f++
  ) {
    const sy = bodyLoad(f);

    const sx =
      Math.pow(sy, -0.58);

    if (
      sy < 0.89 ||
      sy > 1.11 ||
      sx < 0.93 ||
      sx > 1.08
    ) {
      throw new Error(
        `Hedgehog: material envelope violation at ${f}`
      );
    }
  }

  if (
    quillBounds.length !==
    outerQuills.length +
    middleQuills.length
  ) {
    throw new Error(
      "Hedgehog: incomplete quill construction"
    );
  }

  for (const quill of quillBounds) {
    if (
      quill.points.length !== 6 ||
      !quill.points.every(p => !!p.cubic)
    ) {
      throw new Error(
        "Hedgehog: invalid cubic quill topology"
      );
    }
  }

  // ==========================================================
  // Placement invariance regression
  // ==========================================================

  if (
    Math.abs(
      correctedEnvelope.width -
      continuousEnvelope.width
    ) > 1e-8 ||

    Math.abs(
      correctedEnvelope.height -
      continuousEnvelope.height
    ) > 1e-8
  ) {
    throw new Error(
      "Hedgehog: placement changed original proportions"
    );
  }

  const firstPose =
    boundsAt(0);

  const lastPose =
    boundsAt(duration);

  for (const property of [
    "minX",
    "minY",
    "maxX",
    "maxY",
    "width",
    "height"
  ] as const) {
    if (
      Math.abs(
        firstPose[property] -
        lastPose[property]
      ) > 0.00001
    ) {
      throw new Error(
        `Hedgehog: geometry loop mismatch ${property}`
      );
    }
  }

  // ==========================================================
  // Final writer-address validation
  // ==========================================================
  //
  // All vertex tracks must resolve to an existing point
  // in the designated subpath.
  //
  // This check is performed immediately before handing
  // animation tracks to the writer.

  for (const track of tracks) {
    if (!track.target.includes("#p")) {
      continue;
    }

    const match =
      VERTEX_TARGET_PATTERN.exec(track.target);

    if (!match) {
      throw new Error(
        "Hedgehog: invalid final vertex address; " +
        `target=${track.target}`
      );
    }

    const shape = shapeMap.get(match[1]);

    const subpathIndex =
      Number(match[2]);

    const pointIndex =
      Number(match[3]);

    if (!shape) {
      throw new Error(
        "Hedgehog: missing final vertex shape; " +
        `target=${track.target}`
      );
    }

    const point = resolveVertex(
      shape,
      subpathIndex,
      pointIndex
    );

    if (!point?.cubic) {
      throw new Error(
        "Hedgehog: unresolved final cubic vertex; " +
        `target=${track.target}`
      );
    }

    if (
      vertexTarget(
        shape.id,
        pointIndex,
        subpathIndex
      ) !== track.target
    ) {
      throw new Error(
        "Hedgehog: invalid final canonical address; " +
        `target=${track.target}`
      );
    }
  }

  // ==========================================================
  // Final animation
  // ==========================================================
  //
  // Reference poses at speed=1:
  //
  // f0   / 0.000s : neutral chestnut silhouette
  // f18  / 0.300s : gentle grounded breathing
  // f49  / 0.817s : gathered body, anticipation
  // f61  / 1.017s : first nose twitch
  // f68  / 1.133s : extended curious pose
  // f74  / 1.233s : second nose twitch
  // f86  / 1.433s : ripple reaching rear quills
  // f100 / 1.667s : damped material recovery
  // f144 / 2.400s : fast blink closure
  // f148 / 2.467s : curved closed eyelids
  // f187 / 3.117s : secondary anticipation
  // f204 / 3.400s : secondary sniff
  // f216 / 3.600s : delayed dorsal response
  // f225 / 3.750s : corrected canvas containment
  // f249 / 4.150s : final brief blink
  // f288 / 4.800s : seamless neutral loop
  //
  // r3 preserves:
  // - Original authored contours and cubic handles.
  // - Original quill dimensions and root positions.
  // - Original colors and gradients.
  // - Original stroke weights.
  // - Original animation functions and amplitudes.
  // - Original keyframe timing and easing.
  // - r2 continuous motion envelope.
  // - r2 static placement correction.
  // - Original ±126 canvas threshold.
  // - Original minimum silhouette height.
  //
  // r3 changes:
  // - Canonical subpath-aware vertex addressing.
  // - Structural vertex address parsing.
  // - Vertex target validation and regression checks.
  //
  // All 190 quill vertex tracks retain their original
  // numeric keyframe values.
  //
  // No clipping.
  // No character shrinkage.
  // No weakened validation thresholds.
  // No suppressed validation exceptions.
  // No unsupported vertex properties.
  //
  // Actual repository compilation and Rive runtime
  // playback remain unverified for this revision.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
