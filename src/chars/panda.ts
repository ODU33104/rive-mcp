// src/chars/panda.ts
//
// Original vector character: Bamboo Panda
//
// Design:
// - A seated, pear-shaped panda with a broad, rounded head.
// - Warm ivory fur, blue-black limbs and characteristic eye patches.
// - Short feet facing forward, with visible paw pads.
// - A fresh bamboo shoot held between both paws.
// - Weight shifts, chewing, asymmetric blinking and secondary leaf motion.
//
// Compatibility fixes:
// - GradientSpec is nested under ShapeSpec.fill.gradient.
// - Mirrored cubic vertices animate "distance".
// - Asymmetric cubic vertices animate "inDistance" and "outDistance".
// - Vertex validation follows rivWriter.ts vertex classification.
// - Original geometry, palette and animation timing are retained.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];

type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;

type Group = NonNullable<SceneSpec["groups"]>[number];

type Easing = NonNullable<
  TrackSpec["keyframes"][number]["easing"]
>;

type Key = [
  frame: number,
  value: number,
  easing?: Easing,
];

type XY = [number, number];

const END = 288;
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

const E = {
  smooth: [0.42, 0, 0.58, 1] as Easing,
  soft: [0.35, 0, 0.25, 1] as Easing,
  slow: [0.50, 0, 0.50, 1] as Easing,
  settle: [0.18, 0.72, 0.32, 1] as Easing,
  close: [0.55, 0, 0.84, 0.55] as Easing,
  open: [0.16, 0.76, 0.32, 1] as Easing,
  bite: [0.45, 0, 0.80, 0.65] as Easing,
  release: [0.17, 0.70, 0.30, 1] as Easing,
  hold: "hold" as Easing,
  linear: "linear" as Easing,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function cubic(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance = inDistance,
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance,
    },
  };
}

/**
 * Smooth organic contour from hand-positioned anchors.
 * Incoming and outgoing handles preserve local proportions.
 */
function smooth(
  anchors: XY[],
  tension = 0.32,
  closed = true,
): Point[] {
  const n = anchors.length;

  return anchors.map(([x, y], i) => {
    const prev = anchors[
      closed ? (i + n - 1) % n : Math.max(0, i - 1)
    ]!;

    const next = anchors[
      closed ? (i + 1) % n : Math.min(n - 1, i + 1)
    ]!;

    const px = x - prev[0];
    const py = y - prev[1];

    const nx = next[0] - x;
    const ny = next[1] - y;

    const lp = Math.hypot(px, py);
    const ln = Math.hypot(nx, ny);

    let tx = 0;
    let ty = 0;

    if (lp > 0.0001) {
      tx += px / lp;
      ty += py / lp;
    }

    if (ln > 0.0001) {
      tx += nx / ln;
      ty += ny / ln;
    }

    if (Math.hypot(tx, ty) < 0.0001) {
      tx = next[0] - prev[0];
      ty = next[1] - prev[1];
    }

    return cubic(
      x,
      y,
      Math.atan2(ty, tx) * DEG,
      lp * tension,
      ln * tension,
    );
  });
}

function mirror(
  points: Point[],
  side: number,
): Point[] {
  return points.map((p) => {
    if (!p.cubic) {
      return {
        ...p,
        x: p.x * side,
      };
    }

    const c = p.cubic;

    return {
      ...p,
      x: p.x * side,
      cubic: {
        ...c,
        rotation:
          side === 1
            ? c.rotation
            : 180 - c.rotation,
        ...(c.inRotation !== undefined
          ? {
              inRotation:
                side === 1
                  ? c.inRotation
                  : 180 - c.inRotation,
            }
          : {}),
      },
    };
  });
}

