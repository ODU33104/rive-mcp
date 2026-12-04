// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// Round 7
// Base commit: 7f61a1a
// Base blob: 14f6af22dc2a4f4662f606b913a97ee2ac7b7a20
//
// DESIGN
// - Preserve the smooth cubic silhouettes from Round 6.
// - Preserve the milk-tea fur, pink ears and mint ribbon.
// - Preserve the original seated bunny's proportions.
//
// ACTING
// - Quiet breathing and short, irregular sniff bursts.
// - Clearly readable curious expression.
// - Grounded anticipation and two small ballistic hops.
// - Fast landing compression and progressively damped recovery.
// - Independent ear-base and ear-tip follow-through.
// - Sustained cheerful expression with raised cheeks.
// - Coordinated eyes, eyebrows, muzzle and mouth.
// - Continuous eyelid transitions without premature crossfading.
//
// TIMELINE AT SPEED=1
//   000-034: relaxed breathing and sniffing
//   035-066: curious attention
//   067-081: anticipation
//   082-110: first hop
//   111-145: landing and recovery
//   146-196: sustained cheerful expression
//   197-207: second anticipation
//   208-232: second hop
//   233-266: landing and recovery
//   267-288: seamless return
//
// 288 frames / 60 fps / 4.8 seconds at speed=1.
//
// IMPLEMENTATION DECISIONS
// - Retain the principal Round 6 cubic geometry.
// - Reduce excessive oscillation following landing.
// - Preserve the visible separation between mouth and ribbon.
// - Use one shared continuous deformation field for ear layers.
// - Sample the actual eye-opening envelope before calculating
//   eyelid visibility.
// - Validate all generated vertex references and properties.
//
// VERIFICATION
// - Round 6 source retrieved from GitHub.
// - This revision has not been compiled or runtime-rendered.
// - No GitHub writes performed.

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

type Key = [frame: number, value: number, easing?: Ease];
type XY = readonly [number, number];
type Vec = { x: number; y: number };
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
  close: [0.42, 0, 0.85, 0.7] as Ease,
  open: [0.12, 0.7, 0.35, 1] as Ease,
  linear: "linear" as Ease,
  hold: "hold" as Ease,
};

const VERTEX_PROPERTIES = new Set<string>([
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance",
]);

// ============================================================
// 01. Numeric helpers
// ============================================================

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function mix(a: string, b: string, amount: number): string {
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
  return Math.atan2(b.y - a.y, b.x - a.x)
    * 180 / Math.PI;
}

function angleDifference(a: number, b: number): number {
  return (((a - b + 180) % 360 + 360) % 360) - 180;
}

function smootherStep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function smootherDerivative(value: number): number {
  if (value <= 0 || value >= 1) return 0;

  return 30 * value * value
    * (1 - value) * (1 - value);
}

// ============================================================
// 02. Cubic Bezier geometry
//
// Explicit control points preserve the established silhouette.
// De Casteljau subdivision does not change the original curve.
// ============================================================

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

function curvesToPoints(
  curves: readonly Cubic[],
  closed: boolean,
  maxLength = 4.5,
): Point[] {
  const segments: Cubic[] = [];

  for (const curve of curves) {
    subdivide(curve, segments, maxLength);
  }

  if (!segments.length) {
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
        ...(detached ? { inRotation: inAngle } : {}),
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
      "Bunny: closed cubic path must return to start",
    );
  }

  return curvesToPoints(curves, closed, maxLength);
}

function organic(
  vertices: readonly XY[],
  tension = 0.34,
  closed = true,
  maxLength = 4.5,
): Point[] {
  const n = vertices.length;

  if (n < 2) {
    throw new Error("Bunny: insufficient organic vertices");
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

    const length = Math.max(Math.hypot(tx, ty), 1e-6);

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

  return curvesToPoints(curves, closed, maxLength);
}

function mirrorX(points: readonly Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    x: -p.x,

    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic,
            rotation: 180 - p.cubic.rotation,

            ...(p.cubic.inRotation !== undefined
              ? { inRotation: 180 - p.cubic.inRotation }
              : {}),
          },
        }
      : {}),
  }));
}

function clonePoints(points: readonly Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic ? { cubic: { ...p.cubic } } : {}),
  }));
}

// ============================================================
// 03. Paint helpers
// ============================================================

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
    end: { x: x + radius, y },

    stops: [
      { color: center, position: 0 },
      { color: edge, position: 1 },
    ],
  };
}

// ============================================================
// 04. Vertex topology validation
// ============================================================

function getSubpaths(
  shape: ShapeSpec,
): readonly (readonly Point[])[] {
  if (shape.type !== "polygon") return [];

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map((subpath) => subpath.points);
  }

  return shape.points ? [shape.points] : [];
}

function resolveVertex(
  shape: ShapeSpec | undefined,
  si: number,
  pi: number,
): Point | undefined {
  if (
    !shape ||
    shape.type !== "polygon" ||
    !Number.isSafeInteger(si) ||
    !Number.isSafeInteger(pi) ||
    si < 0 ||
    pi < 0
  ) {
    return undefined;
  }

  const p = getSubpaths(shape)[si]?.[pi];

  if (
    !p ||
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y)
  ) {
    return undefined;
  }

  return p;
}

function supportsVertexProperty(
  point: Point,
  property: string,
): boolean {
  if (!VERTEX_PROPERTIES.has(property)) return false;

  if (property === "x" || property === "y") {
    return true;
  }

  const c = point.cubic;

  if (!c) return false;

  const inD = c.inDistance ?? c.distance ?? 0;
  const outD = c.outDistance ?? c.distance ?? 0;

  const detached = c.inRotation !== undefined;
  const mirrored = !detached && inD === outD;

  switch (property) {
    case "rotation":
      return !detached && Number.isFinite(c.rotation);

    case "inDistance":
      return !mirrored && Number.isFinite(inD);

    case "outDistance":
      return !mirrored && Number.isFinite(outD);

    default:
      return false;
  }
}

function vertexTarget(
  shape: ShapeSpec | undefined,
  si: number,
  pi: number,
  property: VertexProperty,
): string | undefined {
  if (!shape || !shape.id || shape.id.includes("#")) {
    return undefined;
  }

  const p = resolveVertex(shape, si, pi);

  if (!p || !supportsVertexProperty(p, property)) {
    return undefined;
  }

  return `${shape.id}#p${si}_${pi}`;
}

