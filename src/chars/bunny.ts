// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// Round 4
// Base commit: ebbe3f0
// Base blob: 53f7b288a7c3a3cb0b4387d01a97cbc25ecdd045
//
// Design:
// - Milk-tea fur, pink inner ears, mint ribbon.
// - Long asymmetric ears, rounded cheeks, large hind feet.
// - Preserve the original seated bunny character.
//
// Improvements:
// - Rebuild major silhouettes using explicit cubic control points.
// - Subdivide curves with De Casteljau without changing their geometry.
// - Preserve independent incoming/outgoing handles where necessary.
// - Use smooth curvature for ears, forehead, cheeks and feet.
// - Avoid disconnected haunch shading and excessive internal outlines.
// - Improve gaze, nose twitch, smile and eyelid coordination.
// - Two hops with anticipation, contact squash and delayed recovery.
// - Apply a shared deformation field to all ear layers.
// - Validate every animated vertex against actual path topology.
//
// Animation:
// 288 frames / 60 fps / 4.8 seconds at speed=1.
//
// Verification:
// GitHub source and writer vertex constraints inspected.
// Compilation and runtime rendering of this revision are not verified.
// No changes have been written to GitHub.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Keyframe = TrackSpec["keyframes"][number];
type Ease = NonNullable<Keyframe["easing"]>;

type VertexProperty = Extract<
  TrackSpec["property"],
  "x" | "y" | "rotation" | "inDistance" | "outDistance"
>;

type Key = [
  frame: number,
  value: number,
  easing?: Ease,
];

type XY = readonly [number, number];

type Vec = {
  x: number;
  y: number;
};

type Cubic = readonly [Vec, Vec, Vec, Vec];

type Segment = readonly [
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x: number,
  y: number,
];

const END = 288;

const SIDES = [
  ["L", -1],
  ["R", 1],
] as const;

const E = {
  smooth: [0.42, 0, 0.58, 1] as Ease,
  settle: [0.16, 0.72, 0.32, 1] as Ease,
  anticipate: [0.52, 0, 0.82, 0.55] as Ease,
  launch: [0.16, 0.65, 0.35, 1] as Ease,
  fall: [0.48, 0, 0.86, 0.7] as Ease,
  close: [0.42, 0, 0.85, 0.7] as Ease,
  open: [0.12, 0.7, 0.35, 1] as Ease,
  linear: "linear" as Ease,
  hold: "hold" as Ease,
};

// ------------------------------------------------------------
// 01. Numeric and geometric helpers
// ------------------------------------------------------------

function clamp(
  value: number,
  lo: number,
  hi: number,
): number {
  return Math.max(lo, Math.min(hi, value));
}

function mix(
  a: string,
  b: string,
  amount: number,
): string {
  const t = clamp(amount, 0, 1);

  return "#" + [1, 3, 5].map((i) => {
    const x = Number.parseInt(a.slice(i, i + 2), 16);
    const y = Number.parseInt(b.slice(i, i + 2), 16);

    return Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, "0");
  }).join("");
}

function vec(x: number, y: number): Vec {
  return { x, y };
}

function lerp(a: Vec, b: Vec, t: number): Vec {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function direction(a: Vec, b: Vec): number {
  return Math.atan2(
    b.y - a.y,
    b.x - a.x,
  ) * 180 / Math.PI;
}

function angleDifference(
  a: number,
  b: number,
): number {
  return ((a - b + 540) % 360) - 180;
}

function splitCubic(
  curve: Cubic,
  t: number,
): readonly [Cubic, Cubic] {
  const [p0, p1, p2, p3] = curve;

  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);

  const d = lerp(a, b, t);
  const e = lerp(b, c, t);

  const m = lerp(d, e, t);

  return [
    [p0, a, d, m],
    [m, e, c, p3],
  ];
}

function subdivide(
  curve: Cubic,
  output: Cubic[],
  maxLength: number,
  depth = 0,
): void {
  const length =
    distance(curve[0], curve[1]) +
    distance(curve[1], curve[2]) +
    distance(curve[2], curve[3]);

  if (length <= maxLength || depth >= 7) {
    output.push(curve);
    return;
  }

  const [left, right] = splitCubic(curve, 0.5);

  subdivide(left, output, maxLength, depth + 1);
  subdivide(right, output, maxLength, depth + 1);
}

// Convert explicit cubic segments into writer-compatible vertices.
//
// When incoming and outgoing tangents are collinear,
// use a mirrored/asymmetric cubic vertex.
//
// When they are not collinear, preserve both actual directions
// using a detached cubic vertex instead of silently changing
// the original curve.

function curvesToPoints(
  curves: readonly Cubic[],
  closed: boolean,
  maxLength = 4.5,
): Point[] {
  const segments: Cubic[] = [];

  for (const curve of curves) {
    subdivide(curve, segments, maxLength);
  }

  if (segments.length === 0) {
    throw new Error("Bunny: empty cubic path");
  }

  const result: Point[] = [];

  for (let i = 0; i < segments.length; i++) {
    const current = segments[i]!;

    const previous = i > 0
      ? segments[i - 1]
      : closed
        ? segments[segments.length - 1]
        : undefined;

    const p = current[0];

    const outDistance = distance(p, current[1]);

    const inDistance = previous
      ? distance(p, previous[2])
      : 0;

    const outAngle = outDistance > 1e-7
      ? direction(p, current[1])
      : previous && inDistance > 1e-7
        ? direction(previous[2], p)
        : direction(p, current[3]);

    const inAngle = previous && inDistance > 1e-7
      ? direction(p, previous[2])
      : outAngle + 180;

    const detached =
      inDistance > 1e-7 &&
      outDistance > 1e-7 &&
      Math.abs(
        angleDifference(inAngle, outAngle + 180),
      ) > 0.0001;

    result.push({
      x: p.x,
      y: p.y,
      cubic: {
        rotation: outAngle,
        inDistance,
        outDistance,
        ...(detached
          ? { inRotation: inAngle }
          : {}),
      },
    });
  }

  if (!closed) {
    const last = segments[segments.length - 1]!;
    const p = last[3];
    const inDistance = distance(p, last[2]);

    result.push({
      x: p.x,
      y: p.y,
      cubic: {
        rotation: inDistance > 1e-7
          ? direction(last[2], p)
          : direction(last[0], p),
        inDistance,
        outDistance: 0,
      },
    });
  }

  return result;
}

// Explicit SVG-style cubic path builder.
//
// Unlike automatic corner rounding, every segment has
// independently authored control points.

function bezier(
  start: XY,
  commands: readonly Segment[],
  closed = true,
  maxLength = 4.5,
): Point[] {
  const curves: Cubic[] = [];

  const first = vec(start[0], start[1]);

  let current = first;

  for (const [
    c1x, c1y,
    c2x, c2y,
    x, y,
  ] of commands) {
    const end = vec(x, y);

    curves.push([
      current,
      vec(c1x, c1y),
      vec(c2x, c2y),
      end,
    ]);

    current = end;
  }

  if (closed && distance(first, current) > 1e-6) {
    throw new Error(
      "Bunny: closed cubic path must return to its start",
    );
  }

  return curvesToPoints(curves, closed, maxLength);
}

// Smooth path helper for secondary highlights and details.
// Main silhouettes use explicit bezier() geometry.

function organic(
  vertices: readonly XY[],
  tension = 0.34,
  closed = true,
  maxLength = 4.5,
): Point[] {
  const n = vertices.length;

  if (n < 2) {
    throw new Error(
      "Bunny: organic path requires two or more vertices",
    );
  }

  const points = vertices.map(([x, y], i) => {
    const previous = vertices[
      closed
        ? (i + n - 1) % n
        : Math.max(0, i - 1)
    ]!;

    const next = vertices[
      closed
        ? (i + 1) % n
        : Math.min(n - 1, i + 1)
    ]!;

    const ax = x - previous[0];
    const ay = y - previous[1];

    const bx = next[0] - x;
    const by = next[1] - y;

    const a = Math.hypot(ax, ay);
    const b = Math.hypot(bx, by);

    const tx =
      ax / Math.max(a, 1e-6) +
      bx / Math.max(b, 1e-6);

    const ty =
      ay / Math.max(a, 1e-6) +
      by / Math.max(b, 1e-6);

    const length = Math.max(
      Math.hypot(tx, ty),
      1e-6,
    );

    const ux = tx / length;
    const uy = ty / length;

    return {
      p: vec(x, y),

      incoming: vec(
        x - ux * a * tension,
        y - uy * a * tension,
      ),

      outgoing: vec(
        x + ux * b * tension,
        y + uy * b * tension,
      ),
    };
  });

  const curves: Cubic[] = [];

  const count = closed ? n : n - 1;

  for (let i = 0; i < count; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;

    curves.push([
      a.p,
      a.outgoing,
      b.incoming,
      b.p,
    ]);
  }

  return curvesToPoints(
    curves,
    closed,
    maxLength,
  );
}

function mirrorX(
  points: readonly Point[],
): Point[] {
  return points.map((p) => ({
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
                    180 - p.cubic.inRotation,
                }
              : {}),
          },
        }
      : {}),
  }));
}

// ------------------------------------------------------------
// 02. Paint helpers
// ------------------------------------------------------------

function linear(
  light: string,
  dark: string,
  width: number,
  height: number,
  middle?: string,
  offsetY = 0,
): Gradient {
  return {
    type: "linear",

    start: {
      x: -width * 0.36,
      y: offsetY - height * 0.48,
    },

    end: {
      x: width * 0.35,
      y: offsetY + height * 0.52,
    },

    stops: middle
      ? [
          { color: light, position: 0 },
          { color: middle, position: 0.46 },
          { color: dark, position: 1 },
        ]
      : [
          { color: light, position: 0 },
          { color: dark, position: 1 },
        ],
  };
}

function radial(
  center: string,
  edge: string,
  radius: number,
  x = 0,
  y = 0,
): Gradient {
  return {
    type: "radial",

    start: { x, y },

    end: {
      x: x + radius,
      y,
    },

    stops: [
      { color: center, position: 0 },
      { color: edge, position: 1 },
    ],
  };
}

// ------------------------------------------------------------
// 03. Vertex topology and property validation
// ------------------------------------------------------------

function getSubpaths(
  shape: ShapeSpec,
): readonly (readonly Point[])[] {
  if (shape.type !== "polygon") {
    return [];
  }

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map((s) => s.points);
  }

  return shape.points
    ? [shape.points]
    : [];
}

