// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// Round 3 — self-contained implementation.
// Base GitHub blob: 091fd7742988a79cc60843cefc0fa232712270f8
//
// 前回のRound 3の設計を、全文コピーしやすい形式で再構成。
// cubic Bezierの細分化、耳の連続変形、視線、鼻、跳躍、
// 接地、残留振動、閉眼表現、頂点参照検証を含む。
// コンパイル・Riveランタイムでの実描画は未検証。
// GitHubへの書き込みは行っていない。

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Gradient = NonNullable<NonNullable<ShapeSpec["fill"]>["gradient"]>;
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Keyframe = TrackSpec["keyframes"][number];
type Ease = NonNullable<Keyframe["easing"]>;

type VertexProperty = Extract<
  TrackSpec["property"],
  "x" | "y" | "rotation" | "inDistance" | "outDistance"
>;

type Key = [number, number, Ease?];
type V = [number, number, number, number, number?];
type XY = readonly [number, number];
type Vec = { x: number; y: number };
type Cubic = readonly [Vec, Vec, Vec, Vec];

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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mix(a: string, b: string, t: number): string {
  return "#" + [1, 3, 5].map((i) => {
    const x = Number.parseInt(a.slice(i, i + 2), 16);
    const y = Number.parseInt(b.slice(i, i + 2), 16);

    return Math.round(x + (y - x) * clamp(t, 0, 1))
      .toString(16)
      .padStart(2, "0");
  }).join("");
}

function smooth(vertices: readonly V[]): Point[] {
  return vertices.map(([x, y, rotation, inDistance, outDistance]) => ({
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance: outDistance ?? inDistance,
    },
  }));
}

function organic(
  vertices: readonly XY[],
  tension = 0.4,
  closed = true,
): Point[] {
  const n = vertices.length;

  if (n < 2) {
    throw new Error("Bunny path requires at least two vertices");
  }

  return vertices.map(([x, y], i): Point => {
    const prev = vertices[
      closed ? (i + n - 1) % n : Math.max(0, i - 1)
    ]!;

    const next = vertices[
      closed ? (i + 1) % n : Math.min(n - 1, i + 1)
    ]!;

    const ax = x - prev[0];
    const ay = y - prev[1];
    const bx = next[0] - x;
    const by = next[1] - y;

    const a = Math.hypot(ax, ay);
    const b = Math.hypot(bx, by);

    const tx =
      ax / Math.max(a, 0.0001) +
      bx / Math.max(b, 0.0001);

    const ty =
      ay / Math.max(a, 0.0001) +
      by / Math.max(b, 0.0001);

    return {
      x,
      y,
      cubic: {
        rotation: Math.atan2(ty, tx) * 180 / Math.PI,
        inDistance: a * tension,
        outDistance: b * tension,
      },
    };
  });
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

// ------------------------------------------------------------
// Cubic subdivision — De Casteljau
// ------------------------------------------------------------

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
  return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
}

function splitCubic(
  c: Cubic,
  t: number,
): readonly [Cubic, Cubic] {
  const [p0, p1, p2, p3] = c;

  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const d = lerp(p2, p3, t);

  const e = lerp(a, b, t);
  const f = lerp(b, d, t);
  const m = lerp(e, f, t);

  return [
    [p0, a, e, m],
    [m, f, d, p3],
  ];
}

function makeCubic(a: Point, b: Point): Cubic {
  const p0 = { x: a.x, y: a.y };
  const p3 = { x: b.x, y: b.y };

  const ar = (a.cubic?.rotation ?? 0) * Math.PI / 180;
  const br = (
    b.cubic?.inRotation ??
    ((b.cubic?.rotation ?? 0) + 180)
  ) * Math.PI / 180;

  const ad = a.cubic?.outDistance ?? a.cubic?.distance ?? 0;
  const bd = b.cubic?.inDistance ?? b.cubic?.distance ?? 0;

  return [
    p0,
    {
      x: p0.x + Math.cos(ar) * ad,
      y: p0.y + Math.sin(ar) * ad,
    },
    {
      x: p3.x + Math.cos(br) * bd,
      y: p3.y + Math.sin(br) * bd,
    },
    p3,
  ];
}

function subdivideSegment(
  c: Cubic,
  output: Cubic[],
  maxLength: number,
  depth = 0,
): void {
  const length =
    distance(c[0], c[1]) +
    distance(c[1], c[2]) +
    distance(c[2], c[3]);

  if (length <= maxLength || depth >= 6) {
    output.push(c);
    return;
  }

  const [left, right] = splitCubic(c, 0.5);

  subdivideSegment(left, output, maxLength, depth + 1);
  subdivideSegment(right, output, maxLength, depth + 1);
}

function refine(
  points: readonly Point[],
  closed = true,
  maxLength = 5,
): Point[] {
  if (points.length < 2) {
    return [...points];
  }

  const segments: Cubic[] = [];
  const count = closed ? points.length : points.length - 1;

  for (let i = 0; i < count; i++) {
    subdivideSegment(
      makeCubic(
        points[i]!,
        points[(i + 1) % points.length]!,
      ),
      segments,
      maxLength,
    );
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
    const outD = distance(p, current[1]);
    const inD = previous ? distance(p, previous[2]) : 0;

    let rotation: number;

    if (outD > 0.000001) {
      rotation = direction(p, current[1]);
    } else if (previous && inD > 0.000001) {
      rotation = direction(previous[2], p);
    } else {
      rotation = direction(p, current[3]);
    }

    result.push({
      x: p.x,
      y: p.y,
      cubic: {
        rotation,
        inDistance: inD,
        outDistance: outD,
      },
    });
  }

  if (!closed) {
    const last = segments[segments.length - 1]!;
    const p = last[3];
    const inD = distance(last[2], p);

    result.push({
      x: p.x,
      y: p.y,
      cubic: {
        rotation: inD > 0.000001
          ? direction(last[2], p)
          : direction(last[0], p),
        inDistance: inD,
        outDistance: 0,
      },
    });
  }

  return result;
}

// ------------------------------------------------------------
// Paint helpers
// ------------------------------------------------------------

