// rive-mcp by ODU33104. Original vector hedgehog.
// See LICENSE and AGENTS.md.
//
// Hedgehog r4 — Chestnut & Honey / Species Refinement
//
// Reference:
// ODU33104/rive-mcp
// chars-wip/src/chars/hedgehog.ts
// Previous version: r3, 5942 lines.
//
// ============================================================
// PALETTE AUDIT
// ============================================================
//
// Verified against src/designTokens.ts:
//
// bg
// bgDeep
// surface
// primary
// primaryStrong
// primarySoft
// accent
// accentSoft
// text
// textMuted
// outline
//
// Referenced palette keys: none.
//
// Original authored chestnut, honey and ivory colors
// are intentionally retained.
//
// ============================================================
// ROUND 2 DESIGN GOALS
// ============================================================
//
// 1. Replace canine/bear-like spherical nose.
// 2. Build a continuous, tapered hedgehog muzzle.
// 3. Reduce ears and partially conceal their roots.
// 4. Replace broad leaf-shaped quills with tapered spines.
// 5. Eliminate outlined internal quill roots.
// 6. Rebuild organic contours with mirrored cubic handles.
// 7. Use four cubic vertices for elliptical geometry.
// 8. Add expressive eye, cheek and eyebrow deformation.
// 9. Increase visible delayed quill movement.
// 10. Preserve grounded reciprocal squash and stretch.
// 11. Preserve the canonical 256 x 256 coordinate system.
// 12. Preserve the ±126 canvas containment requirement.
//
// ============================================================
// WRITER COMPATIBILITY
// ============================================================
//
// Verified target format:
//   <shapeId>#p<subpathIndex>_<pointIndex>
//
// All authored paths use subpath zero.
//
// Animated vertex properties:
//   x
//   y
//
// No inDistance track on CubicMirroredVertex.
// No inRotation/outRotation animation.
// No unsupported vertex references.
//
// ============================================================
// VERIFICATION STATUS
// ============================================================
//
// Previous source and writer interfaces inspected.
// Previous rendered frames inspected.
//
// New implementation includes structural, geometric,
// temporal and motion-specific runtime assertions.
//
// Actual repository compilation and Rive playback
// of this revision remain unverified.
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

type Vec = {
  x: number;
  y: number;
};

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  distance: number
];

type Interval = {
  lo: number;
  hi: number;
};

type IntervalPoint = {
  x: Interval;
  y: Interval;
};

type IntervalTransform = {
  x: Interval;
  y: Interval;
  sx: Interval;
  sy: Interval;
  cos: Interval;
  sin: Interval;
};

type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type QuillSpec = {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  sweep: number;
  delay: number;
  amplitude: number;
  tone: number;
};

type EyeNodes = {
  root: string;
  open: string;
  closed: string;
  brow: string;
  cheek: string;
  highlights: string[];
  size: number;
  x: number;
  y: number;
};

type Motion = (frame: number) => number;

const FPS = 60;
const BASE = 288;
const FLOOR = 81;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const KAPPA = 0.5523;

const CANVAS_LIMIT = 126;
const SAFETY_MARGIN = 0.45;

const MIN_HEIGHT = 256 * 0.55;

// ============================================================
// MATERIAL PALETTE
// ============================================================

const C = {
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

const W = {
  outer: 3.4,
  inner: 2.35,
  detail: 1.7,
  hairline: 1.25
} as const;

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

function wrap(frame: number): number {
  return ((frame % BASE) + BASE) % BASE;
}

function smoothstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * (3 - 2 * t);
}

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * t *
    (t * (t * 6 - 15) + 10);
}

function easeOut(n: number): number {
  const t = clamp(n, 0, 1);

  return 1 - Math.pow(1 - t, 3);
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
      (frame - start) / (peak - start)
    );
  }

  return 1 - smootherstep(
    (frame - peak) / (end - peak)
  );
}

function fastBump(
  frame: number,
  start: number,
  peak: number,
  end: number
): number {
  if (frame <= start || frame >= end) {
    return 0;
  }

  if (frame <= peak) {
    return easeOut(
      (frame - start) / (peak - start)
    );
  }

  return 1 - smootherstep(
    (frame - peak) / (end - peak)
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

  const attack = smoothstep(t / 4);

  const tail =
    1 - smootherstep((u - 0.72) / 0.28);

  return (
    attack *
    tail *
    Math.exp(-decay * u) *
    Math.sin(TAU * cycles * u)
  );
}

function polar(
  angle: number,
  distance: number
): Vec {
  return {
    x: Math.cos(angle * DEG) * distance,
    y: Math.sin(angle * DEG) * distance
  };
}

function mix(
  a: string,
  b: string,
  amount: number
): string {
  const t = clamp(amount, 0, 1);

  const aa = [1, 3, 5].map(i =>
    parseInt(a.slice(i, i + 2), 16)
  );

  const bb = [1, 3, 5].map(i =>
    parseInt(b.slice(i, i + 2), 16)
  );

  return "#" + aa.map((n, i) =>
    Math.round(lerp(n, bb[i], t))
      .toString(16)
      .padStart(2, "0")
  ).join("");
}

// ============================================================
// CUBIC GEOMETRY
// ============================================================
//
// All organic closed contours use mirrored vertices.
//
// A mirrored vertex has:
//   one tangent direction
//   equal incoming/outgoing distances
//
// This guarantees a continuous tangent through the anchor.
//
// The only intentionally sharp closed-contour vertices
// are quill tips.
//
// Ellipses use four mirrored cubic vertices:
//   horizontal tangent distance = rx * KAPPA
//   vertical tangent distance   = ry * KAPPA
//
// No polygon-radius approximation is used.

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      distance
    }
  };
}

function corner(
  x: number,
  y: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation: 0,
      distance: 0
    }
  };
}

function contour(
  anchors: Anchor[]
): Point[] {
  return anchors.map(a => smooth(...a));
}

function copyPoint(p: Point): Point {
  return {
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  };
}

function copyPoints(
  points: Point[]
): Point[] {
  return points.map(copyPoint);
}

function ellipse(
  rx: number,
  ry: number
): Point[] {
  return [
    smooth(0, -ry, 0, rx * KAPPA),
    smooth(rx, 0, 90, ry * KAPPA),
    smooth(0, ry, 180, rx * KAPPA),
    smooth(-rx, 0, -90, ry * KAPPA)
  ];
}

function scaledContour(
  anchors: Anchor[],
  scale: number
): Point[] {
  return anchors.map(
    ([x, y, rotation, distance]) =>
      smooth(
        x * scale,
        y * scale,
        rotation,
        distance * scale
      )
  );
}

// Open cubic stroke.
//
// Unlike a closed material contour, the first and last
// vertices may have a zero-length unused handle.

function endpoint(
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

function arc(
  a: Anchor,
  b: Anchor,
  c: Anchor
): Point[] {
  return [
    endpoint(
      a[0], a[1], a[2],
      0, a[3]
    ),

    smooth(...b),

    endpoint(
      c[0], c[1], c[2],
      c[3], 0
    )
  ];
}

function vertexTarget(
  shape: string,
  index: number
): string {
  if (
    !Number.isInteger(index) ||
    index < 0
  ) {
    throw new Error(
      `Hedgehog: invalid vertex index ${index}`
    );
  }

  return `${shape}#p0_${index}`;
}

// ============================================================
// MATERIAL HELPERS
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

function stroke(
  thickness: number = W.outer,
  color: string = C.ink
): Stroke {
  return {
    color,
    thickness,
    cap: "round",
    join: "round"
  };
}

function honeyPaint(
  height: number
): Fill {
  return gradient(
    -height * 0.24,
    -height * 0.46,
    height * 0.28,
    height * 0.48,
    [
      [0.00, C.skinGlow],
      [0.26, C.skinLight],
      [0.64, C.skinMiddle],
      [1.00, C.skinShadow]
    ]
  );
}

function ivoryPaint(
  height: number
): Fill {
  return gradient(
    -height * 0.18,
    -height * 0.42,
    height * 0.20,
    height * 0.48,
    [
      [0.00, C.bellyLight],
      [0.57, C.bellyBase],
      [1.00, C.bellyShadow]
    ]
  );
}

function pawPaint(
  height: number
): Fill {
  return gradient(
    -height * 0.30,
    -height * 0.44,
    height * 0.28,
    height * 0.46,
    [
      [0.00, C.pawLight],
      [0.45, C.pawBase],
      [1.00, C.pawShadow]
    ]
  );
}

// ============================================================
// PRIMARY MOTION
// ============================================================
//
// Curiosity cycle:
//
// f0–28:
//   Quiet breathing. Quills remain settled.
//
// f28–48:
//   Slow compression and anticipation.
//
// f48–68:
//   Body extends.
//   Head and snout reach forward.
//
// f58–82:
//   Crown quills rise.
//   Rear quills have not yet reached their peak.
//
// f82–120:
//   Wave travels toward rear flank.
//   Secondary recoil and damped settling.
//
// f136–160:
//   Deliberate blink.
//
// f178–245:
//   Smaller second sniff and quill response.
//
// f262–288:
//   Return to neutral.

function bodyLoad(frame: number): number {
  const f = wrap(frame);

  const breathing =
    0.012 * Math.sin(TAU * f / BASE * 2) +
    0.004 * Math.sin(TAU * f / BASE);

  const anticipation =
    -0.087 * bump(f, 24, 46, 58);

  const extension =
    0.083 * bump(f, 48, 68, 91);

  const recovery =
    -0.034 * bump(f, 83, 96, 112) +
     0.016 * bump(f, 105, 118, 133) -
     0.006 * bump(f, 124, 137, 151);

  const secondary =
    -0.048 * bump(f, 169, 187, 199) +
     0.052 * bump(f, 192, 210, 230) -
     0.020 * bump(f, 224, 237, 253);

  return (
    1 +
    breathing +
    anticipation +
    extension +
    recovery +
    secondary
  );
}

function curiosity(frame: number): number {
  const f = wrap(frame);

  return (
    bump(f, 43, 68, 103) +
    0.68 * bump(f, 188, 209, 244)
  );
}

function anticipation(frame: number): number {
  const f = wrap(frame);

  return (
    bump(f, 23, 46, 57) +
    0.55 * bump(f, 168, 188, 200)
  );
}

function sniff(frame: number): number {
  const f = wrap(frame);

  return (
    0.92 * fastBump(f, 55, 60, 66) +
    1.00 * fastBump(f, 69, 73, 81) +
    0.58 * fastBump(f, 84, 88, 96) +

    0.83 * fastBump(f, 199, 203, 211) +
    0.58 * fastBump(f, 214, 218, 226)
  );
}

// ============================================================
// QUILL SECONDARY MOTION
// ============================================================
//
// The quill wave is deliberately stronger than r3.
//
// Each quill receives:
//   independently delayed root rotation
//   temporary extension
//   slight narrowing
//   later local tip bending
//   alternating damped recoil
//
// At reference f18, the response is approximately zero.
//
// At reference f72, crown quills have opened considerably,
// while rear quills are still in the earlier phase.
//
// At f88–100, the rear flank follows the crown.
//
// The local root-to-tip delay is separate from the
// spatial crown-to-rear delay.

function quillResponse(
  frame: number,
  delay: number
): number {
  const f = wrap(frame);

  const gather =
    -0.16 * bump(
      f,
      33 + delay * 0.25,
      47 + delay * 0.25,
      56 + delay * 0.25
    );

  const rise =
    bump(
      f,
      53 + delay,
      70 + delay,
      91 + delay
    );

  const recoil =
    -0.70 * damped(
      f,
      79 + delay,
      49,
      2.35,
      1.85
    );

  const secondRise =
    0.73 * bump(
      f,
      192 + delay,
      205 + delay,
      223 + delay
    );

  const secondRecoil =
    -0.40 * damped(
      f,
      213 + delay,
      38,
      2.0,
      2.1
    );

  const breath =
    0.025 *
    Math.sin(TAU * f / BASE * 2) *
    Math.cos(delay * 0.19);

  return (
    gather +
    rise +
    recoil +
    secondRise +
    secondRecoil +
    breath
  );
}

// ============================================================
// BLINK MOTION
// ============================================================
//
// Closure accelerates.
// The fully closed pose is held briefly.
// Reopening decelerates and settles.
//
// The second blink is intentionally longer.

type Blink = [
  start: number,
  prepare: number,
  narrow: number,
  closed: number,
  release: number,
  reopen: number,
  end: number
];

const BLINKS: Blink[] = [
  [34, 38, 42, 44, 46, 52, 57],
  [134, 138, 142, 145, 149, 156, 162],
  [241, 244, 247, 249, 251, 257, 264]
];

function blinkAperture(frame: number): number {
  const f = wrap(frame);

  for (const e of BLINKS) {
    const [
      start,
      prepare,
      narrow,
      closed,
      release,
      reopen,
      end
    ] = e;

    if (f < start || f > end) {
      continue;
    }

    if (f <= prepare) {
      return lerp(
        1,
        1.035,
        smoothstep(
          (f - start) / (prepare - start)
        )
      );
    }

    if (f <= narrow) {
      return lerp(
        1.035,
        0.62,
        smoothstep(
          (f - prepare) / (narrow - prepare)
        )
      );
    }

    if (f <= closed) {
      return lerp(
        0.62,
        0.045,
        Math.pow(
          (f - narrow) / (closed - narrow),
          1.35
        )
      );
    }

    if (f <= release) {
      return 0.045;
    }

    if (f <= reopen) {
      return lerp(
        0.045,
        0.96,
        1 - Math.pow(
          1 -
          (f - release) / (reopen - release),
          2.5
        )
      );
    }

    return lerp(
      0.96,
      1,
      smootherstep(
        (f - reopen) / (end - reopen)
      )
    );
  }

  return 1;
}

// ============================================================
// QUILL GEOMETRY
// ============================================================
//
// Unlike r3's broad leaf silhouette, this contour has:
//
// - A narrow cross-section.
// - A single intentional sharp point.
// - Mirrored flank tangents.
// - A fully rounded, continuous root.
// - No flat elliptical shoulder.
// - A length-to-width ratio characteristic of spines.
//
// Local direction:
//   -Y = tip
//   +Y = embedded root
//
// Root-to-tip winding:
//   left root -> left flank -> tip ->
//   right flank -> right root -> rounded base.

function quillContour(
  length: number,
  width: number,
  sweep: number
): Point[] {
  const l = length;
  const w = width;

  return [
    smooth(
      -w * 0.50,
      0,
      -96,
      w * 0.27
    ),

    smooth(
      -w * 0.38 + sweep * 0.28,
      -l * 0.43,
      -76,
      l * 0.14
    ),

    corner(
      sweep,
      -l
    ),

    smooth(
      w * 0.24 + sweep * 0.58,
      -l * 0.48,
      74,
      l * 0.13
    ),

    smooth(
      w * 0.50,
      0,
      88,
      w * 0.27
    ),

    smooth(
      0,
      w * 0.37,
      180,
      w * 0.28
    )
  ];
}

// Open border for internal spines.
//
// The filled root has no closed outline. This prevents
// the repeated shield / pinecone / leaf appearance.
//
// The outline starts inside the material and runs
// toward the pointed tip, then back into the material.

function quillEdge(
  points: Point[]
): Point[] {
  return [
    endpoint(
      points[0].x,
      points[0].y - 2,
      -96,
      0,
      points[0].cubic?.distance ?? 3
    ),

    copyPoint(points[1]),
    copyPoint(points[2]),
    copyPoint(points[3]),

    endpoint(
      points[4].x,
      points[4].y - 2,
      88,
      points[4].cubic?.distance ?? 3,
      0
    )
  ];
}

// ============================================================
// INTERVAL ARITHMETIC
// ============================================================
//
// Bounds are evaluated from the emitted geometry.
//
// All animation tracks are sampled at the output FPS.
// Nonlinear easing is evaluated before sampling.
//
// Therefore every track is piecewise linear between
// consecutive output frames.
//
// An interval built from both endpoint values contains
// the complete interpolated value range.
//
// Rotation intervals use exact sine/cosine extrema.
// Cubic control hulls use de Casteljau subdivision.
//
// This validates between frames, not just sampled poses.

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
  const aa = a.lo * b.lo;
  const ab = a.lo * b.hi;
  const ba = a.hi * b.lo;
  const bb = a.hi * b.hi;

  return {
    lo: Math.min(aa, ab, ba, bb),
    hi: Math.max(aa, ab, ba, bb)
  };
}