function resolveVertex(
  shape: ShapeSpec | undefined,
  subpathIndex: number,
  pointIndex: number,
): Point | undefined {
  if (
    !shape ||
    shape.type !== "polygon" ||
    !Number.isSafeInteger(subpathIndex) ||
    !Number.isSafeInteger(pointIndex) ||
    subpathIndex < 0 ||
    pointIndex < 0
  ) {
    return undefined;
  }

  const point =
    getSubpaths(shape)[subpathIndex]?.[pointIndex];

  if (
    !point ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    return undefined;
  }

  return point;
}

function supportsVertexProperty(
  point: Point,
  property: string,
): boolean {
  if (property === "x" || property === "y") {
    return true;
  }

  const cubic = point.cubic;

  if (!cubic) {
    return false;
  }

  const inD =
    cubic.inDistance ??
    cubic.distance ??
    0;

  const outD =
    cubic.outDistance ??
    cubic.distance ??
    0;

  const detached =
    cubic.inRotation !== undefined;

  const mirrored =
    !detached &&
    inD === outD;

  switch (property) {
    case "rotation":
      return (
        !detached &&
        Number.isFinite(cubic.rotation)
      );

    case "inDistance":
      return (
        !mirrored &&
        Number.isFinite(inD)
      );

    case "outDistance":
      return (
        !mirrored &&
        Number.isFinite(outD)
      );

    default:
      return false;
  }
}

function vertexTarget(
  shape: ShapeSpec | undefined,
  subpathIndex: number,
  pointIndex: number,
  property: VertexProperty,
): string | undefined {
  if (
    !shape ||
    !shape.id ||
    shape.id.includes("#")
  ) {
    return undefined;
  }

  const point = resolveVertex(
    shape,
    subpathIndex,
    pointIndex,
  );

  if (
    !point ||
    !supportsVertexProperty(point, property)
  ) {
    return undefined;
  }

  return `${shape.id}#p${subpathIndex}_${pointIndex}`;
}