function linear(
  a: string,
  b: string,
  w: number,
  h: number,
  middle?: string,
  offsetY = 0,
): Gradient {
  return {
    type: "linear",
    start: {
      x: -w * 0.34,
      y: offsetY - h * 0.46,
    },
    end: {
      x: w * 0.32,
      y: offsetY + h * 0.48,
    },
    stops: middle
      ? [
          { color: a, position: 0 },
          { color: middle, position: 0.48 },
          { color: b, position: 1 },
        ]
      : [
          { color: a, position: 0 },
          { color: b, position: 1 },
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

// ------------------------------------------------------------
// Vertex validation
// ------------------------------------------------------------

function getPathSubpaths(
  shape: ShapeSpec,
): readonly (readonly Point[])[] {
  if (shape.type !== "polygon") {
    return [];
  }

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map((s) => s.points);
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

  const p = getPathSubpaths(shape)[si]?.[pi];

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
  p: Point,
  property: string,
): boolean {
  if (property === "x" || property === "y") {
    return true;
  }

  const c = p.cubic;

  if (!c) {
    return false;
  }

  const a = c.inDistance ?? c.distance ?? 0;
  const b = c.outDistance ?? c.distance ?? 0;

  const detached = c.inRotation !== undefined;
  const mirrored = !detached && a === b;

  if (property === "rotation") {
    return !detached && Number.isFinite(c.rotation);
  }

  if (property === "inDistance") {
    return !mirrored && Number.isFinite(a);
  }

  if (property === "outDistance") {
    return !mirrored && Number.isFinite(b);
  }

  return false;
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

  if (!match) {
    return false;
  }

  const p = resolveVertex(
    shapes.get(match[1]!),
    Number(match[2]),
    Number(match[3]),
  );

  return !!p && supportsVertexProperty(p, property);
}

// ------------------------------------------------------------
// Character
// ------------------------------------------------------------

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  const shapes = (scene.shapes ??= []);
  const groups = (scene.groups ??= []);
  const animations = (scene.animations ??= []);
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
    outer: 2.65,
    inner: 1.8,
    face: 1.5,
    detail: 1.0,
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

  const paint = (gradient: Gradient): Fill => ({ gradient });

  const furPaint = (
    w: number,
    h: number,
    offsetY = 0,
  ): Fill => paint(
    linear(C.furLight, C.furDark, w, h, C.fur, offsetY),
  );

  const creamPaint = (
    w: number,
    h: number,
    offsetY = 0,
  ): Fill => paint(
    linear(C.creamLight, C.creamShadow, w, h, C.cream, offsetY),
  );

  const g = (
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<(typeof groups)[number]> = {},
  ): void => {
    groups.push({ id, parent, x, y, ...extra });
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
      closed: true,
      points: refine(points, true, 5),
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
      closed: false,
      points: refine(points, false, 4),
      opacity,
      stroke: stroke(thickness, color),
    });
  };

  // ----------------------------------------------------------
  // 01. Hierarchy and framing
  // ----------------------------------------------------------

  g("bunny-shadow", "root", 0, 108);

  g("bunny-layout", "root", -3, 104, {
    scaleX: 1.055,
    scaleY: 0.965,
  });

  g("bunny-hop", "bunny-layout");

  g("bunny-tail", "bunny-hop", 49, -46);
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
    g(`bunny-eye-${suffix}`, "bunny-head", side * 23, -1);

    g(
      `bunny-gaze-${suffix}`,
      `bunny-eye-${suffix}`,
      -side * 0.35,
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
  // 02. Ground shadow
  // ----------------------------------------------------------

  const shadowWide = dark ? 0.17 : 0.14;
  const shadowMid = dark ? 0.22 : 0.13;
  const shadowContact = dark ? 0.32 : 0.21;

  oval(
    "bunny-shadow-wide", "bunny-shadow",
    0, 0, 155, 19, C.shadow,
    { opacity: shadowWide },
  );

  oval(
    "bunny-shadow-mid", "bunny-shadow",
    0, 0, 120, 11, C.shadow,
    { opacity: shadowMid },
  );

  oval(
    "bunny-shadow-contact", "bunny-shadow",
    -3, -3, 103, 7, C.shadow,
    { opacity: shadowContact },
  );

  // ----------------------------------------------------------
  // 03. Cotton tail
  // ----------------------------------------------------------

  path(
    "bunny-tail-silhouette", "bunny-tail", 0, 0,
    smooth([
      [-19, 7, -108, 8, 9],
      [-16, -9, -57, 8, 8],
      [-5, -19, 0, 7, 7],
      [8, -16, -8, 4, 4],
      [18, -17, 32, 5, 6],
      [24, -7, 83, 7, 8],
      [22, 8, 133, 8, 8],
      [9, 17, 168, 8, 8],
      [-6, 17, 192, 7, 7],
    ]),
    C.cream,
    {
      fill: paint(linear(C.creamLight, C.furDark, 47, 40, C.cream)),
      stroke: stroke(),
    },
  );

  path(
    "bunny-tail-light", "bunny-tail", -2, -3,
    organic([
      [-12, 1], [-9, -8], [0, -11],
      [9, -7], [12, 0], [4, 6], [-7, 6],
    ], 0.43),
    C.creamLight,
    { opacity: 0.72 },
  );

  line(
    "bunny-tail-fold", "bunny-tail", 0, 0,
    organic([[13, 4], [8, 10], [1, 12]], 0.4, false),
    C.furDeep, W.detail, 0.4,
  );

  // ----------------------------------------------------------
  // 04. Body
  // ----------------------------------------------------------

  path(
    "bunny-body-silhouette", "bunny-body", 0, 0,
    smooth([
      [0, -39, 0, 20, 20],
      [29, -29, 42, 16, 16],
      [45, -7, 73, 14, 15],
      [49, 15, 100, 13, 13],
      [38, 29, 146, 10, 12],
      [19, 36, 169, 12, 12],
      [0, 38, 180, 13, 13],
      [-19, 36, 191, 12, 12],
      [-38, 29, 214, 12, 10],
      [-49, 15, 260, 13, 13],
      [-45, -7, 287, 15, 14],
      [-29, -29, 318, 16, 16],
    ]),
    C.fur,
    { fill: furPaint(100, 80), stroke: stroke() },
  );

  path(
    "bunny-body-underpaint", "bunny-body", 0, 0,
    organic([
      [39, -3], [44, 17], [26, 30], [0, 34],
      [-29, 27], [-15, 25], [13, 19], [31, 8],
    ], 0.36),
    C.furDeep,
    { opacity: 0.14 },
  );

  path(
    "bunny-belly", "bunny-body", 0, 0,
    organic([
      [-2, -23], [19, -15], [28, 3],
      [24, 21], [12, 30], [-6, 32],
      [-25, 20], [-29, 1], [-19, -15],
    ], 0.44),
    C.cream,
    { fill: creamPaint(60, 58) },
  );

  path(
    "bunny-belly-light", "bunny-body", -5, -5,
    organic([
      [-15, 1], [-9, -11], [3, -14],
      [12, -5], [10, 6], [-1, 12], [-12, 8],
    ], 0.4),
    C.creamLight,
    { opacity: 0.38 },
  );

  // ----------------------------------------------------------
  // 05. Haunches
  // ----------------------------------------------------------

  const haunch = organic([
    [-5, -15], [8, -13], [16, -5], [17, 8],
    [9, 18], [-6, 20], [-15, 12], [-17, 0], [-12, -10],
  ], 0.42);

  const haunchSeam = organic([
    [-7, -15], [-14, -6], [-15, 5], [-10, 15], [-4, 19],
  ], 0.4, false);

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-haunch-${suffix}`, "bunny-body",
      side * 29, 13,
      side < 0 ? mirrorX(haunch) : haunch,
      C.fur,
      {
        fill: paint(linear(
          C.furLight, C.furDark, 38, 40, C.furMid,
        )),
      },
    );

    line(
      `bunny-haunch-seam-${suffix}`, "bunny-body",
      side * 29, 13,
      side < 0 ? mirrorX(haunchSeam) : haunchSeam,
      C.inkSoft, W.inner, 0.52,
    );

    oval(
      `bunny-haunch-glow-${suffix}`, "bunny-body",
      side * 30 - 3, 7, 16, 8, C.furLight,
      { opacity: 0.36, rotation: side * 20 },
    );
  }

  // ----------------------------------------------------------
  // 06. Large hind feet
  // ----------------------------------------------------------

  const foot = smooth([
    [-26, 1, -90, 6, 7],
    [-22, -7, -45, 5, 6],
    [-12, -11, -16, 7, 8],
    [0, -13, 0, 8, 8],
    [12, -11, 16, 8, 7],
    [22, -7, 45, 6, 5],
    [26, 1, 90, 7, 6],
    [23, 9, 151, 6, 6],
    [12, 12, 180, 7, 8],
    [-12, 12, 180, 8, 7],
    [-23, 9, 209, 6, 6],
  ]);

  const footLight = organic([
    [-18, -3], [-11, -8], [3, -9], [16, -5],
    [19, 0], [9, 4], [-10, 4], [-17, 2],
  ], 0.42);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-foot-${suffix}`;

    path(
      `bunny-foot-silhouette-${suffix}`, parent, 0, 0,
      side < 0 ? mirrorX(foot) : foot,
      C.fur,
      { fill: furPaint(54, 27), stroke: stroke() },
    );

    path(
      `bunny-foot-shade-${suffix}`, parent, 0, 0,
      organic([
        [-22, 4], [-10, 8], [10, 8], [22, 4],
        [17, 9], [0, 10], [-17, 9],
      ], 0.3),
      C.furDeep,
      { opacity: 0.17 },
    );

    path(
      `bunny-foot-highlight-${suffix}`, parent, -2, -1,
      footLight, C.furLight,
      { opacity: 0.7 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-foot-toe-${suffix}-${i}`, parent,
        side * (8 + i * 7), 5,
        organic([
          [0, -3], [-0.4 * side, -0.5], [-0.6 * side, 2],
        ], 0.4, false),
        C.inkSoft, W.detail, 0.68,
      );
    }
  }

  // ----------------------------------------------------------
  // 07. Long asymmetric ears
  // ----------------------------------------------------------

  const earL = smooth([
    [-12, 9, -112, 7, 10],
    [-16, -13, -94, 12, 13],
    [-17, -36, -88, 13, 13],
    [-14, -55, -72, 11, 10],
    [-8, -68, -48, 8, 7],
    [-1, -73, -12, 5, 5],
    [6, -71, 34, 5, 6],
    [13, -60, 68, 8, 9],
    [17, -42, 85, 10, 11],
    [17, -24, 102, 11, 10],
    [11, -5, 117, 10, 8],
    [2, 11, 175, 6, 7],
  ]);

  const earR = smooth([
    [-11, 10, -112, 7, 10],
    [-15, -12, -92, 12, 12],
    [-15, -31, -83, 11, 11],
    [-10, -49, -60, 10, 9],
    [-3, -59, -30, 7, 5],
    [4, -62, 0, 5, 5],
    [11, -57, 45, 6, 7],
    [16, -45, 72, 8, 9],
    [18, -29, 94, 10, 10],
    [13, -10, 116, 10, 8],
    [2, 11, 180, 7, 7],
  ]);

  const innerL = smooth([
    [-5, 1, -112, 5, 7],
    [-9, -18, -93, 11, 11],
    [-10, -36, -87, 11, 11],
    [-7, -52, -69, 9, 8],
    [-2, -62, -28, 6, 5],
    [4, -63, 8, 4, 4],
    [9, -54, 72, 7, 9],
    [10, -37, 96, 10, 10],
    [8, -20, 108, 9, 8],
    [3, -4, 135, 7, 6],
    [0, 3, 180, 4, 4],
  ]);

  const innerR = smooth([
    [-4, 1, -110, 4, 6],
    [-8, -15, -93, 10, 10],
    [-8, -31, -84, 10, 10],
    [-4, -44, -61, 8, 7],
    [1, -51, -25, 5, 4],
    [6, -52, 12, 4, 4],
    [11, -43, 73, 7, 8],
    [11, -28, 99, 9, 9],
    [8, -13, 112, 8, 7],
    [3, -3, 135, 6, 5],
    [0, 3, 180, 4, 4],
  ]);

  for (const suffix of ["R", "L"] as const) {
    const parent = `bunny-ear-${suffix}`;
    const left = suffix === "L";
    const h = left ? 84 : 73;
    const innerH = left ? 66 : 55;
    const tipY = left ? -73 : -62;

    path(
      `bunny-ear-silhouette-${suffix}`, parent, 0, 0,
      left ? earL : earR,
      C.fur,
      {
        fill: furPaint(36, h, -h * 0.38),
        stroke: stroke(),
      },
    );

    path(
      `bunny-ear-inner-${suffix}`, parent, 0, 0,
      left ? innerL : innerR,
      C.pink,
      {
        fill: paint(linear(
          C.pinkLight, C.pinkDeep,
          20, innerH, C.pink, -innerH * 0.4,
        )),
        stroke: stroke(W.detail, C.furDeep),
      },
    );

    path(
      `bunny-ear-rim-light-${suffix}`, parent, 0, 0,
      organic([
        [-12, -11], [-13, -30], [-11, tipY + 22],
        [-7, tipY + 10], [-2, tipY + 5],
        [-5, tipY + 16], [-9, tipY + 31],
        [-10, -24], [-9, -12],
      ], 0.35),
      C.creamLight,
      { opacity: 0.7 },
    );

    path(
      `bunny-ear-inner-glow-${suffix}`, parent, 0, 0,
      organic([
        [-4, tipY + 24], [-2, tipY + 16],
        [3, tipY + 15], [6, tipY + 25],
        [5, -28], [2, -18], [-2, -24],
      ], 0.4),
      C.pinkLight,
      { opacity: 0.5 },
    );

    path(
      `bunny-ear-inner-shade-${suffix}`, parent, 0, 0,
      organic([
        [-7, -22], [-3, -13], [4, -10],
        [7, -16], [5, -5], [0, 1], [-5, -4],
      ], 0.36),
      C.pinkDeep,
      { opacity: 0.18 },
    );

    line(
      `bunny-ear-fold-${suffix}`, parent, 0, 0,
      organic([[-6, -12], [-1, -5], [4, -5]], 0.4, false),
      C.pinkDeep, W.detail, 0.42,
    );
  }

  // ----------------------------------------------------------
  // 08. Head silhouette
  // ----------------------------------------------------------

  const head = smooth([
    [0, -45, 0, 18, 18],
    [23, -40, 25, 13, 14],
    [42, -27, 46, 12, 13],
    [53, -10, 72, 12, 11],
    [57, 6, 90, 11, 10],
    [53, 21, 120, 10, 11],
    [40, 32, 151, 11, 12],
    [20, 38, 170, 13, 13],
    [0, 40, 180, 13, 13],
    [-20, 38, 190, 13, 13],
    [-40, 32, 209, 12, 11],
    [-53, 21, 240, 11, 10],
    [-57, 6, 270, 10, 11],
    [-53, -10, 288, 11, 12],
    [-42, -27, 314, 13, 12],
    [-23, -40, 335, 14, 13],
  ]);

  path(
    "bunny-head-silhouette", "bunny-head", 0, 0,
    head, C.fur,
    { fill: furPaint(118, 86), stroke: stroke() },
  );

  path(
    "bunny-head-lower-shade", "bunny-head", 0, 0,
    organic([
      [51, 4], [49, 19], [30, 31], [0, 36],
      [-28, 30], [-45, 19], [-30, 23], [0, 27], [29, 18],
    ], 0.36),
    C.furDeep,
    { opacity: 0.15 },
  );

  path(
    "bunny-forehead-light", "bunny-head", -10, -25,
    organic([
      [-28, 2], [-17, -9], [0, -13], [17, -10],
      [25, -3], [17, 5], [-3, 7], [-20, 8],
    ], 0.43),
    C.creamLight,
    { opacity: 0.36 },
  );

  oval(
    "bunny-forehead-specular", "bunny-head",
    -23, -29, 20, 6.5, C.creamLight,
    { rotation: -18, opacity: 0.78 },
  );

  oval(
    "bunny-forehead-specular-dot", "bunny-head",
    -7, -33, 4.8, 3, C.creamLight,
    { rotation: -13, opacity: 0.68 },
  );

  // ----------------------------------------------------------
  // 09. Face mask and blush
  // ----------------------------------------------------------

  path(
    "bunny-face-mask", "bunny-head", 0, 0,
    organic([
      [0, 10], [19, 7], [34, 8], [43, 16],
      [34, 28], [13, 34], [-13, 34],
      [-34, 28], [-43, 16], [-34, 8], [-19, 7],
    ], 0.4),
    C.cream,
    { fill: creamPaint(90, 34, 20) },
  );

  const tuft = organic([
    [0, 0], [-5, 2.1], [-10, 0.8],
  ], 0.4, false);

  for (const [suffix, side] of SIDES) {
    for (let i = 0; i < 2; i++) {
      line(
        `bunny-cheek-fur-${suffix}-${i}`, "bunny-head",
        side * (43 + i * 3), -9 + i * 5,
        side < 0 ? mirrorX(tuft) : tuft,
        C.furDeep, W.detail,
        i === 0 ? 0.32 : 0.23,
      );
    }

    oval(
      `bunny-blush-halo-${suffix}`, "bunny-head",
      side * 38, 14, 27, 17, C.blush,
      {
        fill: paint(radial(C.blush, "#00F1A1AF", 13.5)),
        opacity: 0.66,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-core-${suffix}`, "bunny-head",
      side * 38, 14, 19, 10, C.blush,
      {
        fill: paint(radial(C.pink, "#00FFD1CA", 10)),
        opacity: 0.78,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-shine-${suffix}`, "bunny-head",
      side * 38 - 3, 11, 7, 2.2, C.creamLight,
      { opacity: 0.42, rotation: -12 },
    );
  }

  // ----------------------------------------------------------
  // 10. Eyes, gaze and eyelids
  // ----------------------------------------------------------

  const brow = organic([
    [-7, 2], [-1, -1], [6, 1],
  ], 0.42, false);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-eye-${suffix}`;
    const gaze = `bunny-gaze-${suffix}`;

    line(
      `bunny-brow-${suffix}`, `bunny-brow-group-${suffix}`,
      0, 0,
      side < 0 ? brow : mirrorX(brow),
      C.inkSoft, W.face, 0.85,
    );

    oval(
      `bunny-eye-socket-${suffix}`, parent,
      0, 1, 19, 25.5, C.furDeep,
      { opacity: 0.12 },
    );

    oval(
      `bunny-eye-white-${suffix}`, parent,
      0, 0, 18, 23.5, C.creamLight,
      { stroke: stroke(W.detail) },
    );

    oval(
      `bunny-eye-iris-${suffix}`, gaze,
      0, 0.4, 12.6, 18.4, C.eye,
      {
        fill: paint(linear(C.pupil, C.iris, 13, 19, C.eye)),
      },
    );

    oval(
      `bunny-eye-pupil-${suffix}`, gaze,
      -0.15, -0.8, 9, 14, C.pupil,
    );

    path(
      `bunny-eye-reflection-${suffix}`, gaze, 0, 5.1,
      organic([
        [-4.5, -1], [0, 1.1], [4.4, -1],
        [3, 2], [0, 3], [-3, 2],
      ], 0.35),
      C.eyeBounce,
      { opacity: 0.46 },
    );

    oval(
      `bunny-eye-shine-main-${suffix}`, gaze,
      -2.8, -4.4, 4.8, 5.6, C.eyeLight,
      { rotation: -15 },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`, gaze,
      2.8, 3.4, 2.2, 2.5, C.eyeLight,
      { opacity: 0.92 },
    );

    line(
      `bunny-eye-upper-lid-${suffix}`, parent, 0, 0,
      smooth([
        [-8.3, -2, -87, 0, 5],
        [-5, -10.1, -27, 4, 4],
        [1, -11.6, 12, 4, 4],
        [8.1, -3, 75, 5, 0],
      ]),
      C.ink, W.face,
    );

    line(
      `bunny-closed-lid-${suffix}`, `bunny-lid-${suffix}`,
      0, 0,
      smooth([
        [-8.5, 1.5, -38, 0, 3],
        [-3.5, -1.8, -12, 3, 3],
        [2, -2, 9, 3, 3],
        [8.5, 1.1, 34, 3, 0],
      ]),
      C.ink, W.inner,
    );
  }

  // ----------------------------------------------------------
  // 11. Muzzle and mouth
  // ----------------------------------------------------------

  const muzzle = organic([
    [-2, -10], [6, -4], [5, 5], [-4, 10],
    [-13, 8], [-18, 2], [-13, -6],
  ], 0.43);

  oval(
    "bunny-chin-shade", "bunny-sniff",
    0, 10, 32, 12, C.creamShadow,
    { opacity: 0.38 },
  );

  path(
    "bunny-mouth-interior", "bunny-mouth", 0, 1,
    organic([
      [-8, -2], [0, -3.5], [8, -2],
      [6, 5.5], [0, 8], [-6, 5.5],
    ], 0.42),
    C.ink,
  );

  path(
    "bunny-incisors", "bunny-mouth", 0, 4,
    organic([
      [-5, -4], [0, -5], [5, -4],
      [4.5, 1], [0, 2], [-4.5, 1],
    ], 0.25),
    C.creamLight,
    { stroke: stroke(W.detail, C.inkSoft) },
  );

  line(
    "bunny-incisors-divider", "bunny-mouth", 0, 4,
    smooth([[0, -3, 90, 0, 2], [0, 1.5, 90, 2, 0]]),
    C.inkSoft, 0.85, 0.85,
  );

  path(
    "bunny-muzzle-L", "bunny-sniff", -1.5, 0,
    muzzle, C.creamLight,
    { fill: creamPaint(25, 22) },
  );

  path(
    "bunny-muzzle-R", "bunny-sniff", 1.5, 0,
    mirrorX(muzzle), C.creamLight,
    { fill: creamPaint(25, 22) },
  );

  const smileL = smooth([
    [0, 0, 96, 0, 3],
    [-3, 6, 144, 3, 3],
    [-8, 7.2, 185, 3, 3],
    [-13, 4.7, 220, 3, 0],
  ]);

  line(
    "bunny-smile-L", "bunny-sniff", 0, -1,
    smileL, C.ink, W.face,
  );

  line(
    "bunny-smile-R", "bunny-sniff", 0, -1,
    mirrorX(smileL), C.ink, W.face,
  );

  // ----------------------------------------------------------
  // 12. Heart-shaped nose and whiskers
  // ----------------------------------------------------------

  path(
    "bunny-nose-shape", "bunny-nose", 0, 0,
    smooth([
      [-6.8, -2.3, -82, 2, 2],
      [-3.7, -5.1, 0, 2, 2],
      [0, -4.1, 0, 1.5, 1.5],
      [3.7, -5.1, 0, 2, 2],
      [6.8, -2.3, 82, 2, 2],
      [3.3, 2.6, 138, 2.5, 2.5],
      [0, 4.2, 180, 2, 2],
      [-3.3, 2.6, 222, 2.5, 2.5],
    ]),
    C.nose,
    {
      fill: paint(linear(
        C.noseLight, C.noseDark, 14, 10, C.nose,
      )),
      stroke: stroke(W.detail, C.noseDark),
    },
  );

  oval(
    "bunny-nose-highlight", "bunny-nose",
    -2.1, -2.8, 4.4, 2.1, "#FFE6E5",
    { opacity: 0.85, rotation: -14 },
  );

  const whiskerA = organic([
    [0, 0], [9, -2.2], [20, -3.3],
  ], 0.4, false);

  const whiskerB = organic([
    [0, 3], [8, 5.2], [17, 8],
  ], 0.4, false);

  for (const [suffix, side] of SIDES) {
    const freckles = [
      [9, -1, 1.6],
      [13, 1.5, 1.3],
      [8, 3.3, 1.1],
    ] as const;

    freckles.forEach(([x, y, size], i) => {
      oval(
        `bunny-freckle-${suffix}-${i}`, "bunny-sniff",
        side * x, y, size, size, C.inkSoft,
        { opacity: 0.62 },
      );
    });

    line(
      `bunny-whisker-upper-${suffix}`, `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerA) : whiskerA,
      C.inkSoft, W.detail, 0.64,
    );

    line(
      `bunny-whisker-lower-${suffix}`, `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerB) : whiskerB,
      C.inkSoft, W.detail, 0.5,
    );
  }

  // ----------------------------------------------------------
  // 13. Front paws
  // ----------------------------------------------------------

  const paw = smooth([
    [-7, -8, -53, 5, 5],
    [0, -12, 0, 5, 5],
    [8, -6, 61, 6, 8],
    [11, 7, 88, 8, 8],
    [10, 17, 115, 6, 6],
    [4, 23, 155, 5, 5],
    [-2, 24, 185, 5, 5],
    [-9, 20, 235, 5, 6],
    [-12, 11, 270, 6, 7],
    [-11, 1, 290, 7, 7],
  ]);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-paw-${suffix}`;

    path(
      `bunny-paw-silhouette-${suffix}`, parent, 0, 0,
      side < 0 ? paw : mirrorX(paw),
      C.fur,
      { fill: furPaint(26, 38, 6), stroke: stroke(W.inner) },
    );

    path(
      `bunny-paw-glow-${suffix}`, parent, -2, 0,
      organic([
        [-4, -3], [1, -7], [5, 2],
        [4, 12], [0, 16], [-5, 9],
      ], 0.42),
      C.furLight,
      { opacity: 0.62 },
    );

    path(
      `bunny-paw-shade-${suffix}`, parent, 0, 0,
      organic([
        [8, 6], [9, 15], [4, 20],
        [-3, 20], [2, 16], [6, 11],
      ], 0.34),
      C.furDeep,
      { opacity: 0.13 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-paw-toe-${suffix}-${i}`, parent,
        -3 + i * 6, 19,
        organic([[0, -3], [0.1, -1], [0, 1]], 0.4, false),
        C.inkSoft, W.detail, 0.68,
      );
    }
  }

  // ----------------------------------------------------------
  // 14. Mint ribbon
  // ----------------------------------------------------------

  const ribbonLoop = organic([
    [0, -2], [-10, -7], [-16, -9], [-19, -5],
    [-19, 3], [-13, 8], [-7, 6], [-2, 2],
  ], 0.36);

  path(
    "bunny-ribbon-tail-L", "bunny-ribbon-tail", 0, 0,
    smooth([
      [-7, 0, 4, 2, 3],
      [-1, 1, 66, 3, 3],
      [-4, 11, 115, 4, 4],
      [-8, 18, 170, 2, 2],
      [-10, 12, 230, 1, 1],
      [-15, 14, 250, 2, 2],
      [-12, 7, -55, 4, 4],
    ]),
    C.ribbonDark,
    {
      fill: paint(linear(accent, C.ribbonDark, 19, 20)),
      stroke: stroke(W.face),
    },
  );

  path(
    "bunny-ribbon-tail-R", "bunny-ribbon-tail", 0, 0,
    smooth([
      [-1, 0, 0, 3, 3],
      [6, 1, 67, 3, 3],
      [10, 12, 105, 4, 4],
      [7, 16, 180, 1, 1],
      [3, 12, 225, 1, 1],
      [0, 15, 230, 1, 1],
      [-2, 8, -105, 4, 4],
    ]),
    accent,
    {
      fill: paint(linear(C.ribbonLight, C.ribbonDark, 15, 18)),
      stroke: stroke(W.face),
    },
  );

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-ribbon-loop-${suffix}`, "bunny-ribbon", 0, 0,
      side < 0 ? ribbonLoop : mirrorX(ribbonLoop),
      accent,
      {
        fill: paint(linear(
          C.ribbonLight, C.ribbonDark, 21, 19, accent,
        )),
        stroke: stroke(W.inner),
      },
    );

    line(
      `bunny-ribbon-crease-${suffix}`, "bunny-ribbon", 0, 0,
      organic([
        [side * 5, 0], [side * 8, -1], [side * 11, -2],
      ], 0.4, false),
      C.ribbonDark, W.detail, 0.76,
    );
  }

  oval(
    "bunny-ribbon-knot", "bunny-ribbon",
    0, 0, 12, 12.5, accent,
    {
      fill: paint(linear(
        C.ribbonLight, C.ribbonDark, 13, 14, accent,
      )),
      stroke: stroke(W.inner),
    },
  );

  oval(
    "bunny-ribbon-knot-glow", "bunny-ribbon",
    -2, -3, 4.7, 2.6, "#E3FFF2",
    { rotation: -15, opacity: 0.72 },
  );

  // ----------------------------------------------------------
  // 15. Animation infrastructure
  // ----------------------------------------------------------

  const rate =
    Number.isFinite(speed) && speed > 0
      ? clamp(speed, 0.1, 8)
      : 1;

  const duration = Math.max(36, Math.round(END / rate));

  const ids = new Set([
    ...shapes.map((s) => s.id),
    ...groups.map((group) => group.id),
  ]);

  const shapeMap = new Map(
    shapes.map((s) => [s.id, s] as const),
  );

  const identities = new Set<string>();

  const frame = (f: number): number =>
    clamp(Math.round(f * duration / END), 0, duration);

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: readonly Key[],
  ): void => {
    if (!keys.length) {
      return;
    }

    if (target.includes("#")) {
      if (!validateVertexTarget(shapeMap, target, property)) {
        return;
      }
    } else if (!ids.has(target)) {
      throw new Error(`Unknown bunny target: ${target}`);
    }

    const identity = `${target}:${property}`;

    if (identities.has(identity)) {
      throw new Error(`Duplicate bunny track: ${identity}`);
    }

    const mapped = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      if (!Number.isFinite(f) || !Number.isFinite(value)) {
        throw new Error(`Invalid bunny key: ${identity}`);
      }

      const k = frame(f);

      mapped.set(k, {
        frame: k,
        value,
        ...(k < duration ? { easing: easing ?? E.smooth } : {}),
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

    if (target !== undefined) {
      tr(target, property, keys);
    }
  };

  const drive = (
    source: readonly Key[],
    base: number,
    amplitude: number,
  ): Key[] => source.map(
    ([f, value, easing]): Key => [
      f,
      base + value * amplitude,
      easing,
    ],
  );

  const delay = (
    source: readonly Key[],
    amount: number,
  ): Key[] => source.map(
    ([f, value, easing]): Key => [
      f === 0 || f === END
        ? f
        : clamp(f + amount, 1, END - 1),
      value,
      easing,
    ],
  );

  // ----------------------------------------------------------
  // 16. Primary hop
  //
  // 0-55:    呼吸と鼻の演技
  // 56-78:   注意を向ける
  // 79-91:   予備動作
  // 92-120:  主跳躍
  // 121-159: 着地と減衰
  // 160-204: 視線と鼻の反応
  // 205-215: 小さな予備動作
  // 216-238: 追い跳ね
  // 239-270: 着地と収束
  // 271-288: ニュートラルへ復帰
  // ----------------------------------------------------------

  const hop: Key[] = [
    [0, 0],
    [91, 0, E.linear],
  ];

  const arc = (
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
      hop.push([to, 0, E.linear]);
    }
  };

  arc(92, 120, 18);
  hop.push([121, 0], [215, 0, E.linear]);

  arc(216, 238, 9);
  hop.push([239, 0], [END, 0]);

  tr("bunny-hop", "y", hop);

  const squash: Key[] = [
    [0, 0],
    [58, 0],
    [73, 0.12, E.anticipate],
    [84, 0.76, E.anticipate],
    [90, 1, E.launch],
    [94, -0.28, E.settle],
    [101, -0.13],
    [108, 0.08],
    [118, -0.08],
    [120, 0, E.linear],
    [124, 0.92, E.settle],
    [133, -0.17],
    [144, 0.14],
    [157, 0],
    [204, 0],
    [214, 0.55, E.launch],
    [219, -0.18],
    [228, 0.04],
    [238, 0],
    [242, 0.6, E.settle],
    [251, -0.1],
    [262, 0],
    [END, 0],
  ];

  tr("bunny-hop", "scaleY", drive(squash, 1, -0.135));
  tr("bunny-hop", "scaleX", drive(squash, 1, 0.095));

  tr("bunny-hop", "x", [
    [0, 0],
    [91, 0, E.linear],
    [120, 3.5, E.linear],
    [215, 3.5, E.linear],
    [238, 0],
    [END, 0],
  ]);

  tr("bunny-hop", "rotation", [
    [0, 0], [92, 0], [99, -0.8],
    [108, 0.9], [120, 0], [216, 0],
    [227, -0.45], [238, 0], [END, 0],
  ]);

  // ----------------------------------------------------------
  // 17. Ground shadow reaction
  // ----------------------------------------------------------

  const air: Key[] = hop.map(
    ([f, value, easing]): Key => [
      f,
      clamp(-value / 18, 0, 1),
      easing,
    ],
  );

  tr("bunny-shadow", "scaleX", drive(air, 1, 0.14));
  tr("bunny-shadow", "scaleY", drive(air, 1, 0.12));

  tr(
    "bunny-shadow-contact", "opacity",
    drive(air, shadowContact, -shadowContact * 0.94),
  );

  tr(
    "bunny-shadow-mid", "opacity",
    drive(air, shadowMid, -shadowMid * 0.56),
  );

  tr(
    "bunny-shadow-wide", "opacity",
    drive(air, shadowWide, -shadowWide * 0.18),
  );

  tr("bunny-shadow", "x", [
    [0, 0],
    [91, 0, E.linear],
    [120, 3.5 * 1.055],
    [215, 3.5 * 1.055, E.linear],
    [238, 0],
    [END, 0],
  ]);

  // ----------------------------------------------------------
  // 18. Breathing
  // ----------------------------------------------------------

  const breath: Key[] = [
    [0, 0], [28, 1], [55, 0],
    [74, 0.4], [90, 0], [120, 0],
    [145, 0.5], [165, 0], [187, 1],
    [208, 0], [239, 0], [259, 0.65],
    [278, 0], [END, 0],
  ];

  tr("bunny-body", "scaleX", drive(breath, 1, 0.018));
  tr("bunny-body", "scaleY", drive(breath, 1, 0.028));
  tr("bunny-belly", "scaleX", drive(delay(breath, 3), 1, 0.016));

  // ----------------------------------------------------------
  // 19. Head acting
  // ----------------------------------------------------------

  tr("bunny-head", "y", [
    [0, -103],
    [28, -104.4],
    [44, -103],
    [57, -105],
    [70, -104],
    [84, -100.6],
    [94, -99.8],
    [102, -103.8],
    [110, -104.5],
    [120, -103.8],
    [127, -98.8, E.settle],
    [138, -105],
    [149, -102],
    [161, -103],
    [184, -104.6],
    [204, -103],
    [218, -101],
    [230, -104],
    [245, -100.5],
    [255, -104],
    [271, -103],
    [END, -103],
  ]);

  tr("bunny-head", "rotation", [
    [0, 0],
    [14, -1.5],
    [28, -0.5],
    [43, -3.8],
    [56, -4.8],
    [72, -2.2],
    [88, -1.8],
    [103, 2.1],
    [118, 0.4],
    [129, -2.8],
    [141, 1.1],
    [160, 0],
    [178, 4.2],
    [192, 5],
    [206, 1],
    [218, -1.4],
    [230, 1],
    [245, -1.8],
    [258, 0.5],
    [274, 0],
    [END, 0],
  ]);

  const headImpact: Key[] = [
    [0, 0], [90, 0],
    [98, 0.14], [110, -0.12],
    [121, 0], [128, 1, E.settle],
    [140, -0.32], [155, 0],
    [239, 0], [245, 0.55],
    [256, -0.16], [271, 0], [END, 0],
  ];

  tr("bunny-head", "scaleY", drive(headImpact, 1, -0.036));
  tr("bunny-head", "scaleX", drive(headImpact, 1, 0.025));

  // ----------------------------------------------------------
  // 20. Ear acting and delayed reaction
  // ----------------------------------------------------------

  const earActionL: Key[] = [
    [0, 0], [20, 0], [29, -1], [40, 0],
    [46, 5, E.launch], [53, -13, E.settle],
    [61, 3], [69, -3], [77, 0],
    [90, -4], [98, -16], [108, -24],
    [117, -15], [125, 5], [131, 9],
    [139, -18, E.settle], [147, 5],
    [156, -4], [166, 0],
    [176, 4], [184, 5], [191, -12],
    [200, 4], [209, 0],
    [217, -3], [227, -15], [236, -9],
    [244, 7], [252, -10], [261, 3],
    [274, 0], [END, 0],
  ];

  const earActionR: Key[] = [
    [0, 0], [25, 0], [34, 1.5], [44, 0],
    [52, -5, E.launch], [60, 12, E.settle],
    [69, -3], [77, 3], [85, 0],
    [93, 4], [102, 17], [112, 25],
    [121, 15], [130, -5], [136, -8],
    [144, 18], [153, -4],
    [162, 4], [175, 0],
    [183, -4], [191, -5], [199, 11],
    [208, -3], [218, 0],
    [224, 3], [233, 15], [242, 8],
    [250, -6], [258, 10], [267, -3],
    [278, 0], [END, 0],
  ];

  tr("bunny-ear-L", "rotation", drive(earActionL, -13, 1));
  tr("bunny-ear-R", "rotation", drive(earActionR, 17, 1));

  const earCompression: Key[] = [
    [0, 0], [44, 0], [54, 0.3], [72, 0],
    [91, 0], [101, 0.8], [110, 1],
    [120, 0.5], [130, -0.23], [139, 0.65],
    [150, -0.1], [168, 0],
    [216, 0], [229, 0.56], [243, -0.16],
    [253, 0.4], [274, 0], [END, 0],
  ];

  for (const [suffix] of SIDES) {
    const keys = delay(earCompression, suffix === "L" ? 0 : 5);

    tr(`bunny-ear-${suffix}`, "scaleY", drive(keys, 1, -0.065));
    tr(`bunny-ear-${suffix}`, "scaleX", drive(keys, 1, 0.026));
  }

  // ----------------------------------------------------------
  // 21. Continuous ear deformation
  //
  // X' = X + delta * smoothstep(u)
  // Y' = Y
  //
  // 接線にも同じ変形場を適用する。
  // 細分化後の実在頂点のみ参照する。
  // ----------------------------------------------------------

  const bendL: Key[] = [
    [0, 0], [46, 0], [56, -6.2, E.settle],
    [65, 2.4], [78, 0],
    [94, 0], [106, -8], [118, -2],
    [131, 6], [141, -5.8], [152, 2.1],
    [170, 0], [182, 0], [193, -4.3],
    [207, 0], [220, 0], [232, -5.5],
    [246, 3.2], [255, -2.1],
    [274, 0], [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0], [52, 0], [64, 5.6],
    [74, -2.1], [86, 0],
    [97, 0], [111, 7.7], [123, 2.3],
    [136, -5.7], [146, 5.4], [158, -2],
    [180, 0], [190, 0], [201, 3.8],
    [214, 0], [225, 0], [237, 4.9],
    [251, -3.1], [260, 1.8],
    [278, 0], [END, 0],
  ];

  const deformEar = (
    id: string,
    keys: readonly Key[],
    length: number,
  ): void => {
    const shape = shapeMap.get(id);

    if (!shape) {
      return;
    }

    getPathSubpaths(shape).forEach((points, si) => {
      points.forEach((_, pi) => {
        const p = resolveVertex(shape, si, pi);

        if (!p) {
          return;
        }

        const raw = (-p.y - 8) / length;
        const u = clamp(raw, 0, 1);
        const weight = u * u * (3 - 2 * u);

        if (weight < 0.001) {
          return;
        }

        vt(id, si, pi, "x", drive(keys, p.x, weight));

        const c = p.cubic;

        if (!c || c.inRotation !== undefined) {
          return;
        }

        const slope =
          raw > 0 && raw < 1
            ? -6 * u * (1 - u) / length
            : 0;

        const radians = c.rotation * Math.PI / 180;
        const tx = Math.cos(radians);
        const ty = Math.sin(radians);

        const tangent = (delta: number) => {
          const nx = tx + delta * slope * ty;
          const ny = ty;

          const angle =
            Math.atan2(ny, nx) * 180 / Math.PI;

          const change =
            ((angle - c.rotation + 540) % 360) - 180;

          return {
            rotation: c.rotation + change,
            scale: Math.hypot(nx, ny),
          };
        };

        if (supportsVertexProperty(p, "rotation")) {
          vt(
            id, si, pi, "rotation",
            keys.map(([f, delta, easing]): Key => [
              f,
              tangent(delta).rotation,
              easing,
            ]),
          );
        }

        for (const prop of ["inDistance", "outDistance"] as const) {
          if (!supportsVertexProperty(p, prop)) {
            continue;
          }

          const base = c[prop] ?? c.distance ?? 0;

          vt(
            id, si, pi, prop,
            keys.map(([f, delta, easing]): Key => [
              f,
              base * tangent(delta).scale,
              easing,
            ]),
          );
        }
      });
    });
  };

  for (const [suffix, keys, length] of [
    ["L", bendL, 65],
    ["R", bendR, 54],
  ] as const) {
    for (const part of [
      "silhouette",
      "inner",
      "rim-light",
      "inner-glow",
      "inner-shade",
      "fold",
    ]) {
      deformEar(`bunny-ear-${part}-${suffix}`, keys, length);
    }
  }

  // ----------------------------------------------------------
  // 22. Hind foot follow-through
  // ----------------------------------------------------------

  const footSquash: Key[] = [
    [0, 1], [79, 1], [90, 0.94],
    [98, 1.025], [112, 1], [120, 1],
    [125, 0.92], [136, 1.018], [150, 1],
    [205, 1], [215, 0.96], [225, 1.018],
    [238, 1], [243, 0.95], [255, 1],
    [END, 1],
  ];

  for (const [suffix, side] of SIDES) {
    const id = `bunny-foot-${suffix}`;

    tr(id, "rotation", [
      [0, 0], [92, 0], [100, side * 7],
      [107, side * 9], [115, side * 3], [120, 0],
      [216, 0], [227, side * 4], [238, 0], [END, 0],
    ]);

    tr(id, "scaleY", footSquash);

    tr(
      id, "scaleX",
      footSquash.map(([f, v, easing]): Key => [
        f,
        1 + (1 - v) * 0.55,
        easing,
      ]),
    );

    tr(
      id, "y",
      footSquash.map(([f, v, easing]): Key => {
        let lift = 0;

        if (f > 92 && f < 120) {
          lift = -3.1 * Math.sin(Math.PI * (f - 92) / 28);
        } else if (f > 216 && f < 238) {
          lift = -1.5 * Math.sin(Math.PI * (f - 216) / 22);
        }

        return [f, -12 * v + lift, easing];
      }),
    );
  }

  // ----------------------------------------------------------
  // 23. Front paw follow-through
  // ----------------------------------------------------------

  const pawAction: Key[] = [
    [0, 0], [27, 1], [52, 0],
    [73, 2], [88, 6], [96, 3],
    [105, 12], [115, 6], [125, -6],
    [138, 5], [152, -1], [166, 0],
    [182, -3], [198, 0],
    [215, 5], [228, 8], [243, -5],
    [254, 3], [273, 0], [END, 0],
  ];

  const pawLift: Key[] = [
    [0, 0], [78, 0], [88, -1],
    [102, -3.7], [115, -2.1], [128, 1.6],
    [146, 0], [209, 0], [228, -2],
    [244, 1.1], [261, 0], [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const offset = suffix === "L" ? 0 : 3;

    tr(
      `bunny-paw-${suffix}`, "rotation",
      drive(delay(pawAction, offset), -side * 9, -side),
    );

    tr(
      `bunny-paw-${suffix}`, "y",
      drive(delay(pawLift, offset), -7, 1),
    );
  }

  // ----------------------------------------------------------
  // 24. Nose acting
  // ----------------------------------------------------------

  const sniff: Key[] = [
    [0, 0],

    [10, 0, E.launch],
    [14, 0.92, E.settle],
    [18, 0.1, E.launch],
    [22, 1, E.settle],
    [26, 0.08, E.launch],
    [29, 0.72],
    [34, 0],

    [43, 0, E.launch],
    [47, 0.82],
    [53, 0.55],
    [58, 0],

    [66, 0, E.launch],
    [70, 0.7],
    [74, 0.12, E.launch],
    [78, 0.95],
    [85, 0],

    [143, 0, E.launch],
    [147, 0.78],
    [151, 0.1, E.launch],
    [155, 1],
    [160, 0.08, E.launch],
    [164, 0.67],
    [170, 0],

    [178, 0, E.launch],
    [182, 0.82],
    [187, 0.15, E.launch],
    [191, 1],
    [196, 0.1, E.launch],
    [200, 0.6],
    [205, 0],

    [253, 0, E.launch],
    [257, 0.78],
    [261, 0.15, E.launch],
    [265, 0.9],
    [270, 0.08, E.launch],
    [274, 0.45],
    [280, 0],

    [END, 0],
  ];

  tr("bunny-nose", "y", drive(sniff, -3, -2.35));
  tr("bunny-nose", "scaleX", drive(sniff, 1, 0.16));
  tr("bunny-nose", "scaleY", drive(sniff, 1, -0.2));

  tr("bunny-nose", "x", [
    [0, 0], [10, 0], [14, -0.4],
    [22, 0.5], [29, -0.3], [34, 0],
    [43, 0], [48, -0.4], [58, 0],
    [66, 0], [70, 0.4], [78, -0.35], [85, 0],
    [143, 0], [147, -0.5], [155, 0.5],
    [164, -0.25], [170, 0],
    [178, 0], [182, 0.45], [191, -0.45],
    [200, 0.3], [205, 0],
    [253, 0], [257, -0.35], [265, 0.4],
    [274, -0.2], [280, 0], [END, 0],
  ]);

  tr("bunny-sniff", "y", drive(sniff, 19, -0.85));
  tr("bunny-sniff", "scaleX", drive(sniff, 1, 0.045));
  tr("bunny-sniff", "scaleY", drive(sniff, 1, -0.045));

  for (const [suffix, side] of SIDES) {
    const keys = delay(sniff, 1);

    tr(`bunny-muzzle-${suffix}`, "scaleX", drive(keys, 1, 0.045));
    tr(`bunny-muzzle-${suffix}`, "scaleY", drive(keys, 1, -0.06));

    tr(
      `bunny-whiskers-${suffix}`, "rotation",
      drive(
        delay(sniff, suffix === "L" ? 1 : 2),
        0,
        -side * 9,
      ),
    );

    tr(
      `bunny-whiskers-${suffix}`, "y",
      drive(keys, 18, -0.65),
    );
  }

  // ----------------------------------------------------------
  // 25. Gaze
  // ----------------------------------------------------------

  const gazeX: Key[] = [
    [0, 0],
    [12, 0, E.settle],
    [16, -1.65], [30, -1.65],
    [35, -0.6], [40, 0],
    [43, 0, E.settle],
    [47, -2], [67, -2], [73, -1.1],
    [82, 0], [90, 0],
    [99, 0.8], [110, 0.6], [121, 0],
    [159, 0], [169, 0, E.settle],
    [173, 1.95], [195, 1.95],
    [202, 0.7], [211, 0],
    [218, 0], [226, 0.65], [239, 0],
    [260, 0], [265, -0.8], [276, 0],
    [END, 0],
  ];

  const gazeY: Key[] = [
    [0, 0], [12, 0],
    [16, -0.45], [30, -0.45], [40, 0],
    [43, 0], [47, -0.9], [67, -0.9],
    [82, 0], [92, 0],
    [101, -0.5], [120, 0.6], [140, 0],
    [169, 0], [173, -0.7], [195, -0.7],
    [211, 0], [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    tr(
      `bunny-gaze-${suffix}`, "x",
      drive(gazeX, -side * 0.35, 1),
    );

    tr(`bunny-gaze-${suffix}`, "y", gazeY);
  }

  // ----------------------------------------------------------
  // 26. Smile acting
  // ----------------------------------------------------------

  const smileActivity: Key[] = [
    [0, 0], [38, 0], [49, 0.35],
    [64, 0.55], [80, 0], [92, 0],
    [103, 0.82], [116, 0.65], [128, -0.22],
    [151, 0], [168, 0], [180, 0.95],
    [194, 1], [207, 0.25], [216, 0],
    [228, 0.6], [245, 0.25],
    [260, 0], [END, 0],
  ];

  tr("bunny-mouth", "scaleY", drive(smileActivity, 1, 0.24));
  tr("bunny-mouth", "scaleX", drive(smileActivity, 1, 0.055));
  tr("bunny-mouth", "y", drive(smileActivity, 4, 0.5));

  for (const [suffix, side] of SIDES) {
    const id = `bunny-smile-${suffix}`;
    const shape = shapeMap.get(id);

    if (!shape) {
      continue;
    }

    getPathSubpaths(shape).forEach((points, si) => {
      points.forEach((_, pi) => {
        const p = resolveVertex(shape, si, pi);

        if (!p) {
          return;
        }

        const u = clamp(Math.abs(p.x) / 13, 0, 1);
        const weight = u * u;

        if (weight < 0.02) {
          return;
        }

        vt(
          id, si, pi, "x",
          drive(smileActivity, p.x, side * 0.65 * weight),
        );

        vt(
          id, si, pi, "y",
          drive(smileActivity, p.y, -1.6 * weight),
        );
      });
    });
  }

  // ----------------------------------------------------------
  // 27. Blinking
  //
  // 閉じる速度と開く速度を分離。
  // 完全閉眼時は専用の閉じ目を表示。
  // ----------------------------------------------------------

  const blink: Key[] = [
    [0, 1],

    [31, 1, E.close],
    [34, 0.48, E.close],
    [36, 0.045, E.linear],
    [38, 0.045, E.open],
    [42, 0.78, E.settle],
    [46, 1],

    [116, 1, E.close],
    [119, 0.52, E.close],
    [122, 0.045, E.linear],
    [125, 0.045, E.open],
    [129, 0.72],
    [134, 1],

    [188, 1, E.close],
    [191, 0.45],
    [193, 0.045, E.linear],
    [194, 0.045, E.open],
    [200, 1],

    [204, 1, E.close],
    [207, 0.045, E.linear],
    [208, 0.045, E.open],
    [214, 1],

    [237, 1, E.close],
    [240, 0.08, E.open],
    [246, 1],

    [END, 1],
  ];

  for (const [suffix] of SIDES) {
    const offset = suffix === "L" ? 0 : 1;
    const keys = delay(blink, offset);

    tr(`bunny-eye-${suffix}`, "scaleY", keys);

    tr(
      `bunny-eye-${suffix}`, "scaleX",
      keys.map(([f, v, easing]): Key => [
        f,
        1 + (1 - v) * 0.035,
        easing,
      ]),
    );

    tr(
      `bunny-eye-${suffix}`, "opacity",
      keys.map(([f, v, easing]): Key => [
        f,
        clamp((v - 0.045) / 0.24, 0, 1),
        easing,
      ]),
    );

    tr(
      `bunny-lid-${suffix}`, "opacity",
      keys.map(([f, v, easing]): Key => [
        f,
        1 - clamp((v - 0.045) / 0.24, 0, 1),
        easing,
      ]),
    );
  }

  // ----------------------------------------------------------
  // 28. Eyebrow acting
  // ----------------------------------------------------------

  const browL: Key[] = [
    [0, -17],
    [12, -17],
    [18, -18.5],
    [29, -17.7],
    [36, -15.6],
    [44, -17],
    [51, -20],
    [66, -19.2],
    [82, -17],
    [99, -19.1],
    [116, -17],
    [125, -14.5],
    [140, -17],
    [174, -17],
    [182, -18.2],
    [193, -16],
    [201, -18.2],
    [214, -17],
    [240, -15.6],
    [254, -17],
    [END, -17],
  ];

  const browR: Key[] = [
    [0, -17],
    [12, -17],
    [20, -17.7],
    [30, -17],
    [37, -15.6],
    [45, -17],
    [54, -18.5],
    [67, -18.1],
    [83, -17],
    [101, -19.3],
    [117, -17],
    [126, -14.5],
    [141, -17],
    [174, -17],
    [182, -20.1],
    [194, -16],
    [201, -19.2],
    [215, -17],
    [241, -15.6],
    [255, -17],
    [END, -17],
  ];

  tr("bunny-brow-group-L", "y", browL);
  tr("bunny-brow-group-R", "y", browR);

  for (const [suffix, side] of SIDES) {
    tr(
      `bunny-brow-group-${suffix}`, "rotation",
      drive([
        [0, 0], [40, 0], [54, 5.5], [72, 0],
        [94, 0], [105, -5], [126, 4],
        [149, 0], [172, 0], [183, -6],
        [199, -2], [214, 0], [END, 0],
      ], 0, side),
    );
  }

  // ----------------------------------------------------------
  // 29. Cotton tail overlap
  // ----------------------------------------------------------

  tr("bunny-tail", "rotation", [
    [0, 0], [29, 3], [55, -3], [78, 0],
    [94, -3], [105, -11], [117, 3],
    [129, 13], [140, -6], [152, 3],
    [168, 0], [189, 4], [211, 0],
    [231, -7], [245, 8], [255, -3],
    [273, 0], [END, 0],
  ]);

  const tailStretch: Key[] = [
    [0, 0], [93, 0], [105, 0.065],
    [120, 0], [129, -0.08], [141, 0.025],
    [162, 0], [217, 0], [231, 0.035],
    [245, -0.04], [262, 0], [END, 0],
  ];

  tr("bunny-tail", "scaleY", drive(tailStretch, 1, 1));
  tr("bunny-tail", "scaleX", drive(tailStretch, 1, -0.8));

  // ----------------------------------------------------------
  // 30. Ribbon follow-through
  // ----------------------------------------------------------

  tr("bunny-ribbon", "rotation", [
    [0, 0], [35, 0.6], [65, 0],
    [93, -1.4], [105, -2.8], [116, 1.3],
    [129, 3.4], [141, -1.7], [154, 0.65],
    [167, 0], [188, 0.8], [215, 0],
    [232, -1.8], [246, 2.2], [262, 0],
    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "rotation", [
    [0, 0], [37, 1.8], [68, -1],
    [94, 0], [106, -12], [118, -5],
    [130, 13], [138, 15], [148, -7],
    [158, 3.5], [170, -1], [182, 0],
    [202, 1.8], [216, 0],
    [234, -7], [247, 9], [257, -3.5],
    [275, 0], [END, 0],
  ]);

  tr("bunny-ribbon-tail", "scaleY", [
    [0, 1], [93, 1], [106, 0.94],
    [118, 0.98], [130, 1.045],
    [144, 0.97], [158, 1.012],
    [175, 1], [217, 1],
    [234, 0.97], [247, 1.025],
    [266, 1], [END, 1],
  ]);

  // ----------------------------------------------------------
  // 31. Final validation
  //
  // 頂点参照は必ず shapeId#p{subpathIndex}_{pointIndex}。
  // 実在する頂点と許可プロパティのみを登録する。
  // キーフレームの有限性、順序、ループ境界も検証する。
  // ----------------------------------------------------------

  for (const track of tracks) {
    if (track.target.includes("#")) {
      if (!validateVertexTarget(
        shapeMap,
        track.target,
        track.property,
      )) {
        throw new Error(
          `Invalid bunny vertex track: ${track.target}`,
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(`Invalid bunny target: ${track.target}`);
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
        `Invalid bunny loop: ${track.target}:${track.property}`,
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]!;

      if (
        !Number.isFinite(k.frame) ||
        !Number.isFinite(k.value)
      ) {
        throw new Error(
          `Non-finite bunny key: ${track.target}`,
        );
      }

      if (i > 0 && k.frame <= keys[i - 1]!.frame) {
        throw new Error(
          `Unordered bunny keys: ${track.target}`,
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