function iscale(
  a: Interval,
  n: number
): Interval {
  return imul(a, interval(n));
}

function iabs(a: Interval): number {
  return Math.max(
    Math.abs(a.lo),
    Math.abs(a.hi)
  );
}

function isin(a: Interval): Interval {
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

  return { lo, hi };
}

function icos(a: Interval): Interval {
  return isin(
    iadd(a, interval(Math.PI / 2))
  );
}

function ivmid(
  a: IntervalPoint,
  b: IntervalPoint
): IntervalPoint {
  return {
    x: iscale(iadd(a.x, b.x), 0.5),
    y: iscale(iadd(a.y, b.y), 0.5)
  };
}

function emptyBounds(): Bounds {
  return {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity
  };
}

function mergeBounds(
  target: Bounds,
  source: Bounds
): void {
  target.minX = Math.min(
    target.minX, source.minX
  );

  target.minY = Math.min(
    target.minY, source.minY
  );

  target.maxX = Math.max(
    target.maxX, source.maxX
  );

  target.maxY = Math.max(
    target.maxY, source.maxY
  );
}

function includeInterval(
  b: Bounds,
  p: IntervalPoint,
  padding: number
): void {
  b.minX = Math.min(
    b.minX,
    p.x.lo - padding
  );

  b.minY = Math.min(
    b.minY,
    p.y.lo - padding
  );

  b.maxX = Math.max(
    b.maxX,
    p.x.hi + padding
  );

  b.maxY = Math.max(
    b.maxY,
    p.y.hi + padding
  );
}

function applyIntervalTransform(
  p: IntervalPoint,
  m: IntervalTransform
): IntervalPoint {
  const x = imul(p.x, m.sx);
  const y = imul(p.y, m.sy);

  return {
    x: iadd(
      m.x,
      iadd(
        imul(x, m.cos),
        ineg(imul(y, m.sin))
      )
    ),

    y: iadd(
      m.y,
      iadd(
        imul(x, m.sin),
        imul(y, m.cos)
      )
    )
  };
}

function assertFiniteBounds(
  b: Bounds
): void {
  if (
    !Number.isFinite(b.minX) ||
    !Number.isFinite(b.minY) ||
    !Number.isFinite(b.maxX) ||
    !Number.isFinite(b.maxY) ||
    b.minX > b.maxX ||
    b.minY > b.maxY
  ) {
    throw new Error(
      "Hedgehog: invalid geometry bounds"
    );
  }
}