function validateVertexTarget(
  shapes: ReadonlyMap<string, ShapeSpec>,
  target: string,
  property: string,
): boolean {
  const match =
    /^([^#]+)#p(\d+)_(\d+)$/.exec(target);

  if (!match) {
    return false;
  }

  const point = resolveVertex(
    shapes.get(match[1]!),
    Number(match[2]),
    Number(match[3]),
  );

  return (
    point !== undefined &&
    supportsVertexProperty(point, property)
  );
}

// ------------------------------------------------------------
// 04. Character entry point
// ------------------------------------------------------------

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

  // Original hand-authored palette.

  const C = {
    ink: dark ? "#443148" : "#49343E",
    inkSoft: dark ? "#795565" : "#89636A",

    furLight: "#FFF5E6",
    fur: "#F1D8BC",
    furMid: "#E5BE9D",
    furDark: "#C9977D",
    furDeep: "#AD7868",

    creamLight: "#FFFCF4",
    cream: "#FFF0DC",
    creamShadow: "#EBCBB3",

    pinkLight: "#FFD3D5",
    pink: "#EFA0AB",
    pinkDark: "#CF778E",
    pinkDeep: "#B96882",

    blush: "#F1A1AF",
    blushLight: "#FFD1CA",

    eye: "#382938",
    iris: "#79505C",
    pupil: "#261F2C",
    eyeLight: "#FFFFFF",
    eyeBounce: "#E7B0A8",

    noseLight: "#F7B3BC",
    nose: "#DA8197",
    noseDark: "#AD5674",

    ribbonLight: "#A9D9CC",
    ribbon: "#72B7AB",
    ribbonDark: "#418F8D",

    shadow: dark ? "#100B18" : "#856476",
  };

  const accent =
    typeof pal.accent === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(pal.accent)
      ? mix(C.ribbon, pal.accent, 0.12)
      : C.ribbon;

  const W = {
    outer: 2.55,
    inner: 1.65,
    face: 1.45,
    detail: 0.95,
  };

  const stroke = (
    thickness: number = W.outer,
    color: string = C.ink,
  ): Stroke => ({
    color,
    thickness,
    cap: "round",
    join: "round",
  });

  const paint = (
    gradient: Gradient,
  ): Fill => ({
    gradient,
  });

  const furPaint = (
    width: number,
    height: number,
    offsetY = 0,
  ): Fill => paint(
    linear(
      C.furLight,
      C.furDark,
      width,
      height,
      C.fur,
      offsetY,
    ),
  );

  const creamPaint = (
    width: number,
    height: number,
    offsetY = 0,
  ): Fill => paint(
    linear(
      C.creamLight,
      C.creamShadow,
      width,
      height,
      C.cream,
      offsetY,
    ),
  );

  const g = (
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<(typeof groups)[number]> = {},
  ): void => {
    groups.push({
      id,
      parent,
      x,
      y,
      ...extra,
    });
  };

  const oval = (
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void => {
    shapes.push({
      id,
      parent,
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: { color },
      ...extra,
    });
  };

  const path = (
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x,
      y,
      points,
      closed: true,
      fill: { color },
      ...extra,
    });
  };

  const line = (
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    thickness = W.face,
    opacity = 1,
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x,
      y,
      points,
      closed: false,
      opacity,
      stroke: stroke(thickness, color),
    });
  };

  // ----------------------------------------------------------
  // 05. Hierarchy and framing
  //
  // Keep the original visual proportions.
  // Height occupancy remains the relevant framing criterion.
  // The hop pivot is located at the ground contact point.
  // ----------------------------------------------------------

  g("bunny-shadow", "root", -3, 105);

  g("bunny-layout", "root", -3, 103, {
    scaleX: 1.035,
    scaleY: 0.97,
  });

  g("bunny-hop", "bunny-layout");

  g("bunny-tail", "bunny-hop", 47, -45);
  g("bunny-body", "bunny-hop", 0, -43);

  g("bunny-foot-L", "bunny-hop", -28, -12);
  g("bunny-foot-R", "bunny-hop", 28, -12);

  g("bunny-head", "bunny-hop", -3, -103);

  g("bunny-ear-R", "bunny-head", 25, -34, {
    rotation: 17,
  });

  g("bunny-ear-L", "bunny-head", -25, -34, {
    rotation: -13,
  });

  for (const [suffix, side] of SIDES) {
    g(
      `bunny-eye-${suffix}`,
      "bunny-head",
      side * 23,
      -1,
    );

    g(
      `bunny-gaze-${suffix}`,
      `bunny-eye-${suffix}`,
      -side * 0.3,
      0,
    );

    g(
      `bunny-lid-${suffix}`,
      "bunny-head",
      side * 23,
      -1,
      { opacity: 0 },
    );

    g(
      `bunny-brow-group-${suffix}`,
      "bunny-head",
      side * 23,
      -17,
    );

    g(
      `bunny-whiskers-${suffix}`,
      "bunny-head",
      side * 32,
      18,
    );

    g(
      `bunny-cheek-${suffix}`,
      "bunny-head",
      side * 38,
      14,
    );

    g(
      `bunny-paw-${suffix}`,
      "bunny-body",
      side * 24,
      -7,
      { rotation: -side * 9 },
    );
  }

  g("bunny-sniff", "bunny-head", 0, 19);
  g("bunny-nose", "bunny-sniff", 0, -3);
  g("bunny-mouth", "bunny-sniff", 0, 4);

  g("bunny-ribbon", "bunny-head", 3, 39);
  g("bunny-ribbon-tail", "bunny-ribbon", 3, 3);

  // ----------------------------------------------------------
  // 06. Ground shadow
  // ----------------------------------------------------------

  const shadowWide = dark ? 0.16 : 0.13;
  const shadowMid = dark ? 0.22 : 0.14;
  const shadowContact = dark ? 0.32 : 0.22;

  oval(
    "bunny-shadow-wide",
    "bunny-shadow",
    0, 0,
    154, 21,
    C.shadow,
    {
      fill: paint(
        radial(
          C.shadow,
          dark ? "#00100B18" : "#00856476",
          77,
        ),
      ),
      opacity: shadowWide,
    },
  );

  oval(
    "bunny-shadow-mid",
    "bunny-shadow",
    0, -1,
    130, 12,
    C.shadow,
    { opacity: shadowMid },
  );

  oval(
    "bunny-shadow-contact",
    "bunny-shadow",
    0, -3,
    109, 6,
    C.shadow,
    { opacity: shadowContact },
  );

  // ----------------------------------------------------------
  // 07. Cotton tail
  //
  // Continuous rounded lobes rather than angular tufts.
  // ----------------------------------------------------------

  const tail = bezier(
    [-19, 7],
    [
      [-23, 1, -20, -10, -15, -15],
      [-10, -20, 0, -21, 5, -17],
      [8, -15, 10, -14, 13, -16],
      [21, -21, 26, -12, 26, -3],
      [26, 7, 20, 13, 12, 16],
      [1, 20, -13, 17, -19, 7],
    ],
  );

  path(
    "bunny-tail-silhouette",
    "bunny-tail",
    0, 0,
    tail,
    C.cream,
    {
      fill: paint(
        linear(
          C.creamLight,
          C.furDark,
          48, 40,
          C.cream,
        ),
      ),
      stroke: stroke(),
    },
  );

  path(
    "bunny-tail-light",
    "bunny-tail",
    -2, -3,
    bezier(
      [-13, 1],
      [
        [-15, -5, -10, -12, -3, -12],
        [6, -13, 14, -8, 14, -1],
        [14, 5, 6, 8, -2, 7],
        [-9, 7, -12, 5, -13, 1],
      ],
    ),
    C.creamLight,
    { opacity: 0.74 },
  );

  line(
    "bunny-tail-fold",
    "bunny-tail",
    0, 0,
    bezier(
      [17, 3],
      [
        [15, 9, 8, 12, 2, 13],
      ],
      false,
      3,
    ),
    C.furDeep,
    W.detail,
    0.35,
  );

  // ----------------------------------------------------------
  // 08. Body
  //
  // Broad continuous body with controlled shoulder curvature.
  // ----------------------------------------------------------

  const body = bezier(
    [0, -39],
    [
      [23, -39, 39, -24, 46, -5],
      [52, 12, 52, 25, 38, 33],
      [28, 39, 13, 40, 0, 39],
      [-13, 40, -28, 39, -38, 33],
      [-52, 25, -52, 12, -46, -5],
      [-39, -24, -23, -39, 0, -39],
    ],
  );

  path(
    "bunny-body-silhouette",
    "bunny-body",
    0, 0,
    body,
    C.fur,
    {
      fill: furPaint(102, 80),
      stroke: stroke(),
    },
  );

  path(
    "bunny-body-underpaint",
    "bunny-body",
    0, 0,
    bezier(
      [42, -3],
      [
        [49, 11, 47, 24, 36, 30],
        [19, 39, -7, 38, -25, 32],
        [-31, 30, -35, 27, -36, 25],
        [-14, 30, 13, 22, 27, 12],
        [35, 7, 40, 1, 42, -3],
      ],
    ),
    C.furDeep,
    { opacity: 0.12 },
  );

  path(
    "bunny-belly",
    "bunny-body",
    0, 0,
    bezier(
      [0, -24],
      [
        [16, -24, 26, -13, 29, 3],
        [33, 21, 18, 33, 0, 33],
        [-18, 33, -33, 21, -29, 3],
        [-26, -13, -16, -24, 0, -24],
      ],
    ),
    C.cream,
    { fill: creamPaint(62, 59) },
  );

  path(
    "bunny-belly-light",
    "bunny-body",
    -5, -5,
    bezier(
      [-15, 0],
      [
        [-15, -10, -7, -15, 2, -14],
        [11, -13, 14, -4, 11, 5],
        [8, 14, -5, 16, -12, 9],
        [-14, 7, -15, 4, -15, 0],
      ],
    ),
    C.creamLight,
    { opacity: 0.36 },
  );

  // ----------------------------------------------------------
  // 09. Haunch shading
  //
  // Integrated tonal shapes replace hard overlapping outlines.
  // ----------------------------------------------------------

  const haunch = bezier(
    [-6, -16],
    [
      [5, -19, 15, -10, 18, 0],
      [22, 14, 13, 23, 0, 23],
      [-12, 23, -18, 14, -18, 2],
      [-18, -7, -13, -13, -6, -16],
    ],
  );

  const haunchSeam = bezier(
    [-7, -14],
    [
      [-14, -10, -17, 0, -15, 8],
      [-14, 13, -10, 17, -5, 19],
    ],
    false,
    3.5,
  );

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-haunch-${suffix}`,
      "bunny-body",
      side * 28,
      12,
      side < 0
        ? mirrorX(haunch)
        : haunch,
      C.fur,
      {
        fill: paint(
          linear(
            C.furLight,
            C.furDark,
            38, 42,
            C.furMid,
          ),
        ),
        opacity: 0.82,
      },
    );

    line(
      `bunny-haunch-seam-${suffix}`,
      "bunny-body",
      side * 28,
      12,
      side < 0
        ? mirrorX(haunchSeam)
        : haunchSeam,
      C.inkSoft,
      W.detail,
      0.44,
    );

    oval(
      `bunny-haunch-glow-${suffix}`,
      "bunny-body",
      side * 31 - 3,
      7,
      15, 8,
      C.furLight,
      {
        opacity: 0.3,
        rotation: side * 19,
      },
    );
  }

  // ----------------------------------------------------------
  // 10. Hind feet
  //
  // Rebuild using continuous rounded cubic curves.
  // The lower edge has a slight curvature rather than a long,
  // flat polygon-like segment.
  // ----------------------------------------------------------

  const foot = bezier(
    [-27, 1],
    [
      [-27, -7, -16, -13, 0, -13],
      [16, -13, 27, -7, 27, 1],
      [27, 9, 17, 12, 0, 12],
      [-17, 12, -27, 9, -27, 1],
    ],
    true,
    3.8,
  );

  const footHighlight = bezier(
    [-19, -2],
    [
      [-18, -8, -8, -10, 3, -9],
      [13, -8, 20, -4, 20, 1],
      [20, 5, 10, 6, -1, 5],
      [-12, 5, -20, 3, -19, -2],
    ],
    true,
    3.5,
  );

  const footShade = bezier(
    [-23, 4],
    [
      [-15, 8, 14, 8, 23, 4],
      [20, 9, 11, 10, 0, 10],
      [-11, 10, -20, 9, -23, 4],
    ],
    true,
    3.5,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-foot-${suffix}`;

    path(
      `bunny-foot-silhouette-${suffix}`,
      parent,
      0, 0,
      foot,
      C.fur,
      {
        fill: furPaint(55, 28),
        stroke: stroke(),
      },
    );

    path(
      `bunny-foot-shade-${suffix}`,
      parent,
      0, 0,
      footShade,
      C.furDeep,
      { opacity: 0.16 },
    );

    path(
      `bunny-foot-highlight-${suffix}`,
      parent,
      -2, -1,
      footHighlight,
      C.furLight,
      { opacity: 0.7 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-foot-toe-${suffix}-${i}`,
        parent,
        side * (8 + i * 7),
        4.7,
        bezier(
          [0, -3],
          [
            [
              -0.6 * side, -1.6,
              -0.7 * side, 0.4,
              -0.6 * side, 2.1,
            ],
          ],
          false,
          2.5,
        ),
        C.inkSoft,
        W.detail,
        0.65,
      );
    }
  }

  // ----------------------------------------------------------
  // 11. Long ears
  //
  // Explicit long cubic segments produce rounded tips,
  // gradual taper and continuous side contours.
  //
  // All ear details use the same local coordinate system.
  // ----------------------------------------------------------

  const earOuterL = bezier(
    [-11, 10],
    [
      [-17, -2, -19, -25, -17, -43],
      [-16, -60, -10, -73, 0, -74],
      [10, -75, 16, -62, 17, -46],
      [19, -27, 14, -3, 8, 8],
      [4, 15, -7, 17, -11, 10],
    ],
    true,
    3.6,
  );

  const earOuterR = bezier(
    [-10, 10],
    [
      [-16, -2, -17, -21, -15, -36],
      [-13, -52, -7, -64, 3, -63],
      [13, -62, 19, -49, 18, -34],
      [17, -16, 13, 1, 7, 9],
      [3, 15, -7, 16, -10, 10],
    ],
    true,
    3.6,
  );

  const earInnerL = bezier(
    [-5, 1],
    [
      [-10, -10, -11, -29, -10, -43],
      [-9, -56, -5, -64, 1, -64],
      [7, -64, 11, -54, 11, -41],
      [12, -26, 8, -9, 4, 0],
      [2, 5, -3, 6, -5, 1],
    ],
    true,
    3.3,
  );

  const earInnerR = bezier(
    [-4, 1],
    [
      [-9, -10, -10, -25, -8, -37],
      [-6, -47, -2, -54, 4, -53],
      [10, -52, 13, -44, 12, -33],
      [11, -20, 8, -7, 4, 0],
      [2, 5, -2, 5, -4, 1],
    ],
    true,
    3.3,
  );

  for (const suffix of ["R", "L"] as const) {
    const parent = `bunny-ear-${suffix}`;

    const left = suffix === "L";

    const outerHeight = left ? 88 : 77;
    const innerHeight = left ? 69 : 58;

    const tipY = left ? -74 : -63;

    path(
      `bunny-ear-silhouette-${suffix}`,
      parent,
      0, 0,
      left ? earOuterL : earOuterR,
      C.fur,
      {
        fill: furPaint(
          37,
          outerHeight,
          -outerHeight * 0.36,
        ),
        stroke: stroke(),
      },
    );

    path(
      `bunny-ear-inner-${suffix}`,
      parent,
      0, 0,
      left ? earInnerL : earInnerR,
      C.pink,
      {
        fill: paint(
          linear(
            C.pinkLight,
            C.pinkDeep,
            22,
            innerHeight,
            C.pink,
            -innerHeight * 0.4,
          ),
        ),
        stroke: stroke(
          W.detail,
          C.furDeep,
        ),
      },
    );

    path(
      `bunny-ear-rim-light-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-12, -10],
        [
          [-16, -27, -15, tipY + 25, -9, tipY + 12],
          [-6, tipY + 6, -3, tipY + 4, 0, tipY + 4],
          [-6, tipY + 12, -10, tipY + 27, -11, -31],
          [-12, -21, -9, -13, -9, -10],
          [-9, -7, -11, -7, -12, -10],
        ],
        true,
        3.5,
      ),
      C.creamLight,
      { opacity: 0.72 },
    );

    path(
      `bunny-ear-inner-glow-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-5, tipY + 21],
        [
          [-3, tipY + 13, 3, tipY + 11, 6, tipY + 19],
          [9, tipY + 29, 7, -30, 4, -22],
          [2, -17, -1, -18, -3, -24],
          [-7, -34, -8, tipY + 30, -5, tipY + 21],
        ],
        true,
        3.5,
      ),
      C.pinkLight,
      { opacity: 0.48 },
    );

    path(
      `bunny-ear-inner-shade-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-7, -23],
        [
          [-4, -12, 1, -8, 6, -17],
          [7, -7, 4, 1, 0, 2],
          [-5, 1, -7, -12, -7, -23],
        ],
      ),
      C.pinkDeep,
      { opacity: 0.16 },
    );

    line(
      `bunny-ear-fold-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-6, -12],
        [
          [-4, -6, 0, -4, 4, -5],
        ],
        false,
        3,
      ),
      C.pinkDeep,
      W.detail,
      0.4,
    );
  }

  // ----------------------------------------------------------
  // 12. Head silhouette
  //
  // Four principal curves replace many short, manually angled
  // segments around the forehead and cheeks.
  //
  // Each principal junction has matching tangent direction.
  // ----------------------------------------------------------

  const head = bezier(
    [0, -45],
    [
      [25, -45, 45, -30, 53, -10],
      [57, 0, 59, 10, 56, 19],
      [51, 34, 28, 40, 0, 40],
      [-28, 40, -51, 34, -56, 19],
      [-59, 10, -57, 0, -53, -10],
      [-45, -30, -25, -45, 0, -45],
    ],
    true,
    3.7,
  );

  path(
    "bunny-head-silhouette",
    "bunny-head",
    0, 0,
    head,
    C.fur,
    {
      fill: furPaint(118, 87),
      stroke: stroke(),
    },
  );

  path(
    "bunny-head-lower-shade",
    "bunny-head",
    0, 0,
    bezier(
      [52, 4],
      [
        [56, 15, 48, 27, 33, 32],
        [11, 40, -25, 37, -43, 26],
        [-47, 23, -48, 20, -49, 18],
        [-26, 29, 6, 31, 30, 20],
        [42, 15, 48, 9, 52, 4],
      ],
    ),
    C.furDeep,
    { opacity: 0.13 },
  );

  path(
    "bunny-forehead-light",
    "bunny-head",
    -9, -25,
    bezier(
      [-29, 2],
      [
        [-31, -7, -12, -15, 5, -13],
        [19, -12, 28, -5, 24, 2],
        [18, 10, -2, 7, -16, 9],
        [-24, 10, -28, 7, -29, 2],
      ],
    ),
    C.creamLight,
    { opacity: 0.38 },
  );

  oval(
    "bunny-forehead-specular",
    "bunny-head",
    -23, -29,
    20, 6.5,
    C.creamLight,
    {
      opacity: 0.78,
      rotation: -18,
    },
  );

  oval(
    "bunny-forehead-specular-dot",
    "bunny-head",
    -7, -33,
    4.8, 3,
    C.creamLight,
    {
      opacity: 0.66,
      rotation: -13,
    },
  );

  // ----------------------------------------------------------
  // 13. Face mask and cheeks
  // ----------------------------------------------------------

  path(
    "bunny-face-mask",
    "bunny-head",
    0, 0,
    bezier(
      [0, 10],
      [
        [14, 8, 23, 4, 34, 8],
        [43, 11, 46, 18, 38, 25],
        [29, 33, 15, 35, 0, 35],
        [-15, 35, -29, 33, -38, 25],
        [-46, 18, -43, 11, -34, 8],
        [-23, 4, -14, 8, 0, 10],
      ],
    ),
    C.cream,
    {
      fill: creamPaint(
        92,
        34,
        20,
      ),
    },
  );

  const cheekTuft = bezier(
    [0, 0],
    [
      [-3, 2.2, -7, 2.3, -10, 0.7],
    ],
    false,
    3,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-cheek-${suffix}`;

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-cheek-fur-${suffix}-${i}`,
        "bunny-head",
        side * (43 + i * 3),
        -9 + i * 5,
        side < 0
          ? mirrorX(cheekTuft)
          : cheekTuft,
        C.furDeep,
        W.detail,
        i === 0 ? 0.31 : 0.22,
      );
    }

    oval(
      `bunny-blush-halo-${suffix}`,
      parent,
      0, 0,
      28, 18,
      C.blush,
      {
        fill: paint(
          radial(
            C.blush,
            "#00F1A1AF",
            14,
          ),
        ),
        opacity: 0.58,
        rotation: -side * 8,
      },
    );

    oval(
      `bunny-blush-core-${suffix}`,
      parent,
      0, 0,
      20, 11,
      C.blush,
      {
        fill: paint(
          radial(
            C.pink,
            "#00FFD1CA",
            11,
          ),
        ),
        opacity: 0.76,
        rotation: -side * 8,
      },
    );

    oval(
      `bunny-blush-shine-${suffix}`,
      parent,
      -3, -3,
      7.5, 2.3,
      C.creamLight,
      {
        opacity: 0.42,
        rotation: -12,
      },
    );
  }

  // ----------------------------------------------------------
  // 14. Eyes and eyelids
  //
  // The white of the eye provides sufficient clearance for gaze.
  // The iris, pupil and specular highlights move together.
  //
  // Closed eyelids remain separate paths.
  // ----------------------------------------------------------

  const brow = bezier(
    [-7, 2],
    [
      [-3, -2, 2, -2, 7, 1],
    ],
    false,
    3,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-eye-${suffix}`;
    const gaze = `bunny-gaze-${suffix}`;

    line(
      `bunny-brow-${suffix}`,
      `bunny-brow-group-${suffix}`,
      0, 0,
      side < 0 ? brow : mirrorX(brow),
      C.inkSoft,
      W.face,
      0.86,
    );

    oval(
      `bunny-eye-socket-${suffix}`,
      parent,
      0, 1,
      19.5, 26,
      C.furDeep,
      { opacity: 0.11 },
    );

    oval(
      `bunny-eye-white-${suffix}`,
      parent,
      0, 0,
      18.5, 24,
      C.creamLight,
      { stroke: stroke(W.detail) },
    );

    oval(
      `bunny-eye-iris-${suffix}`,
      gaze,
      0, 0.4,
      12.7, 18.5,
      C.eye,
      {
        fill: paint(
          linear(
            C.pupil,
            C.iris,
            13, 19,
            C.eye,
          ),
        ),
      },
    );

    oval(
      `bunny-eye-pupil-${suffix}`,
      gaze,
      -0.15, -0.8,
      9.1, 14,
      C.pupil,
    );

    path(
      `bunny-eye-reflection-${suffix}`,
      gaze,
      0, 5,
      bezier(
        [-4.5, -1],
        [
          [-2, 1, 2, 1, 4.5, -1],
          [4, 2, 2, 3.2, 0, 3.2],
          [-2, 3.2, -4, 2, -4.5, -1],
        ],
        true,
        2.5,
      ),
      C.eyeBounce,
      { opacity: 0.48 },
    );

    oval(
      `bunny-eye-shine-main-${suffix}`,
      gaze,
      -2.8, -4.4,
      4.7, 5.6,
      C.eyeLight,
      { rotation: -15 },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`,
      gaze,
      2.8, 3.4,
      2.2, 2.5,
      C.eyeLight,
      { opacity: 0.92 },
    );

    line(
      `bunny-eye-upper-lid-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-8.5, -2],
        [
          [-8, -9, -4, -12, 0, -12],
          [5, -12, 8, -8, 8.5, -3],
        ],
        false,
        2.8,
      ),
      C.ink,
      W.face,
    );

    line(
      `bunny-closed-lid-${suffix}`,
      `bunny-lid-${suffix}`,
      0, 0,
      bezier(
        [-8.5, 1.4],
        [
          [-4, -2.8, 4, -2.8, 8.5, 1.4],
        ],
        false,
        2.8,
      ),
      C.ink,
      W.inner,
    );
  }

  // ----------------------------------------------------------
  // 15. Muzzle and mouth
  //
  // Smooth overlapping muzzle pads.
  // Mouth and incisors remain a coordinated group.
  // ----------------------------------------------------------

  const muzzle = bezier(
    [-2, -10],
    [
      [6, -10, 9, -2, 5, 5],
      [1, 12, -10, 12, -16, 6],
      [-23, -1, -13, -10, -2, -10],
    ],
    true,
    3.2,
  );

  oval(
    "bunny-chin-shade",
    "bunny-sniff",
    0, 10,
    31, 11,
    C.creamShadow,
    { opacity: 0.32 },
  );

  path(
    "bunny-mouth-interior",
    "bunny-mouth",
    0, 1,
    bezier(
      [-8, -2],
      [
        [-4, -4, 4, -4, 8, -2],
        [8, 4, 4, 8, 0, 8],
        [-4, 8, -8, 4, -8, -2],
      ],
      true,
      2.5,
    ),
    C.ink,
  );

  path(
    "bunny-incisors",
    "bunny-mouth",
    0, 4,
    bezier(
      [-5, -4],
      [
        [-3, -5, 3, -5, 5, -4],
        [5, -1, 5, 2, 2.5, 2],
        [0.8, 2, -0.8, 2, -2.5, 2],
        [-5, 2, -5, -1, -5, -4],
      ],
      true,
      2.5,
    ),
    C.creamLight,
    {
      stroke: stroke(
        W.detail,
        C.inkSoft,
      ),
    },
  );

  line(
    "bunny-incisors-divider",
    "bunny-mouth",
    0, 4,
    bezier(
      [0, -3],
      [
        [0, -1.5, 0, 0, 0, 1.5],
      ],
      false,
      2.5,
    ),
    C.inkSoft,
    0.8,
    0.84,
  );

  path(
    "bunny-muzzle-L",
    "bunny-sniff",
    -1.5, 0,
    muzzle,
    C.creamLight,
    { fill: creamPaint(26, 22) },
  );

  path(
    "bunny-muzzle-R",
    "bunny-sniff",
    1.5, 0,
    mirrorX(muzzle),
    C.creamLight,
    { fill: creamPaint(26, 22) },
  );

  const smileL = bezier(
    [0, 0],
    [
      [0, 4, -4, 7, -8, 7.1],
      [-10, 7.2, -12, 6.2, -13.5, 4.7],
    ],
    false,
    2.6,
  );

  line(
    "bunny-smile-L",
    "bunny-sniff",
    0, -1,
    smileL,
    C.ink,
    W.face,
  );

  line(
    "bunny-smile-R",
    "bunny-sniff",
    0, -1,
    mirrorX(smileL),
    C.ink,
    W.face,
  );

  // ----------------------------------------------------------
  // 16. Heart-shaped nose
  // ----------------------------------------------------------

  const nose = bezier(
    [0, -4],
    [
      [-3, -7, -8, -5.6, -7, -2],
      [-6.5, 0.8, -2.3, 3.2, 0, 4.2],
      [2.3, 3.2, 6.5, 0.8, 7, -2],
      [8, -5.6, 3, -7, 0, -4],
    ],
    true,
    2.4,
  );

  path(
    "bunny-nose-shape",
    "bunny-nose",
    0, 0,
    nose,
    C.nose,
    {
      fill: paint(
        linear(
          C.noseLight,
          C.noseDark,
          14, 11,
          C.nose,
        ),
      ),
      stroke: stroke(
        W.detail,
        C.noseDark,
      ),
    },
  );

  oval(
    "bunny-nose-highlight",
    "bunny-nose",
    -2.2, -3.1,
    4.4, 2.2,
    "#FFE6E5",
    {
      opacity: 0.84,
      rotation: -14,
    },
  );

  // ----------------------------------------------------------
  // 17. Whiskers and freckles
  // ----------------------------------------------------------

  const whiskerUpper = bezier(
    [0, 0],
    [
      [7, -1.6, 13, -2.8, 20, -3.1],
    ],
    false,
    3,
  );

  const whiskerLower = bezier(
    [0, 3],
    [
      [6, 4.1, 12, 6.2, 17, 8],
    ],
    false,
    3,
  );

  for (const [suffix, side] of SIDES) {
    const freckles = [
      [9, -1, 1.6],
      [13, 1.5, 1.3],
      [8, 3.3, 1.1],
    ] as const;

    freckles.forEach(([x, y, size], i) => {
      oval(
        `bunny-freckle-${suffix}-${i}`,
        "bunny-sniff",
        side * x,
        y,
        size,
        size,
        C.inkSoft,
        { opacity: 0.62 },
      );
    });

    line(
      `bunny-whisker-upper-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0
        ? mirrorX(whiskerUpper)
        : whiskerUpper,
      C.inkSoft,
      W.detail,
      0.6,
    );

    line(
      `bunny-whisker-lower-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0
        ? mirrorX(whiskerLower)
        : whiskerLower,
      C.inkSoft,
      W.detail,
      0.48,
    );
  }

  // ----------------------------------------------------------
  // 18. Front paws
  //
  // Rounded, tapered paws with softened internal shading.
  // ----------------------------------------------------------

  const paw = bezier(
    [0, -12],
    [
      [8, -12, 12, 0, 12, 11],
      [12, 20, 7, 25, 0, 25],
      [-7, 25, -13, 20, -13, 11],
      [-13, 0, -8, -12, 0, -12],
    ],
    true,
    3.4,
  );

  const pawHighlight = bezier(
    [0, -7],
    [
      [6, -7, 7, 2, 5, 11],
      [3, 17, -2, 19, -5, 13],
      [-8, 6, -6, -6, 0, -7],
    ],
    true,
    3.2,
  );

  const pawShade = bezier(
    [8, 3],
    [
      [12, 11, 10, 19, 4, 21],
      [0, 23, -4, 21, -5, 19],
      [4, 17, 7, 10, 8, 3],
    ],
    true,
    3.2,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-paw-${suffix}`;

    path(
      `bunny-paw-silhouette-${suffix}`,
      parent,
      0, 0,
      side < 0
        ? paw
        : mirrorX(paw),
      C.fur,
      {
        fill: furPaint(27, 39, 6),
        stroke: stroke(W.inner),
      },
    );

    path(
      `bunny-paw-glow-${suffix}`,
      parent,
      -2, 0,
      pawHighlight,
      C.furLight,
      { opacity: 0.64 },
    );

    path(
      `bunny-paw-shade-${suffix}`,
      parent,
      0, 0,
      pawShade,
      C.furDeep,
      { opacity: 0.12 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-paw-toe-${suffix}-${i}`,
        parent,
        -3 + i * 6,
        19,
        bezier(
          [0, -3],
          [
            [0.2, -1.5, 0.1, 0.2, 0, 1.5],
          ],
          false,
          2,
        ),
        C.inkSoft,
        W.detail,
        0.65,
      );
    }
  }

  // ----------------------------------------------------------
  // 19. Mint ribbon
  //
  // The ribbon remains attached to the head/neck.
  // Its tails respond independently with delayed motion.
  // ----------------------------------------------------------

  const ribbonLoop = bezier(
    [0, -2],
    [
      [-7, -5, -14, -12, -18, -8],
      [-22, -4, -21, 5, -16, 8],
      [-10, 12, -4, 5, 0, 2],
      [1, 1, 1, -1, 0, -2],
    ],
    true,
    3,
  );

  path(
    "bunny-ribbon-tail-L",
    "bunny-ribbon-tail",
    0, 0,
    organic([
      [-7, 0],
      [-1, 1],
      [-4, 11],
      [-8, 18],
      [-10, 12],
      [-15, 14],
      [-12, 7],
    ], 0.26),
    C.ribbonDark,
    {
      fill: paint(
        linear(
          accent,
          C.ribbonDark,
          19, 20,
        ),
      ),
      stroke: stroke(W.face),
    },
  );

  path(
    "bunny-ribbon-tail-R",
    "bunny-ribbon-tail",
    0, 0,
    organic([
      [-1, 0],
      [6, 1],
      [10, 12],
      [7, 16],
      [3, 12],
      [0, 15],
      [-2, 8],
    ], 0.26),
    accent,
    {
      fill: paint(
        linear(
          C.ribbonLight,
          C.ribbonDark,
          15, 18,
        ),
      ),
      stroke: stroke(W.face),
    },
  );

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-ribbon-loop-${suffix}`,
      "bunny-ribbon",
      0, 0,
      side < 0
        ? ribbonLoop
        : mirrorX(ribbonLoop),
      accent,
      {
        fill: paint(
          linear(
            C.ribbonLight,
            C.ribbonDark,
            23, 20,
            accent,
          ),
        ),
        stroke: stroke(W.inner),
      },
    );

    line(
      `bunny-ribbon-crease-${suffix}`,
      "bunny-ribbon",
      0, 0,
      bezier(
        [side * 5, 0],
        [
          [
            side * 7, -1,
            side * 9, -2,
            side * 12, -2.5,
          ],
        ],
        false,
        3,
      ),
      C.ribbonDark,
      W.detail,
      0.72,
    );
  }

  oval(
    "bunny-ribbon-knot",
    "bunny-ribbon",
    0, 0,
    12, 12.5,
    accent,
    {
      fill: paint(
        linear(
          C.ribbonLight,
          C.ribbonDark,
          13, 14,
          accent,
        ),
      ),
      stroke: stroke(W.inner),
    },
  );

  oval(
    "bunny-ribbon-knot-glow",
    "bunny-ribbon",
    -2, -3,
    4.7, 2.6,
    "#E3FFF2",
    {
      opacity: 0.72,
      rotation: -15,
    },
  );

  // ----------------------------------------------------------
  // 20. Animation infrastructure
  // ----------------------------------------------------------

  const rate =
    Number.isFinite(speed) && speed > 0
      ? clamp(speed, 0.1, 8)
      : 1;

  const duration = Math.max(
    36,
    Math.round(END / rate),
  );

  const frame = (value: number): number =>
    clamp(
      Math.round(value * duration / END),
      0,
      duration,
    );

  const ids = new Set<string>();

  for (const item of [...groups, ...shapes]) {
    if (ids.has(item.id)) {
      throw new Error(
        `Bunny: duplicate scene ID ${item.id}`,
      );
    }

    ids.add(item.id);
  }

  const shapeMap = new Map(
    shapes.map((shape) => [
      shape.id,
      shape,
    ] as const),
  );

  const identities = new Set<string>();

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: readonly Key[],
  ): void => {
    if (keys.length === 0) {
      return;
    }

    if (target.includes("#")) {
      if (!validateVertexTarget(
        shapeMap,
        target,
        property,
      )) {
        throw new Error(
          `Bunny: invalid vertex track ${target}:${property}`,
        );
      }
    } else if (!ids.has(target)) {
      throw new Error(
        `Bunny: unknown target ${target}`,
      );
    }

    const identity = `${target}:${property}`;

    if (identities.has(identity)) {
      throw new Error(
        `Bunny: duplicate track ${identity}`,
      );
    }

    const mapped = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value) ||
        f < 0 ||
        f > END
      ) {
        throw new Error(
          `Bunny: invalid keyframe ${identity}`,
        );
      }

      const k = frame(f);

      mapped.set(k, {
        frame: k,
        value,
        ...(k < duration
          ? {
              easing: easing ?? E.smooth,
            }
          : {}),
      });
    }

    const first = keys[0]!;

    mapped.set(0, {
      frame: 0,
      value: first[1],
      easing: first[2] ?? E.smooth,
    });

    mapped.set(duration, {
      frame: duration,
      value: first[1],
    });

    tracks.push({
      target,
      property,
      keyframes: [...mapped.values()].sort(
        (a, b) => a.frame - b.frame,
      ),
    });

    identities.add(identity);
  };

  const vt = (
    shapeId: string,
    subpathIndex: number,
    pointIndex: number,
    property: VertexProperty,
    keys: readonly Key[],
  ): void => {
    const shape = shapeMap.get(shapeId);

    const target = vertexTarget(
      shape,
      subpathIndex,
      pointIndex,
      property,
    );

    if (target === undefined) {
      throw new Error(
        `Bunny: unsupported vertex ${shapeId}#p${subpathIndex}_${pointIndex}:${property}`,
      );
    }

    tr(target, property, keys);
  };

  const drive = (
    source: readonly Key[],
    base: number,
    amplitude: number,
  ): Key[] =>
    source.map(
      ([f, value, easing]): Key => [
        f,
        base + value * amplitude,
        easing,
      ],
    );

  const delay = (
    source: readonly Key[],
    amount: number,
  ): Key[] =>
    source.map(
      ([f, value, easing]): Key => [
        f === 0 || f === END
          ? f
          : clamp(f + amount, 1, END - 1),
        value,
        easing,
      ],
    );

  // ----------------------------------------------------------
  // 21. Primary motion
  //
  // 0-34:   relaxed breathing and sniffing
  // 35-66:  attention and asymmetric ear response
  // 67-90:  anticipation
  // 91-119: first hop
  // 120-156: landing and delayed recovery
  // 157-201: gaze change and expression
  // 202-215: second anticipation
  // 216-238: smaller hop
  // 239-270: recovery
  // 271-288: seamless return
  // ----------------------------------------------------------

  const hop: Key[] = [
    [0, 0],
    [90, 0, E.linear],
  ];

  const appendArc = (
    from: number,
    to: number,
    height: number,
  ): void => {
    for (let f = from; f <= to; f += 2) {
      const u = (f - from) / (to - from);

      hop.push([
        f,
        -4 * height * u * (1 - u),
        E.linear,
      ]);
    }

    if ((to - from) % 2 !== 0) {
      hop.push([
        to,
        0,
        E.linear,
      ]);
    }
  };

  appendArc(91, 119, 17);

  hop.push(
    [120, 0],
    [215, 0, E.linear],
  );

  appendArc(216, 238, 9);

  hop.push(
    [239, 0],
    [END, 0],
  );

  tr("bunny-hop", "y", hop);

  const squash: Key[] = [
    [0, 0],

    [60, 0],
    [71, 0.16, E.anticipate],
    [82, 0.65, E.anticipate],
    [89, 1, E.launch],

    [94, -0.34, E.settle],
    [101, -0.15],
    [107, 0.04],
    [114, -0.11],
    [119, 0, E.linear],

    [123, 0.95, E.settle],
    [132, -0.2],
    [143, 0.12],
    [157, 0],

    [201, 0],
    [210, 0.27, E.anticipate],
    [215, 0.61, E.launch],

    [220, -0.22],
    [229, 0.03],
    [238, 0],

    [242, 0.64, E.settle],
    [251, -0.13],
    [262, 0],

    [END, 0],
  ];

  tr(
    "bunny-hop",
    "scaleY",
    drive(squash, 1, -0.135),
  );

  tr(
    "bunny-hop",
    "scaleX",
    drive(squash, 1, 0.09),
  );

  tr(
    "bunny-hop",
    "x",
    [
      [0, 0],
      [90, 0, E.linear],
      [119, 3, E.linear],
      [215, 3, E.linear],
      [238, 0, E.linear],
      [END, 0],
    ],
  );

  tr(
    "bunny-hop",
    "rotation",
    [
      [0, 0],
      [91, 0],
      [98, -0.7],
      [107, 0.8],
      [119, 0],
      [216, 0],
      [227, -0.45],
      [238, 0],
      [END, 0],
    ],
  );

  // ----------------------------------------------------------
  // 22. Ground reaction
  // ----------------------------------------------------------

  const air: Key[] = hop.map(
    ([f, y, easing]): Key => [
      f,
      clamp(-y / 17, 0, 1),
      easing,
    ],
  );

  tr(
    "bunny-shadow",
    "scaleX",
    drive(air, 1, 0.12),
  );

  tr(
    "bunny-shadow",
    "scaleY",
    drive(air, 1, 0.14),
  );

  tr(
    "bunny-shadow-contact",
    "opacity",
    drive(
      air,
      shadowContact,
      -shadowContact * 0.95,
    ),
  );

  tr(
    "bunny-shadow-mid",
    "opacity",
    drive(
      air,
      shadowMid,
      -shadowMid * 0.58,
    ),
  );

  tr(
    "bunny-shadow-wide",
    "opacity",
    drive(
      air,
      shadowWide,
      -shadowWide * 0.18,
    ),
  );

  tr(
    "bunny-shadow",
    "x",
    [
      [0, -3],
      [90, -3, E.linear],
      [119, -3 + 3 * 1.035],
      [215, -3 + 3 * 1.035, E.linear],
      [238, -3],
      [END, -3],
    ],
  );

  // ----------------------------------------------------------
  // 23. Breathing
  // ----------------------------------------------------------

  const breath: Key[] = [
    [0, 0],
    [27, 1],
    [53, 0],
    [71, 0.35],
    [89, 0],
    [120, 0],
    [143, 0.42],
    [160, 0],
    [183, 1],
    [203, 0],
    [239, 0],
    [257, 0.6],
    [276, 0],
    [END, 0],
  ];

  tr(
    "bunny-body",
    "scaleX",
    drive(breath, 1, 0.018),
  );

  tr(
    "bunny-body",
    "scaleY",
    drive(breath, 1, 0.028),
  );

  tr(
    "bunny-belly",
    "scaleX",
    drive(delay(breath, 3), 1, 0.018),
  );

  // ----------------------------------------------------------
  // 24. Head follow-through
  // ----------------------------------------------------------

  tr(
    "bunny-head",
    "y",
    [
      [0, -103],
      [27, -104.5],
      [43, -103],
      [55, -105],
      [67, -104.2],

      [82, -100.4],
      [93, -99.8],
      [101, -103.8],
      [108, -104.5],
      [119, -103.8],

      [126, -98.8, E.settle],
      [137, -105],
      [148, -102.2],
      [160, -103],

      [182, -104.8],
      [201, -103],
      [216, -101],
      [229, -104],
      [244, -100.5],
      [255, -104],
      [271, -103],

      [END, -103],
    ],
  );

  tr(
    "bunny-head",
    "rotation",
    [
      [0, 0],
      [14, -1.5],
      [28, -0.5],
      [42, -3.8],
      [55, -5.0],
      [68, -3.1],
      [81, -0.8],

      [91, -1.6],
      [103, 2.3],
      [118, 0.4],
      [128, -2.9],
      [140, 1.2],
      [157, 0],

      [173, 3.2],
      [187, 5.4],
      [199, 3.2],
      [210, 0.4],

      [220, -1.4],
      [230, 1.1],
      [244, -1.9],
      [256, 0.6],
      [273, 0],

      [END, 0],
    ],
  );

  const headImpact: Key[] = [
    [0, 0],
    [89, 0],
    [97, 0.14],
    [109, -0.12],
    [120, 0],
    [127, 1, E.settle],
    [139, -0.3],
    [154, 0],

    [239, 0],
    [245, 0.55],
    [256, -0.15],
    [271, 0],

    [END, 0],
  ];

  tr(
    "bunny-head",
    "scaleY",
    drive(headImpact, 1, -0.034),
  );

  tr(
    "bunny-head",
    "scaleX",
    drive(headImpact, 1, 0.024),
  );

  // ----------------------------------------------------------
  // 25. Ear acting
  //
  // Establish different left/right response times.
  // Keep the base rotations close to Round 3.
  // ----------------------------------------------------------

  const earActionL: Key[] = [
    [0, 0],
    [19, 0],
    [28, -1.4],
    [38, 0],

    [44, 6, E.launch],
    [52, -14, E.settle],
    [61, 3.7],
    [68, -3.1],
    [77, 0],

    [89, -4.5],
    [97, -16],
    [106, -23],
    [115, -13],
    [123, 5],
    [130, 9],
    [138, -17, E.settle],
    [147, 4.8],
    [155, -3.8],
    [165, 0],

    [176, 5],
    [184, 7],
    [191, -12],
    [200, 3.6],
    [209, 0],

    [217, -3],
    [226, -14],
    [235, -9],
    [243, 7],
    [251, -9],
    [261, 2.7],
    [274, 0],

    [END, 0],
  ];

  const earActionR: Key[] = [
    [0, 0],
    [24, 0],
    [33, 1.6],
    [43, 0],

    [50, -5.5, E.launch],
    [59, 13, E.settle],
    [68, -3.2],
    [76, 3.3],
    [84, 0],

    [92, 4],
    [101, 17],
    [111, 25],
    [120, 15],
    [129, -5],
    [136, -8],
    [143, 17.5, E.settle],
    [152, -4.6],
    [161, 3.8],
    [174, 0],

    [183, -4.8],
    [191, -6],
    [199, 12],
    [208, -3.2],
    [217, 0],

    [223, 3],
    [233, 14],
    [241, 8],
    [249, -6],
    [257, 10],
    [266, -2.8],
    [278, 0],

    [END, 0],
  ];

  tr(
    "bunny-ear-L",
    "rotation",
    drive(earActionL, -13, 1),
  );

  tr(
    "bunny-ear-R",
    "rotation",
    drive(earActionR, 17, 1),
  );

  const earCompression: Key[] = [
    [0, 0],
    [42, 0],
    [53, 0.25],
    [70, 0],

    [90, 0],
    [100, 0.8],
    [109, 1],
    [119, 0.45],

    [129, -0.22],
    [138, 0.6],
    [149, -0.11],
    [167, 0],

    [215, 0],
    [228, 0.54],
    [242, -0.15],
    [252, 0.37],
    [274, 0],

    [END, 0],
  ];

  for (const [suffix] of SIDES) {
    const keys = delay(
      earCompression,
      suffix === "L" ? 0 : 5,
    );

    tr(
      `bunny-ear-${suffix}`,
      "scaleY",
      drive(keys, 1, -0.062),
    );

    tr(
      `bunny-ear-${suffix}`,
      "scaleX",
      drive(keys, 1, 0.024),
    );
  }

  // ----------------------------------------------------------
  // 26. Continuous ear deformation
  //
  // Use one shared displacement field for outer ears,
  // inner ears, highlights, shading and fold lines.
  //
  // The field is C2-continuous:
  //
  // w(u) = 6u^5 - 15u^4 + 10u^3
  //
  // Both displacement and its first derivative approach
  // zero smoothly at the fixed base.
  //
  // Only x, rotation, inDistance and outDistance are used.
  // Detached vertices use positional animation only,
  // because outRotation/inRotation animation is forbidden.
  // ----------------------------------------------------------

  const bendL: Key[] = [
    [0, 0],
    [44, 0],
    [55, -6.5, E.settle],
    [65, 2.7],
    [78, 0],

    [93, 0],
    [105, -8.2],
    [117, -2.1],
    [130, 6.2],
    [140, -5.6],
    [151, 2.3],
    [169, 0],

    [181, 0],
    [192, -4.7],
    [206, 0],

    [219, 0],
    [231, -5.4],
    [245, 3.4],
    [254, -2.1],
    [273, 0],

    [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0],
    [50, 0],
    [63, 5.9],
    [74, -2.3],
    [85, 0],

    [96, 0],
    [110, 7.8],
    [122, 2.4],
    [135, -5.9],
    [145, 5.2],
    [157, -2.2],
    [179, 0],

    [189, 0],
    [200, 4.1],
    [213, 0],

    [224, 0],
    [236, 5],
    [250, -3.2],
    [259, 1.8],
    [278, 0],

    [END, 0],
  ];

  const deformEar = (
    id: string,
    keys: readonly Key[],
    length: number,
  ): void => {
    const shape = shapeMap.get(id);

    if (!shape || shape.type !== "polygon") {
      throw new Error(
        `Bunny: missing ear shape ${id}`,
      );
    }

    getSubpaths(shape).forEach(
      (points, subpathIndex) => {
        points.forEach(
          (_, pointIndex) => {
            const p = resolveVertex(
              shape,
              subpathIndex,
              pointIndex,
            );

            if (!p) {
              throw new Error(
                `Bunny: missing ear vertex ${id}`,
              );
            }

            const raw =
              (-p.y - 8) / length;

            const u = clamp(raw, 0, 1);

            const u2 = u * u;
            const u3 = u2 * u;
            const u4 = u3 * u;
            const u5 = u4 * u;

            const weight =
              6 * u5 -
              15 * u4 +
              10 * u3;

            const slope =
              raw > 0 && raw < 1
                ? -(
                    30 * u4 -
                    60 * u3 +
                    30 * u2
                  ) / length
                : 0;

            if (
              Math.abs(weight) < 1e-6 &&
              Math.abs(slope) < 1e-6
            ) {
              return;
            }

            vt(
              id,
              subpathIndex,
              pointIndex,
              "x",
              drive(keys, p.x, weight),
            );

            const c = p.cubic;

            if (
              !c ||
              c.inRotation !== undefined ||
              Math.abs(slope) < 1e-7
            ) {
              return;
            }

            const radians =
              c.rotation * Math.PI / 180;

            const tx = Math.cos(radians);
            const ty = Math.sin(radians);

            const tangent = (
              delta: number,
            ) => {
              const nx =
                tx + delta * slope * ty;

              const ny = ty;

              const angle =
                Math.atan2(ny, nx) *
                180 / Math.PI;

              return {
                rotation:
                  c.rotation +
                  angleDifference(
                    angle,
                    c.rotation,
                  ),

                scale:
                  Math.hypot(nx, ny),
              };
            };

            if (supportsVertexProperty(
              p,
              "rotation",
            )) {
              vt(
                id,
                subpathIndex,
                pointIndex,
                "rotation",
                keys.map(
                  ([f, delta, easing]): Key => [
                    f,
                    tangent(delta).rotation,
                    easing,
                  ],
                ),
              );
            }

            for (const property of [
              "inDistance",
              "outDistance",
            ] as const) {
              if (!supportsVertexProperty(
                p,
                property,
              )) {
                continue;
              }

              const base =
                c[property] ??
                c.distance ??
                0;

              if (base < 1e-7) {
                continue;
              }

              vt(
                id,
                subpathIndex,
                pointIndex,
                property,
                keys.map(
                  ([f, delta, easing]): Key => [
                    f,
                    base * tangent(delta).scale,
                    easing,
                  ],
                ),
              );
            }
          },
        );
      },
    );
  };

  for (const [
    suffix,
    keys,
    length,
  ] of [
    ["L", bendL, 66],
    ["R", bendR, 55],
  ] as const) {
    for (const part of [
      "silhouette",
      "inner",
      "rim-light",
      "inner-glow",
      "inner-shade",
      "fold",
    ]) {
      deformEar(
        `bunny-ear-${part}-${suffix}`,
        keys,
        length,
      );
    }
  }

  // ----------------------------------------------------------
  // 27. Hind foot mechanics
  //
  // Ground contact remains at local y=0.
  // Vertical scale and position use matching keyframes.
  // Foot rotation occurs only during airborne phases.
  // ----------------------------------------------------------

  const footSquash: Key[] = [
    [0, 1],
    [78, 1],
    [89, 0.94],

    [91, 1],
    [98, 1.025],
    [105, 1.035],
    [112, 1.015],
    [119, 1],

    [124, 0.92],
    [135, 1.018],
    [150, 1],

    [204, 1],
    [215, 0.96],
    [216, 1],
    [225, 1.018],
    [231, 1.012],
    [238, 1],

    [243, 0.95],
    [255, 1],

    [END, 1],
  ];

  for (const [suffix, side] of SIDES) {
    const id = `bunny-foot-${suffix}`;

    tr(
      id,
      "rotation",
      [
        [0, 0],
        [91, 0],
        [99, side * 6],
        [106, side * 8],
        [113, side * 4],
        [119, 0],

        [216, 0],
        [227, side * 4],
        [238, 0],

        [END, 0],
      ],
    );

    tr(
      id,
      "scaleY",
      footSquash,
    );

    tr(
      id,
      "scaleX",
      footSquash.map(
        ([f, value, easing]): Key => [
          f,
          1 + (1 - value) * 0.55,
          easing,
        ],
      ),
    );

    tr(
      id,
      "y",
      footSquash.map(
        ([f, value, easing]): Key => {
          let lift = 0;

          if (f > 91 && f < 119) {
            const u = (f - 91) / 28;

            lift =
              -2.8 * Math.sin(Math.PI * u);
          }

          if (f > 216 && f < 238) {
            const u = (f - 216) / 22;

            lift =
              -1.4 * Math.sin(Math.PI * u);
          }

          return [
            f,
            -12 * value + lift,
            easing,
          ];
        },
      ),
    );
  }

  // ----------------------------------------------------------
  // 28. Front paw follow-through
  // ----------------------------------------------------------

  const pawAction: Key[] = [
    [0, 0],
    [27, 0.8],
    [52, 0],

    [72, 2],
    [88, 6],
    [96, 3],
    [104, 11],
    [114, 6],

    [125, -5.5],
    [137, 4.6],
    [151, -1],
    [165, 0],

    [182, -2.8],
    [198, 0],

    [215, 4.5],
    [228, 7.5],
    [243, -4.5],
    [254, 2.8],
    [273, 0],

    [END, 0],
  ];

  const pawLift: Key[] = [
    [0, 0],
    [77, 0],
    [88, -0.8],
    [101, -3.5],
    [114, -2.1],
    [127, 1.5],
    [145, 0],

    [209, 0],
    [228, -2],
    [244, 1],
    [260, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const offset =
      suffix === "L" ? 0 : 3;

    tr(
      `bunny-paw-${suffix}`,
      "rotation",
      drive(
        delay(pawAction, offset),
        -side * 9,
        -side,
      ),
    );

    tr(
      `bunny-paw-${suffix}`,
      "y",
      drive(
        delay(pawLift, offset),
        -7,
        1,
      ),
    );
  }

  // ----------------------------------------------------------
  // 29. Nose twitch
  //
  // Alternating short sniff bursts and deliberate pauses.
  // Nose movement leads muzzle and whisker movement.
  // ----------------------------------------------------------

  const sniff: Key[] = [
    [0, 0],

    [8, 0, E.launch],
    [12, 0.92, E.settle],
    [16, 0.08, E.launch],
    [20, 1, E.settle],
    [24, 0.05, E.launch],
    [28, 0.74],
    [33, 0],

    [43, 0, E.launch],
    [47, 0.85],
    [53, 0.6],
    [58, 0],

    [65, 0, E.launch],
    [70, 0.72],
    [74, 0.12, E.launch],
    [79, 0.95],
    [85, 0],

    [141, 0, E.launch],
    [146, 0.78],
    [150, 0.08, E.launch],
    [154, 1],
    [159, 0.06, E.launch],
    [163, 0.7],
    [169, 0],

    [177, 0, E.launch],
    [182, 0.85],
    [186, 0.12, E.launch],
    [190, 1],
    [195, 0.1, E.launch],
    [199, 0.65],
    [204, 0],

    [253, 0, E.launch],
    [257, 0.8],
    [261, 0.14, E.launch],
    [265, 0.92],
    [270, 0.08, E.launch],
    [274, 0.48],
    [280, 0],

    [END, 0],
  ];

  tr(
    "bunny-nose",
    "y",
    drive(sniff, -3, -2.5),
  );

  tr(
    "bunny-nose",
    "scaleX",
    drive(sniff, 1, 0.17),
  );

  tr(
    "bunny-nose",
    "scaleY",
    drive(sniff, 1, -0.22),
  );

  tr(
    "bunny-nose",
    "x",
    [
      [0, 0],
      [8, 0],
      [12, -0.45],
      [20, 0.52],
      [28, -0.32],
      [34, 0],

      [43, 0],
      [48, -0.4],
      [58, 0],

      [65, 0],
      [70, 0.42],
      [79, -0.36],
      [85, 0],

      [141, 0],
      [146, -0.48],
      [154, 0.54],
      [163, -0.28],
      [169, 0],

      [177, 0],
      [182, 0.43],
      [190, -0.46],
      [199, 0.29],
      [204, 0],

      [253, 0],
      [257, -0.36],
      [265, 0.42],
      [274, -0.2],
      [280, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-sniff",
    "y",
    drive(
      delay(sniff, 1),
      19,
      -0.8,
    ),
  );

  tr(
    "bunny-sniff",
    "scaleX",
    drive(
      delay(sniff, 1),
      1,
      0.045,
    ),
  );

  tr(
    "bunny-sniff",
    "scaleY",
    drive(
      delay(sniff, 1),
      1,
      -0.048,
    ),
  );

  for (const [suffix, side] of SIDES) {
    const keys = delay(
      sniff,
      suffix === "L" ? 1 : 2,
    );

    tr(
      `bunny-muzzle-${suffix}`,
      "scaleX",
      drive(keys, 1, 0.052),
    );

    tr(
      `bunny-muzzle-${suffix}`,
      "scaleY",
      drive(keys, 1, -0.062),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "rotation",
      drive(
        delay(keys, 1),
        0,
        -side * 10,
      ),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "y",
      drive(keys, 18, -0.7),
    );

    tr(
      `bunny-cheek-${suffix}`,
      "scaleY",
      drive(keys, 1, 0.065),
    );
  }

  // ----------------------------------------------------------
  // 30. Gaze and facial attention
  //
  // Gaze moves first, followed by head and ears.
  // Maintain sufficient clearance inside the eye white.
  // ----------------------------------------------------------

  const gazeX: Key[] = [
    [0, 0],

    [9, 0, E.settle],
    [13, -1.9],
    [29, -1.9],
    [35, -0.4],
    [40, 0],

    [43, 0, E.settle],
    [47, -2.15],
    [64, -2.15],
    [73, -1.15],
    [82, 0],

    [90, 0],
    [99, 0.8],
    [109, 0.6],
    [120, 0],

    [156, 0],
    [166, 0, E.settle],
    [171, 2.1],
    [191, 2.1],
    [200, 0.9],
    [210, 0],

    [217, 0],
    [226, 0.7],
    [238, 0],

    [260, 0],
    [265, -0.9],
    [276, 0],

    [END, 0],
  ];

  const gazeY: Key[] = [
    [0, 0],

    [9, 0],
    [13, -0.5],
    [29, -0.5],
    [40, 0],

    [43, 0],
    [47, -0.9],
    [64, -0.9],
    [82, 0],

    [91, 0],
    [100, -0.6],
    [119, 0.65],
    [138, 0],

    [166, 0],
    [171, -0.7],
    [191, -0.7],
    [210, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    tr(
      `bunny-gaze-${suffix}`,
      "x",
      drive(
        gazeX,
        -side * 0.3,
        1,
      ),
    );

    tr(
      `bunny-gaze-${suffix}`,
      "y",
      gazeY,
    );
  }

  // ----------------------------------------------------------
  // 31. Smile acting
  //
  // Smile variations become more visible without replacing
  // the original face design.
  //
  // Vertex references are derived from actual topology.
  // ----------------------------------------------------------

  const smileActivity: Key[] = [
    [0, 0],

    [12, 0],
    [22, 0.4],
    [34, 0.1],
    [43, 0],

    [52, 0.52],
    [64, 0.68],
    [81, 0],

    [91, 0],
    [103, 0.9],
    [115, 0.75],
    [127, -0.22],
    [151, 0],

    [164, 0],
    [178, 0.95],
    [191, 1],
    [204, 0.3],
    [215, 0],

    [228, 0.63],
    [244, 0.25],
    [260, 0],

    [END, 0],
  ];

  tr(
    "bunny-mouth",
    "scaleY",
    drive(smileActivity, 1, 0.31),
  );

  tr(
    "bunny-mouth",
    "scaleX",
    drive(smileActivity, 1, 0.07),
  );

  tr(
    "bunny-mouth",
    "y",
    drive(smileActivity, 4, 0.65),
  );

  for (const [suffix, side] of SIDES) {
    const id = `bunny-smile-${suffix}`;

    const shape = shapeMap.get(id);

    if (!shape) {
      throw new Error(
        `Bunny: missing smile path ${id}`,
      );
    }

    getSubpaths(shape).forEach(
      (points, subpathIndex) => {
        points.forEach(
          (_, pointIndex) => {
            const p = resolveVertex(
              shape,
              subpathIndex,
              pointIndex,
            );

            if (!p) {
              throw new Error(
                `Bunny: invalid smile vertex ${id}`,
              );
            }

            const u = clamp(
              Math.abs(p.x) / 13.5,
              0,
              1,
            );

            const weight =
              u * u * (3 - 2 * u);

            if (weight < 0.005) {
              return;
            }

            vt(
              id,
              subpathIndex,
              pointIndex,
              "x",
              drive(
                smileActivity,
                p.x,
                side * 0.85 * weight,
              ),
            );

            vt(
              id,
              subpathIndex,
              pointIndex,
              "y",
              drive(
                smileActivity,
                p.y,
                -2.05 * weight,
              ),
            );
          },
        );
      },
    );
  }

  // ----------------------------------------------------------
  // 32. Blinking
  //
  // Normal blink:
  // - Fast closure.
  // - Short closed hold.
  // - Slower reopening.
  //
  // Landing blink:
  // - Slightly longer hold.
  //
  // Partial eye narrowing is included as facial acting.
  // ----------------------------------------------------------

  const blink: Key[] = [
    [0, 1],

    [31, 1, E.close],
    [34, 0.48, E.close],
    [36, 0.045, E.hold],
    [38, 0.045, E.open],
    [42, 0.8, E.settle],
    [46, 1],

    [52, 1],
    [57, 0.89],
    [65, 0.92],
    [74, 1],

    [115, 1, E.close],
    [118, 0.5, E.close],
    [121, 0.045, E.hold],
    [124, 0.045, E.open],
    [128, 0.73],
    [134, 1],

    [176, 1],
    [181, 0.9],
    [187, 1, E.close],
    [190, 0.45],
    [192, 0.045, E.hold],
    [194, 0.045, E.open],
    [200, 1],

    [204, 1, E.close],
    [207, 0.045, E.hold],
    [208, 0.045, E.open],
    [214, 1],

    [236, 1, E.close],
    [239, 0.08, E.open],
    [246, 1],

    [END, 1],
  ];

  for (const [suffix] of SIDES) {
    const keys = delay(
      blink,
      suffix === "L" ? 0 : 1,
    );

    tr(
      `bunny-eye-${suffix}`,
      "scaleY",
      keys,
    );

    tr(
      `bunny-eye-${suffix}`,
      "scaleX",
      keys.map(
        ([f, value, easing]): Key => [
          f,
          1 + (1 - value) * 0.035,
          easing,
        ],
      ),
    );

    tr(
      `bunny-eye-${suffix}`,
      "opacity",
      keys.map(
        ([f, value, easing]): Key => [
          f,
          clamp(
            (value - 0.045) / 0.22,
            0,
            1,
          ),
          easing,
        ],
      ),
    );

    tr(
      `bunny-lid-${suffix}`,
      "opacity",
      keys.map(
        ([f, value, easing]): Key => [
          f,
          1 - clamp(
            (value - 0.045) / 0.22,
            0,
            1,
          ),
          easing,
        ],
      ),
    );
  }

  // ----------------------------------------------------------
  // 33. Eyebrow acting
  //
  // The leading eyebrow rises before the head tilt.
  // Left and right eyebrows have independent expressions.
  // ----------------------------------------------------------

  const browL: Key[] = [
    [0, -17],

    [9, -17],
    [16, -18.7],
    [28, -17.8],

    [36, -15.6],
    [44, -17],

    [50, -20.7],
    [63, -19.8],
    [73, -18.2],
    [82, -17],

    [99, -19.3],
    [115, -17],
    [124, -14.5],
    [140, -17],

    [166, -17],
    [178, -18.6],
    [192, -15.9],
    [201, -18.1],
    [214, -17],

    [239, -15.5],
    [254, -17],

    [END, -17],
  ];

  const browR: Key[] = [
    [0, -17],

    [9, -17],
    [18, -17.7],
    [29, -17],

    [37, -15.6],
    [45, -17],

    [53, -18.4],
    [65, -18.2],
    [75, -17.6],
    [83, -17],

    [101, -19.4],
    [116, -17],
    [125, -14.5],
    [141, -17],

    [166, -17],
    [178, -20.8],
    [193, -15.9],
    [202, -19.4],
    [215, -17],

    [240, -15.5],
    [255, -17],

    [END, -17],
  ];

  tr(
    "bunny-brow-group-L",
    "y",
    browL,
  );

  tr(
    "bunny-brow-group-R",
    "y",
    browR,
  );

  const browAngle: Key[] = [
    [0, 0],
    [40, 0],
    [53, 6.4],
    [73, 0],

    [94, 0],
    [104, -5.3],
    [125, 4],
    [148, 0],

    [168, 0],
    [181, -6.4],
    [199, -2],
    [214, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    tr(
      `bunny-brow-group-${suffix}`,
      "rotation",
      drive(
        delay(
          browAngle,
          suffix === "L" ? 0 : 2,
        ),
        0,
        side,
      ),
    );
  }

  // ----------------------------------------------------------
  // 34. Cotton tail overlap
  // ----------------------------------------------------------

  tr(
    "bunny-tail",
    "rotation",
    [
      [0, 0],
      [29, 3],
      [55, -3],
      [78, 0],

      [93, -3],
      [104, -11],
      [116, 3],
      [129, 12],
      [140, -5.5],
      [152, 2.8],
      [168, 0],

      [188, 4],
      [210, 0],

      [230, -6.5],
      [244, 7.5],
      [255, -2.8],
      [273, 0],

      [END, 0],
    ],
  );

  const tailStretch: Key[] = [
    [0, 0],
    [92, 0],
    [104, 0.065],
    [119, 0],
    [128, -0.08],
    [140, 0.025],
    [161, 0],

    [216, 0],
    [230, 0.035],
    [244, -0.04],
    [262, 0],

    [END, 0],
  ];

  tr(
    "bunny-tail",
    "scaleY",
    drive(tailStretch, 1, 1),
  );

  tr(
    "bunny-tail",
    "scaleX",
    drive(tailStretch, 1, -0.8),
  );

  // ----------------------------------------------------------
  // 35. Ribbon follow-through
  // ----------------------------------------------------------

  tr(
    "bunny-ribbon",
    "rotation",
    [
      [0, 0],
      [35, 0.6],
      [65, 0],

      [92, -1.4],
      [104, -2.8],
      [115, 1.3],
      [128, 3.4],
      [140, -1.7],
      [153, 0.65],
      [166, 0],

      [187, 0.8],
      [214, 0],

      [231, -1.8],
      [245, 2.2],
      [262, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-ribbon-tail",
    "rotation",
    [
      [0, 0],
      [37, 1.8],
      [68, -1],

      [93, 0],
      [105, -12],
      [117, -5],
      [129, 12.5],
      [137, 14],
      [147, -6.8],
      [157, 3.3],
      [169, -1],
      [181, 0],

      [201, 1.8],
      [215, 0],

      [233, -6.8],
      [246, 8.7],
      [256, -3.3],
      [275, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-ribbon-tail",
    "scaleY",
    [
      [0, 1],
      [92, 1],
      [105, 0.94],
      [117, 0.98],
      [129, 1.045],
      [143, 0.97],
      [157, 1.012],
      [174, 1],

      [216, 1],
      [233, 0.97],
      [246, 1.025],
      [266, 1],

      [END, 1],
    ],
  );

  // ----------------------------------------------------------
  // 36. Final geometry validation
  //
  // Ensure every emitted polygon contains valid vertices.
  // Ensure that animated vertices actually exist.
  // ----------------------------------------------------------

  for (const shape of shapes) {
    if (!shape.id.startsWith("bunny-")) {
      continue;
    }

    if (shape.type !== "polygon") {
      continue;
    }

    const subpaths = getSubpaths(shape);

    if (subpaths.length === 0) {
      throw new Error(
        `Bunny: empty polygon ${shape.id}`,
      );
    }

    for (const points of subpaths) {
      if (points.length < 2) {
        throw new Error(
          `Bunny: invalid polygon ${shape.id}`,
        );
      }

      for (const p of points) {
        if (
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.y)
        ) {
          throw new Error(
            `Bunny: non-finite vertex ${shape.id}`,
          );
        }

        if (p.radius !== undefined && p.cubic) {
          throw new Error(
            `Bunny: mixed radius/cubic vertex ${shape.id}`,
          );
        }

        const c = p.cubic;

        if (!c) {
          continue;
        }

        const inD =
          c.inDistance ??
          c.distance ??
          0;

        const outD =
          c.outDistance ??
          c.distance ??
          0;

        if (
          !Number.isFinite(c.rotation) ||
          !Number.isFinite(inD) ||
          !Number.isFinite(outD) ||
          inD < 0 ||
          outD < 0 ||
          (
            c.inRotation !== undefined &&
            !Number.isFinite(c.inRotation)
          )
        ) {
          throw new Error(
            `Bunny: invalid cubic handle ${shape.id}`,
          );
        }
      }
    }
  }

  // ----------------------------------------------------------
  // 37. Final animation validation
  // ----------------------------------------------------------

  for (const track of tracks) {
    if (track.target.includes("#")) {
      if (!validateVertexTarget(
        shapeMap,
        track.target,
        track.property,
      )) {
        throw new Error(
          `Bunny: invalid vertex reference ${track.target}`,
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(
        `Bunny: invalid animation target ${track.target}`,
      );
    }

    const keys = track.keyframes;

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      !first ||
      !last ||
      first.frame !== 0 ||
      last.frame !== duration ||
      first.value !== last.value
    ) {
      throw new Error(
        `Bunny: invalid loop boundary ${track.target}:${track.property}`,
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;

      if (
        !Number.isFinite(key.frame) ||
        !Number.isFinite(key.value) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Bunny: invalid keyframe ${track.target}`,
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1]!.frame
      ) {
        throw new Error(
          `Bunny: unordered keyframes ${track.target}`,
        );
      }

      if (
        track.property === "opacity" &&
        (
          key.value === undefined ||
          key.value < 0 ||
          key.value > 1
        )
      ) {
        throw new Error(
          `Bunny: invalid opacity ${track.target}`,
        );
      }

      if (
        (
          track.property === "inDistance" ||
          track.property === "outDistance"
        ) &&
        (
          key.value === undefined ||
          key.value < 0
        )
      ) {
        throw new Error(
          `Bunny: negative handle length ${track.target}`,
        );
      }
    }
  }

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