function validateVertexTarget(
  shapes: ReadonlyMap<string, ShapeSpec>,
  target: string,
  property: string,
): boolean {
  const match = /^([^#]+)#p(\d+)_(\d+)$/.exec(target);

  if (!match) return false;

  const p = resolveVertex(
    shapes.get(match[1]!),
    Number(match[2]),
    Number(match[3]),
  );

  return !!p && supportsVertexProperty(p, property);
}

// ============================================================
// 05. Animation helpers
// ============================================================

function drive(
  source: readonly Key[],
  base: number,
  amplitude: number,
): Key[] {
  return source.map(
    ([f, value, easing]): Key => [
      f,
      base + value * amplitude,
      easing,
    ],
  );
}

function mapValues(
  source: readonly Key[],
  fn: (value: number, frame: number) => number,
): Key[] {
  return source.map(
    ([f, value, easing]): Key => [
      f,
      fn(value, f),
      easing,
    ],
  );
}

function delay(
  source: readonly Key[],
  frames: number,
): Key[] {
  const mapped = new Map<number, Key>();

  for (const [f, value, easing] of source) {
    const frame = f === 0 || f === END
      ? f
      : clamp(f + frames, 1, END - 1);

    mapped.set(frame, [frame, value, easing]);
  }

  return [...mapped.values()].sort((a, b) => a[0] - b[0]);
}

// Evaluate a cubic timing curve by solving its x-coordinate.
//
// This is used for coordinated eyelid geometry and visibility.
// Both are sampled from the same underlying timing envelope.

function cubicCoordinate(
  t: number,
  a: number,
  b: number,
): number {
  const u = 1 - t;

  return (
    3 * u * u * t * a +
    3 * u * t * t * b +
    t * t * t
  );
}

function evaluateEase(
  value: number,
  easing: Ease | undefined,
): number {
  const u = clamp(value, 0, 1);

  if (u === 0 || u === 1) return u;

  if (easing === "hold") return 0;
  if (easing === "linear") return u;

  const curve: readonly number[] = Array.isArray(easing)
    ? easing
    : [0.42, 0, 0.58, 1];

  const x1 = curve[0]!;
  const y1 = curve[1]!;
  const x2 = curve[2]!;
  const y2 = curve[3]!;

  let low = 0;
  let high = 1;

  for (let i = 0; i < 18; i++) {
    const middle = (low + high) * 0.5;

    if (cubicCoordinate(middle, x1, x2) < u) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return cubicCoordinate(
    (low + high) * 0.5,
    y1,
    y2,
  );
}

function sampleCurve(
  keys: readonly Key[],
  frame: number,
): number {
  const first = keys[0];
  const last = keys[keys.length - 1];

  if (!first || !last) {
    throw new Error("Bunny: empty timing envelope");
  }

  if (frame <= first[0]) return first[1];
  if (frame >= last[0]) return last[1];

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;

    if (frame < a[0] || frame > b[0]) continue;

    const u = (frame - a[0]) / (b[0] - a[0]);

    const t = evaluateEase(
      u,
      a[2] ?? E.smooth,
    );

    return a[1] + (b[1] - a[1]) * t;
  }

  return last[1];
}

function sampleFrames(
  keys: readonly Key[],
): Key[] {
  const result: Key[] = [];

  for (let f = 0; f <= END; f++) {
    result.push([
      f,
      sampleCurve(keys, f),
      E.linear,
    ]);
  }

  return result;
}

// Remove only redundant linear samples.
// Nonlinear authored keys are retained.
//
// This avoids producing hundreds of identical keys during
// held expressions or stationary intervals.

function compactLinear(keys: readonly Key[]): Key[] {
  if (keys.length <= 2) return [...keys];

  const result: Key[] = [keys[0]!];

  for (let i = 1; i < keys.length - 1; i++) {
    const a = result[result.length - 1]!;
    const b = keys[i]!;
    const c = keys[i + 1]!;

    if (
      a[2] === "linear" &&
      b[2] === "linear"
    ) {
      const t = (b[0] - a[0]) / (c[0] - a[0]);

      const interpolated =
        a[1] + (c[1] - a[1]) * t;

      if (Math.abs(interpolated - b[1]) < 1e-7) {
        continue;
      }
    }

    result.push(b);
  }

  result.push(keys[keys.length - 1]!);

  return result;
}

// ============================================================
// 06. Character entry point
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const groupStart = groups.length;
  const shapeStart = shapes.length;

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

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
    pinkDeep: "#B96882",

    blush: "#F1A1AF",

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

  const paint = (gradient: Gradient): Fill => ({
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
      points: clonePoints(points),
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
      points: clonePoints(points),
      closed: false,
      opacity,
      stroke: stroke(thickness, color),
    });
  };

  // ==========================================================
  // 07. Hierarchy
  //
  // The main squash pivot remains at ground level.
  // The shadow is independent of the hopping hierarchy.
  // ==========================================================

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

  // ==========================================================
  // 08. Ground shadow
  // ==========================================================

  const shadowWide = dark ? 0.075 : 0.065;
  const shadowSoft = dark ? 0.11 : 0.085;
  const shadowMid = dark ? 0.17 : 0.12;
  const shadowContact = dark ? 0.30 : 0.21;

  oval(
    "bunny-shadow-wide", "bunny-shadow",
    0, 0, 154, 20, C.shadow,
    { opacity: shadowWide },
  );

  oval(
    "bunny-shadow-soft", "bunny-shadow",
    0, -0.5, 145, 16, C.shadow,
    { opacity: shadowSoft },
  );

  oval(
    "bunny-shadow-mid", "bunny-shadow",
    0, -1, 130, 11, C.shadow,
    { opacity: shadowMid },
  );

  oval(
    "bunny-shadow-contact", "bunny-shadow",
    0, -3, 109, 6, C.shadow,
    { opacity: shadowContact },
  );

  // ==========================================================
  // 09. Cotton tail
  // ==========================================================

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
    "bunny-tail-silhouette", "bunny-tail",
    0, 0, tail, C.cream,
    {
      fill: paint(
        linear(C.creamLight, C.furDark, 48, 40, C.cream),
      ),
      stroke: stroke(),
    },
  );

  path(
    "bunny-tail-light", "bunny-tail",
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
    "bunny-tail-fold", "bunny-tail",
    0, 0,
    bezier(
      [17, 3],
      [[15, 9, 8, 12, 2, 13]],
      false,
      3,
    ),
    C.furDeep, W.detail, 0.35,
  );

  // ==========================================================
  // 10. Body
  // ==========================================================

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
    "bunny-body-silhouette", "bunny-body",
    0, 0, body, C.fur,
    {
      fill: furPaint(102, 80),
      stroke: stroke(),
    },
  );

  path(
    "bunny-body-underpaint", "bunny-body",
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
    "bunny-belly", "bunny-body",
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
    "bunny-belly-light", "bunny-body",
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

  // ==========================================================
  // 11. Haunch shading
  // ==========================================================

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
      `bunny-haunch-${suffix}`, "bunny-body",
      side * 28, 12,
      side < 0 ? mirrorX(haunch) : haunch,
      C.fur,
      {
        fill: paint(
          linear(C.furLight, C.furDark, 38, 42, C.furMid),
        ),
        opacity: 0.82,
      },
    );

    line(
      `bunny-haunch-seam-${suffix}`, "bunny-body",
      side * 28, 12,
      side < 0 ? mirrorX(haunchSeam) : haunchSeam,
      C.inkSoft, W.detail, 0.44,
    );

    oval(
      `bunny-haunch-glow-${suffix}`, "bunny-body",
      side * 31 - 3, 7,
      15, 8, C.furLight,
      {
        opacity: 0.3,
        rotation: side * 19,
      },
    );
  }

  // ==========================================================
  // 12. Hind feet
  // ==========================================================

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
      `bunny-foot-silhouette-${suffix}`, parent,
      0, 0, foot, C.fur,
      {
        fill: furPaint(55, 28),
        stroke: stroke(),
      },
    );

    path(
      `bunny-foot-shade-${suffix}`, parent,
      0, 0, footShade, C.furDeep,
      { opacity: 0.16 },
    );

    path(
      `bunny-foot-highlight-${suffix}`, parent,
      -2, -1, footHighlight, C.furLight,
      { opacity: 0.7 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-foot-toe-${suffix}-${i}`, parent,
        side * (8 + i * 7), 4.7,
        bezier(
          [0, -3],
          [[
            -0.6 * side, -1.6,
            -0.7 * side, 0.4,
            -0.6 * side, 2.1,
          ]],
          false,
          2.5,
        ),
        C.inkSoft, W.detail, 0.65,
      );
    }
  }

  // ==========================================================
  // 13. Long ears
  //
  // Preserve all principal Round 6 cubic curves.
  // ==========================================================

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
      `bunny-ear-silhouette-${suffix}`, parent,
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
      `bunny-ear-inner-${suffix}`, parent,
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
        stroke: stroke(W.detail, C.furDeep),
      },
    );

    path(
      `bunny-ear-rim-light-${suffix}`, parent,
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
      `bunny-ear-inner-glow-${suffix}`, parent,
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
      `bunny-ear-inner-shade-${suffix}`, parent,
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
      `bunny-ear-fold-${suffix}`, parent,
      0, 0,
      bezier(
        [-6, -12],
        [[-4, -6, 0, -4, 4, -5]],
        false,
        3,
      ),
      C.pinkDeep, W.detail, 0.4,
    );
  }

  // ==========================================================
  // 14. Head
  // ==========================================================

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
    "bunny-head-silhouette", "bunny-head",
    0, 0, head, C.fur,
    {
      fill: furPaint(118, 87),
      stroke: stroke(),
    },
  );

  path(
    "bunny-head-lower-shade", "bunny-head",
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
    "bunny-forehead-light", "bunny-head",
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
    "bunny-forehead-specular", "bunny-head",
    -23, -29,
    20, 6.5, C.creamLight,
    {
      opacity: 0.78,
      rotation: -18,
    },
  );

  oval(
    "bunny-forehead-specular-dot", "bunny-head",
    -7, -33,
    4.8, 3, C.creamLight,
    {
      opacity: 0.66,
      rotation: -13,
    },
  );

  // ==========================================================
  // 15. Face mask and cheeks
  // ==========================================================

  path(
    "bunny-face-mask", "bunny-head",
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
    { fill: creamPaint(92, 34, 20) },
  );

  const cheekTuft = bezier(
    [0, 0],
    [[-3, 2.2, -7, 2.3, -10, 0.7]],
    false,
    3,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-cheek-${suffix}`;

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-cheek-fur-${suffix}-${i}`, "bunny-head",
        side * (43 + i * 3),
        -9 + i * 5,
        side < 0 ? mirrorX(cheekTuft) : cheekTuft,
        C.furDeep,
        W.detail,
        i === 0 ? 0.31 : 0.22,
      );
    }

    oval(
      `bunny-blush-halo-${suffix}`, parent,
      0, 0, 28, 18, C.blush,
      {
        fill: paint(radial(C.blush, "#00F1A1AF", 14)),
        opacity: 0.58,
        rotation: -side * 8,
      },
    );

    oval(
      `bunny-blush-core-${suffix}`, parent,
      0, 0, 20, 11, C.blush,
      {
        fill: paint(radial(C.pink, "#00FFD1CA", 11)),
        opacity: 0.76,
        rotation: -side * 8,
      },
    );

    oval(
      `bunny-blush-shine-${suffix}`, parent,
      -3, -3, 7.5, 2.3, C.creamLight,
      {
        opacity: 0.42,
        rotation: -12,
      },
    );
  }

  // ==========================================================
  // 16. Eyes and eyelids
  //
  // The neutral eye design remains unchanged.
  // Two closed-eye curves provide normal blinking and smiling.
  // ==========================================================

  const brow = bezier(
    [-7, 2],
    [[-3, -2, 2, -2, 7, 1]],
    false,
    3,
  );

  const closedLid = bezier(
    [-8.5, 1.4],
    [[-4, -2.8, 4, -2.8, 8.5, 1.4]],
    false,
    2.8,
  );

  const happyLid = bezier(
    [-8.6, 2],
    [[-5, -6.2, 5, -6.2, 8.6, 2]],
    false,
    2.8,
  );

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-eye-${suffix}`;
    const gaze = `bunny-gaze-${suffix}`;

    line(
      `bunny-brow-${suffix}`,
      `bunny-brow-group-${suffix}`,
      0, 0,
      side < 0 ? brow : mirrorX(brow),
      C.inkSoft, W.face, 0.86,
    );

    oval(
      `bunny-eye-socket-${suffix}`, parent,
      0, 1, 19.5, 26, C.furDeep,
      { opacity: 0.11 },
    );

    oval(
      `bunny-eye-white-${suffix}`, parent,
      0, 0, 18.5, 24, C.creamLight,
      { stroke: stroke(W.detail) },
    );

    oval(
      `bunny-eye-iris-${suffix}`, gaze,
      0, 0.4, 12.7, 18.5, C.eye,
      {
        fill: paint(
          linear(C.pupil, C.iris, 13, 19, C.eye),
        ),
      },
    );

    oval(
      `bunny-eye-pupil-${suffix}`, gaze,
      -0.15, -0.8, 9.1, 14, C.pupil,
    );

    path(
      `bunny-eye-reflection-${suffix}`, gaze,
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
      `bunny-eye-shine-main-${suffix}`, gaze,
      -2.8, -4.4, 4.7, 5.6, C.eyeLight,
      { rotation: -15 },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`, gaze,
      2.8, 3.4, 2.2, 2.5, C.eyeLight,
      { opacity: 0.92 },
    );

    line(
      `bunny-eye-upper-lid-${suffix}`, parent,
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
      C.ink, W.face,
    );

    line(
      `bunny-closed-lid-${suffix}`,
      `bunny-lid-${suffix}`,
      0, 0, closedLid,
      C.ink, W.inner,
    );

    line(
      `bunny-happy-lid-${suffix}`,
      `bunny-lid-${suffix}`,
      0, 0, happyLid,
      C.ink, W.inner, 0,
    );
  }

  // ==========================================================
  // 17. Muzzle and mouth
  //
  // The neutral muzzle remains the established Round 6 shape.
  //
  // The mouth's maximum vertical extent is limited so that
  // expressive opening does not expand through the bow tie.
  //
  // Teeth are fixed inside the mouth assembly.
  // The mouth interior itself receives additional shape motion.
  // ==========================================================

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
    "bunny-chin-shade", "bunny-sniff",
    0, 10, 31, 11, C.creamShadow,
    { opacity: 0.32 },
  );

  path(
    "bunny-mouth-interior", "bunny-mouth",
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
    "bunny-mouth-tongue", "bunny-mouth",
    0, 5.5,
    bezier(
      [-3.6, 0],
      [
        [-3, -2, 3, -2, 3.6, 0],
        [2.6, 2, -2.6, 2, -3.6, 0],
      ],
      true,
      2.5,
    ),
    C.nose,
    { opacity: 0 },
  );

  path(
    "bunny-incisors", "bunny-mouth",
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
    { stroke: stroke(W.detail, C.inkSoft) },
  );

  line(
    "bunny-incisors-divider", "bunny-mouth",
    0, 4,
    bezier(
      [0, -3],
      [[0, -1.5, 0, 0, 0, 1.5]],
      false,
      2.5,
    ),
    C.inkSoft, 0.8, 0.84,
  );

  path(
    "bunny-muzzle-L", "bunny-sniff",
    -1.5, 0, muzzle, C.creamLight,
    { fill: creamPaint(26, 22) },
  );

  path(
    "bunny-muzzle-R", "bunny-sniff",
    1.5, 0, mirrorX(muzzle), C.creamLight,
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
    "bunny-smile-L", "bunny-sniff",
    0, -1, smileL,
    C.ink, W.face,
  );

  line(
    "bunny-smile-R", "bunny-sniff",
    0, -1, mirrorX(smileL),
    C.ink, W.face,
  );

  // ==========================================================
  // 18. Heart-shaped nose
  // ==========================================================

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

  line(
    "bunny-philtrum", "bunny-sniff",
    0, -1,
    bezier(
      [0, -2.5],
      [[0, -1.6, 0, -0.7, 0, 0.6]],
      false,
      1.6,
    ),
    C.noseDark, W.detail, 0.75,
  );

  path(
    "bunny-nose-shape", "bunny-nose",
    0, 0, nose, C.nose,
    {
      fill: paint(
        linear(C.noseLight, C.noseDark, 14, 11, C.nose),
      ),
      stroke: stroke(W.detail, C.noseDark),
    },
  );

  oval(
    "bunny-nose-highlight", "bunny-nose",
    -2.2, -3.1, 4.4, 2.2, "#FFE6E5",
    {
      opacity: 0.84,
      rotation: -14,
    },
  );

  // ==========================================================
  // 19. Whiskers and freckles
  // ==========================================================

  const whiskerUpper = bezier(
    [0, 0],
    [[7, -1.6, 13, -2.8, 20, -3.1]],
    false,
    3,
  );

  const whiskerLower = bezier(
    [0, 3],
    [[6, 4.1, 12, 6.2, 17, 8]],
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
        `bunny-freckle-${suffix}-${i}`, "bunny-sniff",
        side * x, y,
        size, size, C.inkSoft,
        { opacity: 0.62 },
      );
    });

    line(
      `bunny-whisker-upper-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerUpper) : whiskerUpper,
      C.inkSoft, W.detail, 0.6,
    );

    line(
      `bunny-whisker-lower-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerLower) : whiskerLower,
      C.inkSoft, W.detail, 0.48,
    );
  }

  // ==========================================================
  // 20. Front paws
  // ==========================================================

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
      `bunny-paw-silhouette-${suffix}`, parent,
      0, 0,
      side < 0 ? paw : mirrorX(paw),
      C.fur,
      {
        fill: furPaint(27, 39, 6),
        stroke: stroke(W.inner),
      },
    );

    path(
      `bunny-paw-glow-${suffix}`, parent,
      -2, 0, pawHighlight, C.furLight,
      { opacity: 0.64 },
    );

    path(
      `bunny-paw-shade-${suffix}`, parent,
      0, 0, pawShade, C.furDeep,
      { opacity: 0.12 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-paw-toe-${suffix}-${i}`, parent,
        -3 + i * 6, 19,
        bezier(
          [0, -3],
          [[0.2, -1.5, 0.1, 0.2, 0, 1.5]],
          false,
          2,
        ),
        C.inkSoft, W.detail, 0.65,
      );
    }
  }

  // ==========================================================
  // 21. Mint ribbon
  // ==========================================================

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
    "bunny-ribbon-tail-L", "bunny-ribbon-tail",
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
        linear(accent, C.ribbonDark, 19, 20),
      ),
      stroke: stroke(W.face),
    },
  );

  path(
    "bunny-ribbon-tail-R", "bunny-ribbon-tail",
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
        linear(C.ribbonLight, C.ribbonDark, 15, 18),
      ),
      stroke: stroke(W.face),
    },
  );

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-ribbon-loop-${suffix}`, "bunny-ribbon",
      0, 0,
      side < 0 ? ribbonLoop : mirrorX(ribbonLoop),
      accent,
      {
        fill: paint(
          linear(C.ribbonLight, C.ribbonDark, 23, 20, accent),
        ),
        stroke: stroke(W.inner),
      },
    );

    line(
      `bunny-ribbon-crease-${suffix}`, "bunny-ribbon",
      0, 0,
      bezier(
        [side * 5, 0],
        [[
          side * 7, -1,
          side * 9, -2,
          side * 12, -2.5,
        ]],
        false,
        3,
      ),
      C.ribbonDark, W.detail, 0.72,
    );
  }

  oval(
    "bunny-ribbon-knot", "bunny-ribbon",
    0, 0, 12, 12.5, accent,
    {
      fill: paint(
        linear(C.ribbonLight, C.ribbonDark, 13, 14, accent),
      ),
      stroke: stroke(W.inner),
    },
  );

  oval(
    "bunny-ribbon-knot-glow", "bunny-ribbon",
    -2, -3, 4.7, 2.6, "#E3FFF2",
    {
      opacity: 0.72,
      rotation: -15,
    },
  );

  // ==========================================================
  // 22. Animation infrastructure
  // ==========================================================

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
      throw new Error(`Bunny: duplicate scene ID ${item.id}`);
    }

    ids.add(item.id);
  }

  const shapeMap = new Map(
    shapes.map((shape) => [shape.id, shape] as const),
  );

  const identities = new Set<string>();

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: readonly Key[],
  ): void => {
    if (keys.length < 2) {
      throw new Error(
        `Bunny: insufficient keys ${target}:${property}`,
      );
    }

    if (target.includes("#")) {
      if (!validateVertexTarget(shapeMap, target, property)) {
        throw new Error(
          `Bunny: invalid vertex track ${target}:${property}`,
        );
      }
    } else if (!ids.has(target)) {
      throw new Error(`Bunny: unknown target ${target}`);
    }

    const identity = `${target}:${property}`;

    if (identities.has(identity)) {
      throw new Error(`Bunny: duplicate track ${identity}`);
    }

    let previousFrame = -1;

    for (const [f, value] of keys) {
      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value) ||
        f < 0 ||
        f > END ||
        f <= previousFrame
      ) {
        throw new Error(`Bunny: invalid key ${identity}`);
      }

      previousFrame = f;
    }

    const first = keys[0]!;
    const last = keys[keys.length - 1]!;

    if (
      first[0] !== 0 ||
      last[0] !== END ||
      Math.abs(first[1] - last[1]) > 1e-7
    ) {
      throw new Error(`Bunny: non-looping track ${identity}`);
    }

    const mapped = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const k = frame(f);

      mapped.set(k, {
        frame: k,
        value,
        ...(k < duration
          ? { easing: easing ?? E.smooth }
          : {}),
      });
    }

    mapped.set(0, {
      frame: 0,
      value: first[1],
      easing: first[2] ?? E.smooth,
    });

    mapped.set(duration, {
      frame: duration,
      value: first[1],
    });

    const keyframes = [...mapped.values()].sort(
      (a, b) => a.frame - b.frame,
    );

    identities.add(identity);

    if (
      keyframes.every(
        (key) => Math.abs(
          (key.value ?? 0) - first[1],
        ) < 1e-8,
      )
    ) {
      return;
    }

    tracks.push({
      target,
      property,
      keyframes,
    });
  };

  const vt = (
    shapeId: string,
    si: number,
    pi: number,
    property: VertexProperty,
    keys: readonly Key[],
  ): void => {
    const target = vertexTarget(
      shapeMap.get(shapeId),
      si,
      pi,
      property,
    );

    if (!target) {
      throw new Error(
        `Bunny: invalid vertex ${shapeId}#p${si}_${pi}:${property}`,
      );
    }

    tr(target, property, keys);
  };

  const visitVertices = (
    id: string,
    visit: (p: Point, si: number, pi: number) => void,
  ): void => {
    const shape = shapeMap.get(id);

    if (!shape || shape.type !== "polygon") {
      throw new Error(`Bunny: missing polygon ${id}`);
    }

    getSubpaths(shape).forEach((points, si) => {
      points.forEach((_, pi) => {
        const p = resolveVertex(shape, si, pi);

        if (!p) {
          throw new Error(
            `Bunny: missing vertex ${id}#p${si}_${pi}`,
          );
        }

        visit(p, si, pi);
      });
    });
  };

  // ==========================================================
  // 23. Shared facial acting envelopes
  //
  // Curiosity holds long enough to be recognized.
  //
  // Happiness begins after the first landing has settled.
  // The expression is sustained instead of appearing only
  // as a brief peak between unrelated facial movements.
  // ==========================================================

  const curious: Key[] = [
    [0, 0],

    [35, 0, E.launch],
    [42, 0.60, E.settle],
    [49, 1],
    [65, 1],
    [72, 0.65],
    [80, 0],

    [145, 0],
    [152, 0.40],
    [160, 0.25],
    [169, 0],

    [END, 0],
  ];

  const happy: Key[] = [
    [0, 0],

    [56, 0],
    [65, 0.15],
    [79, 0],

    [86, 0.10],
    [97, 0.55],
    [108, 0.30],
    [115, 0],

    [139, 0, E.launch],
    [146, 0.45],
    [154, 0.85],
    [162, 1],
    [191, 1],
    [198, 0.82],
    [205, 0.60],

    [216, 1],
    [229, 0.90],
    [232, 0.55],
    [237, 0.18],

    [247, 0.75],
    [255, 0.65],
    [265, 0.25],
    [277, 0],

    [END, 0],
  ];

  // ==========================================================
  // 24. Primary hop
  //
  // Keep the successful timing and approximate heights
  // from Round 6.
  //
  // Both trajectories use the same effective gravitational
  // acceleration because height / duration² is nearly equal.
  //
  // A grounded interval separates anticipation and takeoff.
  // ==========================================================

  const HOP_A = {
    start: 82,
    end: 110,
    height: 21,
  };

  const HOP_B = {
    start: 208,
    end: 232,
    height: 15.4,
  };

  const hopHeight = (f: number): number => {
    for (const a of [HOP_A, HOP_B]) {
      if (f >= a.start && f <= a.end) {
        const u = (f - a.start) / (a.end - a.start);

        return 4 * a.height * u * (1 - u);
      }
    }

    return 0;
  };

  const hop: Key[] = [];

  for (let f = 0; f <= END; f++) {
    hop.push([f, -hopHeight(f), E.linear]);
  }

  tr("bunny-hop", "y", compactLinear(hop));

  // ==========================================================
  // 25. Squash and stretch
  //
  // Anticipation:
  //   Slow compression, faster final push.
  //
  // Airborne:
  //   Short launch stretch, relaxed apex.
  //
  // Landing:
  //   Fast impact compression, then a smaller rebound.
  //
  // The rebound amplitude decreases rather than repeatedly
  // returning to a large positive/negative deformation.
  // ==========================================================

  const squash: Key[] = [
    [0, 0],

    [63, 0, E.anticipate],
    [70, 0.25, E.anticipate],
    [76, 0.78],
    [79, 1.0, E.launch],

    [82, -0.18, E.settle],
    [86, -0.40],
    [93, -0.12],
    [99, 0.04],
    [105, -0.02],
    [110, 0, E.launch],

    [113, 1.08, E.settle],
    [119, 0.45],
    [127, -0.15],
    [136, 0.035],
    [146, 0],

    [193, 0, E.anticipate],
    [200, 0.30],
    [205, 0.78, E.launch],

    [208, -0.15],
    [212, -0.28],
    [220, 0.025],
    [227, -0.02],
    [232, 0, E.launch],

    [235, 0.86, E.settle],
    [242, 0.32],
    [250, -0.10],
    [258, 0.025],
    [267, 0],

    [END, 0],
  ];

  tr(
    "bunny-hop",
    "scaleY",
    drive(squash, 1, -0.15),
  );

  tr(
    "bunny-hop",
    "scaleX",
    mapValues(
      squash,
      (v) => Math.pow(1 - 0.15 * v, -0.58),
    ),
  );

  tr("bunny-hop", "rotation", [
    [0, 0],

    [82, 0],
    [89, -0.50],
    [97, 0.45],
    [105, 0.20],
    [110, 0],

    [208, 0],
    [214, -0.35],
    [221, 0.35],
    [228, 0.10],
    [232, 0],

    [END, 0],
  ]);

  // ==========================================================
  // 26. Ground shadow reaction
  //
  // Ground contact:
  //   compact and relatively dark.
  //
  // Flight:
  //   wider and lighter.
  //
  // The shadow follows the height, not the facial or ear pose.
  // ==========================================================

  const air = compactLinear(
    mapValues(
      hop,
      (y) => clamp(-y / HOP_A.height, 0, 1),
    ),
  );

  tr(
    "bunny-shadow",
    "scaleX",
    drive(air, 1, 0.14),
  );

  tr(
    "bunny-shadow",
    "scaleY",
    drive(air, 1, 0.08),
  );

  tr(
    "bunny-shadow-wide",
    "opacity",
    drive(air, shadowWide, -shadowWide * 0.22),
  );

  tr(
    "bunny-shadow-soft",
    "opacity",
    drive(air, shadowSoft, -shadowSoft * 0.40),
  );

  tr(
    "bunny-shadow-mid",
    "opacity",
    drive(air, shadowMid, -shadowMid * 0.76),
  );

  tr(
    "bunny-shadow-contact",
    "opacity",
    mapValues(
      air,
      (v) => shadowContact * Math.pow(1 - v, 2.1),
    ),
  );

  // ==========================================================
  // 27. Breathing
  // ==========================================================

  const breath: Key[] = [
    [0, 0],

    [23, 1],
    [46, 0],
    [58, 0.35],
    [67, 0],

    [110, 0],
    [136, 0.38],
    [146, 0],

    [169, 1],
    [193, 0],

    [232, 0],
    [257, 0.55],
    [277, 0],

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
    drive(breath, 1, 0.026),
  );

  tr(
    "bunny-belly",
    "scaleX",
    drive(delay(breath, 3), 1, 0.018),
  );

  // ==========================================================
  // 28. Head follow-through
  //
  // First landing:
  //   root compression peak: 113
  //   head compression peak: 116
  //   ear-base response:     120 / 125
  //   ear-tip response:      123 / 129
  //
  // Second landing:
  //   root compression peak: 235
  //   head compression peak: 238
  //   ear-base response:     241 / 245
  //   ear-tip response:      244 / 249
  // ==========================================================

  tr("bunny-head", "y", [
    [0, -103],

    [22, -104.2],
    [33, -103],

    [42, -104.4],
    [52, -106.0],
    [65, -105.4],

    [73, -102],
    [79, -99.5],
    [84, -98.8],
    [90, -102.8],
    [97, -104.2],
    [104, -104.0],
    [110, -103],

    [116, -97.7, E.settle],
    [123, -101.4],
    [130, -104.8],
    [139, -102.7],
    [147, -103],

    [155, -104.8],
    [166, -105.6],
    [191, -105.2],
    [199, -103],

    [205, -100.2],
    [211, -99.8],
    [218, -103.8],
    [225, -104.3],
    [232, -103],

    [238, -98.9],
    [246, -103.9],
    [255, -102.8],
    [267, -103],

    [END, -103],
  ]);

  tr("bunny-head", "rotation", [
    [0, 0],

    [19, -0.8],
    [33, 0],

    [40, -1.5],
    [49, -5.8],
    [57, -8.0],
    [66, -7.2],
    [76, -2.2],

    [82, -1.0],
    [87, -1.8],
    [97, 1.4],
    [105, 0.65],
    [110, 0],

    [117, -2.5],
    [127, 1.05],
    [137, -0.3],
    [146, 0],

    [153, 2.0],
    [164, 6.0],
    [174, 7.0],
    [190, 6.0],
    [199, 1.5],

    [208, -0.5],
    [215, -1.3],
    [222, 1.1],
    [232, 0],

    [239, -1.7],
    [249, 0.55],
    [261, 0],

    [END, 0],
  ]);

  const headImpact: Key[] = [
    [0, 0],

    [79, 0],
    [86, 0.12],
    [98, -0.08],
    [110, 0],

    [116, 1],
    [125, 0.30],
    [132, -0.18],
    [140, 0.025],
    [149, 0],

    [205, 0],
    [215, -0.09],
    [232, 0],

    [238, 0.68],
    [246, 0.18],
    [254, -0.10],
    [265, 0],

    [END, 0],
  ];

  tr(
    "bunny-head",
    "scaleY",
    drive(headImpact, 1, -0.044),
  );

  tr(
    "bunny-head",
    "scaleX",
    drive(headImpact, 1, 0.030),
  );

  // ==========================================================
  // 29. Ear-base acting
  //
  // The curiosity gesture is sustained.
  //
  // During landing, each ear first continues its motion,
  // overshoots, then returns with successively smaller
  // amplitudes.
  //
  // Left and right ear response times differ by 4-6 frames.
  // ==========================================================

  const earActionL: Key[] = [
    [0, 0],

    [8, 0],
    [14, -3.2],
    [21, 1.4],
    [28, 0],

    [36, 0, E.launch],
    [41, 7],
    [47, -13, E.settle],
    [53, -9],
    [66, -9],
    [73, -4],

    [79, -3],
    [82, -5],
    [89, -14],
    [97, -22],
    [104, -15],
    [110, -6],

    [115, 5],
    [120, 12, E.settle],
    [128, -6.2],
    [136, 2.8],
    [144, -0.9],
    [153, 0],

    [158, 3.5],
    [166, 10.5],
    [178, 11],
    [191, 9],
    [198, 3],

    [205, -3],
    [213, -10],
    [221, -16],
    [228, -10],
    [232, -4],

    [237, 3],
    [241, 8],
    [249, -4.1],
    [257, 1.5],
    [269, 0],

    [END, 0],
  ];

  const earActionR: Key[] = [
    [0, 0],

    [14, 0],
    [20, 3],
    [27, -1.2],
    [34, 0],

    [40, 0, E.launch],
    [46, -6],
    [54, 19, E.settle],
    [61, 27],
    [68, 27],
    [75, 10],

    [81, 3],
    [86, 6],
    [94, 15],
    [102, 25],
    [109, 20],
    [115, 9],

    [120, -3],
    [125, -12, E.settle],
    [133, 6.5],
    [141, -2.9],
    [149, 0.9],
    [159, 0],

    [164, 1.5],
    [173, 17],
    [183, 24],
    [194, 22],
    [201, 3],

    [211, 3],
    [219, 13],
    [227, 19],
    [235, 10],

    [240, -2],
    [245, -8.5],
    [253, 4.3],
    [261, -1.5],
    [273, 0],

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

    [37, 0],
    [48, 0.25],
    [65, 0.18],
    [77, 0],

    [82, 0],
    [91, 0.50],
    [100, 0.95],
    [110, 0.32],

    [120, -0.25],
    [128, 0.42],
    [137, -0.12],
    [149, 0],

    [164, 0.15],
    [180, 0.26],
    [196, 0],

    [208, 0],
    [221, 0.64],
    [232, 0.22],

    [241, -0.16],
    [249, 0.28],
    [258, -0.07],
    [268, 0],

    [END, 0],
  ];

  for (const [suffix] of SIDES) {
    const keys = delay(
      earCompression,
      suffix === "L" ? 0 : 4,
    );

    tr(
      `bunny-ear-${suffix}`,
      "scaleY",
      drive(keys, 1, -0.065),
    );

    tr(
      `bunny-ear-${suffix}`,
      "scaleX",
      drive(keys, 1, 0.026),
    );
  }

  // ==========================================================
  // 30. Ear-tip follow-through
  //
  // All ear layers share a C2-continuous displacement field.
  //
  // x' = x + delta * smootherStep(u)
  //
  // The ear base is fixed. The tip responds after the base.
  //
  // Only valid vertex properties are emitted.
  // ==========================================================

  const bendL: Key[] = [
    [0, 0],

    [12, 0],
    [18, -2.1],
    [26, 0],

    [42, 0],
    [51, -6.0],
    [59, -3.4],
    [68, -3.4],
    [78, 0],

    [86, 0],
    [94, -5.6],
    [103, -9.0],
    [112, -4.1],

    [123, 7.0],
    [132, -3.7],
    [141, 1.25],
    [151, 0],

    [160, 0],
    [172, 4.2],
    [192, 4.2],
    [202, 0],

    [212, 0],
    [224, -6.8],
    [234, -3.2],

    [244, 4.7],
    [253, -2.1],
    [262, 0.65],
    [273, 0],

    [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0],

    [18, 0],
    [24, 2.0],
    [33, 0],

    [48, 0],
    [59, 7.5],
    [68, 8.0],
    [76, 3.0],
    [84, 0],

    [91, 0],
    [100, 5.0],
    [109, 8.8],
    [118, 3.6],

    [129, -6.7],
    [138, 3.6],
    [147, -1.2],
    [158, 0],

    [166, 0],
    [179, 6.0],
    [194, 5.7],
    [205, 0],

    [217, 0],
    [229, 6.8],
    [239, 2.8],

    [249, -4.6],
    [258, 2.0],
    [266, -0.6],
    [277, 0],

    [END, 0],
  ];

  const deformEar = (
    id: string,
    keys: readonly Key[],
    length: number,
  ): void => {
    visitVertices(id, (p, si, pi) => {
      const raw = (-p.y - 8) / length;

      const weight = smootherStep(raw);
      const slope = -smootherDerivative(raw) / length;

      if (Math.abs(weight) >= 1e-6) {
        vt(
          id, si, pi, "x",
          drive(keys, p.x, weight),
        );
      }

      const c = p.cubic;

      if (
        !c ||
        c.inRotation !== undefined ||
        Math.abs(slope) < 1e-7
      ) {
        return;
      }

      const radians = c.rotation * Math.PI / 180;

      const tx = Math.cos(radians);
      const ty = Math.sin(radians);

      const tangent = (delta: number) => {
        const nx = tx + delta * slope * ty;
        const ny = ty;

        const angle =
          Math.atan2(ny, nx) * 180 / Math.PI;

        return {
          rotation:
            c.rotation +
            angleDifference(angle, c.rotation),

          scale: Math.hypot(nx, ny),
        };
      };

      if (supportsVertexProperty(p, "rotation")) {
        vt(
          id, si, pi, "rotation",
          mapValues(
            keys,
            (v) => tangent(v).rotation,
          ),
        );
      }

      for (const property of [
        "inDistance",
        "outDistance",
      ] as const) {
        if (!supportsVertexProperty(p, property)) continue;

        const base = c[property] ?? c.distance ?? 0;

        if (base < 1e-7) continue;

        vt(
          id, si, pi, property,
          mapValues(
            keys,
            (v) => base * tangent(v).scale,
          ),
        );
      }
    });
  };

  for (const [suffix, keys, length] of [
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

  // ==========================================================
  // 31. Hind-foot contact
  //
  // On the ground:
  //
  // y = -12 * scaleY
  //
  // The lowest point of the foot remains at the ground pivot.
  //
  // Airborne foot lift is sampled from the same hop trajectory
  // instead of relying on independently interpolated peaks.
  // ==========================================================

  const footSquash: Key[] = [
    [0, 1],

    [63, 1],
    [72, 0.98],
    [79, 0.925],

    [82, 1],
    [89, 1.025],
    [96, 1.035],
    [103, 1.015],
    [110, 1],

    [114, 0.905],
    [121, 0.975],
    [129, 1.012],
    [143, 1],

    [193, 1],
    [200, 0.98],
    [205, 0.95],

    [208, 1],
    [214, 1.020],
    [220, 1.025],
    [226, 1.01],
    [232, 1],

    [236, 0.935],
    [246, 1.008],
    [260, 1],

    [END, 1],
  ];

  const sampledFootSquash = sampleFrames(footSquash);

  for (const [suffix, side] of SIDES) {
    const id = `bunny-foot-${suffix}`;

    tr(id, "rotation", [
      [0, 0],

      [82, 0],
      [88, 0],
      [94, side * 5.5],
      [99, side * 6.0],
      [105, 0],
      [110, 0],

      [208, 0],
      [213, 0],
      [219, side * 4.5],
      [225, 0],
      [232, 0],

      [END, 0],
    ]);

    tr(
      id,
      "scaleY",
      compactLinear(sampledFootSquash),
    );

    tr(
      id,
      "scaleX",
      compactLinear(
        mapValues(
          sampledFootSquash,
          (v) => 1 + (1 - v) * 0.55,
        ),
      ),
    );

    tr(
      id,
      "y",
      compactLinear(
        mapValues(
          sampledFootSquash,
          (v, f) => {
            const lift =
              -3.0 * hopHeight(f) / HOP_A.height;

            return -12 * v + lift;
          },
        ),
      ),
    );
  }

  // ==========================================================
  // 32. Front-paw acting
  //
  // The front paws tuck during flight.
  // During the cheerful expression they are brought slightly
  // inward, toward the chest.
  //
  // Their landing recovery is delayed but not exaggerated.
  // ==========================================================

  const pawAction: Key[] = [
    [0, 0],

    [24, 0.8],
    [40, 0],
    [49, 1.8],
    [64, 2.4],

    [70, 4],
    [79, 8],
    [86, 6],
    [97, 14],
    [104, 10],
    [110, 5],

    [117, -5.0],
    [126, 3.7],
    [136, -0.9],
    [147, 0],

    [155, 4],
    [166, 9],
    [190, 9],
    [198, 4],

    [205, 6],
    [214, 10],
    [222, 12.5],
    [232, 5],

    [239, -4.3],
    [249, 2.5],
    [262, 0],

    [END, 0],
  ];

  const pawLift: Key[] = [
    [0, 0],

    [45, 0],
    [56, -0.8],
    [65, -0.8],

    [72, -1.2],
    [79, -1.5],
    [87, -3],
    [97, -4.8],
    [104, -3.8],
    [110, -1.5],

    [117, 1.3],
    [127, -0.55],
    [145, 0],

    [154, -1.1],
    [168, -2.8],
    [190, -2.8],
    [198, -0.8],

    [205, -1.0],
    [220, -3.7],
    [230, -1.6],

    [239, 1.1],
    [249, -0.4],
    [263, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const offset = suffix === "L" ? 0 : 2;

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
      drive(delay(pawLift, offset), -7, 1),
    );

    tr(
      `bunny-paw-${suffix}`,
      "x",
      drive(
        delay(happy, offset),
        side * 24,
        -side * 1.4,
      ),
    );
  }

  // ==========================================================
  // 33. Nose acting
  //
  // Keep the sniff readable but smaller than a facial pose.
  //
  // Nose movement leads the muzzle by one frame.
  // Whiskers follow with an additional delay.
  //
  // Unlike the previous revision, the nose has a quiet
  // interval during the sustained closed-eye smile.
  // ==========================================================

  const sniff: Key[] = [
    [0, 0],

    [5, 0, E.launch],
    [8, 0.95, E.settle],
    [10, 1],
    [14, 0.08, E.launch],

    [17, 0.90],
    [19, 0.96],
    [23, 0.10, E.launch],

    [26, 0.72],
    [31, 0],

    [42, 0, E.launch],
    [46, 0.90],
    [49, 0.98],
    [54, 0.10, E.launch],

    [57, 0.78],
    [63, 0],

    [68, 0],
    [72, 0.50],
    [77, 0],

    [130, 0],
    [135, 0.75],
    [139, 0.12],
    [143, 0.90],
    [148, 0],

    [153, 0, E.launch],
    [157, 0.82],
    [160, 0.90],
    [165, 0],

    [184, 0],
    [188, 0.55],
    [193, 0.10],
    [197, 0.65],
    [202, 0],

    [247, 0],
    [251, 0.82],
    [255, 0.12],
    [259, 0.92],
    [263, 0.10],
    [267, 0.54],
    [273, 0],

    [END, 0],
  ];

  tr(
    "bunny-nose",
    "y",
    drive(sniff, -3, -2.25),
  );

  tr(
    "bunny-nose",
    "scaleX",
    drive(sniff, 1, 0.15),
  );

  tr(
    "bunny-nose",
    "scaleY",
    drive(sniff, 1, -0.18),
  );

  const noseX: Key[] = [
    [0, 0],

    [5, 0],
    [9, -0.40],
    [18, 0.42],
    [27, -0.28],
    [32, 0],

    [42, 0],
    [47, -0.35],
    [57, 0.30],
    [63, 0],

    [130, 0],
    [135, -0.28],
    [143, 0.35],
    [148, 0],

    [153, 0],
    [159, -0.35],
    [165, 0],

    [184, 0],
    [189, 0.26],
    [197, -0.30],
    [202, 0],

    [247, 0],
    [251, 0.30],
    [259, -0.38],
    [267, 0.20],
    [273, 0],

    [END, 0],
  ];

  tr("bunny-nose", "x", noseX);

  const muzzleSniff = delay(sniff, 1);

  tr(
    "bunny-sniff",
    "y",
    drive(muzzleSniff, 19, -0.75),
  );

  tr(
    "bunny-sniff",
    "scaleX",
    drive(muzzleSniff, 1, 0.042),
  );

  tr(
    "bunny-sniff",
    "scaleY",
    drive(muzzleSniff, 1, -0.035),
  );

  // ==========================================================
  // 34. Nose-to-mouth connection
  //
  // Compute the philtrum's upper attachment from the actual
  // nose translation and scale.
  //
  // Nose tip in nose-local coordinates: y = 4.2
  //
  // Philtrum shape offset: y = -1
  //
  // The upper endpoint follows the tip with a small overlap.
  // The lower endpoint remains near the smile junction.
  // ==========================================================

  const sampledSniff = sampleFrames(sniff);
  const sampledNoseX = sampleFrames(noseX);

  visitVertices("bunny-philtrum", (p, si, pi) => {
    const u = clamp((0.6 - p.y) / 3.1, 0, 1);
    const weight = smootherStep(u);

    if (weight < 1e-6) return;

    const xKeys: Key[] = [];
    const yKeys: Key[] = [];

    for (let f = 0; f <= END; f++) {
      const amount = sampledSniff[f]![1];
      const dx = sampledNoseX[f]![1];

      const noseY = -3 - 2.25 * amount;
      const noseScaleY = 1 - 0.18 * amount;

      const noseTipY =
        noseY + 4.2 * noseScaleY;

      const restTipY = -3 + 4.2;

      const dy = noseTipY - restTipY;

      xKeys.push([
        f,
        p.x + dx * weight,
        E.linear,
      ]);

      yKeys.push([
        f,
        p.y + dy * weight,
        E.linear,
      ]);
    }

    vt(
      "bunny-philtrum",
      si,
      pi,
      "x",
      compactLinear(xKeys),
    );

    vt(
      "bunny-philtrum",
      si,
      pi,
      "y",
      compactLinear(yKeys),
    );
  });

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
      drive(keys, 1, -0.065),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "rotation",
      drive(delay(keys, 1), 0, -side * 10),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "y",
      drive(keys, 18, -1.0),
    );
  }

  // ==========================================================
  // 35. Gaze
  //
  // The gaze begins changing before the head turns.
  // The pupil then holds its target.
  //
  // Horizontal gaze displacement remains bounded to avoid
  // pushing the iris outside the eye-white silhouette.
  // ==========================================================

  const gazeX: Key[] = [
    [0, 0],

    [8, 0, E.settle],
    [11, -1.8],
    [24, -1.8],
    [30, -0.5],
    [34, 0],

    [36, 0, E.settle],
    [40, -2.25],
    [66, -2.25],
    [73, -1.1],
    [80, 0],

    [82, 0],
    [89, 0.6],
    [99, 0.8],
    [110, 0],

    [141, 0, E.settle],
    [146, 2.15],
    [162, 2.15],
    [170, 0.9],
    [185, 0.9],
    [195, 0.15],
    [202, 0],

    [208, 0],
    [216, 0.65],
    [226, 0.50],
    [232, 0],

    [246, 0, E.settle],
    [251, -0.8],
    [266, -0.3],
    [276, 0],

    [END, 0],
  ];

  const gazeY: Key[] = [
    [0, 0],

    [8, 0],
    [11, -0.3],
    [24, -0.3],
    [34, 0],

    [36, 0],
    [40, -0.8],
    [66, -0.8],
    [80, 0],

    [82, 0],
    [91, -0.7],
    [101, -0.45],
    [110, 0.40],
    [129, 0],

    [141, 0],
    [146, -0.6],
    [162, -0.6],
    [170, -0.2],
    [185, -0.2],
    [202, 0],

    [208, 0],
    [217, -0.5],
    [232, 0.30],
    [250, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const gaze = `bunny-gaze-${suffix}`;

    tr(
      gaze,
      "x",
      drive(gazeX, -side * 0.3, 1),
    );

    tr(gaze, "y", gazeY);

    tr(
      gaze,
      "scaleX",
      drive(curious, 1, -0.035),
    );

    tr(
      gaze,
      "scaleY",
      drive(curious, 1, -0.025),
    );
  }

  // ==========================================================
  // 36. Mouth acting and clearance
  //
  // The mouth is opened more horizontally than vertically.
  // This preserves the small rabbit mouth instead of turning
  // it into an oversized open-mouth expression.
  //
  // Its lower edge remains above the ribbon's central knot.
  // The bow tie receives only a small downward compensation
  // during the strongest smile.
  // ==========================================================

  const mouthOpen: Key[] = [
    [0, 0],

    [40, 0],
    [49, 0.12],
    [64, 0.12],
    [75, 0],

    [87, 0],
    [97, 0.40],
    [105, 0.30],
    [110, 0.10],
    [117, 0],

    [139, 0],
    [147, 0.30],
    [156, 0.72],
    [165, 1],
    [190, 1],
    [198, 0.65],
    [205, 0.28],

    [216, 0.88],
    [227, 0.90],
    [232, 0.42],
    [239, 0],

    [247, 0.45],
    [256, 0.30],
    [270, 0],

    [END, 0],
  ];

  tr(
    "bunny-mouth",
    "scaleX",
    drive(mouthOpen, 1, 0.18),
  );

  tr(
    "bunny-mouth",
    "scaleY",
    drive(mouthOpen, 1, 0.25),
  );

  tr(
    "bunny-mouth",
    "y",
    drive(mouthOpen, 4, -0.40),
  );

  tr(
    "bunny-mouth-tongue",
    "opacity",
    mapValues(
      mouthOpen,
      (v) => 0.72 * smootherStep((v - 0.30) / 0.70),
    ),
  );

  tr(
    "bunny-mouth-tongue",
    "scaleY",
    drive(mouthOpen, 1, -0.20),
  );

  tr(
    "bunny-ribbon",
    "y",
    drive(mouthOpen, 39, 1.0),
  );

  // ==========================================================
  // 37. Continuous smile deformation
  //
  // Raise and widen the outer smile corners.
  //
  // The center remains fixed.
  // A Jacobian-based tangent correction preserves the
  // established smooth cubic paths.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const id = `bunny-smile-${suffix}`;

    const keys = suffix === "L"
      ? happy
      : delay(happy, 1);

    const outward = 1.55;
    const upward = 4.2;

    visitVertices(id, (p, si, pi) => {
      const raw = Math.abs(p.x) / 13.5;
      const weight = smootherStep(raw);

      const dwDx =
        side * smootherDerivative(raw) / 13.5;

      if (weight > 1e-6) {
        vt(
          id, si, pi, "x",
          drive(
            keys,
            p.x,
            side * outward * weight,
          ),
        );

        vt(
          id, si, pi, "y",
          drive(
            keys,
            p.y,
            -upward * weight,
          ),
        );
      }

      const c = p.cubic;

      if (
        !c ||
        c.inRotation !== undefined ||
        Math.abs(dwDx) < 1e-7
      ) {
        return;
      }

      const theta = c.rotation * Math.PI / 180;

      const tx = Math.cos(theta);
      const ty = Math.sin(theta);

      const tangent = (v: number) => {
        const nx =
          tx * (1 + side * outward * v * dwDx);

        const ny =
          ty - upward * v * dwDx * tx;

        const angle =
          Math.atan2(ny, nx) * 180 / Math.PI;

        return {
          rotation:
            c.rotation +
            angleDifference(angle, c.rotation),

          scale: Math.hypot(nx, ny),
        };
      };

      if (supportsVertexProperty(p, "rotation")) {
        vt(
          id, si, pi, "rotation",
          mapValues(
            keys,
            (v) => tangent(v).rotation,
          ),
        );
      }

      for (const property of [
        "inDistance",
        "outDistance",
      ] as const) {
        if (!supportsVertexProperty(p, property)) continue;

        const base = c[property] ?? c.distance ?? 0;

        if (base < 1e-7) continue;

        vt(
          id, si, pi, property,
          mapValues(
            keys,
            (v) => base * tangent(v).scale,
          ),
        );
      }
    });
  }

  // ==========================================================
  // 38. Cheek acting
  //
  // The cheeks rise as the mouth corners rise.
  //
  // This is not a simple opacity pulse: position, width,
  // vertical compression and blush strength are coordinated.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const keys = delay(
      happy,
      suffix === "L" ? 1 : 2,
    );

    const cheek = `bunny-cheek-${suffix}`;

    tr(
      cheek,
      "y",
      drive(keys, 14, -3.5),
    );

    tr(
      cheek,
      "x",
      drive(keys, side * 38, -side * 1.0),
    );

    tr(
      cheek,
      "scaleX",
      drive(keys, 1, 0.085),
    );

    tr(
      cheek,
      "scaleY",
      drive(keys, 1, -0.10),
    );

    tr(
      cheek,
      "rotation",
      drive(keys, 0, -side * 5.5),
    );

    tr(
      `bunny-blush-core-${suffix}`,
      "opacity",
      drive(keys, 0.76, 0.20),
    );

    tr(
      `bunny-blush-halo-${suffix}`,
      "opacity",
      drive(keys, 0.58, 0.19),
    );

    tr(
      `bunny-blush-shine-${suffix}`,
      "opacity",
      drive(keys, 0.42, 0.12),
    );
  }

  // ==========================================================
  // 39. Blinking and eye acting
  //
  // The eye-opening value is sampled per frame.
  //
  // The opacity of the open eye and its closed-eye replacement
  // are then calculated from that same sampled value.
  //
  // This prevents a large eye from fading prematurely while
  // the closed-eye line becomes visible.
  //
  // Normal blink:
  //   4 frames close
  //   2 frames hold
  //   7-8 frames reopen
  //
  // Happy smile:
  //   prolonged soft narrowing
  //   12 frames smiling closed-eye hold
  //   gradual reopening
  //
  // Landing blinks are synchronized with ground contact.
  // ==========================================================

  const blink: Key[] = [
    [0, 1],

    [26, 1, E.close],
    [28, 0.55, E.close],
    [30, 0.045, E.hold],
    [32, 0.045, E.open],
    [36, 0.78, E.settle],
    [40, 1],

    [44, 1.04],
    [50, 1.12],
    [65, 1.12],
    [73, 1.04],
    [80, 1],

    [86, 1.03],
    [96, 1.05],

    [104, 1, E.close],
    [107, 0.48, E.close],
    [110, 0.045, E.hold],
    [114, 0.045, E.open],
    [119, 0.70],
    [127, 1],

    [139, 1],
    [147, 0.98],
    [154, 0.85],
    [161, 0.67],
    [166, 0.65, E.close],
    [170, 0.045, E.hold],
    [182, 0.045, E.open],

    [188, 0.60],
    [194, 0.76],
    [200, 0.88],
    [207, 1],

    [214, 0.90],
    [221, 0.92],

    [226, 1, E.close],
    [229, 0.50, E.close],
    [232, 0.045, E.hold],
    [235, 0.045, E.open],
    [241, 0.72],
    [247, 0.96],
    [254, 0.91],

    [262, 1, E.close],
    [265, 0.045, E.hold],
    [267, 0.045, E.open],
    [272, 0.82],
    [277, 1],

    [END, 1],
  ];

  const happyLidMix: Key[] = [
    [0, 0],

    [161, 0],
    [166, 1],
    [189, 1],
    [196, 0],

    [END, 0],
  ];

  const sampledBlink = sampleFrames(blink);
  const sampledCurious = sampleFrames(curious);
  const sampledHappyLid = sampleFrames(happyLidMix);

  for (const [suffix, side] of SIDES) {
    const eye = `bunny-eye-${suffix}`;
    const lid = `bunny-lid-${suffix}`;

    const eyeOpening: Key[] = [];

    for (let f = 0; f <= END; f++) {
      const base = sampledBlink[f]![1];

      const asymmetric =
        suffix === "R"
          ? sampledCurious[f]![1] * 0.035
          : 0;

      eyeOpening.push([
        f,
        Math.max(0.045, base - asymmetric),
        E.linear,
      ]);
    }

    tr(
      eye,
      "scaleY",
      compactLinear(eyeOpening),
    );

    tr(
      eye,
      "scaleX",
      compactLinear(
        mapValues(
          eyeOpening,
          (v) => 1 + (1 - clamp(v, 0, 1)) * 0.03,
        ),
      ),
    );

    // The open eye remains opaque until it is nearly closed.
    // The replacement lid appears within the final 17.5%
    // of the eye-opening range.

    const openOpacity = mapValues(
      eyeOpening,
      (v) => smootherStep((v - 0.045) / 0.175),
    );

    tr(
      eye,
      "opacity",
      compactLinear(openOpacity),
    );

    tr(
      lid,
      "opacity",
      compactLinear(drive(openOpacity, 1, -1)),
    );

    tr(
      lid,
      "y",
      compactLinear(
        mapValues(
          eyeOpening,
          (v) => -1 + (1 - clamp(v, 0, 1)) * 1.25,
        ),
      ),
    );

    tr(
      `bunny-closed-lid-${suffix}`,
      "opacity",
      compactLinear(
        drive(sampledHappyLid, 1, -1),
      ),
    );

    tr(
      `bunny-happy-lid-${suffix}`,
      "opacity",
      compactLinear(sampledHappyLid),
    );

    tr(
      eye,
      "rotation",
      [
        [0, 0],

        [43, 0],
        [53, side * 1.3],
        [66, side * 1.3],
        [80, 0],

        [146, 0],
        [161, -side * 2.0],
        [190, -side * 2.0],
        [207, 0],

        [END, 0],
      ],
    );
  }

  // ==========================================================
  // 40. Eyebrow acting
  //
  // Curiosity:
  //   One eyebrow is distinctly higher.
  //
  // Happiness:
  //   Soft raised brows during anticipation of the smile,
  //   then relaxed lower brows during the closed-eye hold.
  //
  // Landing:
  //   Both eyebrows briefly compress toward the eyes.
  // ==========================================================

  const browL: Key[] = [
    [0, -17],

    [10, -17.7],
    [20, -18.0],
    [26, -17],
    [30, -15.8],
    [40, -17],

    [44, -19.8],
    [51, -23.0],
    [65, -23.0],
    [73, -19.4],
    [80, -17],

    [88, -18.7],
    [98, -19.4],
    [104, -17],
    [110, -14.7],
    [116, -14.3],
    [129, -17],

    [139, -17],
    [148, -19.0],
    [157, -19.7],
    [164, -17.3],
    [171, -15.7],
    [182, -15.7],
    [190, -17.3],
    [199, -18.3],
    [207, -17],

    [218, -19.0],
    [232, -14.8],
    [238, -15.0],
    [250, -17],

    [265, -15.8],
    [277, -17],

    [END, -17],
  ];

  const browR: Key[] = [
    [0, -17],

    [10, -17.4],
    [20, -17.6],
    [26, -17],
    [30, -15.8],
    [40, -17],

    [44, -17.5],
    [52, -18.2],
    [65, -18.5],
    [73, -17.5],
    [80, -17],

    [88, -18.5],
    [98, -19.5],
    [104, -17],
    [110, -14.7],
    [116, -14.3],
    [129, -17],

    [139, -17],
    [148, -19.8],
    [157, -20.5],
    [164, -17.4],
    [171, -15.7],
    [182, -15.7],
    [190, -17.4],
    [199, -18.5],
    [207, -17],

    [218, -19.1],
    [232, -14.8],
    [238, -15.0],
    [250, -17],

    [265, -15.8],
    [277, -17],

    [END, -17],
  ];

  tr("bunny-brow-group-L", "y", browL);
  tr("bunny-brow-group-R", "y", browR);

  tr("bunny-brow-group-L", "rotation", [
    [0, 0],

    [36, 0],
    [46, -7.5],
    [54, -11.0],
    [65, -10.0],
    [80, 0],

    [88, 0],
    [98, 3.5],
    [113, -3.0],
    [129, 0],

    [145, 0],
    [156, 3.6],
    [170, 2.0],
    [188, 2.0],
    [199, 1.0],
    [207, 0],

    [218, 2.8],
    [233, -2.8],
    [247, 0],

    [END, 0],
  ]);

  tr("bunny-brow-group-R", "rotation", [
    [0, 0],

    [36, 0],
    [47, 2.5],
    [54, 4.5],
    [65, 3.8],
    [80, 0],

    [88, 0],
    [98, -3.5],
    [113, 3.0],
    [129, 0],

    [145, 0],
    [156, -3.6],
    [170, -2.0],
    [188, -2.0],
    [199, -1.0],
    [207, 0],

    [218, -2.8],
    [233, 2.8],
    [247, 0],

    [END, 0],
  ]);

  for (const [suffix] of SIDES) {
    tr(
      `bunny-brow-group-${suffix}`,
      "scaleX",
      drive(
        curious,
        1,
        suffix === "L" ? 0.12 : 0.035,
      ),
    );
  }

  // ==========================================================
  // 41. Cotton tail follow-through
  //
  // The tail has fewer oscillations after landing.
  // This makes its response softer and less mechanical.
  // ==========================================================

  tr("bunny-tail", "rotation", [
    [0, 0],

    [24, 2.5],
    [48, -2],
    [65, 0],

    [76, -1.6],
    [87, -4],
    [98, -11.5],
    [108, -5],

    [118, 12.5],
    [128, -5.8],
    [138, 2.1],
    [148, -0.6],
    [157, 0],

    [166, 2.5],
    [177, 5.0],
    [192, 4.0],
    [201, 0],

    [211, -2.5],
    [223, -8.5],
    [233, -2],

    [242, 8.5],
    [252, -2.8],
    [265, 0],

    [END, 0],
  ]);

  const tailStretch: Key[] = [
    [0, 0],

    [82, 0],
    [94, 0.075],
    [104, 0.035],
    [110, 0],

    [118, -0.08],
    [128, 0.025],
    [139, -0.008],
    [151, 0],

    [208, 0],
    [221, 0.05],
    [232, 0],

    [242, -0.055],
    [252, 0.018],
    [265, 0],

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

  // ==========================================================
  // 42. Ribbon follow-through
  //
  // The knot is restrained.
  // The ribbon tails receive larger, delayed motion.
  //
  // The damping sequence is intentionally shorter than that
  // of the long ears.
  // ==========================================================

  tr("bunny-ribbon", "rotation", [
    [0, 0],

    [30, 0.55],
    [55, -0.4],
    [72, 0],

    [83, -1.1],
    [93, -2.4],
    [104, 0.8],

    [117, 3.3],
    [127, -1.45],
    [138, 0.45],
    [150, 0],

    [165, 0.8],
    [190, 0.7],
    [201, 0],

    [212, -1.0],
    [224, -1.8],

    [238, 2.7],
    [249, -0.8],
    [264, 0],

    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "rotation", [
    [0, 0],

    [31, 1.5],
    [55, -1.2],
    [72, 0],

    [84, 0],
    [94, -7.5],
    [102, -13.0],
    [111, -4.0],

    [121, 13.5],
    [131, -6.0],
    [142, 2.4],
    [153, -0.65],
    [166, 0],

    [177, 2.5],
    [191, 1.5],
    [201, 0],

    [211, -2],
    [224, -8.0],
    [234, -2.2],

    [245, 9.5],
    [255, -3.2],
    [269, 0],

    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "scaleY", [
    [0, 1],

    [82, 1],
    [101, 0.94],
    [111, 0.98],

    [121, 1.05],
    [133, 0.98],
    [146, 1.008],
    [162, 1],

    [208, 1],
    [224, 0.965],
    [234, 0.985],

    [245, 1.03],
    [257, 0.995],
    [269, 1],

    [END, 1],
  ]);

  // ==========================================================
  // 43. Final hierarchy and geometry validation
  // ==========================================================

  const knownParents = new Set<string>([
    "root",
    ...groups.map((group) => group.id),
    ...(scene.bones ?? []).map((bone) => bone.id),
  ]);

  for (const group of groups.slice(groupStart)) {
    if (
      !Number.isFinite(group.x) ||
      !Number.isFinite(group.y)
    ) {
      throw new Error(
        `Bunny: invalid group position ${group.id}`,
      );
    }

    if (
      group.parent &&
      !knownParents.has(group.parent)
    ) {
      throw new Error(
        `Bunny: unknown group parent ${group.id}:${group.parent}`,
      );
    }

    if (group.parent === group.id) {
      throw new Error(
        `Bunny: self-parented group ${group.id}`,
      );
    }

    for (const value of [
      group.rotation,
      group.scaleX,
      group.scaleY,
      group.opacity,
    ]) {
      if (
        value !== undefined &&
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Bunny: invalid group transform ${group.id}`,
        );
      }
    }

    if (
      (group.scaleX !== undefined && group.scaleX <= 0) ||
      (group.scaleY !== undefined && group.scaleY <= 0)
    ) {
      throw new Error(
        `Bunny: invalid group scale ${group.id}`,
      );
    }
  }

  for (const shape of shapes.slice(shapeStart)) {
    if (
      !Number.isFinite(shape.x) ||
      !Number.isFinite(shape.y)
    ) {
      throw new Error(
        `Bunny: invalid shape position ${shape.id}`,
      );
    }

    if (
      shape.parent &&
      !knownParents.has(shape.parent)
    ) {
      throw new Error(
        `Bunny: unknown shape parent ${shape.id}:${shape.parent}`,
      );
    }

    if (
      shape.opacity !== undefined &&
      (
        !Number.isFinite(shape.opacity) ||
        shape.opacity < 0 ||
        shape.opacity > 1
      )
    ) {
      throw new Error(
        `Bunny: invalid shape opacity ${shape.id}`,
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
          `Bunny: invalid ellipse ${shape.id}`,
        );
      }

      continue;
    }

    if (shape.type !== "polygon") continue;

    const subpaths = getSubpaths(shape);

    if (!subpaths.length) {
      throw new Error(
        `Bunny: missing subpaths ${shape.id}`,
      );
    }

    for (const points of subpaths) {
      if (points.length < 2) {
        throw new Error(
          `Bunny: insufficient polygon vertices ${shape.id}`,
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

        if (
          p.radius !== undefined &&
          p.cubic
        ) {
          throw new Error(
            `Bunny: mixed radius/cubic vertex ${shape.id}`,
          );
        }

        const c = p.cubic;

        if (!c) {
          throw new Error(
            `Bunny: non-cubic polygon vertex ${shape.id}`,
          );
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

  // ==========================================================
  // 44. Final animation validation
  //
  // Every animated vertex must use:
  //
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // Only these vertex properties may be emitted:
  //
  //   x
  //   y
  //   rotation
  //   inDistance
  //   outDistance
  //
  // No nonexistent vertices or unsupported properties.
  // ==========================================================

  const finalTrackIds = new Set<string>();

  for (const track of tracks) {
    const identity =
      `${track.target}:${track.property}`;

    if (finalTrackIds.has(identity)) {
      throw new Error(
        `Bunny: duplicated animation ${identity}`,
      );
    }

    finalTrackIds.add(identity);

    if (track.target.includes("#")) {
      if (
        !VERTEX_PROPERTIES.has(track.property) ||
        !validateVertexTarget(
          shapeMap,
          track.target,
          track.property,
        )
      ) {
        throw new Error(
          `Bunny: invalid vertex reference ${identity}`,
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(
        `Bunny: missing animation target ${identity}`,
      );
    }

    const keys = track.keyframes;
    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      keys.length < 2 ||
      !first ||
      !last ||
      first.frame !== 0 ||
      last.frame !== duration ||
      first.value !== last.value
    ) {
      throw new Error(
        `Bunny: invalid loop boundary ${identity}`,
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;

      if (
        !Number.isSafeInteger(key.frame) ||
        key.value === undefined ||
        !Number.isFinite(key.value) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Bunny: invalid keyframe ${identity}`,
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1]!.frame
      ) {
        throw new Error(
          `Bunny: unordered keyframe ${identity}`,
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
          `Bunny: invalid opacity ${identity}`,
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
          `Bunny: invalid scale ${identity}`,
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
          `Bunny: invalid handle distance ${identity}`,
        );
      }

      if (Array.isArray(key.easing)) {
        if (
          key.easing.length !== 4 ||
          key.easing.some(
            (value) => !Number.isFinite(value),
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `Bunny: invalid easing ${identity}`,
          );
        }
      }
    }
  }

  // ==========================================================
  // 45. Register the complete animation
  // ==========================================================

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