// ============================================================
// MAIN BUILDER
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

  const localGroups: Group[] = [];
  const localShapes: ShapeSpec[] = [];

  const tracks: TrackSpec[] = [];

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

  if (!groups.some(g => g.id === "root")) {
    throw new Error(
      "Hedgehog: root group is required"
    );
  }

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

  const id = (name: string): string =>
    `hedgehog-${name}`;

  function reserve(target: string): void {
    if (existingIds.has(target)) {
      throw new Error(
        `Hedgehog: duplicate object ${target}`
      );
    }

    existingIds.add(target);
  }

  function group(
    name: string,
    parent: string,
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): string {
    const target = id(name);

    reserve(target);

    const node: Group = {
      ...extra,
      id: target,
      parent,
      x,
      y
    };

    localGroups.push(node);
    groupMap.set(target, node);

    return target;
  }

  function path(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    fill: Fill | string,
    z: number,
    extra: Partial<ShapeSpec> = {}
  ): string {
    const target = id(name);

    reserve(target);

    const shape: ShapeSpec = {
      ...extra,
      id: target,
      type: "polygon",
      parent,
      x,
      y,
      z,
      closed: true,
      points,
      fill:
        typeof fill === "string"
          ? solid(fill)
          : fill
    };

    localShapes.push(shape);
    shapeMap.set(target, shape);

    return target;
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: Fill | string,
    z: number,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return path(
      name,
      parent,
      x,
      y,
      ellipse(rx, ry),
      fill,
      z,
      extra
    );
  }

  function line(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    thickness: number,
    z: number,
    extra: Partial<ShapeSpec> = {}
  ): string {
    const target = id(name);

    reserve(target);

    const shape: ShapeSpec = {
      ...extra,
      id: target,
      parent,
      type: "polygon",
      x,
      y,
      z,
      points,
      closed: false,
      stroke: stroke(thickness, color)
    };

    localShapes.push(shape);
    shapeMap.set(target, shape);

    return target;
  }

  // ==========================================================
  // ANIMATION EMISSION
  // ==========================================================
  //
  // All nonlinear timing functions are evaluated at the
  // real output frame rate.
  //
  // Do not apply ease-in-out to each individual dense
  // keyframe: that introduces unwanted repeated braking.

  function sampled(
    target: string,
    property: Property,
    motion: Motion
  ): void {
    const label = `${target}.${property}`;

    if (trackMap.has(label)) {
      throw new Error(
        `Hedgehog: duplicate animation ${label}`
      );
    }

    const keyframes: Keyframe[] = [];

    const first = round(motion(0));

    for (
      let frame = 0;
      frame < duration;
      frame++
    ) {
      const f =
        frame * BASE / duration;

      const value =
        round(motion(f));

      if (!Number.isFinite(value)) {
        throw new Error(
          `Hedgehog: nonfinite animation ${label}`
        );
      }

      keyframes.push({
        frame,
        value,
        easing: "linear"
      });
    }

    keyframes.push({
      frame: duration,
      value: first,
      easing: "linear"
    });

    const track: TrackSpec = {
      target,
      property,
      keyframes
    };

    tracks.push(track);
    trackMap.set(label, track);

    // Synchronize the static pose with animation frame 0.
    // This also prevents a visual jump when playback starts.

    const groupNode = groupMap.get(target);
    const shapeNode = shapeMap.get(target);

    const node = groupNode ?? shapeNode;

    if (node) {
      switch (property) {
        case "x":
          node.x = first;
          break;

        case "y":
          node.y = first;
          break;

        case "rotation":
          node.rotation = first;
          break;

        case "scaleX":
          node.scaleX = first;
          break;

        case "scaleY":
          node.scaleY = first;
          break;

        case "opacity":
          node.opacity = first;
          break;
      }
    }
  }

  function vertexMotion(
    target: string,
    index: number,
    property: "x" | "y",
    motion: Motion
  ): void {
    const shape = shapeMap.get(target);
    const point = shape?.points?.[index];

    if (!point?.cubic) {
      throw new Error(
        `Hedgehog: missing cubic vertex ${target}`
      );
    }

    sampled(
      vertexTarget(target, index),
      property,
      motion
    );

    point[property] = round(motion(0));
  }

  function move(
    target: string,
    values: Partial<
      Record<
        "x" | "y" | "rotation" |
        "scaleX" | "scaleY" | "opacity",
        Motion
      >
    >
  ): void {
    for (const property of [
      "x",
      "y",
      "rotation",
      "scaleX",
      "scaleY",
      "opacity"
    ] as const) {
      const motion = values[property];

      if (motion) {
        sampled(
          target,
          property,
          motion
        );
      }
    }
  }

  // ==========================================================
  // HIERARCHY
  // ==========================================================

  const placement = group(
    "placement",
    "root"
  );

  const shadow = group(
    "shadow",
    placement,
    -5,
    FLOOR
  );

  const body = group(
    "body",
    placement,
    -3,
    FLOOR
  );

  const material = group(
    "material",
    body
  );

  const back = group(
    "back",
    material,
    -13,
    -78
  );

  const chest = group(
    "chest",
    material,
    14,
    -47
  );

  const head = group(
    "head",
    material,
    26,
    -91
  );

  const earNear = group(
    "ear-near",
    head,
    -27,
    -32
  );

  const earFar = group(
    "ear-far",
    head,
    17,
    -37
  );

  const nose = group(
    "nose",
    head,
    73,
    6
  );

  const pawL = group(
    "paw-L",
    material,
    -16,
    -29
  );

  const pawR = group(
    "paw-R",
    material,
    42,
    -30
  );

  const footL = group(
    "foot-L",
    body,
    -28,
    -10
  );

  const footR = group(
    "foot-R",
    body,
    42,
    -10
  );

  // ==========================================================
  // GROUND SHADOW
  // ==========================================================

  const shadowColor =
    dark ? "#08050B" : "#69504A";

  oval(
    "shadow-ambient",
    shadow,
    0, 3,
    83, 11,
    shadowColor,
    0,
    {
      opacity: dark ? 0.27 : 0.11
    }
  );

  oval(
    "shadow-middle",
    shadow,
    1, 1,
    65, 7,
    shadowColor,
    1,
    {
      opacity: dark ? 0.25 : 0.13
    }
  );

  oval(
    "shadow-contact",
    shadow,
    5, 0,
    49, 4,
    shadowColor,
    2,
    {
      opacity: dark ? 0.30 : 0.17
    }
  );

  // ==========================================================
  // REBUILT REAR FEET
  // ==========================================================

  for (const [suffix, x] of [
    ["L", -45],
    ["R", 25]
  ] as const) {
    oval(
      `rear-foot-${suffix}`,
      body,
      x, -9,
      14, 7.5,
      pawPaint(20),
      8,
      {
        stroke: stroke(W.inner)
      }
    );
  }

  // ==========================================================
  // REBUILT DORSAL CORE
  // ==========================================================
  //
  // All anchors have equal mirrored handles.
  //
  // This contour is not an ellipse with a face attached.
  // It is an asymmetric, low, rounded hedgehog volume.
  //
  // The rear is broad.
  // The crown descends gently toward the face.
  // The lower contact region is flattened.

  const dorsalContour = contour([
    [-76,  12, -90, 23],
    [-65, -35, -58, 19],
    [-32, -66, -22, 17],
    [  5, -73,   7, 18],
    [ 43, -58,  43, 19],
    [ 65, -23,  75, 18],
    [ 70,  17, 101, 18],
    [ 48,  55, 143, 17],
    [  9,  72, 180, 17],
    [-34,  66, 204, 19],
    [-64,  44, 242, 15]
  ]);

  path(
    "back-core",
    back,
    0, 0,
    dorsalContour,

    gradient(
      -43, -65,
      42, 73,
      [
        [0.00, C.quillLight],
        [0.27, C.quillMiddle],
        [0.62, C.quillBase],
        [1.00, C.quillDeep]
      ]
    ),

    40,
    {
      stroke: stroke()
    }
  );

  path(
    "back-underside",
    back,
    0, 0,

    contour([
      [-67,  29, -24, 12],
      [-34,  35,   0, 16],
      [ 12,  32, -15, 18],
      [ 53,  18, -30, 10],
      [ 51,  47, 125, 11],
      [ 18,  65, 170, 15],
      [-25,  62, 198, 15],
      [-56,  45, 225, 11]
    ]),

    gradient(
      -10, 28,
      10, 70,
      [
        [0.00, C.quillBase],
        [1.00, C.quillDeep]
      ]
    ),

    41,
    {
      opacity: 0.76
    }
  );

  // Broad material highlight.
  // This is subordinate to the quill silhouette.

  path(
    "dorsal-light",
    back,
    0, 0,

    contour([
      [-58, -35, -53, 10],
      [-34, -57, -20, 11],
      [  0, -63,   8, 11],
      [ 23, -54,  47,  7],
      [ 10, -47, 174,  8],
      [-18, -49, 170, 10],
      [-43, -38, 140,  8]
    ]),

    C.quillGlint,
    42,
    {
      opacity: 0.17
    }
  );

  // ==========================================================
  // REBUILT OUTER QUILL ROW
  // ==========================================================
  //
  // Outer quill roots sit inside the dorsal core.
  //
  // The back-core is drawn above them, hiding the
  // rounded roots and leaving only tapered tips visible.
  //
  // The angular sequence and root offsets are authored
  // independently rather than using a uniform sunburst.
  //
  // Tuple layout:
  // x, y, angle, length, width,
  // sweep, delay, amplitude, tone

  const outerData: number[][] = [
    [ 29, -56,   22, 31, 23,  1.2,  0, 23.0, 0.78],
    [  7, -63,    3, 37, 24, -1.2,  2, 24.0, 0.83],
    [-17, -59,  -22, 36, 23, -2.6,  4, 23.0, 0.76],
    [-39, -49,  -43, 33, 22, -2.2,  7, 22.0, 0.68],
    [-55, -32,  -63, 34, 23, -1.6, 10, 21.0, 0.57],
    [-65, -10,  -82, 32, 22, -0.8, 13, 20.0, 0.49],
    [-66,  13, -100, 33, 24, -1.8, 16, 22.0, 0.38],
    [-59,  34, -120, 31, 23, -1.2, 19, 20.0, 0.28],
    [-43,  51, -143, 27, 22, -0.6, 22, 18.0, 0.17],
    [-22,  60, -164, 21, 20,  0.8, 24, 15.0, 0.10],

    [ 49, -38,   47, 25, 20,  0.6,  2, 18.0, 0.53],
    [ 60, -15,   69, 22, 18,  0.4,  5, 15.0, 0.39]
  ];

  // ==========================================================
  // REBUILT INTERNAL QUILL ROWS
  // ==========================================================
  //
  // Individual spines are narrower and longer than r3.
  //
  // Root fill blends into the same dark back material.
  // The bottom edge has no outline.
  //
  // Offset rows establish a curved, layered back surface
  // without the previous broad leaf-shaped armor panels.
  //
  // Lower/back rows are emitted before upper/front rows.

  const innerData: number[][] = [
    [-35, 49, -113, 29, 16, -2.0, 22, 17.0, 0.13],
    [-15, 54, -121, 28, 15, -1.0, 23, 16.0, 0.17],
    [  7, 54, -139, 25, 15, -0.5, 24, 14.0, 0.22],

    [-49, 27,  -93, 31, 17, -2.3, 17, 22.0, 0.28],
    [-28, 33,  -99, 37, 18, -3.2, 19, 21.0, 0.38],
    [ -4, 33, -112, 36, 18, -2.3, 18, 20.0, 0.41],
    [ 18, 30, -123, 30, 16, -2.0, 17, 17.0, 0.34],

    [-48,  0,  -66, 36, 18, -3.0, 12, 23.0, 0.49],
    [-25,  5,  -77, 39, 19, -3.5, 13, 24.0, 0.59],
    [ -1,  9,  -88, 38, 18, -3.0, 10, 23.0, 0.64],
    [ 21,  8,  -96, 34, 17, -2.5,  9, 21.0, 0.57],

    [-32, -20,  -49, 36, 18, -3.2,  7, 23.0, 0.74],
    [ -8, -17,  -53, 41, 19, -3.4,  5, 24.0, 0.86],
    [ 16, -19,  -63, 38, 17, -2.8,  3, 24.0, 0.77],
    [ 34, -17,  -72, 29, 16, -2.1,  1, 21.0, 0.63]
  ];

  function unpack(
    row: number[]
  ): QuillSpec {
    return {
      x: row[0],
      y: row[1],
      angle: row[2],
      length: row[3],
      width: row[4],
      sweep: row[5],
      delay: row[6],
      amplitude: row[7],
      tone: row[8]
    };
  }

  const outerQuills = outerData.map(unpack);
  const innerQuills = innerData.map(unpack);

  const quillRecords: Array<{
    spec: QuillSpec;
    target: string;
    shell: string;
    edge?: string;
    outer: boolean;
  }> = [];

  function addQuill(
    q: QuillSpec,
    index: number,
    outer: boolean
  ): void {
    const name =
      `quill-${outer ? "outer" : "middle"}-${index}`;

    const root = group(
      name,
      back,
      q.x,
      q.y,
      {
        rotation: q.angle
      }
    );

    const points = quillContour(
      q.length,
      q.width,
      q.sweep
    );

    // Preserve the static geometry before adding
    // vertex animation and synchronizing frame zero.

    const basePoints = copyPoints(points);

    const z = outer
      ? 15 + index * 0.8
      : 44 + index * 1.2;

    const tip = mix(
      C.quillMiddle,
      C.quillTip,
      q.tone
    );

    const middle = mix(
      C.quillBase,
      C.quillLight,
      q.tone * 0.74
    );

    const rootColor = mix(
      C.quillDeep,
      C.quillBase,
      q.tone * 0.50
    );

    const shell = path(
      `${name}-shell`,
      root,
      0, 0,
      points,

      gradient(
        q.sweep - 3,
        -q.length,
        4,
        q.width * 0.35,
        [
          [0.00, tip],
          [0.22, middle],
          [0.61, C.quillBase],
          [1.00, rootColor]
        ]
      ),

      z,

      outer
        ? { stroke: stroke(W.inner + 0.35) }
        : {}
    );

    let edge: string | undefined;

    if (!outer) {
      edge = line(
        `${name}-edge`,
        root,
        0, 0,
        quillEdge(basePoints),

        mix(
          C.quillDeep,
          C.ink,
          0.35
        ),

        W.detail,
        z + 0.12,
        {
          opacity: 0.85
        }
      );
    }

    // Narrow edge highlight rather than a bright
    // central leaf vein.

    const gleamPoints: Point[] = [
      endpoint(
        -q.width * 0.24,
        -q.length * 0.20,
        -76,
        0,
        q.length * 0.14
      ),

      smooth(
        -q.width * 0.12 + q.sweep * 0.48,
        -q.length * 0.52,
        -77,
        q.length * 0.12
      ),

      endpoint(
        q.sweep - q.width * 0.06,
        -q.length * 0.81,
        -82,
        q.length * 0.09,
        0
      )
    ];

    const gleamBase = copyPoints(gleamPoints);

    const gleam = line(
      `${name}-ridge`,
      root,
      0, 0,
      gleamPoints,

      mix(
        C.quillLight,
        C.quillGlint,
        q.tone
      ),

      W.hairline,

      z + 0.24,

      {
        opacity: outer ? 0.40 : 0.46
      }
    );

    const response = (f: number): number =>
      quillResponse(f, q.delay);

    const tipResponse = (f: number): number =>
      quillResponse(f - 4, q.delay);

    // Rear quills fan outward in the opposite direction
    // from the upper/front crown quills.

    const direction =
      q.angle < -35 ? -1 : 1;

    const angleMotion = (f: number): number =>
      q.angle +
      direction *
      q.amplitude *
      response(f);

    move(root, {
      rotation: angleMotion,

      scaleY: f =>
        1 +
        0.095 * response(f) +
        0.025 * tipResponse(f),

      scaleX: f =>
        1 - 0.055 * response(f)
    });

    // Root stays embedded.
    // Only the upper flanks and tip receive deformation.

    for (const [index, influence] of [
      [1, 0.38],
      [2, 1.00],
      [3, 0.43]
    ] as const) {
      const base = basePoints[index];

      const dx = (f: number): number =>
        direction *
        5.2 *
        influence *
        tipResponse(f);

      const dy = (f: number): number =>
        -3.8 *
        influence *
        tipResponse(f);

      vertexMotion(
        shell,
        index,
        "x",
        f => base.x + dx(f)
      );

      vertexMotion(
        shell,
        index,
        "y",
        f => base.y + dy(f)
      );

      // Internal outline shares the same animated
      // vertex positions as the filled shell.

      if (edge) {
        vertexMotion(
          edge,
          index,
          "x",
          f => base.x + dx(f)
        );

        vertexMotion(
          edge,
          index,
          "y",
          f => base.y + dy(f)
        );
      }
    }

    // Keep the highlight inside the deforming quill.

    for (const [index, influence] of [
      [1, 0.49],
      [2, 0.82]
    ] as const) {
      const base = gleamBase[index];

      vertexMotion(
        gleam,
        index,
        "x",
        f =>
          base.x +
          direction *
          5.2 *
          influence *
          tipResponse(f)
      );

      vertexMotion(
        gleam,
        index,
        "y",
        f =>
          base.y -
          3.8 *
          influence *
          tipResponse(f)
      );
    }

    sampled(
      gleam,
      "opacity",
      f =>
        clamp(
          (outer ? 0.40 : 0.46) +
          0.14 * response(f),
          0.18,
          0.74
        )
    );

    quillRecords.push({
      spec: q,
      target: root,
      shell,
      edge,
      outer
    });
  }

  outerQuills.forEach(
    (q, i) => addQuill(q, i, true)
  );

  innerQuills.forEach(
    (q, i) => addQuill(q, i, false)
  );

  // ==========================================================
  // REBUILT COLLAR
  // ==========================================================
  //
  // The facial boundary is a soft material transition.
  // Avoid a heavy circular collar that resembles the
  // boundary of a separate bear head.

  path(
    "collar",
    head,
    0, 0,

    contour([
      [-42, -32, -58, 13],
      [-19, -49, -13, 13],
      [ 14, -46,  26, 13],
      [ 38, -26,  62, 12],
      [ 45,   5,  99, 13],
      [ 32,  36, 139, 13],
      [  0,  49, 180, 14],
      [-29,  37, 221, 12],
      [-49,  11, 260, 13]
    ]),

    gradient(
      -35, -40,
      15, 45,
      [
        [0.00, C.quillMiddle],
        [0.50, C.quillBase],
        [1.00, C.quillShadow]
      ]
    ),

    64,
    {
      stroke: stroke(W.inner)
    }
  );

  // ==========================================================
  // REBUILT BELLY
  // ==========================================================
  //
  // Six/eight-point mirrored cubic contours.
  // Smooth side-to-floor transition.
  // No abrupt rounded-polygon corners.

  path(
    "belly-base",
    chest,
    0, 0,

    contour([
      [  0, -44,   0, 19],
      [ 39, -30,  47, 17],
      [ 48,   3,  90, 16],
      [ 33,  32, 137, 15],
      [  0,  42, 180, 17],
      [-36,  32, 220, 15],
      [-49,   1, 270, 16],
      [-36, -30, 315, 17]
    ]),

    honeyPaint(90),

    65,

    {
      stroke: stroke()
    }
  );

  path(
    "belly-ivory",
    chest,
    0, 2,

    contour([
      [  1, -34,   0, 15],
      [ 29, -23,  45, 12],
      [ 36,   4,  94, 13],
      [ 24,  27, 140, 12],
      [  0,  33, 180, 13],
      [-27,  25, 225, 12],
      [-36,   2, 270, 12],
      [-26, -23, 316, 12]
    ]),

    ivoryPaint(70),

    66
  );

  path(
    "belly-reflection",
    chest,
    0, 0,

    contour([
      [-26, 20,  14, 7],
      [ -6, 28,   5, 9],
      [ 17, 25, -23, 8],
      [ 25, 21, 110, 4],
      [ 15, 32, 160, 6],
      [ -6, 35, 189, 8],
      [-22, 29, 224, 5]
    ]),

    C.bellyLight,

    67,

    {
      opacity: 0.37
    }
  );

  // ==========================================================
  // REBUILT FRONT FEET
  // ==========================================================
  //
  // Low, wide four-point cubic ellipses.
  // The outline and highlights share the same
  // local transform.

  for (const [suffix, parent, s] of [
    ["L", footL, 1.00],
    ["R", footR, 0.91]
  ] as const) {
    oval(
      `foot-${suffix}-shell`,
      parent,
      0, 0,
      20 * s,
      10 * s,

      pawPaint(24),

      69,

      {
        stroke: stroke(W.inner)
      }
    );

    oval(
      `foot-${suffix}-highlight`,
      parent,
      -5 * s,
      -4.5 * s,
      10 * s,
      2.8 * s,

      C.skinGlow,

      70,

      {
        rotation: -8,
        opacity: 0.40
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `foot-${suffix}-toe-${i}`,
        parent,
        (i * 6 - 1) * s,
        2 * s,

        arc(
          [0, -3 * s,  75, 1.5 * s],
          [1 * s, 0,  90, 1.5 * s],
          [0, 3 * s, 115, 1.4 * s]
        ),

        C.ink,
        W.hairline,
        71,

        {
          opacity: 0.58
        }
      );
    }
  }

  // ==========================================================
  // REBUILT EARS
  // ==========================================================
  //
  // r3 ear dimensions were too close to bear ears.
  //
  // r4 ears are substantially smaller.
  //
  // Near ear:
  //   low rounded cup
  //   partially obscured behind the forehead
  //   additionally intersected by a foreground quill
  //
  // Far ear:
  //   smaller and mostly hidden
  //
  // All ear contours and inner cups are cubic.

  function addEar(
    suffix: string,
    parent: string,
    near: boolean
  ): void {
    const s = near ? 1 : 0.68;

    const outer = scaledContour([
      [-10,  8, -126, 4.5],
      [-13, -3,  -90, 5.0],
      [ -7,-13,  -31, 4.7],
      [  4,-15,   18, 5.0],
      [ 12, -7,   72, 4.6],
      [ 10,  4,  122, 4.0],
      [  2, 10,  180, 4.2]
    ], s);

    path(
      `ear-${suffix}-outer`,
      parent,
      0, 0,
      outer,

      gradient(
        -8, -13,
        8, 10,
        [
          [0.00, C.skinLight],
          [0.54, C.skinMiddle],
          [1.00, C.earShadow]
        ]
      ),

      near ? 73 : 72,

      {
        stroke: stroke(W.inner)
      }
    );

    oval(
      `ear-${suffix}-inner`,
      parent,
      0,
      -3 * s,
      8.2 * s,
      9.0 * s,

      gradient(
        -4, -10,
        5, 6,
        [
          [0.00, C.earLight],
          [0.51, C.earInner],
          [1.00, C.earShadow]
        ]
      ),

      near ? 73.1 : 72.1,

      {
        stroke: stroke(
          W.hairline,
          C.earShadow
        )
      }
    );

    line(
      `ear-${suffix}-rim-light`,
      parent,
      0, 0,

      arc(
        [-9 * s, -4 * s, -87, 2.0 * s],
        [-6 * s,-10 * s, -40, 2.7 * s],
        [ 0,    -12 * s,   0, 2.0 * s]
      ),

      C.skinGlow,
      W.hairline,
      near ? 73.2 : 72.2,

      {
        opacity: 0.68
      }
    );
  }

  addEar("near", earNear, true);
  addEar("far", earFar, false);

  // ==========================================================
  // FOREGROUND EAR-OCCLUDING QUILLS
  // ==========================================================
  //
  // Two narrow spines overlap the rear edge of the
  // near ear, visually embedding it in the quill mass.

  const guard = group(
    "ear-guard",
    head,
    -39,
    -20,
    {
      rotation: -25
    }
  );

  const guardPoints = quillContour(
    32,
    16,
    -3
  );

  const guardBase = copyPoints(guardPoints);

  const guardShell = path(
    "ear-guard-shell",
    guard,
    0, 0,
    guardPoints,

    gradient(
      -4, -32,
      3, 7,
      [
        [0.00, C.quillTip],
        [0.36, C.quillMiddle],
        [1.00, C.quillShadow]
      ]
    ),

    74,

    {
      stroke: stroke(W.inner)
    }
  );

  move(guard, {
    rotation: f =>
      -25 -
      13.0 * quillResponse(f, 3),

    scaleY: f =>
      1 + 0.07 * quillResponse(f, 3)
  });

  for (const [i, influence] of [
    [1, 0.36],
    [2, 1.00],
    [3, 0.40]
  ] as const) {
    const p = guardBase[i];

    vertexMotion(
      guardShell,
      i,
      "x",
      f =>
        p.x -
        2.6 *
        influence *
        quillResponse(f - 4, 3)
    );

    vertexMotion(
      guardShell,
      i,
      "y",
      f =>
        p.y -
        2.4 *
        influence *
        quillResponse(f - 4, 3)
    );
  }

  // ==========================================================
  // REBUILT FACE
  // ==========================================================
  //
  // The forehead is broad but the lower face converges
  // continuously toward the projecting muzzle.
  //
  // There is no separate circular canine muzzle.
  //
  // Each anchor is a mirrored cubic vertex.
  // The nose connection is curved, not a sharp polygon.
  //
  // The longest tapered section is positioned ahead of
  // the eyes, establishing hedgehog species recognition.

  const facePoints = contour([
    [-39, -23, -67, 12],
    [-15, -42, -14, 14],
    [ 16, -38,  28, 13],
    [ 37, -20,  52, 10],
    [ 50,  -5,  33,  8],
    [ 69,   2,  14,  6],
    [ 77,   7,  95,  3],
    [ 65,  15, 157,  8],
    [ 45,  21, 145,  9],
    [ 21,  35, 157, 11],
    [ -8,  41, 185, 13],
    [-35,  26, 232, 12],
    [-46,   2, 270, 12]
  ]);

  const faceBase = copyPoints(facePoints);

  const faceShell = path(
    "face-shell",
    head,
    0, 0,
    facePoints,

    gradient(
      -29, -38,
      40, 42,
      [
        [0.00, C.skinGlow],
        [0.26, C.skinLight],
        [0.63, C.skinMiddle],
        [1.00, C.skinShadow]
      ]
    ),

    76,

    {
      stroke: stroke()
    }
  );

  // ==========================================================
  // REBUILT FACE MASK
  // ==========================================================
  //
  // Integrated tapered ivory region.
  // It follows the snout geometry without creating
  // an additional bulging oval around the mouth.

  const maskPoints = contour([
    [-36,   8, -66,  7],
    [-22,  -2,   0,  8],
    [ -5,   5,  22,  8],
    [ 14,   6, -17,  8],
    [ 35,   2,   0,  9],
    [ 54,   5,  12,  8],
    [ 69,   7,  25,  4],
    [ 64,  13, 160,  5],
    [ 41,  21, 150,  9],
    [ 20,  32, 164,  9],
    [ -6,  36, 184, 11],
    [-27,  27, 228,  8]
  ]);

  const maskBase = copyPoints(maskPoints);

  const faceMask = path(
    "face-mask",
    head,
    0, 0,
    maskPoints,

    gradient(
      -20, -4,
      38, 38,
      [
        [0.00, C.bellyLight],
        [0.58, C.bellyBase],
        [1.00, C.bellyShadow]
      ]
    ),

    77
  );

  // Smooth forehead highlight.

  path(
    "forehead-sheen",
    head,
    0, 0,

    contour([
      [-27, -26, -42,  7],
      [ -5, -33,   4, 10],
      [ 16, -27,  30,  7],
      [ 22, -21, 118,  4],
      [ 10, -21, 185,  6],
      [ -9, -25, 180,  8],
      [-23, -20, 135,  5]
    ]),

    C.skinGlow,

    78,

    {
      opacity: 0.55
    }
  );

  // Subtle facial fur marks.
  // Open cubic strokes only.

  for (const [i, x, y, angle] of [
    [0, -30, -15, -26],
    [1, -34,  -5, -19],
    [2, -24, -23, -31]
  ] as const) {
    line(
      `face-fur-${i}`,
      head,
      x, y,

      arc(
        [-3, 1, -45, 1.6],
        [ 0,-1,  -8, 1.7],
        [ 4,-1,  12, 1.4]
      ),

      C.skinShadow,

      W.hairline,

      79,

      {
        rotation: angle,
        opacity: 0.46
      }
    );
  }

  // ==========================================================
  // REBUILT MUZZLE
  // ==========================================================
  //
  // This narrow surface highlight is part of the tapered
  // muzzle, not a separate rounded canine muzzle.
  //
  // Both it and the face boundary deform with the nose.

  const muzzlePoints = contour([
    [35, 1, -17, 6],
    [49, 0,  12, 6],
    [63, 4,  12, 5],
    [69, 7, 105, 2.5],
    [58,12, 161, 5],
    [45,13, 190, 5],
    [35, 8, 237, 4]
  ]);

  const muzzleBase =
    copyPoints(muzzlePoints);

  const muzzleShell = path(
    "muzzle-shell",
    head,
    0, 0,
    muzzlePoints,

    gradient(
      37, 1,
      58, 14,
      [
        [0.00, C.bellyLight],
        [0.53, C.skinGlow],
        [1.00, C.bellyBase]
      ]
    ),

    80,

    {
      opacity: 0.82
    }
  );

  // Nose bridge highlight.

  const bridgeBase = arc(
    [44,  0,   0, 4.0],
    [54,  1,  12, 4.0],
    [63,  4,  20, 3.2]
  );

  const bridge = line(
    "muzzle-bridge-glow",
    head,
    0, 0,
    copyPoints(bridgeBase),

    C.white,

    W.detail,

    81,

    {
      opacity: 0.53
    }
  );

  // ==========================================================
  // REBUILT NOSE
  // ==========================================================
  //
  // r3:
  //   roughly 27 x 24 black bulb.
  //
  // r4:
  //   roughly 18 x 11 tapered dark nose.
  //
  // The widest point is at the embedded root.
  // The forward tip is small and smoothly tapered.
  //
  // No separate spherical black nose.
  // No angular corner at the nose tip.

  const nosePoints = contour([
    [-10,  -3, -53, 2.7],
    [ -4,  -6,   0, 3.0],
    [  3,  -4,  29, 2.5],
    [  8,   0,  90, 1.6],
    [  3,   4, 149, 2.5],
    [ -4,   6, 180, 2.8],
    [-10,   3, 246, 2.5]
  ]);

  path(
    "nose-shell",
    nose,
    0, 0,
    nosePoints,

    gradient(
      -6, -6,
      5, 6,
      [
        [0.00, C.noseLight],
        [0.24, C.noseMiddle],
        [0.61, C.noseDeep],
        [1.00, C.eyeDeep]
      ]
    ),

    95,

    {
      stroke: stroke(
        W.detail,
        C.inkDark
      )
    }
  );

  oval(
    "nose-glint",
    nose,
    -4.2,
    -3.2,
    3.2,
    1.4,
    C.white,
    96,

    {
      rotation: -15,
      opacity: 0.79
    }
  );

  oval(
    "nose-glint-dot",
    nose,
    0.1,
    -2.9,
    0.9,
    0.75,
    C.white,
    96.1,

    {
      opacity: 0.57
    }
  );

  line(
    "nose-reflection",
    nose,
    0, 0,

    arc(
      [-5, 3,  13, 1.3],
      [-1, 4,   0, 1.5],
      [ 3, 2, -40, 1.1]
    ),

    C.noseLight,

    W.hairline,

    96.2,

    {
      opacity: 0.48
    }
  );

  // ==========================================================
  // REBUILT MOUTH
  // ==========================================================
  //
  // A short asymmetric smile follows the tapered
  // underside of the snout.
  //
  // Mouth corners rise during curiosity and sniffing.

  const smilePoints = arc(
    [43, 17,  40, 3.1],
    [51, 21,   0, 4.2],
    [64, 12, -50, 4.3]
  );

  const smileBase =
    copyPoints(smilePoints);

  const smile = line(
    "smile",
    head,
    0, 0,
    smilePoints,

    C.ink,

    2.0,

    86
  );

  const mouthTipPoints: Point[] = [
    endpoint(
      64, 12,
      30,
      0, 2.4
    ),

    smooth(
      68, 13,
      -20,
      1.7
    ),

    endpoint(
      72, 9,
      -55,
      2.0, 0
    )
  ];

  const mouthTipBase =
    copyPoints(mouthTipPoints);

  const mouthTip = line(
    "mouth-tip",
    head,
    0, 0,
    mouthTipPoints,

    C.ink,

    W.detail,

    86.1
  );

  // ==========================================================
  // EXPRESSIVE CHEEKS, EYES AND BROWS
  // ==========================================================
  //
  // The eyes are no longer fixed glossy vertical ovals.
  //
  // Expression changes occur on three levels:
  //
  // 1. Eye opening / narrowing independent of blinking.
  // 2. Local upper/lower eye contour deformation.
  // 3. Cheek and eyebrow response to sniffing.
  //
  // Blink closure remains synchronized.
  // Near/far sizes differ to preserve perspective.

  const eyes: EyeNodes[] = [];

  function addEye(
    suffix: string,
    x: number,
    y: number,
    s: number,
    near: boolean
  ): void {
    const root = group(
      `eye-${suffix}`,
      head,
      x, y
    );

    const open = group(
      `eye-${suffix}-open`,
      root
    );

    const closed = group(
      `eye-${suffix}-closed`,
      root,
      0, 1.6,
      {
        opacity: 0
      }
    );

    const brow = group(
      `brow-${suffix}`,
      head,
      x - 0.4,
      y - 15.5 * s
    );

    const cheekX =
      near ? -25 : 39;

    const cheekY =
      near ? 20 : 12;

    const cheek = group(
      `cheek-${suffix}`,
      head,
      cheekX,
      cheekY
    );

    oval(
      `cheek-${suffix}-soft`,
      cheek,
      0, 0,
      11.8 * s,
      6.7 * s,

      gradient(
        -2, -1,
        11 * s, 0,
        [
          [0.00, C.blush],
          [0.64, C.blushLight],
          [1.00, C.bellyBase]
        ],
        "radial"
      ),

      82,

      {
        rotation: near ? -13 : 11,
        opacity: 0.70
      }
    );

    const blushCore = oval(
      `cheek-${suffix}-core`,
      cheek,
      -0.7, 0,
      7.3 * s,
      3.6 * s,
      C.blush,
      82.1,

      {
        opacity: 0.28,
        rotation: near ? -13 : 11
      }
    );

    if (near) {
      for (const [i, dx, dy, r] of [
        [0, 7.0,  0.0, 1.0],
        [1, 11.0,-2.4, 0.75],
        [2, 9.5,  3.3, 0.85]
      ] as const) {
        oval(
          `cheek-freckle-${i}`,
          cheek,
          dx, dy,
          r, r,
          C.skinShadow,
          83,

          {
            opacity: 0.57
          }
        );
      }
    }

    oval(
      `eye-${suffix}-rim`,
      open,
      0, 0,
      7.8 * s,
      10.3 * s,
      C.skinShadow,
      88,

      {
        opacity: 0.30
      }
    );

    // Six-point mirrored cubic eye.
    //
    // Longer vertical axis at rest.
    // Upper and lower vertices deform independently
    // in response to cheek lift and curiosity.

    const eyePoints = scaledContour([
      [ 0.0, -9.1,   0, 3.0],
      [ 5.3, -5.3,  59, 2.7],
      [ 6.3,  2.0, 101, 2.8],
      [ 1.5,  8.6, 167, 2.9],
      [-4.4,  5.9, 225, 2.8],
      [-6.2, -1.5, 273, 2.7]
    ], s);

    const eyeBase =
      copyPoints(eyePoints);

    const eyeShell = path(
      `eye-${suffix}-shell`,
      open,
      0, 0,
      eyePoints,

      gradient(
        -4 * s, -9 * s,
        5 * s,   9 * s,
        [
          [0.00, C.eyeMiddle],
          [0.30, C.eyeDeep],
          [0.78, C.eyeDeep],
          [1.00, C.eyeMiddle]
        ]
      ),

      89,

      {
        stroke: stroke(
          W.hairline,
          C.inkDark
        )
      }
    );

    const highlights: string[] = [];

    highlights.push(
      oval(
        `eye-${suffix}-shine`,
        open,
        -2.5 * s,
        -4.2 * s,
        2.3 * s,
        3.0 * s,
        C.white,
        90,

        {
          rotation: -14
        }
      )
    );

    highlights.push(
      oval(
        `eye-${suffix}-dot`,
        open,
        2.4 * s,
        0.4 * s,
        1.05 * s,
        1.13 * s,
        C.white,
        90.1,

        {
          opacity: 0.78
        }
      )
    );

    highlights.push(
      line(
        `eye-${suffix}-reflection`,
        open,
        0, 0,

        arc(
          [-3.0 * s, 5.1 * s,  42, 1.4 * s],
          [ 0.1 * s, 6.5 * s,   0, 1.5 * s],
          [ 3.5 * s, 4.9 * s, -50, 1.4 * s]
        ),

        C.eyeReflection,

        1.35 * s,

        90.2,

        {
          opacity: 0.63
        }
      )
    );

    // Closed eyelid is an actual curved stroke,
    // rather than a flattened black ellipse.

    line(
      `eye-${suffix}-lid`,
      closed,
      0, 0,

      arc(
        [-6.0 * s,-1.0 * s,  43, 2.8 * s],
        [ 0.0,     2.5 * s,   0, 2.9 * s],
        [ 6.0 * s,-1.0 * s, -43, 2.7 * s]
      ),

      C.inkDark,

      2.4 * s,

      91
    );

    const browPoints = arc(
      [-6.0 * s, 1.0 * s, -38, 2.7 * s],
      [ 0.0,    -2.7 * s,   0, 2.8 * s],
      [ 6.0 * s, 0.2 * s,  34, 2.6 * s]
    );

    line(
      `brow-${suffix}-arc`,
      brow,
      0, 0,
      browPoints,

      C.ink,

      1.9 * s,

      92,

      {
        opacity: 0.76
      }
    );

    const cheekLift = (f: number): number =>
      0.66 * curiosity(f - 2) +
      0.34 * sniff(f - 1);

    const expression = (f: number): number =>
      curiosity(f);

    const aperture = (f: number): number =>
      blinkAperture(f);

    const closedOpacity = (f: number): number =>
      1 - smoothstep(
        (aperture(f) - 0.055) / 0.21
      );

    // Non-blink eye expression.

    move(root, {
      y: f =>
        y -
        0.6 * expression(f) -
        0.5 * sniff(f - 1),

      rotation: f =>
        (near ? -1 : 1) *
        2.2 *
        expression(f)
    });

    move(open, {
      scaleX: f =>
        1 +
        0.105 * expression(f) +
        0.035 * sniff(f),

      scaleY: f =>
        Math.max(
          0.045,

          aperture(f) *
          (
            1 +
            0.065 * anticipation(f) -
            0.17 * cheekLift(f) +
            0.055 * expression(f)
          )
        ),

      y: f =>
        1.5 *
        (1 - Math.min(1, aperture(f))),

      opacity: f =>
        1 - closedOpacity(f)
    });

    move(closed, {
      opacity: closedOpacity,

      scaleX: f =>
        1 + 0.075 * cheekLift(f)
    });

    // Lower eye contour rises when the cheek lifts.
    // Upper contour changes more gently.
    //
    // These are actual cubic-anchor changes, not only
    // changes to the scale of the eye group.

    for (const [index, amount] of [
      [0, 0.7],
      [1, 0.4],
      [2, 1.0],
      [3, 1.8],
      [4, 1.3]
    ] as const) {
      const base = eyeBase[index];

      vertexMotion(
        eyeShell,
        index,
        "y",
        f =>
          base.y -
          amount *
          s *
          cheekLift(f)
      );
    }

    move(brow, {
      y: f =>
        y -
        15.5 * s -
        2.1 * expression(f) +
        0.9 * anticipation(f),

      rotation: f =>
        (near ? -1 : 1) *
        (
          4.0 * expression(f) -
          3.2 * anticipation(f)
        ),

      scaleX: f =>
        1 + 0.08 * expression(f)
    });

    move(cheek, {
      x: f =>
        cheekX +
        (near ? -0.8 : 0.5) *
        cheekLift(f),

      y: f =>
        cheekY -
        2.5 *
        cheekLift(f),

      scaleX: f =>
        1 + 0.12 * cheekLift(f),

      scaleY: f =>
        1 + 0.09 * cheekLift(f)
    });

    sampled(
      blushCore,
      "opacity",
      f =>
        0.28 +
        0.20 *
        cheekLift(f)
    );

    for (const highlight of highlights) {
      const originalOpacity =
        shapeMap.get(highlight)?.opacity ?? 1;

      sampled(
        highlight,
        "opacity",
        f =>
          originalOpacity *
          smoothstep(
            (aperture(f) - 0.18) / 0.53
          )
      );
    }

    eyes.push({
      root,
      open,
      closed,
      brow,
      cheek,
      highlights,
      size: s,
      x,
      y
    });
  }

  // Smaller eyes with more space ahead of the far eye
  // strengthen the elongated muzzle silhouette.

  addEye(
    "near",
    -15,
    -1.5,
    1.00,
    true
  );

  addEye(
    "far",
    25,
    -3.0,
    0.80,
    false
  );

  // ==========================================================
  // REBUILT FOREPAWS
  // ==========================================================
  //
  // Rounded cubic capsule-like anatomy.
  // Smaller and less bear-like than the r3 forepaws.
  //
  // Each anchor has symmetric handles.

  function addPaw(
    suffix: string,
    parent: string,
    scale: number
  ): void {
    path(
      `paw-${suffix}-shell`,
      parent,
      0, 0,

      scaledContour([
        [-1, -14,   0, 5.7],
        [ 9,  -8,  57, 5.3],
        [10,   4, 100, 5.1],
        [ 5,  15, 147, 4.8],
        [-5,  16, 202, 4.5],
        [-12,  6, 259, 5.4],
        [-10, -8, 305, 5.0]
      ], scale),

      pawPaint(34),

      100,

      {
        stroke: stroke(W.inner)
      }
    );

    oval(
      `paw-${suffix}-light`,
      parent,
      -4.4 * scale,
      -6.0 * scale,
      4.5 * scale,
      6.8 * scale,

      C.skinGlow,

      101,

      {
        opacity: 0.36,
        rotation: 24
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `paw-${suffix}-toe-${i}`,
        parent,
        (i * 5 - 3) * scale,
        11.0 * scale,

        arc(
          [0, -2.5 * scale,  75, 1.2 * scale],
          [0.7 * scale, 0,  90, 1.2 * scale],
          [0,  2.5 * scale, 112, 1.1 * scale]
        ),

        C.ink,

        W.hairline,

        102,

        {
          opacity: 0.58
        }
      );
    }
  }

  addPaw("L", pawL, 1.0);
  addPaw("R", pawR, 0.87);

  // ==========================================================
  // GROUNDED BODY ANIMATION
  // ==========================================================
  //
  // The floor remains the material group's pivot.
  //
  // Horizontal compensation produces reciprocal squash
  // and stretch without moving the contact point.

  move(material, {
    scaleY: bodyLoad,

    scaleX: f =>
      Math.pow(bodyLoad(f), -0.58)
  });

  move(body, {
    x: f =>
      -3 +
      0.85 * Math.sin(TAU * f / BASE) +
      1.6 * curiosity(f) -
      0.8 * anticipation(f)
  });

  move(back, {
    x: f =>
      -13 -
      1.3 * curiosity(f - 3),

    rotation: f =>
      -0.6 * Math.sin(TAU * f / BASE) -
      2.0 * curiosity(f - 5) +
      1.2 * damped(
        wrap(f),
        85,
        45,
        2.2,
        2.1
      )
  });

  // Belly follows the main material, but its local
  // compression is deliberately smaller.

  move(chest, {
    scaleY: f =>
      1 +
      0.016 *
      Math.sin(TAU * wrap(f) / BASE * 2),

    scaleX: f =>
      1 +
      0.018 *
      anticipation(f),

    y: f =>
      -47 -
      0.8 * curiosity(f - 2)
  });

  // ==========================================================
  // HEAD ANTICIPATION AND FOLLOW-THROUGH
  // ==========================================================

  move(head, {
    x: f =>
      26 -
      2.1 * anticipation(f) +
      3.4 * curiosity(f),

    y: f =>
      -91 +
      2.2 * anticipation(f) -
      2.6 * curiosity(f),

    rotation: f =>
      -3.6 * anticipation(f) +
      3.5 * curiosity(f) -
      1.4 * bump(wrap(f), 88, 99, 116) +
      0.7 * bump(wrap(f), 109, 121, 137)
  });

  // ==========================================================
  // CONTINUOUS SNOUT DEFORMATION
  // ==========================================================
  //
  // Nose motion is distributed through the actual face
  // vertices. The nose cannot move away from a fixed
  // muzzle shape.
  //
  // Displacement increases toward the tip.
  // The face, mask, muzzle, bridge and mouth share
  // the same material deformation field.

  function muzzleWeight(x: number): number {
    return smootherstep(
      (x - 31) / 46
    );
  }

  function snoutDx(
    x: number,
    frame: number
  ): number {
    const weight = muzzleWeight(x);

    return weight * (
      2.5 * sniff(frame) +
      1.2 * curiosity(frame)
    );
  }

  function snoutDy(
    x: number,
    frame: number
  ): number {
    const weight = muzzleWeight(x);

    return -weight * (
      1.8 * sniff(frame) +
      0.45 * curiosity(frame)
    );
  }

  function deformSnout(
    target: string,
    original: Point[]
  ): void {
    for (
      let index = 0;
      index < original.length;
      index++
    ) {
      const p = original[index];

      if (p.x <= 31) {
        continue;
      }

      vertexMotion(
        target,
        index,
        "x",
        f => p.x + snoutDx(p.x, f)
      );

      vertexMotion(
        target,
        index,
        "y",
        f => p.y + snoutDy(p.x, f)
      );
    }
  }

  deformSnout(
    faceShell,
    faceBase
  );

  deformSnout(
    faceMask,
    maskBase
  );

  deformSnout(
    muzzleShell,
    muzzleBase
  );

  deformSnout(
    bridge,
    bridgeBase
  );

  deformSnout(
    mouthTip,
    mouthTipBase
  );

  // Mouth also receives a separate smile response.

  for (
    let index = 0;
    index < smileBase.length;
    index++
  ) {
    const p = smileBase[index];

    vertexMotion(
      smile,
      index,
      "x",
      f =>
        p.x +
        snoutDx(p.x, f) -
        (
          index === 0
            ? 0.8 * curiosity(f)
            : 0
        )
    );

    vertexMotion(
      smile,
      index,
      "y",
      f =>
        p.y +
        snoutDy(p.x, f) -
        (
          index === 0
            ? 1.7 * curiosity(f)
            : index === 1
              ? 0.4 * curiosity(f)
              : 0
        )
    );
  }

  // Nose remains embedded in the muzzle.
  // The base follows the same deformation field.
  // A smaller one-frame delayed motion provides twitch.

  move(nose, {
    x: f =>
      73 +
      snoutDx(73, f) +
      0.55 * sniff(f - 1),

    y: f =>
      6 +
      snoutDy(73, f) -
      0.65 * sniff(f - 1),

    rotation: f =>
      -8.2 * sniff(f - 1) +
      1.1 * damped(
        wrap(f),
        89,
        17,
        1.8,
        2.0
      ),

    scaleX: f =>
      1 +
      0.095 * sniff(f - 1),

    scaleY: f =>
      1 -
      0.12 * sniff(f - 1)
  });

  // ==========================================================
  // EAR FOLLOW-THROUGH
  // ==========================================================
  //
  // Small movement only. Large ear motion would expose
  // too much of the hidden roots and weaken recognition.

  move(earNear, {
    rotation: f =>
      -2.3 * anticipation(f - 3) +
      5.0 * curiosity(f - 8) -
      2.1 * damped(
        wrap(f),
        86,
        35,
        1.7,
        2.2
      )
  });

  move(earFar, {
    rotation: f =>
      -3.1 * curiosity(f - 11) +
      1.0 * damped(
        wrap(f),
        94,
        31,
        1.6,
        2.1
      )
  });

  // ==========================================================
  // PAW RESPONSE
  // ==========================================================
  //
  // Forepaws rise slightly as the animal sniffs.
  // Feet retain the grounded floor reference.

  for (const [parent, side, baseY] of [
    [pawL, -1, -29],
    [pawR,  1, -30]
  ] as const) {
    move(parent, {
      rotation: f =>
        side * (
          1.3 * Math.sin(TAU * f / BASE) +
          5.2 * curiosity(f - 3) -
          1.7 * anticipation(f)
        ),

      y: f =>
        baseY -
        2.1 * curiosity(f - 4),

      scaleY: f =>
        1 +
        0.025 * anticipation(f)
    });
  }

  for (const parent of [footL, footR]) {
    move(parent, {
      scaleX: f =>
        1 +
        (1 - bodyLoad(f)) * 0.25
    });
  }

  // ==========================================================
  // SHADOW RESPONSE
  // ==========================================================

  move(shadow, {
    x: f =>
      -5 +
      0.45 * Math.sin(TAU * f / BASE) +
      0.8 * curiosity(f),

    scaleX: f =>
      1 +
      (1 - bodyLoad(f)) * 0.54,

    scaleY: f =>
      1 +
      (1 - bodyLoad(f)) * 0.20
  });

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================
  //
  // The current writer uses:
  //
  //   `${shape.id}#p${subpathIndex}_${pointIndex}`
  //
  // Validate each emitted reference before returning.

  const vertexPattern =
    /^(.*)#p(\d+)_(\d+)$/;

  let vertexTrackCount = 0;

  for (const t of tracks) {
    const label =
      `${t.target}.${t.property}`;

    const match =
      vertexPattern.exec(t.target);

    if (match) {
      const shape =
        shapeMap.get(match[1]);

      const subpathIndex =
        Number(match[2]);

      const pointIndex =
        Number(match[3]);

      if (
        subpathIndex !== 0 ||
        !shape?.points?.[pointIndex]?.cubic
      ) {
        throw new Error(
          `Hedgehog: unresolved vertex ${label}`
        );
      }

      if (
        t.property !== "x" &&
        t.property !== "y"
      ) {
        throw new Error(
          `Hedgehog: unsupported vertex property ${label}`
        );
      }

      if (
        vertexTarget(shape.id, pointIndex) !==
        t.target
      ) {
        throw new Error(
          `Hedgehog: noncanonical vertex ${label}`
        );
      }

      vertexTrackCount++;

    } else if (
      t.target.includes("#p") ||
      (
        !groupMap.has(t.target) &&
        !shapeMap.has(t.target)
      )
    ) {
      throw new Error(
        `Hedgehog: invalid animation target ${label}`
      );
    }

    if (
      t.keyframes.length !== duration + 1
    ) {
      throw new Error(
        `Hedgehog: incomplete sampled animation ${label}`
      );
    }

    for (
      let frame = 0;
      frame <= duration;
      frame++
    ) {
      const key = t.keyframes[frame];

      if (
        key.frame !== frame ||
        key.easing !== "linear" ||
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Hedgehog: invalid key ${label}, frame=${frame}`
        );
      }

      if (
        t.property === "opacity" &&
        (key.value < 0 || key.value > 1)
      ) {
        throw new Error(
          `Hedgehog: invalid opacity ${label}`
        );
      }

      if (
        (
          t.property === "scaleX" ||
          t.property === "scaleY"
        ) &&
        key.value <= 0
      ) {
        throw new Error(
          `Hedgehog: invalid scale ${label}`
        );
      }
    }

    if (
      t.keyframes[0].value !==
      t.keyframes[duration].value
    ) {
      throw new Error(
        `Hedgehog: loop mismatch ${label}`
      );
    }
  }

  if (vertexTrackCount === 0) {
    throw new Error(
      "Hedgehog: missing local material animation"
    );
  }

  // All closed contours must consist exclusively of
  // mirrored cubic vertices.
  //
  // Open strokes may contain asymmetric endpoint
  // handles because the unused side is not drawn.

  for (const shape of localShapes) {
    if (
      shape.type !== "polygon" ||
      !shape.points?.length
    ) {
      throw new Error(
        `Hedgehog: invalid cubic shape ${shape.id}`
      );
    }

    const points = shape.points;

    if (
      shape.closed !== false &&
      points.length < 3
    ) {
      throw new Error(
        `Hedgehog: incomplete closed contour ${shape.id}`
      );
    }

    for (const p of points) {
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !p.cubic ||
        !Number.isFinite(p.cubic.rotation)
      ) {
        throw new Error(
          `Hedgehog: invalid cubic point ${shape.id}`
        );
      }

      if (shape.closed !== false) {
        if (
          p.cubic.distance === undefined ||
          p.cubic.distance < 0 ||
          p.cubic.inRotation !== undefined ||
          p.cubic.inDistance !== undefined ||
          p.cubic.outDistance !== undefined
        ) {
          throw new Error(
            `Hedgehog: nonsymmetric closed contour ${shape.id}`
          );
        }

        // Only quill tips are intentionally sharp.
        if (
          p.cubic.distance === 0 &&
          !shape.id.includes("quill-") &&
          !shape.id.includes("ear-guard")
        ) {
          throw new Error(
            `Hedgehog: unexpected corner ${shape.id}`
          );
        }
      }
    }
  }

  // ==========================================================
  // EMITTED ANIMATION EVALUATION
  // ==========================================================
  //
  // Dense tracks allow direct frame lookup.
  // Fractional frame evaluation uses actual linear
  // interpolation between the emitted keyframes.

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

    const t = clamp(
      frame,
      0,
      duration
    );

    const left = Math.floor(t);

    const right = Math.min(
      duration,
      left + 1
    );

    return lerp(
      track.keyframes[left].value ?? fallback,
      track.keyframes[right].value ?? fallback,
      t - left
    );
  }

  type Context = {
    start: number;
    end: number;
    ranges: Map<string, Interval>;
    transforms: Map<string, IntervalTransform>;
  };

  function makeContext(
    start: number,
    end: number
  ): Context {
    return {
      start,
      end,
      ranges:
        new Map<string, Interval>(),
      transforms:
        new Map<string, IntervalTransform>()
    };
  }

  function valueRange(
    target: string,
    property: Property,
    fallback: number,
    ctx: Context
  ): Interval {
    const label =
      `${target}.${property}`;

    const cached =
      ctx.ranges.get(label);

    if (cached) {
      return cached;
    }

    const track =
      trackMap.get(label);

    if (!track) {
      const result =
        interval(fallback);

      ctx.ranges.set(
        label,
        result
      );

      return result;
    }

    const result = interval(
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

    // Include interior keys if a context crosses an
    // output-frame boundary.

    for (
      let i = Math.ceil(ctx.start);
      i < ctx.end;
      i++
    ) {
      const value =
        track.keyframes[i].value ?? fallback;

      result.lo = Math.min(
        result.lo,
        value
      );

      result.hi = Math.max(
        result.hi,
        value
      );
    }

    ctx.ranges.set(
      label,
      result
    );

    return result;
  }

  function transformRange(
    node: Group | ShapeSpec,
    ctx: Context
  ): IntervalTransform {
    const cached =
      ctx.transforms.get(node.id);

    if (cached) {
      return cached;
    }

    const angle = iscale(
      valueRange(
        node.id,
        "rotation",
        node.rotation ?? 0,
        ctx
      ),
      DEG
    );

    const result: IntervalTransform = {
      x: valueRange(
        node.id,
        "x",
        node.x,
        ctx
      ),

      y: valueRange(
        node.id,
        "y",
        node.y,
        ctx
      ),

      sx: valueRange(
        node.id,
        "scaleX",
        node.scaleX ?? 1,
        ctx
      ),

      sy: valueRange(
        node.id,
        "scaleY",
        node.scaleY ?? 1,
        ctx
      ),

      cos: icos(angle),
      sin: isin(angle)
    };

    ctx.transforms.set(
      node.id,
      result
    );

    return result;
  }

  function transformChain(
    shape: ShapeSpec,
    ctx: Context
  ): IntervalTransform[] {
    const chain: IntervalTransform[] = [
      transformRange(shape, ctx)
    ];

    let parent = shape.parent;

    let depth = 0;

    while (
      parent &&
      parent !== "root"
    ) {
      if (++depth > localGroups.length) {
        throw new Error(
          "Hedgehog: cyclic group hierarchy"
        );
      }

      const node =
        groupMap.get(parent);

      if (!node) {
        throw new Error(
          `Hedgehog: missing parent ${parent}`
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
    p: IntervalPoint,
    chain: IntervalTransform[]
  ): IntervalPoint {
    let result = p;

    for (const m of chain) {
      result =
        applyIntervalTransform(result, m);
    }

    return result;
  }

  function vertexRange(
    shape: ShapeSpec,
    index: number,
    ctx: Context
  ): IntervalPoint {
    const p = shape.points![index];

    const target =
      vertexTarget(shape.id, index);

    return {
      x: valueRange(
        target,
        "x",
        p.x,
        ctx
      ),

      y: valueRange(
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
    ctx: Context
  ): IntervalPoint {
    const point = shape.points![index];

    const p = vertexRange(
      shape,
      index,
      ctx
    );

    const cubic = point.cubic;

    if (!cubic) {
      return p;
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

    const handle =
      polar(rotation, distance);

    return {
      x: iadd(
        p.x,
        interval(handle.x)
      ),

      y: iadd(
        p.y,
        interval(handle.y)
      )
    };
  }

  // ==========================================================
  // CONTINUOUS CUBIC HULL
  // ==========================================================
  //
  // De Casteljau subdivision takes place in local space
  // before interval transforms. This avoids excessive
  // inflation from repeatedly transforming broad hulls.
  //
  // Every cubic segment lies inside its control hull.

  function boundCubic(
    result: Bounds,
    a: IntervalPoint,
    b: IntervalPoint,
    c: IntervalPoint,
    d: IntervalPoint,
    chain: IntervalTransform[],
    padding: number,
    depth: number
  ): void {
    if (depth === 0) {
      includeInterval(
        result,
        applyChain(a, chain),
        padding
      );

      includeInterval(
        result,
        applyChain(b, chain),
        padding
      );

      includeInterval(
        result,
        applyChain(c, chain),
        padding
      );

      includeInterval(
        result,
        applyChain(d, chain),
        padding
      );

      return;
    }

    const ab = ivmid(a, b);
    const bc = ivmid(b, c);
    const cd = ivmid(c, d);

    const abc = ivmid(ab, bc);
    const bcd = ivmid(bc, cd);

    const mid = ivmid(abc, bcd);

    boundCubic(
      result,
      a, ab, abc, mid,
      chain,
      padding,
      depth - 1
    );

    boundCubic(
      result,
      mid, bcd, cd, d,
      chain,
      padding,
      depth - 1
    );
  }

  function shapeBounds(
    shape: ShapeSpec,
    ctx: Context,
    depth = 3
  ): Bounds {
    const points = shape.points!;

    const chain = transformChain(
      shape,
      ctx
    );

    let scale = 1;

    for (const m of chain) {
      scale *= Math.max(
        iabs(m.sx),
        iabs(m.sy)
      );
    }

    const thickness =
      shape.stroke?.thickness ?? 0;

    const padding =
      Math.max(
        thickness * 0.60,
        thickness * 0.50 * scale
      ) +
      0.05;

    const result =
      emptyBounds();

    const count =
      shape.closed === false
        ? points.length - 1
        : points.length;

    for (let i = 0; i < count; i++) {
      const j =
        (i + 1) % points.length;

      boundCubic(
        result,

        vertexRange(
          shape, i, ctx
        ),

        controlRange(
          shape, i, false, ctx
        ),

        controlRange(
          shape, j, true, ctx
        ),

        vertexRange(
          shape, j, ctx
        ),

        chain,

        padding,

        depth
      );
    }

    return result;
  }

  // ==========================================================
  // COMPLETE MOTION ENVELOPE
  // ==========================================================
  //
  // Includes every visible material and decoration,
  // including the ground shadow.
  //
  // Each frame interval is subdivided into half frames.
  //
  // No frame is skipped.
  // No per-frame positional clamping is applied.
  //
  // The complete geometry receives one static correction
  // if necessary.

  const envelope = emptyBounds();

  const TEMPORAL_STEP = 0.5;

  const silhouettes = localShapes.filter(shape =>
    shape.id === id("back-core") ||
    shape.id === id("belly-base") ||
    shape.id === id("face-shell") ||
    shape.id === id("nose-shell") ||
    shape.id === id("ear-near-outer") ||
    shape.id === id("ear-far-outer") ||
    shape.id === id("foot-L-shell") ||
    shape.id === id("foot-R-shell") ||
    (
      shape.id.includes("quill-") &&
      shape.id.endsWith("-shell")
    )
  );

  function guaranteedHeight(
    ctx: Context
  ): number {
    // At any time in this interval:
    //
    // topHi bounds a silhouette anchor from above.
    // bottomLo bounds another anchor from below.
    //
    // The difference is a conservative LOWER bound
    // on actual silhouette height.
    //
    // This does not incorrectly count the control
    // polygon or shadow as visible character height.

    let topHi = Infinity;
    let bottomLo = -Infinity;

    for (const shape of silhouettes) {
      const chain =
        transformChain(shape, ctx);

      const points =
        shape.points!;

      for (
        let index = 0;
        index < points.length;
        index++
      ) {
        const p = applyChain(
          vertexRange(
            shape,
            index,
            ctx
          ),
          chain
        );

        topHi = Math.min(
          topHi,
          p.y.hi
        );

        bottomLo = Math.max(
          bottomLo,
          p.y.lo
        );
      }
    }

    return bottomLo - topHi;
  }

  let minimumHeight = Infinity;

  for (
    let start = 0;
    start < duration;
    start += TEMPORAL_STEP
  ) {
    const end = Math.min(
      duration,
      start + TEMPORAL_STEP
    );

    const ctx =
      makeContext(start, end);

    const local =
      emptyBounds();

    for (const shape of localShapes) {
      mergeBounds(
        local,
        shapeBounds(shape, ctx)
      );
    }

    assertFiniteBounds(local);

    mergeBounds(
      envelope,
      local
    );

    const height =
      guaranteedHeight(ctx);

    minimumHeight = Math.min(
      minimumHeight,
      height
    );

    if (height < MIN_HEIGHT) {
      throw new Error(
        "Hedgehog: silhouette below 55%; " +
        `frame=${start}, ` +
        `guaranteedHeight=${height.toFixed(3)}`
      );
    }
  }

  assertFiniteBounds(envelope);

  // ==========================================================
  // STATIC PLACEMENT CORRECTION
  // ==========================================================
  //
  // Preserve all dimensions and animation amplitudes.
  //
  // Select the smallest constant translation that
  // contains the entire continuous animation envelope.
  //
  // Do not shrink the character.
  // Do not enlarge the artboard.
  // Do not relax the ±126 threshold.

  const safeLimit =
    CANVAS_LIMIT - SAFETY_MARGIN;

  function minimalOffset(
    min: number,
    max: number,
    axis: string
  ): number {
    const lo =
      -safeLimit - min;

    const hi =
      safeLimit - max;

    if (lo > hi) {
      throw new Error(
        "Hedgehog: animation envelope cannot fit " +
        "by translation alone; " +
        `axis=${axis}, ` +
        `min=${min.toFixed(4)}, ` +
        `max=${max.toFixed(4)}`
      );
    }

    if (lo > 0) {
      return (
        Math.ceil(lo * 100000) /
        100000
      );
    }

    if (hi < 0) {
      return (
        Math.floor(hi * 100000) /
        100000
      );
    }

    return 0;
  }

  const offsetX = minimalOffset(
    envelope.minX,
    envelope.maxX,
    "x"
  );

  const offsetY = minimalOffset(
    envelope.minY,
    envelope.maxY,
    "y"
  );

  const placementNode =
    groupMap.get(placement)!;

  placementNode.x = offsetX;
  placementNode.y = offsetY;

  const corrected: Bounds = {
    minX: envelope.minX + offsetX,
    minY: envelope.minY + offsetY,
    maxX: envelope.maxX + offsetX,
    maxY: envelope.maxY + offsetY
  };

  assertFiniteBounds(corrected);

  if (
    corrected.minX < -CANVAS_LIMIT ||
    corrected.maxX > CANVAS_LIMIT ||
    corrected.minY < -CANVAS_LIMIT ||
    corrected.maxY > CANVAS_LIMIT
  ) {
    throw new Error(
      "Hedgehog: corrected envelope outside canvas; " +
      `bounds=${JSON.stringify(corrected)}`
    );
  }

  // ==========================================================
  // POST-PLACEMENT FRAME VALIDATION
  // ==========================================================
  //
  // Independently recompute each integer frame using
  // the corrected group hierarchy.

  for (
    let frame = 0;
    frame <= duration;
    frame++
  ) {
    const ctx =
      makeContext(frame, frame);

    const bounds =
      emptyBounds();

    for (const shape of localShapes) {
      mergeBounds(
        bounds,
        shapeBounds(shape, ctx)
      );
    }

    if (
      bounds.minX < -CANVAS_LIMIT ||
      bounds.maxX > CANVAS_LIMIT ||
      bounds.minY < -CANVAS_LIMIT ||
      bounds.maxY > CANVAS_LIMIT
    ) {
      throw new Error(
        "Hedgehog: silhouette outside safe canvas; " +
        `frame=${frame}, ` +
        `bounds=${JSON.stringify(bounds)}`
      );
    }
  }

  // ==========================================================
  // MOTION-SPECIFIC REGRESSIONS
  // ==========================================================

  // 1. Squash and stretch must be substantially distinct.

  const compressed =
    bodyLoad(46);

  const stretched =
    bodyLoad(68);

  if (
    stretched - compressed < 0.12
  ) {
    throw new Error(
      "Hedgehog: insufficient squash/stretch contrast"
    );
  }

  // 2. Compare the actual emitted quill rotation tracks
  //    at the user's review frames.
  //
  // f18 = t0.3 at speed=1
  // f72 = t1.2 at speed=1
  //
  // Do not count the global body rotation as quill motion.

  const reviewA =
    18 * duration / BASE;

  const reviewB =
    72 * duration / BASE;

  let maximumQuillDifference = 0;
  let visiblyMovingQuills = 0;

  for (const record of quillRecords) {
    const a = valueAt(
      record.target,
      "rotation",
      reviewA,
      record.spec.angle
    );

    const b = valueAt(
      record.target,
      "rotation",
      reviewB,
      record.spec.angle
    );

    const difference =
      Math.abs(b - a);

    maximumQuillDifference = Math.max(
      maximumQuillDifference,
      difference
    );

    if (difference >= 8) {
      visiblyMovingQuills++;
    }
  }

  if (
    maximumQuillDifference < 18 ||
    visiblyMovingQuills < 5
  ) {
    throw new Error(
      "Hedgehog: insufficient review-frame quill contrast; " +
      `max=${maximumQuillDifference.toFixed(3)}, ` +
      `moving=${visiblyMovingQuills}`
    );
  }

  // 3. Verify crown-to-rear peak delay from actual
  //    response functions.

  function peakFrame(
    delay: number,
    start: number,
    end: number
  ): number {
    let peak = start;
    let best = -Infinity;

    for (
      let f = start;
      f <= end;
      f += 0.25
    ) {
      const value =
        quillResponse(f, delay);

      if (value > best) {
        best = value;
        peak = f;
      }
    }

    return peak;
  }

  const crownPeak =
    peakFrame(0, 55, 86);

  const rearPeak =
    peakFrame(22, 77, 110);

  if (
    rearPeak - crownPeak < 16
  ) {
    throw new Error(
      "Hedgehog: insufficient crown-to-rear quill delay"
    );
  }

  // 4. Verify independent local tip travel.
  //
  // This checks actual emitted vertex tracks rather
  // than merely trusting the nominal amplitude.

  let maximumTipTravel = 0;

  for (const record of quillRecords) {
    const target = vertexTarget(
      record.shell,
      2
    );

    const xTrack =
      trackMap.get(`${target}.x`);

    const yTrack =
      trackMap.get(`${target}.y`);

    if (!xTrack || !yTrack) {
      throw new Error(
        `Hedgehog: missing tip motion ${target}`
      );
    }

    const x0 =
      xTrack.keyframes[0].value!;

    const y0 =
      yTrack.keyframes[0].value!;

    for (
      let frame = 0;
      frame <= duration;
      frame++
    ) {
      const x =
        xTrack.keyframes[frame].value!;

      const y =
        yTrack.keyframes[frame].value!;

      maximumTipTravel = Math.max(
        maximumTipTravel,
        Math.hypot(
          x - x0,
          y - y0
        )
      );
    }
  }

  if (maximumTipTravel < 4.5) {
    throw new Error(
      "Hedgehog: insufficient independent tip deformation"
    );
  }

  // 5. Ensure internal quill edge and shell animation
  //    remain synchronized.

  for (const record of quillRecords) {
    if (!record.edge) {
      continue;
    }

    for (const index of [1, 2, 3]) {
      for (const property of [
        "x", "y"
      ] as const) {
        const a = trackMap.get(
          `${vertexTarget(
            record.shell,
            index
          )}.${property}`
        );

        const b = trackMap.get(
          `${vertexTarget(
            record.edge,
            index
          )}.${property}`
        );

        if (!a || !b) {
          throw new Error(
            "Hedgehog: missing synchronized quill edge"
          );
        }

        for (
          let frame = 0;
          frame <= duration;
          frame++
        ) {
          if (
            a.keyframes[frame].value !==
            b.keyframes[frame].value
          ) {
            throw new Error(
              "Hedgehog: quill edge/shell divergence; " +
              `frame=${frame}`
            );
          }
        }
      }
    }
  }

  // 6. Nose pulses must be separate, not one slow swell.

  if (
    sniff(60) < 0.85 ||
    sniff(73) < 0.90 ||
    sniff(67) > 0.10
  ) {
    throw new Error(
      "Hedgehog: insufficient sniff pulse separation"
    );
  }

  // 7. The snout must actually extend.

  if (
    snoutDx(73, 73) -
    snoutDx(73, 18) < 2.0
  ) {
    throw new Error(
      "Hedgehog: insufficient muzzle extension"
    );
  }

  // 8. Verify the smaller nose dimensions.

  const noseMinX = Math.min(
    ...nosePoints.map(p => p.x)
  );

  const noseMaxX = Math.max(
    ...nosePoints.map(p => p.x)
  );

  const noseMinY = Math.min(
    ...nosePoints.map(p => p.y)
  );

  const noseMaxY = Math.max(
    ...nosePoints.map(p => p.y)
  );

  const noseWidth =
    noseMaxX - noseMinX;

  const noseHeight =
    noseMaxY - noseMinY;

  if (
    noseWidth > 19 ||
    noseHeight > 13 ||
    noseWidth / noseHeight < 1.35
  ) {
    throw new Error(
      "Hedgehog: nose lost tapered proportions"
    );
  }

  // 9. Non-blink eye expression must be measurable.
  //
  // Both review frames are outside blink events.
  // A difference therefore represents expression,
  // not merely a blink.

  for (const eye of eyes) {
    const a = valueAt(
      eye.open,
      "scaleX",
      reviewA,
      1
    );

    const b = valueAt(
      eye.open,
      "scaleX",
      reviewB,
      1
    );

    if (b - a < 0.055) {
      throw new Error(
        "Hedgehog: insufficient non-blink eye expression"
      );
    }

    const cheekA = valueAt(
      eye.cheek,
      "scaleX",
      reviewA,
      1
    );

    const cheekB = valueAt(
      eye.cheek,
      "scaleX",
      reviewB,
      1
    );

    if (
      cheekB - cheekA < 0.055
    ) {
      throw new Error(
        "Hedgehog: insufficient cheek expression"
      );
    }
  }

  // 10. Blink timing and closed-pose validation.

  for (const e of BLINKS) {
    const [
      start,
      prepare,
      narrow,
      closed,
      release,
      reopen,
      end
    ] = e;

    if (
      !(
        start < prepare &&
        prepare < narrow &&
        narrow < closed &&
        closed < release &&
        release < reopen &&
        reopen < end
      )
    ) {
      throw new Error(
        "Hedgehog: invalid blink sequence"
      );
    }

    if (
      blinkAperture(closed) > 0.06 ||
      blinkAperture(release) > 0.06
    ) {
      throw new Error(
        "Hedgehog: incomplete blink closure"
      );
    }

    if (
      blinkAperture(end) < 0.99
    ) {
      throw new Error(
        "Hedgehog: incomplete blink reopening"
      );
    }

    if (
      end - release <=
      (closed - narrow) * 2
    ) {
      throw new Error(
        "Hedgehog: insufficient blink timing contrast"
      );
    }

    const reviewFrame =
      (closed + release) *
      0.5 *
      duration / BASE;

    for (const eye of eyes) {
      const opacity = valueAt(
        eye.closed,
        "opacity",
        reviewFrame,
        0
      );

      if (opacity < 0.90) {
        throw new Error(
          "Hedgehog: closed eyelid not visible"
        );
      }
    }
  }

  // 11. Validate material deformation bounds.

  for (let f = 0; f <= BASE; f++) {
    const sy =
      bodyLoad(f);

    const sx =
      Math.pow(sy, -0.58);

    if (
      sy < 0.89 ||
      sy > 1.11 ||
      sx < 0.93 ||
      sx > 1.08
    ) {
      throw new Error(
        `Hedgehog: invalid material load at ${f}`
      );
    }
  }

  // 12. Retain the minimum silhouette requirement.

  if (
    !Number.isFinite(minimumHeight) ||
    minimumHeight < MIN_HEIGHT
  ) {
    throw new Error(
      "Hedgehog: silhouette height regression"
    );
  }

  // ==========================================================
  // FINAL WRITER REFERENCE CHECK
  // ==========================================================

  for (const track of tracks) {
    if (!track.target.includes("#p")) {
      continue;
    }

    const match =
      vertexPattern.exec(track.target);

    if (!match) {
      throw new Error(
        `Hedgehog: malformed path target ${track.target}`
      );
    }

    const shape =
      shapeMap.get(match[1]);

    const subpathIndex =
      Number(match[2]);

    const pointIndex =
      Number(match[3]);

    if (
      subpathIndex !== 0 ||
      !shape?.points?.[pointIndex]?.cubic
    ) {
      throw new Error(
        `Hedgehog: unresolved final target ${track.target}`
      );
    }
  }

  // ==========================================================
  // COMMIT GENERATED SCENE
  // ==========================================================
  //
  // Scene arrays are populated only after validation.
  //
  // This prevents partially generated characters from
  // remaining in the caller's scene after an exception.
  //
  // All parents are emitted before descendants.
  // Explicit shape z order preserves the intended
  // overlap of quills, body, ears, face and paws.

  groups.push(...localGroups);

  shapes.push(...localShapes);

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });

  // ==========================================================
  // ROUND 2 REVIEW POSES
  // ==========================================================
  //
  // speed=1:
  //
  // f18 / t0.3
  //   Quiet settled quills.
  //   Neutral smaller nose.
  //   Relaxed eyes and cheeks.
  //
  // f46 / t0.767
  //   Grounded anticipation.
  //   Wider, compressed body.
  //   Quills begin gathering.
  //
  // f60 / t1.0
  //   First rapid sniff.
  //   Snout vertices extend.
  //   Nose narrows vertically.
  //
  // f72 / t1.2
  //   Extended curiosity pose.
  //   Crown and upper quills spread visibly.
  //   Rear quills remain delayed.
  //   Raised cheeks, wider eye contour.
  //   Asymmetric active eyebrows.
  //
  // f88 / t1.467
  //   Quill wave reaches the rear flank.
  //   Crown begins settling.
  //   Independent tip bending remains visible.
  //
  // f96 / t1.6
  //   Grounded material recovery.
  //   Damped quill recoil.
  //
  // f144 / t2.4
  //   Blink closure transition.
  //
  // f147 / t2.45
  //   Fully visible curved eyelids.
  //
  // f156 / t2.6
  //   Gradual reopening.
  //
  // f210 / t3.5
  //   Secondary sniff.
  //
  // f216 / t3.6
  //   Secondary delayed quill response.
  //
  // f249 / t4.15
  //   Final blink.
  //
  // f288 / t4.8
  //   Original neutral pose.
  //
  // ==========================================================
  // ROUND 2 CHANGE SUMMARY
  // ==========================================================
  //
  // - Rebuilt all identified weak closed contours.
  // - Smaller tapered nose instead of black sphere.
  // - Integrated elongated muzzle.
  // - Small partly concealed ears.
  // - Narrow tapered quills with rounded roots.
  // - Internal quill roots without closed border lines.
  // - Mirrored cubic contour handles.
  // - Four-vertex cubic ellipses.
  // - Independent eye contour deformation.
  // - Active cheeks and eyebrows.
  // - Local snout deformation synchronized with nose.
  // - Stronger crown-to-rear quill propagation.
  // - Separate root-to-tip temporal delay.
  // - Review-frame motion contrast assertions.
  // - Continuous canvas containment.
  // - Original palette retained.
  // - Original 55% minimum height retained.
  // - Original ±126 safety threshold retained.
  // - Canonical subpath-aware vertex references.
  //
  // No clipping used to hide overflowing geometry.
  // No weakened validation thresholds.
  // No suppressed exceptions.
  // No frame-dependent canvas clamping.
  // No unsupported animated vertex properties.
  //
  // Actual Rive runtime playback is required before
  // assigning a final subjective quality score.
}