function gradient(
  a: string,
  b: string,
  width: number,
  height: number,
  middle?: string,
): Gradient {
  return {
    type: "linear",
    start: {
      x: -width * 0.30,
      y: -height * 0.48,
    },
    end: {
      x: width * 0.34,
      y: height * 0.48,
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

function drive(
  keys: Key[],
  base: number,
  amplitude: number,
): Key[] {
  return keys.map(([f, v, easing]) => [
    f,
    base + amplitude * v,
    easing,
  ]);
}

function delay(keys: Key[], frames: number): Key[] {
  const first = keys[0]![1];

  const result: Key[] = [[0, first]];

  if (frames > 0) {
    result.push([frames, first, E.hold]);
  }

  for (let i = 1; i < keys.length - 1; i++) {
    const [f, v, easing] = keys[i]!;
    const shifted = f + frames;

    if (shifted < END) {
      result.push([shifted, v, easing]);
    }
  }

  result.push([END, first]);

  return result;
}

function smootherStep(v: number): number {
  const t = clamp(v, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function eased(
  t: number,
  easing: Easing = E.smooth,
): number {
  const u = clamp(t, 0, 1);

  if (u === 0 || u === 1) return u;
  if (easing === "hold") return 0;
  if (easing === "linear") return u;

  if (!Array.isArray(easing)) {
    return smootherStep(u);
  }

  const [x1, y1, x2, y2] = easing;

  const bezier = (
    s: number,
    a: number,
    b: number,
  ): number => {
    const q = 1 - s;

    return (
      3 * q * q * s * a +
      3 * q * s * s * b +
      s * s * s
    );
  };

  let lo = 0;
  let hi = 1;

  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;

    if (bezier(mid, x1, x2) < u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bezier((lo + hi) * 0.5, y1, y2);
}

function valueAt(
  keys: Key[],
  frame: number,
): number {
  const f = clamp(frame, 0, END);

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;

    if (f === a[0]) return a[1];
    if (f === b[0]) return b[1];

    if (f < b[0]) {
      const t = (f - a[0]) / (b[0] - a[0]);
      const u = eased(t, a[2]);

      return a[1] + (b[1] - a[1]) * u;
    }
  }

  return keys[keys.length - 1]![1];
}

/**
 * Sample a composite animation and remove redundant linear keys.
 * All sampled curves explicitly share their start/end value.
 */
function sampled(
  fn: (frame: number) => number,
  tolerance = 0.0005,
): Key[] {
  const values = Array.from(
    { length: END + 1 },
    (_, f) => fn(f),
  );

  values[END] = values[0]!;

  const keep = new Set<number>([0, END]);

  function simplify(a: number, b: number): void {
    if (b <= a + 1) return;

    let worst = tolerance;
    let index = -1;

    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a);

      const predicted =
        values[a]! + (values[b]! - values[a]!) * t;

      const error = Math.abs(values[i]! - predicted);

      if (error > worst) {
        worst = error;
        index = i;
      }
    }

    if (index >= 0) {
      keep.add(index);
      simplify(a, index);
      simplify(index, b);
    }
  }

  simplify(0, END);

  return [...keep]
    .sort((a, b) => a - b)
    .map((f): Key => [
      f,
      values[f]!,
      E.linear,
    ]);
}

// ============================================================
// Vertex compatibility
//
// Match the exact classification used by rivWriter.ts:
//
//   inRotation !== undefined -> CubicDetachedVertex
//   inDistance === outDistance -> CubicMirroredVertex
//   otherwise -> CubicAsymmetricVertex
//
// Equal handle lengths are not sufficient to force an
// asymmetric vertex merely by specifying both properties.
// ============================================================

type VertexKind =
  | "StraightVertex"
  | "CubicMirroredVertex"
  | "CubicAsymmetricVertex"
  | "CubicDetachedVertex";

function vertexKind(p: Point): VertexKind {
  const c = p.cubic;

  if (!c) {
    return "StraightVertex";
  }

  if (c.inRotation !== undefined) {
    return "CubicDetachedVertex";
  }

  const inD = c.inDistance ?? c.distance ?? 0;
  const outD = c.outDistance ?? c.distance ?? 0;

  return inD === outD
    ? "CubicMirroredVertex"
    : "CubicAsymmetricVertex";
}

const VERTEX_PROPERTIES: Record<
  VertexKind,
  ReadonlySet<TrackSpec["property"]>
> = {
  StraightVertex: new Set<TrackSpec["property"]>([
    "x",
    "y",
    "radius",
  ]),

  CubicMirroredVertex: new Set<TrackSpec["property"]>([
    "x",
    "y",
    "rotation",
    "distance",
  ]),

  CubicAsymmetricVertex: new Set<TrackSpec["property"]>([
    "x",
    "y",
    "rotation",
    "inDistance",
    "outDistance",
  ]),

  CubicDetachedVertex: new Set<TrackSpec["property"]>([
    "x",
    "y",
    "inRotation",
    "outRotation",
    "inDistance",
    "outDistance",
  ]),
};

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  // The species palette is intentional, not hue-shifted by pal.
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const isDark = theme === "dark";

  // ==========================================================
  // 01. Art direction / shared drawing tokens
  // ==========================================================

  const C = {
    ink: isDark ? "#8C99AF" : "#252D3B",
    detail: "#252C39",

    coalTop: "#596575",
    coal: "#374251",
    coalMid: "#303A49",
    coalDeep: "#1C2431",

    coalGlint: "#8792A2",
    coalSoft: "#657180",

    ivoryTop: "#FFFFF9",
    ivory: "#FAF5E9",
    ivoryMid: "#F0EDE4",
    ivoryShade: "#C9D2D7",
    ivoryCool: "#DCE3E5",

    muzzle: "#FFFAEF",
    muzzleShade: "#E1DDD5",

    rose: "#E3A0A4",
    roseLight: "#F2C3BE",
    roseShade: "#D88991",

    innerEar: "#A08F9F",
    innerEarDark: "#655C70",

    pad: "#B6A4AD",
    padLight: "#E2C8C9",

    eyeWhite: "#FFFDF6",
    iris: "#614B43",
    irisDark: "#332B2C",
    pupil: "#131B26",
    eyeGlint: "#FFFFFF",

    mouth: "#482C38",
    mouthDeep: "#2E202B",
    tongue: "#D98395",
    tongueLight: "#F1AFB5",

    bambooInk: isDark ? "#9ACD91" : "#385F47",
    bambooDark: "#397B52",
    bambooMid: "#70AC63",
    bambooLight: "#AED487",
    bambooGlint: "#E1EBAA",

    leafDark: "#397F55",
    leafMid: "#5FA864",
    leafLight: "#9DD680",
    leafGlint: "#D6EAB3",

    shadow: isDark ? "#080F1B" : "#687587",
  };

  const W = {
    silhouette: 2.8,
    secondary: 1.9,
    detail: 1.35,
    fine: 0.85,
  };

  const outline = (
    thickness = W.silhouette,
    color = C.ink,
  ): NonNullable<ShapeSpec["stroke"]> => ({
    color,
    thickness,
    cap: "round",
    join: "round",
  });

  const blackFur = (
    w: number,
    h: number,
  ): Gradient =>
    gradient(C.coalTop, C.coalDeep, w, h, C.coal);

  const whiteFur = (
    w: number,
    h: number,
  ): Gradient =>
    gradient(C.ivoryTop, C.ivoryShade, w, h, C.ivory);

  const ids = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id),
  ]);

  const shapeMap = new Map<string, ShapeSpec>();
  const groupMap = new Map<string, Group>();

  let z = Math.max(
    0,
    ...shapes.map((s, i) => s.z ?? i),
  ) + 1;

  function register(id: string): void {
    if (ids.has(id)) {
      throw new Error(`Panda: duplicate id ${id}`);
    }

    ids.add(id);
  }

  function g(
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {},
  ): void {
    register(id);

    const spec: Group = {
      id,
      parent,
      x,
      y,
      ...extra,
    };

    groups.push(spec);
    groupMap.set(id, spec);
  }

  function add(spec: ShapeSpec): void {
    register(spec.id);

    spec.z = z++;

    shapes.push(spec);
    shapeMap.set(spec.id, spec);
  }

  function oval(
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void {
    add({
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
  }

  function path(
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void {
    add({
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
  }

  function line(
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color = C.detail,
    thickness = W.detail,
    opacity = 1,
  ): void {
    add({
      id,
      parent,
      type: "polygon",
      x,
      y,
      points,
      closed: false,
      stroke: outline(thickness, color),
      opacity,
    });
  }

  function tr(
    target: string,
    property: TrackSpec["property"],
    keys: Key[],
  ): void {
    tracks.push({
      target,
      property,
      keyframes: keys.map(([frame, value, easing]) => ({
        frame,
        value,
        easing: easing ?? E.smooth,
      })),
    });
  }

  const sides = [
    ["L", -1],
    ["R", 1],
  ] as const;

  // ==========================================================
  // 02. Rig hierarchy
  // ==========================================================

  g("panda-shadow", "root", 0, 94);

  g("panda-rock", "root", 0, 79);
  g("panda-body", "panda-rock", 0, -45);

  g("panda-tail", "panda-body", 55, 34);

  g("panda-head", "panda-body", 0, -64);

  g("panda-jaw", "panda-head", 0, 21);

  g("panda-grip", "panda-body", 0, 0);

  g("panda-bamboo", "panda-grip", 9, 4, {
    rotation: -32,
  });

  g("panda-leaf-upper", "panda-bamboo", 0, -83);
  g("panda-leaf-middle", "panda-bamboo", 1, -56);
  g("panda-leaf-lower", "panda-bamboo", -1, -30);

  for (const [suffix, side] of sides) {
    g(
      `panda-foot-${suffix}`,
      "panda-rock",
      side * 37,
      -4,
      { rotation: side * -13 },
    );

    g(
      `panda-ear-${suffix}`,
      "panda-head",
      side * 48,
      -49,
      { rotation: side * 10 },
    );

    g(
      `panda-patch-${suffix}`,
      "panda-head",
      side * 27,
      1,
      { rotation: side * -18 },
    );

    g(
      `panda-eye-${suffix}`,
      `panda-patch-${suffix}`,
      0,
      -2,
    );

    g(
      `panda-lid-${suffix}`,
      `panda-patch-${suffix}`,
      0,
      -2,
      { opacity: 0 },
    );

    g(
      `panda-gaze-${suffix}`,
      `panda-eye-${suffix}`,
      1.2,
      1.2,
    );

    g(
      `panda-cheek-${suffix}`,
      "panda-head",
      side * 39,
      24,
    );

    g(
      `panda-arm-${suffix}`,
      "panda-body",
      side * 48,
      -17,
      { rotation: side * -5 },
    );

    g(
      `panda-paw-${suffix}`,
      "panda-grip",
      suffix === "L" ? -7 : 18,
      suffix === "L" ? -25 : 12,
      { rotation: side * -16 },
    );
  }

  // ==========================================================
  // 03. Contact shadow
  // ==========================================================

  oval(
    "panda-shadow-ambient",
    "panda-shadow",
    0, 0, 157, 23,
    C.shadow,
    { opacity: isDark ? 0.24 : 0.12 },
  );

  oval(
    "panda-shadow-soft",
    "panda-shadow",
    0, -1, 133, 16,
    C.shadow,
    {
      opacity: isDark ? 0.30 : 0.15,
      fill: {
        color: C.shadow,
        feather: { strength: 6 },
      },
    },
  );

  oval(
    "panda-shadow-contact",
    "panda-shadow",
    1, -3, 108, 10,
    C.shadow,
    { opacity: isDark ? 0.42 : 0.16 },
  );

  // ==========================================================
  // 04. Small ivory tail
  // ==========================================================

  path(
    "panda-tail-fur",
    "panda-tail",
    0, 0,
    smooth([
      [-8, -16],
      [7, -19],
      [19, -9],
      [20, 6],
      [8, 17],
      [-8, 13],
      [-13, 1],
    ]),
    C.ivory,
    {
      fill: { gradient: whiteFur(36, 37) },
      stroke: outline(),
    },
  );

  line(
    "panda-tail-highlight",
    "panda-tail",
    0, 0,
    smooth([
      [0, -12],
      [8, -13],
      [13, -8],
    ], 0.30, false),
    C.ivoryTop,
    2.3,
    0.78,
  );

  // ==========================================================
  // 05. Main body
  // ==========================================================

  const bodyPoints: Point[] = [
    cubic(0, -56, 0, 24, 24),
    cubic(40, -43, 43, 19, 15),
    cubic(65, -4, 82, 19, 20),
    cubic(67, 26, 109, 14, 17),
    cubic(49, 49, 151, 15, 16),
    cubic(0, 57, 180, 24, 24),
    cubic(-49, 49, 209, 16, 15),
    cubic(-67, 26, 251, 17, 14),
    cubic(-65, -4, 278, 20, 19),
    cubic(-40, -43, 317, 15, 19),
  ];

  path(
    "panda-body-fur",
    "panda-body",
    0, 0,
    bodyPoints,
    C.ivory,
    {
      fill: { gradient: whiteFur(138, 116) },
      stroke: outline(),
    },
  );

  path(
    "panda-body-bounce-light",
    "panda-body",
    0, 0,
    smooth([
      [-59, 9],
      [-49, 36],
      [-23, 47],
      [7, 46],
      [31, 38],
      [10, 52],
      [-21, 51],
      [-48, 43],
      [-60, 27],
    ]),
    C.ivoryTop,
    { opacity: 0.65 },
  );

  path(
    "panda-shoulder-band",
    "panda-body",
    0, 0,
    [
      cubic(0, -55, 0, 22, 22),
      cubic(39, -42, 43, 15, 13),
      cubic(60, -14, 76, 14, 8),
      cubic(52, 0, 150, 7, 12),
      cubic(22, -4, 211, 14, 11),
      cubic(0, -10, 180, 10, 10),
      cubic(-22, -4, 149, 11, 14),
      cubic(-52, 0, 210, 12, 7),
      cubic(-60, -14, 284, 8, 14),
      cubic(-39, -42, 317, 13, 15),
    ],
    C.coal,
    {
      fill: {
        gradient: blackFur(120, 60),
      },
    },
  );

  path(
    "panda-belly-light",
    "panda-body",
    0, 0,
    smooth([
      [-29, -3],
      [-43, 15],
      [-41, 35],
      [-21, 46],
      [5, 49],
      [30, 39],
      [42, 19],
      [31, 0],
      [5, -6],
    ]),
    C.ivoryTop,
    {
      fill: {
        gradient: gradient(
          C.ivoryTop,
          "#E4E7E3",
          90,
          57,
          "#F8F4E9",
        ),
      },
    },
  );

  path(
    "panda-belly-soft-shade",
    "panda-body",
    0, 0,
    smooth([
      [28, 3],
      [40, 14],
      [38, 32],
      [18, 44],
      [-5, 46],
      [14, 37],
      [28, 21],
    ]),
    C.ivoryShade,
    { opacity: 0.25 },
  );

  line(
    "panda-belly-fur-a",
    "panda-body",
    -9, 28,
    smooth([
      [-6, 1],
      [0, 4],
      [5, 2],
    ], 0.32, false),
    "#D1D6D5",
    W.fine,
    0.65,
  );

  line(
    "panda-belly-fur-b",
    "panda-body",
    3, 34,
    smooth([
      [-4, 0],
      [0, 2],
      [4, 0],
    ], 0.30, false),
    "#D1D6D5",
    W.fine,
    0.48,
  );

  // ==========================================================
  // 06. Rounded forearms
  // ==========================================================

  for (const [suffix, side] of sides) {
    const arm = `panda-arm-${suffix}`;

    const armPoints = smooth([
      [-8, -19],
      [8, -21],
      [21, -10],
      [25, 6],
      [19, 25],
      [5, 34],
      [-11, 29],
      [-20, 14],
      [-20, -4],
    ]);

    path(
      `panda-arm-fur-${suffix}`,
      arm,
      0, 0,
      mirror(armPoints, -side),
      C.coal,
      {
        fill: { gradient: blackFur(48, 58) },
        stroke: outline(),
      },
    );

    path(
      `panda-arm-shade-${suffix}`,
      arm,
      0, 0,
      mirror(smooth([
        [-15, 4],
        [-10, 20],
        [1, 29],
        [12, 28],
        [3, 33],
        [-11, 27],
        [-18, 15],
      ]), -side),
      C.coalDeep,
      { opacity: 0.56 },
    );

    line(
      `panda-arm-glint-${suffix}`,
      arm,
      0, 0,
      mirror(smooth([
        [-7, -14],
        [4, -15],
        [13, -8],
      ], 0.32, false), -side),
      C.coalGlint,
      2.3,
      0.44,
    );
  }

  // ==========================================================
  // 07. Hind paws
  // ==========================================================

  const footPoints: Point[] = [
    cubic(0, -22, 0, 13, 13),
    cubic(22, -12, 55, 10, 10),
    cubic(27, 8, 100, 10, 10),
    cubic(16, 23, 155, 11, 10),
    cubic(-6, 24, 190, 11, 10),
    cubic(-25, 12, 240, 11, 10),
    cubic(-23, -7, 290, 10, 10),
    cubic(-12, -19, 330, 7, 7),
  ];

  for (const [suffix, side] of sides) {
    const foot = `panda-foot-${suffix}`;

    path(
      `panda-foot-fur-${suffix}`,
      foot,
      0, 0,
      mirror(footPoints, side),
      C.coal,
      {
        fill: { gradient: blackFur(55, 49) },
        stroke: outline(),
      },
    );

    path(
      `panda-foot-sole-${suffix}`,
      foot,
      0, 3,
      smooth([
        [-15, -9],
        [-4, -14],
        [10, -11],
        [18, -2],
        [15, 11],
        [4, 17],
        [-10, 13],
        [-17, 3],
      ]),
      C.coalDeep,
      {
        fill: {
          gradient: gradient(
            "#4D5766",
            "#232C39",
            36,
            34,
          ),
        },
      },
    );

    path(
      `panda-foot-pad-${suffix}`,
      foot,
      0, 8,
      smooth([
        [-9, -4],
        [-4, -8],
        [5, -8],
        [10, -3],
        [9, 5],
        [0, 8],
        [-9, 4],
      ]),
      C.pad,
      {
        fill: {
          gradient: gradient(
            C.padLight,
            "#907D90",
            21,
            18,
            C.pad,
          ),
        },
        stroke: outline(W.fine, C.detail),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `panda-foot-toe-${suffix}-${i}`,
        foot,
        -10 + i * 10,
        i === 1 ? -10 : -7.5,
        6.5,
        8,
        C.pad,
        {
          rotation: (i - 1) * 15,
          fill: {
            gradient: gradient(
              C.padLight,
              "#A38E9E",
              7,
              8,
            ),
          },
        },
      );
    }

    line(
      `panda-foot-glint-${suffix}`,
      foot,
      0, 0,
      mirror(smooth([
        [-17, 1],
        [-14, -10],
        [-5, -16],
      ], 0.30, false), side),
      C.coalGlint,
      2.1,
      0.56,
    );

    oval(
      `panda-foot-pad-glint-${suffix}`,
      foot,
      -2, 4,
      7, 2.5,
      C.padLight,
      { opacity: 0.58, rotation: -12 },
    );
  }

  // ==========================================================
  // 08. Ears
  // ==========================================================

  const earPoints = smooth([
    [-21, -3],
    [-17, -18],
    [-4, -25],
    [13, -22],
    [23, -11],
    [23, 3],
    [15, 15],
    [-2, 19],
    [-17, 11],
  ]);

  for (const [suffix, side] of sides) {
    const ear = `panda-ear-${suffix}`;

    path(
      `panda-ear-fur-${suffix}`,
      ear,
      0, 0,
      mirror(earPoints, side),
      C.coal,
      {
        fill: { gradient: blackFur(48, 47) },
        stroke: outline(),
      },
    );

    path(
      `panda-ear-inner-${suffix}`,
      ear,
      0, -2,
      mirror(smooth([
        [-13, -2],
        [-9, -13],
        [2, -16],
        [12, -11],
        [15, -1],
        [9, 8],
        [-3, 10],
        [-12, 5],
      ]), side),
      C.innerEar,
      {
        fill: {
          gradient: gradient(
            C.innerEar,
            C.innerEarDark,
            30,
            29,
          ),
        },
        opacity: 0.90,
      },
    );

    line(
      `panda-ear-rim-glint-${suffix}`,
      ear,
      0, 0,
      mirror(smooth([
        [-15, -6],
        [-9, -17],
        [3, -20],
      ], 0.30, false), side),
      C.coalGlint,
      2.1,
      0.65,
    );

    line(
      `panda-ear-inner-fold-${suffix}`,
      ear,
      0, 0,
      mirror(smooth([
        [-6, -9],
        [2, -11],
        [8, -6],
      ], 0.32, false), side),
      "#C4ADBA",
      1.5,
      0.48,
    );
  }

  // ==========================================================
  // 09. Head silhouette
  // ==========================================================

  const headPoints: Point[] = [
    cubic(0, -56, 0, 27, 27),
    cubic(43, -47, 34, 18, 17),
    cubic(65, -20, 67, 15, 16),
    cubic(70, 6, 94, 13, 16),
    cubic(56, 34, 137, 15, 16),
    cubic(25, 47, 168, 16, 14),
    cubic(0, 49, 180, 12, 12),
    cubic(-25, 47, 192, 14, 16),
    cubic(-56, 34, 223, 16, 15),
    cubic(-70, 6, 266, 16, 13),
    cubic(-65, -20, 293, 16, 15),
    cubic(-43, -47, 326, 17, 18),
  ];

  path(
    "panda-head-fur",
    "panda-head",
    0, 0,
    headPoints,
    C.ivory,
    {
      fill: {
        gradient: gradient(
          C.ivoryTop,
          "#CCD5DA",
          140,
          105,
          C.ivory,
        ),
      },
      stroke: outline(),
    },
  );

  path(
    "panda-head-lower-shade",
    "panda-head",
    0, 0,
    smooth([
      [-64, 10],
      [-54, 28],
      [-28, 40],
      [3, 43],
      [34, 36],
      [58, 18],
      [54, 31],
      [29, 44],
      [0, 47],
      [-31, 44],
      [-55, 32],
    ]),
    C.ivoryShade,
    { opacity: 0.52 },
  );

  path(
    "panda-forehead-light",
    "panda-head",
    0, 0,
    smooth([
      [-48, -32],
      [-30, -45],
      [-6, -49],
      [20, -46],
      [34, -40],
      [15, -41],
      [-9, -40],
      [-34, -34],
    ]),
    "#FFFFFF",
    { opacity: 0.76 },
  );

  oval(
    "panda-forehead-glow",
    "panda-head",
    -19, -29, 60, 29,
    "#FFFFFF",
    {
      opacity: 0.32,
      fill: {
        color: "#FFFFFF",
        feather: { strength: 8 },
      },
    },
  );

  line(
    "panda-temple-highlight",
    "panda-head",
    0, 0,
    smooth([
      [-59, -17],
      [-62, -5],
      [-59, 7],
    ], 0.33, false),
    "#FFFFFF",
    2.5,
    0.68,
  );

  line(
    "panda-crown-fur",
    "panda-head",
    -2, -36,
    smooth([
      [-6, -1],
      [-2, -4],
      [1, -1],
      [5, -3],
    ], 0.26, false),
    "#D0D8DA",
    1.1,
    0.65,
  );

  // ==========================================================
  // 10. Characteristic black eye patches
  // ==========================================================

  const patchPoints: Point[] = [
    cubic(-3, -25, 0, 10, 10),
    cubic(15, -15, 63, 9, 11),
    cubic(21, 6, 94, 11, 11),
    cubic(13, 23, 157, 10, 9),
    cubic(-5, 23, 203, 9, 9),
    cubic(-18, 8, 257, 10, 10),
    cubic(-17, -12, 293, 9, 9),
  ];

  for (const [suffix, side] of sides) {
    const patch = `panda-patch-${suffix}`;

    path(
      `panda-eye-patch-${suffix}`,
      patch,
      0, 0,
      mirror(patchPoints, side),
      C.coal,
      {
        fill: {
          gradient: gradient(
            "#515C6B",
            "#202936",
            42,
            50,
            "#303B49",
          ),
        },
      },
    );

    path(
      `panda-patch-shade-${suffix}`,
      patch,
      0, 0,
      mirror(smooth([
        [13, -9],
        [18, 5],
        [12, 19],
        [-2, 21],
        [8, 13],
        [11, 1],
      ]), side),
      C.coalDeep,
      { opacity: 0.46 },
    );

    line(
      `panda-patch-toplight-${suffix}`,
      patch,
      0, 0,
      mirror(smooth([
        [-10, -15],
        [-3, -20],
        [6, -17],
      ], 0.32, false), side),
      C.coalGlint,
      1.6,
      0.46,
    );
  }

  // ==========================================================
  // 11. Eyes
  // ==========================================================

  const eyePoints = smooth([
    [-11, 0],
    [-7, -9],
    [1, -12],
    [9, -7],
    [12, 1],
    [8, 10],
    [0, 12],
    [-8, 8],
  ]);

  for (const [suffix, side] of sides) {
    const eye = `panda-eye-${suffix}`;
    const gaze = `panda-gaze-${suffix}`;
    const lid = `panda-lid-${suffix}`;

    path(
      `panda-eye-white-${suffix}`,
      eye,
      0, 0,
      eyePoints,
      C.eyeWhite,
      {
        fill: {
          gradient: gradient(
            "#FFFFFF",
            "#DDDAD4",
            24,
            25,
          ),
        },
        stroke: outline(1.45, C.detail),
      },
    );

    oval(
      `panda-iris-${suffix}`,
      gaze,
      0, 0, 15.5, 18,
      C.iris,
      {
        fill: {
          gradient: gradient(
            C.irisDark,
            "#957059",
            16,
            18,
            C.iris,
          ),
        },
        stroke: outline(W.fine, C.irisDark),
      },
    );

    oval(
      `panda-pupil-${suffix}`,
      gaze,
      0, -0.5, 10.5, 13.5,
      C.pupil,
    );

    oval(
      `panda-eye-primary-glint-${suffix}`,
      gaze,
      -3.1, -4.8,
      5.2, 5.7,
      C.eyeGlint,
    );

    oval(
      `panda-eye-secondary-glint-${suffix}`,
      gaze,
      3.4, 4.2,
      2.4, 2.5,
      "#E9D8B9",
      { opacity: 0.92 },
    );

    line(
      `panda-iris-rim-${suffix}`,
      gaze,
      0, 0,
      smooth([
        [-4.5, 4.3],
        [0, 6.6],
        [4.5, 4.3],
      ], 0.33, false),
      "#AD8568",
      1.0,
      0.68,
    );

    line(
      `panda-upper-lash-${suffix}`,
      eye,
      0, 0,
      smooth([
        [-11, -1],
        [-7, -9],
        [1, -12],
        [9, -7],
      ], 0.32, false),
      C.detail,
      1.75,
    );

    line(
      `panda-closed-lid-${suffix}`,
      lid,
      0, 0,
      [
        cubic(-9.5, 0.5, 29, 0, 4),
        cubic(0, 3.5, 0, 3.8, 3.8),
        cubic(9.5, 0.5, -29, 4, 0),
      ],
      "#D6DCE2",
      1.75,
    );

    line(
      `panda-lid-fold-${suffix}`,
      lid,
      0, -2.6,
      smooth([
        [-5, 0],
        [0, 1.4],
        [5, 0],
      ], 0.32, false),
      C.coalGlint,
      W.fine,
      0.66,
    );

    line(
      `panda-brow-${suffix}`,
      "panda-head",
      side * 28,
      -29,
      mirror(smooth([
        [-8, 1],
        [-1, -2.5],
        [6, -1],
      ], 0.32, false), side),
      "#858B91",
      1.8,
      0.74,
    );
  }

  // ==========================================================
  // 12. Cheeks
  // ==========================================================

  for (const [suffix, side] of sides) {
    const cheek = `panda-cheek-${suffix}`;

    oval(
      `panda-cheek-halo-${suffix}`,
      cheek,
      0, 0, 25, 15,
      C.roseLight,
      {
        opacity: 0.67,
        rotation: side * -9,
        fill: {
          color: C.roseLight,
          feather: { strength: 4.2 },
        },
      },
    );

    oval(
      `panda-cheek-core-${suffix}`,
      cheek,
      0, 0, 18, 9,
      C.rose,
      {
        opacity: 0.72,
        rotation: side * -9,
        fill: {
          gradient: gradient(
            C.roseLight,
            C.roseShade,
            18,
            9,
          ),
        },
      },
    );

    for (let i = 0; i < 3; i++) {
      const x = -5 + 5 * i;

      line(
        `panda-cheek-dash-${suffix}-${i}`,
        cheek,
        x, -0.4,
        [
          cubic(-0.7, 1.2, -60, 0, 0.6),
          cubic(0.7, -1.2, -60, 0.6, 0),
        ],
        "#C77C87",
        W.fine,
        0.52,
      );
    }

    oval(
      `panda-cheek-glint-${suffix}`,
      cheek,
      -2.4, -3.3, 7, 2.1,
      "#FFF4E9",
      { opacity: 0.72 },
    );
  }

  // ==========================================================
  // 13. Muzzle and jaw
  // ==========================================================

  path(
    "panda-muzzle-base",
    "panda-head",
    0, 22,
    smooth([
      [-24, -2],
      [-19, -13],
      [-7, -16],
      [0, -12],
      [7, -16],
      [19, -13],
      [24, -2],
      [18, 12],
      [0, 16],
      [-18, 12],
    ], 0.30),
    C.muzzle,
    {
      fill: {
        gradient: gradient(
          "#FFFDF5",
          "#E8E4DA",
          49,
          34,
        ),
      },
    },
  );

  path(
    "panda-jaw-chin",
    "panda-jaw",
    0, 10,
    smooth([
      [-20, -4],
      [-13, -9],
      [0, -7],
      [13, -9],
      [20, -4],
      [13, 8],
      [0, 12],
      [-13, 8],
    ]),
    C.muzzle,
    {
      fill: {
        gradient: gradient(
          "#FFFCF2",
          C.muzzleShade,
          40,
          23,
        ),
      },
    },
  );

  g(
    "panda-mouth",
    "panda-jaw",
    2,
    8,
    { scaleY: 0.32 },
  );

  path(
    "panda-mouth-cavity",
    "panda-mouth",
    0, 0,
    [
      cubic(-12, -3, -16, 5, 5),
      cubic(0, -5, 0, 6, 6),
      cubic(12, -3, 40, 5, 4),
      cubic(10, 6, 130, 5, 5),
      cubic(0, 10, 180, 5, 5),
      cubic(-10, 6, 230, 5, 5),
    ],
    C.mouth,
    {
      fill: {
        gradient: gradient(
          C.mouthDeep,
          "#673848",
          25,
          17,
        ),
      },
      stroke: outline(1.4, C.detail),
    },
  );

  path(
    "panda-mouth-tongue",
    "panda-mouth",
    0, 5,
    smooth([
      [-6.5, 0],
      [-2, -2],
      [2, -1],
      [6.5, 0],
      [4.5, 3],
      [0, 4],
      [-4.5, 3],
    ]),
    C.tongue,
    {
      opacity: 0.78,
      fill: {
        gradient: gradient(
          C.tongueLight,
          C.tongue,
          14,
          7,
        ),
      },
    },
  );

  path(
    "panda-upper-teeth",
    "panda-mouth",
    0, -3,
    smooth([
      [-7, -0.5],
      [7, -0.5],
      [6, 2],
      [0, 2.6],
      [-6, 2],
    ], 0.24),
    C.ivoryTop,
    { opacity: 0.74 },
  );

  for (const [suffix, side] of sides) {
    line(
      `panda-smile-${suffix}`,
      "panda-jaw",
      0, 0,
      mirror([
        cubic(0, 2, 61, 0, 3.5),
        cubic(6, 7, 0, 4.5, 4.5),
        cubic(14, 3.5, -41, 4.5, 0),
      ], side),
      C.detail,
      1.7,
    );

    oval(
      `panda-smile-dimple-${suffix}`,
      "panda-jaw",
      side * 14,
      3.5,
      2.7,
      2.5,
      C.detail,
      { opacity: 0.58 },
    );
  }

  // ==========================================================
  // 14. Nose
  // ==========================================================

  path(
    "panda-nose",
    "panda-head",
    0, 17,
    [
      cubic(-10.5, -3, -50, 4, 4),
      cubic(-5, -6.5, -5, 4, 3.5),
      cubic(5, -6.5, 5, 3.5, 4),
      cubic(10.5, -3, 50, 4, 4),
      cubic(6.5, 4, 145, 3, 3),
      cubic(0, 7.4, 180, 2.8, 2.8),
      cubic(-6.5, 4, 215, 3, 3),
    ],
    C.coalDeep,
    {
      fill: {
        gradient: gradient(
          "#646D7B",
          "#202631",
          22,
          15,
        ),
      },
      stroke: outline(1.6, C.detail),
    },
  );

  path(
    "panda-nose-glint",
    "panda-head",
    -2.2, 14.4,
    smooth([
      [-5, 0],
      [-2, -1.6],
      [3, -1.4],
      [5, 0],
      [0, 1.1],
    ]),
    "#C6CDD0",
    { opacity: 0.71 },
  );

  line(
    "panda-philtrum",
    "panda-head",
    0, 24,
    [
      cubic(0, 0, 90, 0, 1.7),
      cubic(0, 4.2, 90, 1.7, 0),
    ],
    C.detail,
    1.5,
  );

  // ==========================================================
  // 15. Bamboo shoot
  // ==========================================================

  const bamboo = "panda-bamboo";

  path(
    "panda-bamboo-stalk",
    bamboo,
    0, 0,
    [
      cubic(-5.5, -91, -65, 2, 2),
      cubic(0, -95, 0, 3, 3),
      cubic(5.5, -91, 65, 2, 2),
      cubic(5.2, -49, 90, 13, 14),
      cubic(6.1, -9, 88, 12, 13),
      cubic(6.8, 29, 90, 12, 3),
      cubic(2.8, 34, 180, 3, 3),
      cubic(-5.8, 31, 249, 3, 4),
      cubic(-5.3, -10, 270, 13, 13),
      cubic(-5.8, -51, 270, 13, 13),
    ],
    C.bambooMid,
    {
      // FIX 1:
      // GradientSpec belongs under fill.gradient.
      fill: {
        gradient: {
          type: "linear",
          start: { x: -6, y: 0 },
          end: { x: 7, y: 0 },
          stops: [
            { color: C.bambooDark, position: 0 },
            { color: C.bambooLight, position: 0.28 },
            { color: C.bambooMid, position: 0.60 },
            { color: C.bambooDark, position: 1 },
          ],
        },
      },
      stroke: outline(1.75, C.bambooInk),
    },
  );

  oval(
    "panda-bamboo-cut",
    bamboo,
    0, 31.7,
    11.6, 5.5,
    "#D6E4AC",
    {
      rotation: -9,
      stroke: outline(1.2, C.bambooInk),
    },
  );

  oval(
    "panda-bamboo-cut-core",
    bamboo,
    0.5, 31.4,
    5.2, 2.5,
    "#9AB96F",
    { opacity: 0.80 },
  );

  const nodes = [-70, -39, -8, 20];

  for (let i = 0; i < nodes.length; i++) {
    const y = nodes[i]!;

    path(
      `panda-bamboo-node-${i}`,
      bamboo,
      0, y,
      smooth([
        [-6.2, -2.2],
        [0, -1.1],
        [6.2, -2.2],
        [6.4, 1.4],
        [0, 3.2],
        [-6.4, 1.4],
      ], 0.23),
      C.bambooDark,
      {
        fill: {
          gradient: gradient(
            "#98C679",
            "#438254",
            13,
            6,
          ),
        },
        stroke: outline(0.95, C.bambooInk),
      },
    );

    line(
      `panda-bamboo-node-highlight-${i}`,
      bamboo,
      0, y - 1.5,
      smooth([
        [-4.4, 0],
        [0, 1.2],
        [4.4, 0],
      ], 0.32, false),
      C.bambooGlint,
      1.1,
      0.86,
    );
  }

  const stemHighlights: Array<[number, number]> = [
    [-88, -74],
    [-65, -44],
    [-34, -13],
    [-3, 15],
  ];

  for (let i = 0; i < stemHighlights.length; i++) {
    const [a, b] = stemHighlights[i]!;

    line(
      `panda-bamboo-stem-glint-${i}`,
      bamboo,
      -2.3, 0,
      [
        cubic(0, a, 90, 0, 4),
        cubic(0.3, b, 90, 4, 0),
      ],
      C.bambooGlint,
      1.6,
      0.80,
    );
  }

  // ==========================================================
  // 16. Bamboo leaves
  // ==========================================================

  function leaf(
    id: string,
    parent: string,
    x: number,
    y: number,
    length: number,
    width: number,
    rotation: number,
    light = false,
    reverse = false,
  ): void {
    const side = reverse ? -1 : 1;

    g(id, parent, x, y, { rotation });

    const pts: Point[] = [
      cubic(
        0, 0,
        -116,
        0.8,
        length * 0.20,
      ),
      cubic(
        -width * 0.49,
        -length * 0.43,
        -85,
        length * 0.15,
        length * 0.15,
      ),
      cubic(
        -width * 0.27,
        -length * 0.76,
        -69,
        length * 0.12,
        length * 0.12,
      ),
      cubic(
        width * 0.14,
        -length,
        90,
        0,
        0,
      ),
      cubic(
        width * 0.48,
        -length * 0.58,
        105,
        length * 0.13,
        length * 0.16,
      ),
      cubic(
        width * 0.28,
        -length * 0.23,
        113,
        length * 0.13,
        length * 0.09,
      ),
    ];

    path(
      `${id}-blade`,
      id,
      0, 0,
      mirror(pts, side),
      light ? C.leafLight : C.leafMid,
      {
        // FIX 2:
        // GradientSpec belongs under fill.gradient.
        fill: {
          gradient: {
            type: "linear",
            start: {
              x: -width * 0.5,
              y: -length * 0.6,
            },
            end: {
              x: width * 0.5,
              y: -length * 0.2,
            },
            stops: [
              {
                color: light ? "#B8DD91" : "#95C77A",
                position: 0,
              },
              {
                color: light ? C.leafLight : C.leafMid,
                position: 0.48,
              },
              {
                color: C.leafDark,
                position: 1,
              },
            ],
          },
        },
        stroke: outline(1.15, C.bambooInk),
      },
    );

    path(
      `${id}-fold`,
      id,
      0, 0,
      mirror([
        cubic(
          0, -1,
          -85,
          0,
          length * 0.18,
        ),
        cubic(
          width * 0.02,
          -length * 0.47,
          -85,
          length * 0.12,
          length * 0.14,
        ),
        cubic(
          width * 0.14,
          -length * 0.94,
          90,
          0,
          0,
        ),
        cubic(
          width * 0.34,
          -length * 0.58,
          105,
          length * 0.13,
          length * 0.15,
        ),
        cubic(
          width * 0.23,
          -length * 0.23,
          113,
          length * 0.10,
          length * 0.08,
        ),
      ], side),
      C.leafDark,
      { opacity: 0.27 },
    );

    line(
      `${id}-vein`,
      id,
      0, 0,
      mirror([
        cubic(
          0, -2,
          -91,
          0,
          length * 0.17,
        ),
        cubic(
          width * 0.015,
          -length * 0.45,
          -86,
          length * 0.13,
          length * 0.13,
        ),
        cubic(
          width * 0.10,
          -length * 0.85,
          -81,
          length * 0.14,
          0,
        ),
      ], side),
      C.leafGlint,
      W.fine,
      0.75,
    );

    line(
      `${id}-edge-glint`,
      id,
      0, 0,
      mirror(smooth([
        [-width * 0.27, -length * 0.23],
        [-width * 0.38, -length * 0.43],
        [-width * 0.19, -length * 0.69],
      ], 0.30, false), side),
      C.leafGlint,
      W.fine,
      0.57,
    );
  }

  line(
    "panda-bamboo-upper-twig",
    "panda-leaf-upper",
    0, 0,
    smooth([
      [0, 2],
      [-8, -7],
      [-17, -12],
    ], 0.32, false),
    C.bambooInk,
    2.0,
  );

  leaf(
    "panda-leaf-tip",
    "panda-leaf-upper",
    0, -3,
    27, 11,
    -5,
    true,
  );

  leaf(
    "panda-leaf-upper-left",
    "panda-leaf-upper",
    -7, -6,
    36, 15,
    -67,
    true,
  );

  leaf(
    "panda-leaf-upper-right",
    "panda-leaf-upper",
    1, -1,
    29, 13,
    49,
    false,
    true,
  );

  line(
    "panda-bamboo-middle-twig",
    "panda-leaf-middle",
    0, 0,
    smooth([
      [0, 2],
      [10, -4],
      [18, -10],
    ], 0.32, false),
    C.bambooInk,
    2.1,
  );

  leaf(
    "panda-leaf-middle-long",
    "panda-leaf-middle",
    9, -4,
    38, 15,
    69,
    true,
    true,
  );

  leaf(
    "panda-leaf-middle-short",
    "panda-leaf-middle",
    5, -2,
    25, 11,
    29,
    false,
  );

  leaf(
    "panda-leaf-lower-long",
    "panda-leaf-lower",
    -3, -1,
    30, 13,
    -76,
    false,
  );

  leaf(
    "panda-leaf-lower-short",
    "panda-leaf-lower",
    -2, -2,
    21, 10,
    -35,
    true,
  );

  // ==========================================================
  // 17. Forepaws wrapped around bamboo
  // ==========================================================

  for (const [suffix, side] of sides) {
    const paw = `panda-paw-${suffix}`;

    path(
      `panda-paw-fur-${suffix}`,
      paw,
      0, 0,
      mirror(smooth([
        [-16, -10],
        [-8, -17],
        [3, -17],
        [13, -11],
        [18, -2],
        [15, 9],
        [5, 15],
        [-8, 13],
        [-17, 5],
      ]), side),
      C.coal,
      {
        fill: {
          gradient: blackFur(37, 34),
        },
        stroke: outline(2.4),
      },
    );

    path(
      `panda-paw-thumb-${suffix}`,
      paw,
      0, 0,
      mirror(smooth([
        [6, -12],
        [12, -16],
        [18, -11],
        [20, -3],
        [16, 4],
        [10, 2],
        [7, -4],
      ]), side),
      C.coalMid,
      {
        fill: {
          gradient: gradient(
            "#626C7B",
            C.coalDeep,
            16,
            23,
          ),
        },
        stroke: outline(W.detail, C.detail),
      },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `panda-paw-finger-${suffix}-${i}`,
        paw,
        side * (1.5 + i * 5.5),
        0,
        mirror(smooth([
          [0, -7],
          [3, -3],
          [3, 2],
        ], 0.32, false), side),
        C.coalDeep,
        1.3,
        0.85,
      );
    }

    line(
      `panda-paw-toplight-${suffix}`,
      paw,
      0, 0,
      mirror(smooth([
        [-11, -6],
        [-6, -12],
        [2, -12],
      ], 0.32, false), side),
      C.coalGlint,
      2.0,
      0.65,
    );

    oval(
      `panda-paw-bounce-${suffix}`,
      paw,
      side * -8,
      7,
      8,
      3,
      C.coalSoft,
      {
        opacity: 0.38,
        rotation: side * -20,
      },
    );
  }

  // ==========================================================
  // 18. Animation controllers
  //
  // 288 frames / 60 fps / 4.8 seconds at nominal speed.
  //
  // 0–40:     relaxed breathing, casual blink
  // 40–76:    anticipation, lift bamboo toward mouth
  // 76–128:   bite and chewing
  // 128–162:  swallow and seated weight transfer
  // 162–202:  second bite, contented expression
  // 202–244:  settling, chewing slows down
  // 244–288:  return to neutral
  // ==========================================================

  const rock: Key[] = [
    [0, 0],
    [20, -0.22],
    [43, -0.46, E.slow],
    [65, 0.38, E.settle],
    [84, 0.64],
    [106, 0.27],
    [126, 0.40],
    [145, -0.83, E.soft],
    [165, -1.0],
    [184, -0.43],
    [207, 0.58, E.settle],
    [225, 0.39],
    [242, -0.15],
    [263, 0.07],
    [278, 0],
    [END, 0],
  ];

  const breath: Key[] = [
    [0, 0],
    [30, 0.65, E.slow],
    [58, 1.0],
    [89, 0.14],
    [115, 0.45],
    [144, -0.35],
    [174, 0.84],
    [201, 0.34],
    [230, -0.26],
    [255, 0.35],
    [278, 0],
    [END, 0],
  ];

  const weight: Key[] = [
    [0, 0],
    [42, 0],
    [59, 0.58],
    [76, 0.20],
    [105, 0.34],
    [126, 0.05],
    [145, 1.0, E.settle],
    [155, -0.32],
    [169, 0.12],
    [181, 0],
    [198, 0.38],
    [214, 0.66],
    [228, -0.17],
    [245, 0.04],
    [264, 0],
    [END, 0],
  ];

  const reach: Key[] = [
    [0, 0],
    [38, 0, E.slow],
    [49, -0.12],
    [68, 0.86, E.settle],
    [77, 1.0],
    [93, 0.87],
    [110, 0.95],
    [126, 0.68],
    [145, 0.08],
    [156, -0.06],
    [171, 0.12, E.soft],
    [185, 0.94, E.settle],
    [196, 1.0],
    [212, 0.80],
    [225, 0.46],
    [248, -0.03],
    [265, 0],
    [END, 0],
  ];

  const chew: Key[] = [
    [0, 0],
    [52, 0],
    [66, 0.28],
    [74, 1.0, E.bite],
    [80, -0.40, E.release],
    [88, 0.65, E.bite],
    [94, -0.27, E.release],
    [103, 0.58, E.bite],
    [110, -0.22, E.release],
    [120, 0.34, E.bite],
    [127, -0.12],
    [137, 0],
    [175, 0],
    [185, 0.80, E.bite],
    [192, -0.36, E.release],
    [202, 0.68, E.bite],
    [209, -0.22, E.release],
    [219, 0.39, E.bite],
    [228, -0.13],
    [239, 0.13],
    [249, 0],
    [END, 0],
  ];

  const joy: Key[] = [
    [0, 0],
    [71, 0],
    [83, 0.36],
    [114, 0.50],
    [140, 0.10],
    [166, 0.18],
    [184, 0.80],
    [199, 1.0],
    [218, 0.76],
    [244, 0.10],
    [265, 0],
    [END, 0],
  ];

  const biteStrength = (f: number): number =>
    clamp(-valueAt(chew, f) / 0.40, 0, 1);

  const openStrength = (f: number): number =>
    Math.max(0, valueAt(chew, f));

  const joyAt = (f: number): number =>
    valueAt(joy, f);

  // ==========================================================
  // 19. Pelvis rocking and body compression
  // ==========================================================

  tr(
    "panda-rock",
    "rotation",
    drive(rock, 0, 7.4),
  );

  tr(
    "panda-rock",
    "x",
    drive(rock, 0, 4.2),
  );

  tr(
    "panda-rock",
    "y",
    sampled((f) =>
      79 +
      2.2 * valueAt(weight, f) -
      0.8 * valueAt(breath, f),
    ),
  );

  tr(
    "panda-body",
    "scaleX",
    sampled((f) =>
      1 +
      0.045 * valueAt(weight, f) +
      0.013 * valueAt(breath, f),
    ),
  );

  tr(
    "panda-body",
    "scaleY",
    sampled((f) =>
      1 -
      0.035 * valueAt(weight, f) +
      0.024 * valueAt(breath, f),
    ),
  );

  tr(
    "panda-body",
    "y",
    sampled((f) =>
      -45 +
      1.7 * valueAt(weight, f) -
      0.9 * valueAt(breath, f),
    ),
  );

  tr(
    "panda-shadow",
    "x",
    drive(rock, 0, 2.6),
  );

  tr(
    "panda-shadow",
    "scaleX",
    sampled((f) =>
      1 +
      0.045 * Math.abs(valueAt(rock, f)) +
      0.06 * valueAt(weight, f),
    ),
  );

  tr(
    "panda-shadow",
    "scaleY",
    drive(weight, 1, 0.06),
  );

  // ==========================================================
  // 20. Head counter-rotation and follow-through
  // ==========================================================

  const headRock = delay(rock, 3);
  const headReach = delay(reach, 2);
  const headWeight = delay(weight, 3);

  tr(
    "panda-head",
    "rotation",
    sampled((f) =>
      -3.1 * valueAt(headRock, f) +
      4.2 * valueAt(headReach, f) +
      1.4 * biteStrength(f),
    ),
  );

  tr(
    "panda-head",
    "x",
    sampled((f) =>
      2.6 * valueAt(headRock, f) +
      1.5 * valueAt(headReach, f),
    ),
  );

  tr(
    "panda-head",
    "y",
    sampled((f) =>
      -64 +
      2.4 * valueAt(headReach, f) +
      1.6 * valueAt(headWeight, f) -
      0.6 * valueAt(breath, f) +
      0.7 * biteStrength(f),
    ),
  );

  tr(
    "panda-head",
    "scaleX",
    sampled((f) =>
      1 +
      0.022 * valueAt(headWeight, f) +
      0.012 * biteStrength(f),
    ),
  );

  tr(
    "panda-head",
    "scaleY",
    sampled((f) =>
      1 -
      0.020 * valueAt(headWeight, f) -
      0.012 * biteStrength(f),
    ),
  );

  // ==========================================================
  // 21. Organic contour deformation
  //
  // FIX 3:
  //
  // Preserve the exact original cubic geometry.
  // The writer chooses the runtime vertex type automatically.
  //
  // Mirrored:
  //   rotation + distance
  //
  // Asymmetric:
  //   rotation + inDistance + outDistance
  //
  // Detached:
  //   inRotation + outRotation + inDistance + outDistance
  //
  // The panda's original paths use only mirrored and
  // asymmetric vertices. Detached vertices are supported
  // here defensively without altering existing geometry.
  // ==========================================================

  function deform(
    shapeId: string,
    motion: (frame: number) => number,
    field: (
      p: Point,
      amount: number,
    ) => {
      dx: number;
      dy: number;
      jxx: number;
      jxy: number;
      jyx: number;
      jyy: number;
    },
  ): void {
    const spec = shapeMap.get(shapeId);

    if (!spec?.points) {
      throw new Error(
        `Panda: missing deformation path ${shapeId}`,
      );
    }

    spec.points.forEach((p, index) => {
      const c = p.cubic;

      if (!c) return;

      const target = `${shapeId}#p0_${index}`;

      const kind = vertexKind(p);

      const transformAt = (frame: number) =>
        field(p, motion(frame));

      const tx = Math.cos(c.rotation * RAD);
      const ty = Math.sin(c.rotation * RAD);

      const tangentAt = (
        frame: number,
      ): XY => {
        const d = transformAt(frame);

        return [
          d.jxx * tx + d.jxy * ty,
          d.jyx * tx + d.jyy * ty,
        ];
      };

      const x = sampled(
        (f) => p.x + transformAt(f).dx,
        0.008,
      );

      const y = sampled(
        (f) => p.y + transformAt(f).dy,
        0.008,
      );

      const rotation = sampled((f) => {
        const [vx, vy] = tangentAt(f);

        const delta = Math.atan2(
          tx * vy - ty * vx,
          tx * vx + ty * vy,
        ) * DEG;

        return c.rotation + delta;
      }, 0.015);

      const inD = c.inDistance ?? c.distance ?? 0;
      const outD = c.outDistance ?? c.distance ?? 0;

      function varied(keys: Key[]): boolean {
        return keys.some(
          (k) =>
            Math.abs(k[1] - keys[0]![1]) > 0.0001,
        );
      }

      if (varied(x)) {
        tr(target, "x", x);
      }

      if (varied(y)) {
        tr(target, "y", y);
      }

      // Mirrored vertices store a single shared handle length.
      // Since the same linear Jacobian transforms opposite
      // tangent vectors equally, a single distance animation
      // exactly preserves the original deformation.

      if (kind === "CubicMirroredVertex") {
        if (varied(rotation)) {
          tr(target, "rotation", rotation);
        }

        const distance = sampled((f) => {
          const [vx, vy] = tangentAt(f);

          return inD * Math.hypot(vx, vy);
        }, 0.008);

        if (varied(distance)) {
          tr(target, "distance", distance);
        }

        return;
      }

      // Asymmetric vertices share a tangent direction but
      // store independent incoming/outgoing handle lengths.

      if (kind === "CubicAsymmetricVertex") {
        if (varied(rotation)) {
          tr(target, "rotation", rotation);
        }

        const inDistance = sampled((f) => {
          const [vx, vy] = tangentAt(f);

          return inD * Math.hypot(vx, vy);
        }, 0.008);

        const outDistance = sampled((f) => {
          const [vx, vy] = tangentAt(f);

          return outD * Math.hypot(vx, vy);
        }, 0.008);

        if (varied(inDistance)) {
          tr(target, "inDistance", inDistance);
        }

        if (varied(outDistance)) {
          tr(target, "outDistance", outDistance);
        }

        return;
      }

      // Detached cubic vertices have independent directions.
      // This branch is not reached by the original panda
      // geometry, but follows the writer's supported properties.

      if (kind === "CubicDetachedVertex") {
        const incomingRotation = c.inRotation!;

        const ix = Math.cos(incomingRotation * RAD);
        const iy = Math.sin(incomingRotation * RAD);

        const incomingTangentAt = (
          frame: number,
        ): XY => {
          const d = transformAt(frame);

          return [
            d.jxx * ix + d.jxy * iy,
            d.jyx * ix + d.jyy * iy,
          ];
        };

        const inRotation = sampled((f) => {
          const [vx, vy] = incomingTangentAt(f);

          const delta = Math.atan2(
            ix * vy - iy * vx,
            ix * vx + iy * vy,
          ) * DEG;

          return incomingRotation + delta;
        }, 0.015);

        const inDistance = sampled((f) => {
          const [vx, vy] = incomingTangentAt(f);

          return inD * Math.hypot(vx, vy);
        }, 0.008);

        const outDistance = sampled((f) => {
          const [vx, vy] = tangentAt(f);

          return outD * Math.hypot(vx, vy);
        }, 0.008);

        if (varied(inRotation)) {
          tr(target, "inRotation", inRotation);
        }

        if (varied(rotation)) {
          tr(target, "outRotation", rotation);
        }

        if (varied(inDistance)) {
          tr(target, "inDistance", inDistance);
        }

        if (varied(outDistance)) {
          tr(target, "outDistance", outDistance);
        }
      }
    });
  }

  deform(
    "panda-head-fur",
    (f) =>
      0.70 * biteStrength(f) +
      0.30 * openStrength(f),
    (p, amount) => {
      const u = clamp((p.y + 5) / 54, 0, 1);
      const w = smootherStep(u);

      const derivative =
        u > 0 && u < 1
          ? 30 * u * u * (u - 1) * (u - 1) / 54
          : 0;

      const sx = 0.025 * amount;
      const sy = -1.4 * amount;

      return {
        dx: p.x * sx * w,
        dy: sy * w,
        jxx: 1 + sx * w,
        jxy: p.x * sx * derivative,
        jyx: 0,
        jyy: 1 + sy * derivative,
      };
    },
  );

  deform(
    "panda-body-fur",
    (f) => valueAt(weight, f),
    (p, amount) => {
      const u = clamp((p.y + 15) / 72, 0, 1);
      const w = smootherStep(u);

      const derivative =
        u > 0 && u < 1
          ? 30 * u * u * (u - 1) * (u - 1) / 72
          : 0;

      const sx = 0.018 * amount;

      return {
        dx: p.x * sx * w,
        dy: -0.65 * amount * w,
        jxx: 1 + sx * w,
        jxy: p.x * sx * derivative,
        jyx: 0,
        jyy: 1 - 0.65 * amount * derivative,
      };
    },
  );

  // ==========================================================
  // 22. Ear inertia
  // ==========================================================

  for (const [suffix, side] of sides) {
    const lag = suffix === "L" ? 5 : 7;

    const delayedRock = delay(rock, lag);
    const delayedWeight = delay(weight, lag - 1);
    const delayedReach = delay(reach, lag);

    tr(
      `panda-ear-${suffix}`,
      "rotation",
      sampled((f) =>
        side * 10 -
        4.8 * valueAt(delayedRock, f) +
        side * 2.4 * valueAt(delayedWeight, f) -
        side * 1.6 * valueAt(delayedReach, f),
      ),
    );

    tr(
      `panda-ear-${suffix}`,
      "scaleY",
      drive(delayedWeight, 1, -0.045),
    );

    tr(
      `panda-ear-${suffix}`,
      "scaleX",
      drive(delayedWeight, 1, 0.032),
    );

    tr(
      `panda-ear-${suffix}`,
      "y",
      drive(delayedWeight, -49, 0.9),
    );
  }

  // ==========================================================
  // 23. Feet and tail
  // ==========================================================

  for (const [suffix, side] of sides) {
    tr(
      `panda-foot-${suffix}`,
      "rotation",
      sampled((f) =>
        side * -13 -
        2.8 * valueAt(rock, f) +
        side * 1.7 * valueAt(weight, f),
      ),
    );

    tr(
      `panda-foot-${suffix}`,
      "scaleX",
      sampled((f) =>
        1 +
        0.045 * Math.max(
          0,
          side * valueAt(rock, f),
        ) +
        0.025 * valueAt(weight, f),
      ),
    );

    tr(
      `panda-foot-${suffix}`,
      "scaleY",
      sampled((f) =>
        1 -
        0.055 * Math.max(
          0,
          side * valueAt(rock, f),
        ) -
        0.035 * valueAt(weight, f),
      ),
    );

    tr(
      `panda-foot-${suffix}`,
      "y",
      sampled((f) =>
        -4 +
        1.1 * Math.max(
          0,
          side * valueAt(rock, f),
        ),
      ),
    );
  }

  tr(
    "panda-tail",
    "rotation",
    drive(delay(rock, 7), 0, -8.2),
  );

  tr(
    "panda-tail",
    "scaleY",
    drive(delay(weight, 5), 1, -0.08),
  );

  tr(
    "panda-tail",
    "scaleX",
    drive(delay(weight, 5), 1, 0.06),
  );

  // ==========================================================
  // 24. Bamboo approach
  // ==========================================================

  function headTransform(frame: number): {
    x: number;
    y: number;
    rotation: number;
    sx: number;
    sy: number;
  } {
    return {
      x:
        2.6 * valueAt(headRock, frame) +
        1.5 * valueAt(headReach, frame),

      y:
        -64 +
        2.4 * valueAt(headReach, frame) +
        1.6 * valueAt(headWeight, frame) -
        0.6 * valueAt(breath, frame) +
        0.7 * biteStrength(frame),

      rotation:
        -3.1 * valueAt(headRock, frame) +
        4.2 * valueAt(headReach, frame) +
        1.4 * biteStrength(frame),

      sx:
        1 +
        0.022 * valueAt(headWeight, frame) +
        0.012 * biteStrength(frame),

      sy:
        1 -
        0.020 * valueAt(headWeight, frame) -
        0.012 * biteStrength(frame),
    };
  }

  function mouthPosition(frame: number): XY {
    const h = headTransform(frame);

    const angle = h.rotation * RAD;

    const lx = 2.0 * h.sx;

    const ly =
      (
        29 +
        1.8 * openStrength(frame) -
        0.8 * biteStrength(frame)
      ) * h.sy;

    return [
      h.x +
        lx * Math.cos(angle) -
        ly * Math.sin(angle),

      h.y +
        lx * Math.sin(angle) +
        ly * Math.cos(angle),
    ];
  }

  function bambooRotation(f: number): number {
    return (
      -32 +
      13.0 * valueAt(reach, f) +
      1.5 * valueAt(rock, f) -
      2.0 * biteStrength(f)
    );
  }

  function gripRotation(f: number): number {
    return (
      2.4 * valueAt(reach, f) -
      1.4 * valueAt(rock, f)
    );
  }

  function rotate(
    x: number,
    y: number,
    angle: number,
  ): XY {
    const r = angle * RAD;

    return [
      x * Math.cos(r) - y * Math.sin(r),
      x * Math.sin(r) + y * Math.cos(r),
    ];
  }

  const biteLocalY = -44;

  function gripPosition(f: number): XY {
    const reachAmount = clamp(
      valueAt(reach, f),
      0,
      1,
    );

    const contact = smootherStep(reachAmount);

    const tip = rotate(
      0,
      biteLocalY,
      bambooRotation(f),
    );

    const local = rotate(
      9 + tip[0],
      4 + tip[1],
      gripRotation(f),
    );

    const mouth = mouthPosition(f);

    const targetX = mouth[0] - local[0] + 5.8;
    const targetY = mouth[1] - local[1] + 0.6;

    const restX = 9 + 1.2 * valueAt(rock, f);
    const restY = 6 + 1.0 * valueAt(breath, f);

    return [
      restX + (targetX - restX) * contact,
      restY + (targetY - restY) * contact,
    ];
  }

  const gripInitial = gripPosition(0);
  const gripGroup = groupMap.get("panda-grip")!;

  gripGroup.x = gripInitial[0];
  gripGroup.y = gripInitial[1];

  tr(
    "panda-grip",
    "x",
    sampled(
      (f) => gripPosition(f)[0],
      0.008,
    ),
  );

  tr(
    "panda-grip",
    "y",
    sampled(
      (f) => gripPosition(f)[1],
      0.008,
    ),
  );

  tr(
    "panda-grip",
    "rotation",
    sampled(gripRotation),
  );

  tr(
    "panda-bamboo",
    "rotation",
    sampled(bambooRotation),
  );

  // ==========================================================
  // 25. Forearm reach
  // ==========================================================

  function pawPose(
    suffix: "L" | "R",
    frame: number,
  ): {
    x: number;
    y: number;
    rotation: number;
  } {
    const upper = suffix === "L";
    const side = upper ? -1 : 1;

    const bRotation = bambooRotation(frame);

    const localY = upper ? -27 : 12;

    const center = rotate(
      0,
      localY,
      bRotation,
    );

    const sideOffset = rotate(
      side * 6.6,
      0,
      bRotation,
    );

    return {
      x: 9 + center[0] + sideOffset[0],
      y: 4 + center[1] + sideOffset[1],

      rotation:
        bRotation +
        side * 12 +
        side * 2.3 * biteStrength(frame),
    };
  }

  function worldPawInBody(
    suffix: "L" | "R",
    frame: number,
  ): XY {
    const p = pawPose(suffix, frame);

    const r = rotate(
      p.x,
      p.y,
      gripRotation(frame),
    );

    const grip = gripPosition(frame);

    return [
      grip[0] + r[0],
      grip[1] + r[1],
    ];
  }

  for (const [suffix, side] of sides) {
    const paw = `panda-paw-${suffix}`;
    const arm = `panda-arm-${suffix}`;

    const initial = pawPose(suffix, 0);
    const pawGroup = groupMap.get(paw)!;

    pawGroup.x = initial.x;
    pawGroup.y = initial.y;
    pawGroup.rotation = initial.rotation;

    tr(
      paw,
      "x",
      sampled(
        (f) => pawPose(suffix, f).x,
        0.008,
      ),
    );

    tr(
      paw,
      "y",
      sampled(
        (f) => pawPose(suffix, f).y,
        0.008,
      ),
    );

    tr(
      paw,
      "rotation",
      sampled(
        (f) => pawPose(suffix, f).rotation,
      ),
    );

    tr(
      paw,
      "scaleX",
      sampled((f) =>
        1 + 0.030 * biteStrength(f),
      ),
    );

    tr(
      paw,
      "scaleY",
      sampled((f) =>
        1 - 0.035 * biteStrength(f),
      ),
    );

    function armPose(frame: number): {
      rotation: number;
      sy: number;
      x: number;
      y: number;
    } {
      const p = worldPawInBody(
        suffix,
        frame,
      );

      const shoulderX = side * (
        48 - 1.6 * valueAt(reach, frame)
      );

      const shoulderY =
        -17 +
        1.6 * valueAt(weight, frame);

      const dx = p[0] - shoulderX;
      const dy = p[1] - shoulderY;

      const angle = Math.atan2(-dx, dy) * DEG;

      const distance = Math.hypot(dx, dy);

      return {
        rotation: angle,
        sy: clamp(distance / 30, 0.58, 2.05),
        x: shoulderX,
        y: shoulderY,
      };
    }

    const armInitial = armPose(0);
    const armGroup = groupMap.get(arm)!;

    armGroup.x = armInitial.x;
    armGroup.y = armInitial.y;
    armGroup.rotation = armInitial.rotation;
    armGroup.scaleY = armInitial.sy;

    tr(
      arm,
      "rotation",
      sampled(
        (f) => armPose(f).rotation,
        0.012,
      ),
    );

    tr(
      arm,
      "scaleY",
      sampled((f) => armPose(f).sy),
    );

    tr(
      arm,
      "x",
      sampled((f) => armPose(f).x),
    );

    tr(
      arm,
      "y",
      sampled((f) => armPose(f).y),
    );

    tr(
      arm,
      "scaleX",
      sampled((f) =>
        1 -
        0.065 * (
          armPose(f).sy - armInitial.sy
        ),
      ),
    );
  }

  // ==========================================================
  // 26. Leaf follow-through
  // ==========================================================

  const leafImpulse: Key[] = [
    [0, 0],
    [73, 0],
    [81, -1.0, E.settle],
    [87, 0.54],
    [93, -0.62],
    [99, 0.34],
    [108, -0.50],
    [116, 0.22],
    [127, -0.18],
    [138, 0],
    [186, 0],
    [194, -0.92, E.settle],
    [201, 0.48],
    [210, -0.54],
    [218, 0.29],
    [228, -0.16],
    [243, 0],
    [END, 0],
  ];

  const leafClusters = [
    {
      id: "panda-leaf-upper",
      lag: 5,
      amplitude: 8.5,
    },
    {
      id: "panda-leaf-middle",
      lag: 3,
      amplitude: 6.5,
    },
    {
      id: "panda-leaf-lower",
      lag: 2,
      amplitude: 4.7,
    },
  ];

  for (const cluster of leafClusters) {
    const impulse = delay(
      leafImpulse,
      cluster.lag,
    );

    const laggedReach = delay(
      reach,
      cluster.lag,
    );

    tr(
      cluster.id,
      "rotation",
      sampled((f) =>
        cluster.amplitude * valueAt(impulse, f) +
        3.6 * (
          valueAt(laggedReach, f) -
          valueAt(reach, f)
        ),
      ),
    );

    tr(
      cluster.id,
      "scaleY",
      sampled((f) =>
        1 -
        0.035 * Math.abs(valueAt(impulse, f)),
      ),
    );
  }

  const individualLeaves = [
    ["panda-leaf-tip", -5, 6.4, 6],
    ["panda-leaf-upper-left", -67, -5.2, 8],
    ["panda-leaf-upper-right", 49, 5.4, 7],
    ["panda-leaf-middle-long", 69, 5.2, 5],
    ["panda-leaf-middle-short", 29, -3.8, 6],
    ["panda-leaf-lower-long", -76, -4.2, 4],
    ["panda-leaf-lower-short", -35, 3.0, 5],
  ] as const;

  for (
    const [id, base, amplitude, lag]
    of individualLeaves
  ) {
    tr(
      id,
      "rotation",
      drive(
        delay(leafImpulse, lag),
        base,
        amplitude,
      ),
    );
  }

  // ==========================================================
  // 27. Subtle leaf bending
  //
  // All vertex tracks pass through deform(), which selects
  // the supported handle property for each actual vertex kind.
  // ==========================================================

  const bendingLeaves = [
    {
      id: "panda-leaf-upper-left-blade",
      length: 36,
      amount: 3.1,
      lag: 8,
    },
    {
      id: "panda-leaf-middle-long-blade",
      length: 38,
      amount: -3.0,
      lag: 6,
    },
    {
      id: "panda-leaf-lower-long-blade",
      length: 30,
      amount: 1.8,
      lag: 5,
    },
  ];

  for (const leafSpec of bendingLeaves) {
    const keys = delay(
      leafImpulse,
      leafSpec.lag,
    );

    const leafGroupId = leafSpec.id.replace(
      /-blade$/,
      "",
    );

    const parts = [
      `${leafGroupId}-blade`,
      `${leafGroupId}-fold`,
      `${leafGroupId}-vein`,
      `${leafGroupId}-edge-glint`,
    ];

    for (const id of parts) {
      deform(
        id,
        (f) => valueAt(keys, f),
        (p, amount) => {
          const u = clamp(
            -p.y / leafSpec.length,
            0,
            1,
          );

          const a = leafSpec.amount * amount;

          return {
            dx: a * u * u,
            dy: 0,
            jxx: 1,
            jxy: -2 * a * u / leafSpec.length,
            jyx: 0,
            jyy: 1,
          };
        },
      );
    }
  }

  // ==========================================================
  // 28. Chewing and facial compression
  // ==========================================================

  tr(
    "panda-jaw",
    "y",
    sampled((f) =>
      21 +
      1.8 * openStrength(f) -
      0.8 * biteStrength(f),
    ),
  );

  tr(
    "panda-jaw",
    "scaleX",
    sampled((f) =>
      1 +
      0.075 * biteStrength(f) +
      0.025 * joyAt(f),
    ),
  );

  tr(
    "panda-jaw",
    "scaleY",
    sampled((f) =>
      1 +
      0.065 * openStrength(f) -
      0.045 * biteStrength(f),
    ),
  );

  tr(
    "panda-mouth",
    "scaleY",
    sampled((f) =>
      Math.max(
        0.10,
        0.32 +
        0.95 * openStrength(f) -
        0.22 * biteStrength(f),
      ),
    ),
  );

  tr(
    "panda-mouth",
    "scaleX",
    sampled((f) =>
      1 -
      0.10 * openStrength(f) +
      0.08 * biteStrength(f) +
      0.045 * joyAt(f),
    ),
  );

  tr(
    "panda-mouth",
    "rotation",
    sampled((f) =>
      3.0 * openStrength(f) -
      2.0 * biteStrength(f),
    ),
  );

  tr(
    "panda-mouth-tongue",
    "opacity",
    sampled((f) =>
      0.78 +
      0.18 * openStrength(f) -
      0.45 * biteStrength(f),
    ),
  );

  tr(
    "panda-upper-teeth",
    "opacity",
    sampled((f) =>
      0.74 +
      0.24 * openStrength(f) -
      0.25 * biteStrength(f),
    ),
  );

  tr(
    "panda-nose",
    "scaleX",
    sampled((f) =>
      1 +
      0.040 * biteStrength(f) -
      0.012 * openStrength(f),
    ),
  );

  tr(
    "panda-nose",
    "scaleY",
    sampled((f) =>
      1 -
      0.055 * biteStrength(f),
    ),
  );

  tr(
    "panda-nose-glint",
    "scaleX",
    sampled((f) =>
      1 +
      0.040 * biteStrength(f),
    ),
  );

  // ==========================================================
  // 29. Smile curvature
  // ==========================================================

  for (const [suffix, side] of sides) {
    const smileMotion = (f: number): number =>
      0.72 * joyAt(f) +
      0.28 * biteStrength(f);

    deform(
      `panda-smile-${suffix}`,
      smileMotion,
      (p, amount) => {
        const u = clamp(
          Math.abs(p.x) / 14,
          0,
          1,
        );

        const w = smootherStep(u);

        const d =
          u > 0 && u < 1
            ? side *
              30 * u * u * (u - 1) * (u - 1) / 14
            : 0;

        return {
          dx: side * 1.5 * amount * w,
          dy: -2.6 * amount * w,
          jxx: 1 + side * 1.5 * amount * d,
          jxy: 0,
          jyx: -2.6 * amount * d,
          jyy: 1,
        };
      },
    );

    tr(
      `panda-smile-dimple-${suffix}`,
      "x",
      sampled((f) =>
        side * (
          14 + 1.5 * smileMotion(f)
        ),
      ),
    );

    tr(
      `panda-smile-dimple-${suffix}`,
      "y",
      sampled((f) =>
        3.5 - 2.6 * smileMotion(f),
      ),
    );

    tr(
      `panda-smile-dimple-${suffix}`,
      "opacity",
      sampled((f) =>
        0.58 + 0.24 * smileMotion(f),
      ),
    );
  }

  // ==========================================================
  // 30. Cheek acting
  // ==========================================================

  for (const [suffix, side] of sides) {
    const lag = suffix === "L" ? 1 : 2;

    const cheek = `panda-cheek-${suffix}`;

    const cheekMotion = (f: number): number =>
      biteStrength(
        Math.max(0, f - lag),
      );

    tr(
      cheek,
      "x",
      sampled((f) =>
        side * (
          39 +
          1.2 * cheekMotion(f) -
          0.65 * joyAt(f)
        ),
      ),
    );

    tr(
      cheek,
      "y",
      sampled((f) =>
        24 -
        1.5 * cheekMotion(f) -
        1.8 * joyAt(f),
      ),
    );

    tr(
      cheek,
      "scaleX",
      sampled((f) =>
        1 +
        0.13 * cheekMotion(f) +
        0.06 * joyAt(f),
      ),
    );

    tr(
      cheek,
      "scaleY",
      sampled((f) =>
        1 -
        0.08 * cheekMotion(f) +
        0.025 * joyAt(f),
      ),
    );

    tr(
      cheek,
      "rotation",
      sampled((f) =>
        -side * 3.8 * joyAt(f),
      ),
    );

    tr(
      `panda-cheek-core-${suffix}`,
      "opacity",
      sampled((f) =>
        0.72 +
        0.12 * cheekMotion(f) +
        0.10 * joyAt(f),
      ),
    );

    tr(
      `panda-cheek-halo-${suffix}`,
      "opacity",
      sampled((f) =>
        0.67 + 0.20 * joyAt(f),
      ),
    );

    tr(
      `panda-cheek-glint-${suffix}`,
      "opacity",
      sampled((f) =>
        0.72 + 0.14 * joyAt(f),
      ),
    );
  }

  // ==========================================================
  // 31. Blinking
  // ==========================================================

  const blink: Key[] = [
    [0, 1],

    [26, 1, E.close],
    [29, 0.48, E.close],
    [31, 0.045, E.hold],
    [33, 0.045, E.open],
    [37, 0.78, E.settle],
    [41, 1],

    [94, 1, E.close],
    [97, 0.42, E.close],
    [99, 0.045, E.hold],
    [101, 0.045, E.open],
    [106, 0.83],
    [110, 1],

    [140, 1, E.close],
    [143, 0.48, E.close],
    [146, 0.045, E.hold],
    [148, 0.045, E.open],
    [153, 0.82],
    [158, 1],

    [185, 1, E.soft],
    [191, 0.32, E.close],
    [195, 0.045, E.hold],
    [205, 0.045, E.open],
    [212, 0.60],
    [219, 1],

    [236, 1, E.close],
    [239, 0.045, E.hold],
    [241, 0.045, E.open],
    [246, 1],

    [251, 1, E.close],
    [254, 0.045, E.hold],
    [256, 0.045, E.open],
    [262, 1],

    [END, 1],
  ];

  for (const [suffix, side] of sides) {
    const blinkKeys =
      suffix === "L"
        ? blink
        : delay(blink, 1);

    const eye = `panda-eye-${suffix}`;
    const lid = `panda-lid-${suffix}`;

    const eyeOpening = (f: number): number => {
      const normalBlink = valueAt(
        blinkKeys,
        f,
      );

      const emotionalOpening =
        1 -
        0.20 * joyAt(f) -
        0.12 * biteStrength(f) +
        0.045 * openStrength(f);

      return Math.max(
        0.045,
        normalBlink * emotionalOpening,
      );
    };

    const visibility = (f: number): number =>
      smootherStep(
        (eyeOpening(f) - 0.045) / 0.18,
      );

    tr(
      eye,
      "scaleY",
      sampled(eyeOpening),
    );

    tr(
      eye,
      "scaleX",
      sampled((f) =>
        1 +
        0.025 * (1 - eyeOpening(f)) +
        0.025 * joyAt(f),
      ),
    );

    tr(
      eye,
      "opacity",
      sampled(visibility),
    );

    tr(
      lid,
      "opacity",
      sampled((f) =>
        1 - visibility(f),
      ),
    );

    tr(
      eye,
      "y",
      sampled((f) =>
        -2 -
        0.85 * joyAt(f) +
        0.45 * biteStrength(f),
      ),
    );

    tr(
      lid,
      "y",
      sampled((f) =>
        -2 -
        0.85 * joyAt(f) +
        0.45 * biteStrength(f),
      ),
    );

    deform(
      `panda-closed-lid-${suffix}`,
      joyAt,
      (p, amount) => {
        const u = clamp(
          p.x / 9.5,
          -1,
          1,
        );

        const q = Math.max(
          0,
          1 - u * u,
        );

        const w = q * q;

        const derivative =
          Math.abs(u) >= 1
            ? 0
            : -4 * u * q / 9.5;

        return {
          dx: 0,
          dy: -6.0 * amount * w,
          jxx: 1,
          jxy: 0,
          jyx: -6.0 * amount * derivative,
          jyy: 1,
        };
      },
    );

    tr(
      `panda-patch-${suffix}`,
      "rotation",
      sampled((f) =>
        side * -18 -
        side * 1.6 * joyAt(f),
      ),
    );
  }

  // ==========================================================
  // 32. Eye direction
  // ==========================================================

  const gaze: Key[] = [
    [0, 0],
    [36, 0],
    [43, 0.80, E.settle],
    [54, 1],
    [88, 0.72],
    [112, 0.84],
    [137, 0.12],
    [154, -0.36],
    [166, 0.05],
    [176, 0.92, E.settle],
    [201, 0.74],
    [223, 0.38],
    [247, -0.10],
    [263, 0],
    [END, 0],
  ];

  for (const [suffix, side] of sides) {
    const eyeGaze = `panda-gaze-${suffix}`;

    const gazeKeys =
      suffix === "L"
        ? gaze
        : delay(gaze, 1);

    tr(
      eyeGaze,
      "x",
      sampled((f) =>
        1.2 +
        1.45 * valueAt(gazeKeys, f) -
        side * 0.32 * valueAt(reach, f),
      ),
    );

    tr(
      eyeGaze,
      "y",
      sampled((f) =>
        1.2 +
        1.25 * valueAt(reach, f) -
        0.60 * joyAt(f),
      ),
    );

    tr(
      eyeGaze,
      "scaleX",
      sampled((f) =>
        1 + 0.025 * joyAt(f),
      ),
    );

    tr(
      eyeGaze,
      "scaleY",
      sampled((f) =>
        1 + 0.025 * joyAt(f),
      ),
    );

    tr(
      `panda-brow-${suffix}`,
      "y",
      sampled((f) =>
        -29 -
        1.5 * valueAt(gazeKeys, f) +
        1.6 * joyAt(f),
      ),
    );

    tr(
      `panda-brow-${suffix}`,
      "rotation",
      sampled((f) =>
        side * 5.0 * joyAt(f) -
        side * 2.6 * valueAt(gazeKeys, f),
      ),
    );
  }

  // ==========================================================
  // 33. Playback speed
  //
  // Preserve 240–300 frames at 60 fps.
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(END / safeSpeed),
    240,
    300,
  );

  function remapTrack(track: TrackSpec): void {
    const source: Key[] = track.keyframes.map(
      (k) => [
        k.frame,
        k.value!,
        k.easing,
      ],
    );

    if (duration === END) return;

    const frames = new Map<number, Key>();

    for (const key of source) {
      const frame = clamp(
        Math.round(key[0] * duration / END),
        0,
        duration,
      );

      frames.set(frame, [
        frame,
        key[1],
        key[2],
      ]);
    }

    const ordered = [...frames.values()]
      .sort((a, b) => a[0] - b[0]);

    if (ordered.length !== source.length) {
      for (const key of ordered) {
        key[1] = valueAt(
          source,
          key[0] * END / duration,
        );

        key[2] = E.linear;
      }
    }

    ordered[0]![0] = 0;
    ordered[0]![1] = source[0]![1];

    ordered[ordered.length - 1]![0] = duration;
    ordered[ordered.length - 1]![1] = source[0]![1];

    track.keyframes = ordered.map(
      ([frame, value, easing]) => ({
        frame,
        value,
        easing: easing ?? E.smooth,
      }),
    );
  }

  for (const track of tracks) {
    remapTrack(track);
  }

  // ==========================================================
  // 34. Geometry validation
  // ==========================================================

  const validParents = new Set<string>([
    "root",
    ...groups.map((group) => group.id),
    ...(scene.bones ?? []).map((bone) => bone.id),
  ]);

  function finite(
    value: number | undefined,
    name: string,
  ): void {
    if (
      value !== undefined &&
      !Number.isFinite(value)
    ) {
      throw new Error(
        `Panda: non-finite ${name}`,
      );
    }
  }

  function positive(
    value: number | undefined,
    name: string,
  ): void {
    finite(value, name);

    if (
      value !== undefined &&
      value <= 0
    ) {
      throw new Error(
        `Panda: non-positive ${name}`,
      );
    }
  }

  for (const spec of groupMap.values()) {
    if (
      spec.parent &&
      !validParents.has(spec.parent)
    ) {
      throw new Error(
        `Panda: unknown parent ${spec.id}:${spec.parent}`,
      );
    }

    if (spec.parent === spec.id) {
      throw new Error(
        `Panda: self-parent ${spec.id}`,
      );
    }

    finite(spec.x, `${spec.id}.x`);
    finite(spec.y, `${spec.id}.y`);
    finite(spec.rotation, `${spec.id}.rotation`);

    positive(spec.scaleX, `${spec.id}.scaleX`);
    positive(spec.scaleY, `${spec.id}.scaleY`);

    if (
      spec.opacity !== undefined &&
      (
        !Number.isFinite(spec.opacity) ||
        spec.opacity < 0 ||
        spec.opacity > 1
      )
    ) {
      throw new Error(
        `Panda: invalid opacity ${spec.id}`,
      );
    }
  }

  for (const spec of shapeMap.values()) {
    if (
      spec.parent &&
      !validParents.has(spec.parent)
    ) {
      throw new Error(
        `Panda: unknown shape parent ${spec.id}`,
      );
    }

    finite(spec.x, `${spec.id}.x`);
    finite(spec.y, `${spec.id}.y`);
    finite(spec.rotation, `${spec.id}.rotation`);

    positive(spec.scaleX, `${spec.id}.scaleX`);
    positive(spec.scaleY, `${spec.id}.scaleY`);

    if (
      spec.opacity !== undefined &&
      (
        !Number.isFinite(spec.opacity) ||
        spec.opacity < 0 ||
        spec.opacity > 1
      )
    ) {
      throw new Error(
        `Panda: invalid opacity ${spec.id}`,
      );
    }

    if (spec.stroke) {
      positive(
        spec.stroke.thickness,
        `${spec.id}.stroke.thickness`,
      );
    }

    if (spec.type === "ellipse") {
      if (
        spec.width === undefined ||
        spec.height === undefined
      ) {
        throw new Error(
          `Panda: missing ellipse dimensions ${spec.id}`,
        );
      }

      positive(
        spec.width,
        `${spec.id}.width`,
      );

      positive(
        spec.height,
        `${spec.id}.height`,
      );
    }

    if (spec.type !== "polygon") continue;

    const points = spec.points;

    if (
      !points ||
      points.length < (
        spec.closed === false ? 2 : 3
      )
    ) {
      throw new Error(
        `Panda: incomplete path ${spec.id}`,
      );
    }

    for (const p of points) {
      finite(
        p.x,
        `${spec.id}.point.x`,
      );

      finite(
        p.y,
        `${spec.id}.point.y`,
      );

      if (
        !p.cubic ||
        p.radius !== undefined
      ) {
        throw new Error(
          `Panda: expected cubic vertex ${spec.id}`,
        );
      }

      const c = p.cubic;

      finite(
        c.rotation,
        `${spec.id}.cubic.rotation`,
      );

      finite(
        c.inRotation,
        `${spec.id}.cubic.inRotation`,
      );

      const inD =
        c.inDistance ??
        c.distance ??
        0;

      const outD =
        c.outDistance ??
        c.distance ??
        0;

      if (
        !Number.isFinite(inD) ||
        !Number.isFinite(outD) ||
        inD < 0 ||
        outD < 0
      ) {
        throw new Error(
          `Panda: invalid cubic handle ${spec.id}`,
        );
      }
    }
  }

  // ==========================================================
  // 35. Animation validation
  //
  // FIX 4:
  //
  // Validate against the actual vertex kind, not a single
  // generic set of cubic properties.
  //
  // The original validation accepted inDistance/outDistance
  // even for vertices emitted as CubicMirroredVertex.
  // That allowed invalid tracks to reach the writer.
  // ==========================================================

  const trackIds = new Set<string>();

  for (const track of tracks) {
    const identity =
      `${track.target}:${track.property}`;

    if (trackIds.has(identity)) {
      throw new Error(
        `Panda: duplicate track ${identity}`,
      );
    }

    trackIds.add(identity);

    if (track.target.includes("#")) {
      const match =
        /^(.+)#p(\d+)_(\d+)$/.exec(
          track.target,
        );

      if (!match) {
        throw new Error(
          `Panda: invalid vertex target ${track.target}`,
        );
      }

      const shape = shapeMap.get(match[1]!);

      const subpathIndex = Number(match[2]);
      const pointIndex = Number(match[3]);

      if (!shape || shape.type !== "polygon") {
        throw new Error(
          `Panda: missing vertex shape ${track.target}`,
        );
      }

      const subpaths = shape.subpaths?.length
        ? shape.subpaths
        : shape.points
          ? [
              {
                closed: shape.closed,
                points: shape.points,
              },
            ]
          : [];

      const point =
        subpaths[subpathIndex]?.points[pointIndex];

      if (!point) {
        throw new Error(
          `Panda: missing path vertex ${track.target}`,
        );
      }

      const kind = vertexKind(point);

      const allowed = VERTEX_PROPERTIES[kind];

      if (!allowed.has(track.property)) {
        throw new Error(
          `Panda: vertex '${track.target}' ` +
          `(${kind}) does not support property ` +
          `'${track.property}'. Allowed: ` +
          [...allowed].join(", "),
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(
        `Panda: missing track target ${track.target}`,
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
        `Panda: discontinuous loop ${identity}`,
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;
      const v = key.value;

      if (
        !Number.isSafeInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration ||
        v === undefined ||
        !Number.isFinite(v)
      ) {
        throw new Error(
          `Panda: invalid keyframe ${identity}`,
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1]!.frame
      ) {
        throw new Error(
          `Panda: unordered keyframes ${identity}`,
        );
      }

      if (
        track.property === "opacity" &&
        (v < 0 || v > 1)
      ) {
        throw new Error(
          `Panda: opacity out of range ${identity}`,
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY"
        ) &&
        v <= 0
      ) {
        throw new Error(
          `Panda: non-positive scale ${identity}`,
        );
      }

      // Mirrored handle distances require the same
      // non-negative validation as asymmetric handles.

      if (
        (
          track.property === "distance" ||
          track.property === "inDistance" ||
          track.property === "outDistance" ||
          track.property === "radius"
        ) &&
        v < 0
      ) {
        throw new Error(
          `Panda: negative handle or radius ${identity}`,
        );
      }

      if (Array.isArray(key.easing)) {
        const e = key.easing;

        if (
          e.length !== 4 ||
          e.some((n) => !Number.isFinite(n)) ||
          e[0] < 0 ||
          e[0] > 1 ||
          e[2] < 0 ||
          e[2] > 1
        ) {
          throw new Error(
            `Panda: invalid easing ${identity}`,
          );
        }
      }
    }
  }

  // ==========================================================
  // 36. Register the complete loop
  // ==========================================================

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
