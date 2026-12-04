// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// ミルクティー色の毛並み、長く柔らかい耳、丸い頬、
// 大きな後ろ足、ミント色のリボンを持つ座り姿のうさぎ。
//
// 基準尺: 288 frames / 60 fps / loop.
//
// 修正:
// - 頂点参照を shapeId#p{subpathIndex}_{pointIndex} に統一。
// - 頂点トラック登録前に shape、subpath、point の存在を検証。
// - 頂点アニメーションの property を許可された5種類に制限。
// - 造形、配色、キーフレームの値は前回版を維持。

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];

type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;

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

type Vertex = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance?: number,
];

const END = 288;

const E = {
  smooth: [0.42, 0, 0.58, 1] as Ease,
  settle: [0.18, 0.75, 0.28, 1] as Ease,
  anticipate: [0.55, 0, 0.82, 0.48] as Ease,
  launch: [0.18, 0.65, 0.42, 1] as Ease,
  fall: [0.48, 0, 0.88, 0.62] as Ease,
  close: [0.48, 0, 0.85, 0.65] as Ease,
  open: [0.12, 0.68, 0.32, 1] as Ease,
  linear: "linear" as Ease,
};

const VERTEX_PROPERTIES: ReadonlySet<string> = new Set([
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance",
]);

function mix(a: string, b: string, t: number): string {
  const parse = (color: string): number[] =>
    [1, 3, 5].map((i) =>
      Number.parseInt(color.slice(i, i + 2), 16),
    );

  const aa = parse(a);
  const bb = parse(b);
  const u = Math.max(0, Math.min(1, t));

  return (
    "#" +
    aa
      .map((v, i) =>
        Math.round(v + (bb[i]! - v) * u)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function smooth(vertices: readonly Vertex[]): Point[] {
  return vertices.map(
    ([x, y, rotation, inDistance, outDistance]) => ({
      x,
      y,
      cubic: {
        rotation,
        inDistance,
        outDistance: outDistance ?? inDistance,
      },
    }),
  );
}

function mirrorX(points: readonly Point[]): Point[] {
  return points.map((p) => ({
    x: -p.x,
    y: p.y,
    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic,
            rotation: 180 - p.cubic.rotation,
          },
        }
      : {}),
  }));
}

function linear(
  a: string,
  b: string,
  width: number,
  height: number,
  middle?: string,
): Gradient {
  return {
    type: "linear",
    start: {
      x: -width * 0.34,
      y: -height * 0.46,
    },
    end: {
      x: width * 0.32,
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
// Vertex target resolution
//
// points を持つ通常の polygon は subpathIndex = 0。
// subpaths を持つ複合パスは各 subpath の実インデックスを使用。
// 存在しない輪郭・頂点には参照を生成しない。
// ------------------------------------------------------------

function getPathSubpaths(
  shape: ShapeSpec,
): readonly (readonly Point[])[] {
  if (shape.type !== "polygon") {
    return [];
  }

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map((subpath) => subpath.points);
  }

  if (Array.isArray(shape.points)) {
    return [shape.points];
  }

  return [];
}

function resolveVertex(
  shape: ShapeSpec | undefined,
  subpathIndex: number,
  pointIndex: number,
): Point | undefined {
  if (!shape || shape.type !== "polygon") {
    return undefined;
  }

  if (
    !Number.isSafeInteger(subpathIndex) ||
    !Number.isSafeInteger(pointIndex) ||
    subpathIndex < 0 ||
    pointIndex < 0
  ) {
    return undefined;
  }

  const subpaths = getPathSubpaths(shape);

  if (subpathIndex >= subpaths.length) {
    return undefined;
  }

  const points = subpaths[subpathIndex];

  if (!points || pointIndex >= points.length) {
    return undefined;
  }

  const point = points[pointIndex];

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
  if (!VERTEX_PROPERTIES.has(property)) {
    return false;
  }

  if (property === "x" || property === "y") {
    return true;
  }

  if (!point.cubic) {
    return false;
  }

  switch (property) {
    case "rotation":
      return (
        point.cubic.inRotation === undefined &&
        Number.isFinite(point.cubic.rotation)
      );

    case "inDistance":
      return Number.isFinite(
        point.cubic.inDistance ?? point.cubic.distance,
      );

    case "outDistance":
      return Number.isFinite(
        point.cubic.outDistance ?? point.cubic.distance,
      );

    default:
      return false;
  }
}

function makeVertexTarget(
  shape: ShapeSpec | undefined,
  subpathIndex: number,
  pointIndex: number,
  property: VertexProperty,
): string | undefined {
  if (!shape || !shape.id || shape.id.includes("#")) {
    return undefined;
  }

  const point = resolveVertex(
    shape,
    subpathIndex,
    pointIndex,
  );

  if (!point || !supportsVertexProperty(point, property)) {
    return undefined;
  }

  return `${shape.id}#p${subpathIndex}_${pointIndex}`;
}

function isValidVertexTrack(
  shapes: readonly ShapeSpec[],
  target: string,
  property: TrackSpec["property"],
): boolean {
  const match = /^([^#]+)#p(\d+)_(\d+)$/.exec(target);

  if (!match) {
    return false;
  }

  if (!VERTEX_PROPERTIES.has(property)) {
    return false;
  }

  const shapeId = match[1]!;
  const subpathIndex = Number(match[2]);
  const pointIndex = Number(match[3]);

  const shape = shapes.find((s) => s.id === shapeId);

  const point = resolveVertex(
    shape,
    subpathIndex,
    pointIndex,
  );

  return (
    point !== undefined &&
    supportsVertexProperty(point, property)
  );
}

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

  const isDark = theme === "dark";

  // ----------------------------------------------------------
  // 01. Art direction
  // ----------------------------------------------------------

  const C = {
    ink: isDark ? "#443148" : "#49343E",
    inkSoft: isDark ? "#795565" : "#89636A",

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

    shadow: isDark ? "#100B18" : "#856476",
  };

  const accent =
    typeof pal.accent === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(pal.accent)
      ? mix(C.ribbon, pal.accent, 0.12)
      : C.ribbon;

  const W = {
    outer: 3.0,
    inner: 2.1,
    face: 1.7,
    detail: 1.15,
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
  // 02. Hierarchy
  // ----------------------------------------------------------

  g("bunny-shadow", "root", 0, 105);

  g("bunny-hop", "root", -3, 103);
  g("bunny-tail", "bunny-hop", 48, -45);
  g("bunny-body", "bunny-hop", 0, -42);

  g("bunny-foot-L", "bunny-hop", -29, -9);
  g("bunny-foot-R", "bunny-hop", 29, -9);

  g("bunny-head", "bunny-hop", -3, -101);

  g("bunny-ear-R", "bunny-head", 25, -35, {
    rotation: 16,
  });

  g("bunny-ear-L", "bunny-head", -25, -35, {
    rotation: -13,
  });

  g("bunny-eye-L", "bunny-head", -23, 0);
  g("bunny-eye-R", "bunny-head", 23, 0);

  g("bunny-sniff", "bunny-head", 0, 19);
  g("bunny-nose", "bunny-sniff", 0, -3);

  g("bunny-whiskers-L", "bunny-head", -34, 18);
  g("bunny-whiskers-R", "bunny-head", 34, 18);

  g("bunny-paw-L", "bunny-body", -25, -6, {
    rotation: 9,
  });

  g("bunny-paw-R", "bunny-body", 25, -6, {
    rotation: -9,
  });

  g("bunny-ribbon", "bunny-hop", 0, -65);
  g("bunny-ribbon-tail", "bunny-ribbon", 5, 4);

  // ----------------------------------------------------------
  // 03. Ground shadow
  // ----------------------------------------------------------

  oval(
    "bunny-shadow-wide",
    "bunny-shadow",
    0, 0, 150, 19,
    C.shadow,
    { opacity: isDark ? 0.17 : 0.14 },
  );

  oval(
    "bunny-shadow-mid",
    "bunny-shadow",
    0, 0, 118, 12,
    C.shadow,
    { opacity: isDark ? 0.22 : 0.13 },
  );

  oval(
    "bunny-shadow-contact",
    "bunny-shadow",
    0, -2, 86, 7,
    C.shadow,
    { opacity: isDark ? 0.32 : 0.21 },
  );

  // ----------------------------------------------------------
  // 04. Cotton tail
  // ----------------------------------------------------------

  const tailPoints = smooth([
    [-18, 7, -108, 7, 7],
    [-15, -10, -48, 7, 8],
    [-4, -19, 2, 7, 7],
    [9, -15, -12, 4, 5],
    [21, -10, 65, 7, 7],
    [23, 4, 115, 7, 7],
    [14, 15, 155, 6, 6],
    [0, 18, 180, 8, 8],
  ]);

  path(
    "bunny-tail-silhouette",
    "bunny-tail",
    0, 0,
    tailPoints,
    C.cream,
    {
      fill: {
        gradient: linear(
          C.creamLight,
          C.furDark,
          44, 40,
          C.cream,
        ),
      },
      stroke: stroke(),
    },
  );

  path(
    "bunny-tail-light",
    "bunny-tail",
    -2, -3,
    smooth([
      [-12, 1, -90, 5],
      [-7, -10, -25, 5],
      [4, -10, 35, 6],
      [10, -3, 95, 5],
      [4, 4, 170, 5],
      [-6, 6, 205, 5],
    ]),
    C.creamLight,
    { opacity: 0.84 },
  );

  line(
    "bunny-tail-fold",
    "bunny-tail",
    0, 0,
    smooth([
      [11, 5, 105, 0, 4],
      [6, 11, 160, 4],
      [-1, 12, 190, 3, 0],
    ]),
    C.furDeep,
    W.detail,
    0.5,
  );

  // ----------------------------------------------------------
  // 05. Body
  // ----------------------------------------------------------

  const bodyPoints = smooth([
    [0, -37, 0, 20, 19],
    [31, -25, 48, 14, 17],
    [47, 2, 84, 17, 17],
    [45, 24, 125, 12, 14],
    [23, 36, 166, 13, 15],
    [-8, 37, 183, 18, 16],
    [-37, 29, 220, 12, 15],
    [-48, 7, 270, 15, 16],
    [-34, -24, 315, 14, 16],
  ]);

  path(
    "bunny-body-silhouette",
    "bunny-body",
    0, 0,
    bodyPoints,
    C.fur,
    {
      fill: {
        gradient: linear(
          C.furLight,
          C.furDark,
          98, 76,
          C.fur,
        ),
      },
      stroke: stroke(),
    },
  );

  path(
    "bunny-body-underpaint",
    "bunny-body",
    0, 0,
    smooth([
      [39, -8, 82, 6, 10],
      [43, 16, 120, 11],
      [23, 31, 165, 13],
      [-12, 33, 185, 15],
      [-35, 25, 229, 8],
      [-20, 22, -10, 7],
      [9, 17, -25, 12],
      [29, 5, -48, 11],
    ]),
    C.furDeep,
    { opacity: 0.22 },
  );

  const bellyPoints = smooth([
    [-2, -21, 0, 13, 13],
    [20, -12, 56, 10, 10],
    [27, 7, 92, 10, 12],
    [17, 25, 145, 10, 11],
    [-3, 30, 180, 12, 12],
    [-23, 21, 230, 10, 10],
    [-28, 3, 276, 11, 10],
    [-19, -13, 320, 10, 11],
  ]);

  path(
    "bunny-belly",
    "bunny-body",
    0, 0,
    bellyPoints,
    C.cream,
    {
      fill: {
        gradient: linear(
          C.creamLight,
          C.creamShadow,
          58, 54,
          C.cream,
        ),
      },
    },
  );

  path(
    "bunny-belly-light",
    "bunny-body",
    -5, -4,
    smooth([
      [-15, 0, -85, 5, 8],
      [-6, -13, -15, 7],
      [9, -9, 50, 8],
      [11, 3, 100, 6],
      [3, 9, 160, 7],
      [-10, 9, 215, 6],
    ]),
    C.creamLight,
    { opacity: 0.55 },
  );

  // ----------------------------------------------------------
  // 06. Haunches
  // ----------------------------------------------------------

  const haunch = smooth([
    [0, -17, 5, 12, 11],
    [18, -9, 55, 9, 10],
    [22, 8, 105, 9, 9],
    [9, 20, 165, 10, 10],
    [-9, 18, 211, 10, 9],
    [-20, 4, 275, 10, 9],
    [-14, -10, 323, 8, 9],
  ]);

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    path(
      `bunny-haunch-${suffix}`,
      "bunny-body",
      side * 29, 14,
      side < 0 ? mirrorX(haunch) : haunch,
      C.fur,
      {
        rotation: side * 12,
        fill: {
          gradient: linear(
            C.furLight,
            C.furDark,
            44, 40,
            C.furMid,
          ),
        },
        stroke: stroke(W.inner),
      },
    );

    oval(
      `bunny-haunch-glow-${suffix}`,
      "bunny-body",
      side * 31 - 3, 8,
      17, 8,
      C.furLight,
      {
        opacity: 0.48,
        rotation: side * 23,
      },
    );
  }

  // ----------------------------------------------------------
  // 07. Large hind feet
  // ----------------------------------------------------------

  const footPoints = smooth([
    [-25, -3, -75, 5, 7],
    [-16, -11, -20, 8, 9],
    [4, -12, 8, 10, 10],
    [22, -5, 50, 8, 8],
    [25, 5, 111, 6, 7],
    [12, 11, 174, 10, 10],
    [-10, 11, 186, 10, 9],
    [-23, 6, 230, 7, 6],
  ]);

  const footLightPoints = smooth([
    [-16, -3, -45, 4, 6],
    [-3, -7, 0, 7],
    [12, -5, 26, 6],
    [17, 0, 110, 4],
    [6, 3, 175, 7],
    [-10, 3, 190, 7],
  ]);

  for (const suffix of ["L", "R"] as const) {
    const parent = `bunny-foot-${suffix}`;
    const side = suffix === "L" ? -1 : 1;

    path(
      `bunny-foot-silhouette-${suffix}`,
      parent,
      0, 0,
      side < 0 ? mirrorX(footPoints) : footPoints,
      C.fur,
      {
        fill: {
          gradient: linear(
            C.creamLight,
            C.furDark,
            52, 24,
            C.fur,
          ),
        },
        stroke: stroke(),
      },
    );

    path(
      `bunny-foot-highlight-${suffix}`,
      parent,
      -3, -1,
      footLightPoints,
      C.furLight,
      { opacity: 0.74 },
    );

    for (let i = 0; i < 2; i++) {
      const dx = side * (8 + i * 7);

      line(
        `bunny-foot-toe-${suffix}-${i}`,
        parent,
        dx, 5,
        smooth([
          [0, -3, 93, 0, 2],
          [-0.5 * side, 2, 100, 2, 0],
        ]),
        C.inkSoft,
        W.detail,
        0.85,
      );
    }
  }

  // ----------------------------------------------------------
  // 08. Long ears
  // ----------------------------------------------------------

  const earL = smooth([
    [-12, 7, -112, 7, 11],
    [-17, -20, -96, 15, 16],
    [-17, -47, -79, 15, 14],
    [-10, -67, -42, 9, 8],
    [2, -72, 12, 8, 8],
    [13, -58, 67, 12, 14],
    [16, -32, 96, 14, 13],
    [11, -7, 117, 13, 8],
    [3, 10, 177, 7, 7],
  ]);

  const earR = smooth([
    [-11, 8, -110, 7, 10],
    [-16, -17, -96, 13, 14],
    [-15, -39, -77, 13, 12],
    [-8, -57, -40, 9, 8],
    [4, -61, 20, 8, 8],
    [15, -48, 70, 11, 12],
    [17, -26, 98, 13, 12],
    [11, -5, 120, 10, 9],
    [2, 10, 180, 7, 7],
  ]);

  const innerL = smooth([
    [-5, 0, -115, 4, 7],
    [-10, -22, -96, 12, 12],
    [-9, -44, -83, 12, 10],
    [-4, -59, -43, 7, 6],
    [3, -62, 15, 5, 6],
    [8, -50, 73, 9, 11],
    [9, -29, 100, 12, 10],
    [5, -10, 113, 9, 6],
    [0, 2, 180, 4, 4],
  ]);

  const innerR = smooth([
    [-4, 0, -110, 4, 6],
    [-9, -19, -97, 10, 11],
    [-8, -37, -78, 11, 9],
    [-2, -50, -38, 6, 5],
    [5, -51, 25, 5, 5],
    [10, -39, 75, 8, 10],
    [10, -20, 101, 10, 9],
    [5, -5, 122, 7, 6],
    [0, 2, 175, 4, 4],
  ]);

  for (const suffix of ["R", "L"] as const) {
    const parent = `bunny-ear-${suffix}`;
    const isLeft = suffix === "L";

    const outerPoints = isLeft ? earL : earR;
    const innerPoints = isLeft ? innerL : innerR;
    const h = isLeft ? 82 : 71;
    const innerH = isLeft ? 64 : 53;
    const tipY = isLeft ? -65 : -54;

    path(
      `bunny-ear-silhouette-${suffix}`,
      parent,
      0, 0,
      outerPoints,
      C.fur,
      {
        fill: {
          gradient: linear(
            C.furLight,
            C.furDark,
            36, h,
            C.fur,
          ),
        },
        stroke: stroke(),
      },
    );

    path(
      `bunny-ear-inner-${suffix}`,
      parent,
      0, 0,
      innerPoints,
      C.pink,
      {
        fill: {
          gradient: linear(
            C.pinkLight,
            C.pinkDeep,
            20, innerH,
            C.pink,
          ),
        },
        stroke: stroke(W.detail, C.furDeep),
      },
    );

    path(
      `bunny-ear-rim-light-${suffix}`,
      parent,
      0, 0,
      smooth([
        [-12, -12, -102, 3, 10],
        [-13, -34, -93, 12, 11],
        [-9, tipY + 8, -58, 8, 5],
        [-4, tipY + 2, -15, 4, 4],
        [-6, tipY + 14, 105, 6, 9],
        [-9, -33, 93, 11, 10],
        [-9, -15, 80, 8, 4],
      ]),
      C.creamLight,
      { opacity: 0.74 },
    );

    path(
      `bunny-ear-inner-glow-${suffix}`,
      parent,
      0, 0,
      smooth([
        [-4, tipY + 13, -70, 4, 4],
        [0, tipY + 8, 0, 4],
        [4, tipY + 14, 76, 4, 7],
        [4, -26, 93, 9, 8],
        [1, -18, 151, 4, 4],
        [-3, -25, -92, 7, 7],
      ]),
      C.pinkLight,
      { opacity: 0.67 },
    );

    line(
      `bunny-ear-fold-${suffix}`,
      parent,
      0, 0,
      smooth([
        [-6, -12, 65, 0, 5],
        [-1, -5, 36, 4],
        [4, -5, -15, 3, 0],
      ]),
      C.pinkDeep,
      W.detail,
      0.63,
    );
  }

  // ----------------------------------------------------------
  // 09. Head silhouette
  // ----------------------------------------------------------

  const headPoints = smooth([
    [0, -43, 0, 23, 23],
    [34, -32, 42, 17, 18],
    [51, -9, 76, 15, 15],
    [56, 13, 109, 12, 13],
    [40, 32, 148, 14, 15],
    [13, 39, 177, 17, 16],
    [-15, 38, 190, 15, 15],
    [-43, 29, 220, 15, 13],
    [-57, 10, 266, 13, 14],
    [-51, -13, 304, 15, 16],
    [-31, -34, 334, 16, 17],
  ]);

  path(
    "bunny-head-silhouette",
    "bunny-head",
    0, 0,
    headPoints,
    C.fur,
    {
      fill: {
        gradient: linear(
          C.furLight,
          C.furDark,
          116, 86,
          C.fur,
        ),
      },
      stroke: stroke(),
    },
  );

  path(
    "bunny-head-lower-shade",
    "bunny-head",
    0, 0,
    smooth([
      [50, 2, 94, 7, 11],
      [47, 21, 137, 10, 12],
      [26, 32, 165, 14],
      [0, 35, 183, 15],
      [-28, 29, 206, 14],
      [-46, 18, 247, 9],
      [-30, 23, 12, 8],
      [0, 27, 0, 16],
      [29, 18, -30, 14],
    ]),
    C.furDeep,
    { opacity: 0.18 },
  );

  path(
    "bunny-forehead-light",
    "bunny-head",
    -10, -25,
    smooth([
      [-29, 2, -67, 6, 8],
      [-15, -11, -22, 10, 11],
      [9, -12, 9, 11, 10],
      [25, -4, 50, 7, 5],
      [19, 4, 160, 7, 8],
      [-5, 5, 184, 13, 12],
      [-23, 9, 170, 7, 5],
    ]),
    C.creamLight,
    { opacity: 0.42 },
  );

  oval(
    "bunny-forehead-specular",
    "bunny-head",
    -23, -28,
    22, 7,
    C.creamLight,
    {
      opacity: 0.83,
      rotation: -18,
    },
  );

  oval(
    "bunny-forehead-specular-dot",
    "bunny-head",
    -7, -32,
    5, 3,
    C.creamLight,
    {
      opacity: 0.74,
      rotation: -13,
    },
  );

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const tuft = smooth([
      [0, 0, 155, 0, 4],
      [-6, 2, 180, 3],
      [-10, 1, 205, 2, 0],
    ]);

    line(
      `bunny-cheek-fur-${suffix}-0`,
      "bunny-head",
      side * 44, -9,
      side < 0 ? mirrorX(tuft) : tuft,
      C.furDeep,
      W.detail,
      0.42,
    );

    line(
      `bunny-cheek-fur-${suffix}-1`,
      "bunny-head",
      side * 47, -4,
      side < 0 ? mirrorX(tuft) : tuft,
      C.furDeep,
      W.detail,
      0.3,
    );
  }

  // ----------------------------------------------------------
  // 10. Face mask
  // ----------------------------------------------------------

  const maskPoints = smooth([
    [0, 10, -14, 11, 10],
    [20, 6, 0, 12, 12],
    [42, 13, 52, 10, 9],
    [39, 26, 138, 10, 11],
    [15, 34, 171, 15, 15],
    [-11, 34, 188, 15, 14],
    [-37, 27, 220, 11, 11],
    [-45, 15, 287, 9, 9],
    [-25, 6, 350, 12, 12],
  ]);

  path(
    "bunny-face-mask",
    "bunny-head",
    0, 0,
    maskPoints,
    C.cream,
    {
      fill: {
        gradient: linear(
          C.creamLight,
          C.creamShadow,
          92, 34,
          C.cream,
        ),
      },
    },
  );

  // ----------------------------------------------------------
  // 11. Cheeks
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    oval(
      `bunny-blush-halo-${suffix}`,
      "bunny-head",
      side * 39, 14,
      25, 16,
      C.blush,
      {
        opacity: 0.29,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-core-${suffix}`,
      "bunny-head",
      side * 39, 14,
      19, 9,
      C.blush,
      {
        fill: {
          gradient: radial(
            C.pink,
            C.blushLight,
            10,
          ),
        },
        opacity: 0.82,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-shine-${suffix}`,
      "bunny-head",
      side * 39 - 3, 11,
      9, 2.5,
      C.creamLight,
      {
        opacity: 0.66,
        rotation: -12,
      },
    );
  }

  // ----------------------------------------------------------
  // 12. Eyes
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `bunny-eye-${suffix}`;

    const browPoints = smooth([
      [-7, 2, -32, 0, 3],
      [-1, -1, -2, 4],
      [6, 1, 26, 3, 0],
    ]);

    line(
      `bunny-brow-${suffix}`,
      "bunny-head",
      side * 23, -16,
      side < 0 ? browPoints : mirrorX(browPoints),
      C.inkSoft,
      W.face,
      0.83,
    );

    oval(
      `bunny-eye-socket-${suffix}`,
      parent,
      0, 1,
      18, 25,
      C.furDeep,
      { opacity: 0.22 },
    );

    oval(
      `bunny-eye-white-${suffix}`,
      parent,
      0, 0,
      15.5, 22,
      C.creamLight,
      { stroke: stroke(W.detail, C.ink) },
    );

    oval(
      `bunny-eye-iris-${suffix}`,
      parent,
      -side * 0.8, 0.6,
      12.8, 19.5,
      C.eye,
      {
        fill: {
          gradient: linear(
            C.pupil,
            C.iris,
            13, 20,
            C.eye,
          ),
        },
      },
    );

    oval(
      `bunny-eye-pupil-${suffix}`,
      parent,
      -side * 1.0, -0.8,
      9.2, 14.6,
      C.pupil,
    );

    path(
      `bunny-eye-reflection-${suffix}`,
      parent,
      -side * 0.8, 5.5,
      smooth([
        [-4.6, -0.9, 32, 1, 2],
        [0, 1.2, 0, 2],
        [4.5, -0.9, -32, 2, 1],
        [3.1, 2.1, 145, 2],
        [0, 3.2, 180, 2],
        [-3.2, 2.1, 220, 2],
      ]),
      C.eyeBounce,
      { opacity: 0.48 },
    );

    oval(
      `bunny-eye-shine-main-${suffix}`,
      parent,
      -3.0, -4.7,
      5.0, 6.0,
      C.eyeLight,
      { rotation: -15 },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`,
      parent,
      3.0, 3.6,
      2.4, 2.8,
      C.eyeLight,
      { opacity: 0.92 },
    );

    line(
      `bunny-eye-upper-lid-${suffix}`,
      parent,
      0, 0,
      smooth([
        [-7.5, -2, -87, 0, 5],
        [-4.5, -9.3, -25, 4],
        [1, -10.6, 12, 4],
        [7.2, -4, 70, 4, 0],
      ]),
      C.ink,
      W.face,
    );
  }

  // ----------------------------------------------------------
  // 13. Muzzle, nose and mouth
  // ----------------------------------------------------------

  const muzzleL = smooth([
    [-2, -10, 0, 8, 8],
    [6, -3, 66, 7, 7],
    [4, 7, 138, 7, 7],
    [-8, 10, 180, 8, 8],
    [-17, 5, 250, 7, 6],
    [-16, -4, 310, 6, 7],
  ]);

  const muzzleR = mirrorX(muzzleL);

  oval(
    "bunny-chin-shade",
    "bunny-sniff",
    0, 10,
    32, 12,
    C.creamShadow,
    { opacity: 0.72 },
  );

  path(
    "bunny-mouth-interior",
    "bunny-sniff",
    0, 5,
    smooth([
      [-7, -2, -24, 3, 4],
      [0, -3, 0, 4],
      [7, -2, 38, 4, 3],
      [6, 5, 145, 3],
      [0, 7, 180, 4],
      [-6, 5, 215, 3],
    ]),
    C.ink,
  );

  path(
    "bunny-incisors",
    "bunny-sniff",
    0, 9,
    smooth([
      [-5, -4, -30, 1, 2],
      [0, -5, 0, 2],
      [5, -4, 65, 2],
      [4.5, 1, 130, 2],
      [0, 2, 180, 2],
      [-4.5, 1, 230, 2],
    ]),
    C.creamLight,
    { stroke: stroke(1.0, C.inkSoft) },
  );

  line(
    "bunny-incisors-divider",
    "bunny-sniff",
    0, 9,
    smooth([
      [0, -3, 90, 0, 2],
      [0, 1.5, 90, 2, 0],
    ]),
    C.inkSoft,
    0.95,
    0.85,
  );

  path(
    "bunny-muzzle-L",
    "bunny-sniff",
    -1.5, 0,
    muzzleL,
    C.creamLight,
    {
      fill: {
        gradient: linear(
          C.creamLight,
          C.creamShadow,
          24, 22,
          C.cream,
        ),
      },
    },
  );

  path(
    "bunny-muzzle-R",
    "bunny-sniff",
    1.5, 0,
    muzzleR,
    C.creamLight,
    {
      fill: {
        gradient: linear(
          C.creamLight,
          C.creamShadow,
          24, 22,
          C.cream,
        ),
      },
    },
  );

  const smileL = smooth([
    [0, 0, 96, 0, 3],
    [-3, 6, 144, 3],
    [-8, 7.2, 185, 3],
    [-13, 4.7, 220, 3, 0],
  ]);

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

  path(
    "bunny-nose-shape",
    "bunny-nose",
    0, 0,
    smooth([
      [-6.8, -2.3, -82, 2, 2],
      [-3.7, -5.1, 0, 2],
      [0, -4.1, 0, 1.5],
      [3.7, -5.1, 0, 2],
      [6.8, -2.3, 82, 2],
      [3.3, 2.6, 138, 2.5],
      [0, 4.2, 180, 2],
      [-3.3, 2.6, 222, 2.5],
    ]),
    C.nose,
    {
      fill: {
        gradient: linear(
          C.noseLight,
          C.noseDark,
          14, 10,
          C.nose,
        ),
      },
      stroke: stroke(W.detail, C.noseDark),
    },
  );

  oval(
    "bunny-nose-highlight",
    "bunny-nose",
    -2.1, -2.8,
    4.6, 2.2,
    "#FFE6E5",
    {
      opacity: 0.89,
      rotation: -14,
    },
  );

  for (const side of [-1, 1] as const) {
    const suffix = side < 0 ? "L" : "R";

    const freckles: Array<[number, number, number]> = [
      [9, -1, 1.6],
      [13, 1.5, 1.3],
      [8, 3.3, 1.1],
    ];

    freckles.forEach(([x, y, size], i) => {
      oval(
        `bunny-freckle-${suffix}-${i}`,
        "bunny-sniff",
        side * x, y,
        size, size,
        C.inkSoft,
        { opacity: 0.72 },
      );
    });
  }

  // ----------------------------------------------------------
  // 14. Whiskers
  // ----------------------------------------------------------

  const whiskerA = smooth([
    [0, 0, -12, 0, 5],
    [10, -2, -7, 5],
    [21, -2.5, 3, 5, 0],
  ]);

  const whiskerB = smooth([
    [0, 3, 12, 0, 4],
    [9, 5, 17, 4],
    [18, 8, 23, 5, 0],
  ]);

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `bunny-whiskers-${suffix}`;

    line(
      `bunny-whisker-upper-${suffix}`,
      parent,
      0, 0,
      side < 0 ? mirrorX(whiskerA) : whiskerA,
      C.inkSoft,
      W.detail,
      0.78,
    );

    line(
      `bunny-whisker-lower-${suffix}`,
      parent,
      0, 0,
      side < 0 ? mirrorX(whiskerB) : whiskerB,
      C.inkSoft,
      W.detail,
      0.64,
    );
  }

  // ----------------------------------------------------------
  // 15. Front paws
  // ----------------------------------------------------------

  const pawPoints = smooth([
    [-8, -7, -65, 4, 5],
    [0, -11, 5, 5],
    [9, -5, 69, 6, 8],
    [12, 11, 93, 9, 8],
    [7, 23, 145, 6, 7],
    [-3, 25, 186, 6, 6],
    [-12, 18, 250, 7, 8],
    [-12, 3, 278, 8, 7],
  ]);

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `bunny-paw-${suffix}`;

    path(
      `bunny-paw-silhouette-${suffix}`,
      parent,
      0, 0,
      side < 0 ? pawPoints : mirrorX(pawPoints),
      C.fur,
      {
        fill: {
          gradient: linear(
            C.furLight,
            C.furDark,
            26, 38,
            C.fur,
          ),
        },
        stroke: stroke(W.inner),
      },
    );

    path(
      `bunny-paw-glow-${suffix}`,
      parent,
      -2, 0,
      smooth([
        [-4, -3, -65, 2, 4],
        [1, -6, 15, 3],
        [4, 3, 85, 5],
        [3, 14, 125, 4],
        [-1, 15, 200, 3],
        [-5, 6, -90, 5],
      ]),
      C.furLight,
      { opacity: 0.7 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-paw-toe-${suffix}-${i}`,
        parent,
        -3 + i * 6, 19,
        smooth([
          [0, -3, 95, 0, 2],
          [0, 1, 95, 2, 0],
        ]),
        C.inkSoft,
        W.detail,
        0.86,
      );
    }
  }

  // ----------------------------------------------------------
  // 16. Mint ribbon
  // ----------------------------------------------------------

  const ribbonLoop = smooth([
    [1, -2, -140, 2, 5],
    [-12, -9, -150, 6, 7],
    [-21, -8, 108, 6, 6],
    [-21, 4, 68, 5, 5],
    [-14, 8, 5, 6, 6],
    [-3, 3, -28, 5, 3],
  ]);

  path(
    "bunny-ribbon-tail-L",
    "bunny-ribbon-tail",
    0, 0,
    smooth([
      [-7, 0, 4, 2, 3],
      [-1, 1, 66, 3],
      [-4, 12, 115, 4],
      [-9, 20, 170, 2],
      [-11, 13, 230, 1],
      [-16, 15, 250, 2],
      [-13, 7, -55, 4],
    ]),
    C.ribbonDark,
    {
      fill: {
        gradient: linear(
          accent,
          C.ribbonDark,
          20, 22,
        ),
      },
      stroke: stroke(W.face),
    },
  );

  path(
    "bunny-ribbon-tail-R",
    "bunny-ribbon-tail",
    0, 0,
    smooth([
      [-1, 0, 0, 3],
      [6, 1, 67, 3],
      [11, 14, 105, 4],
      [8, 17, 180, 1],
      [4, 13, 225, 1],
      [1, 17, 230, 1],
      [-2, 8, -105, 4],
    ]),
    accent,
    {
      fill: {
        gradient: linear(
          C.ribbonLight,
          C.ribbonDark,
          15, 19,
        ),
      },
      stroke: stroke(W.face),
    },
  );

  for (const suffix of ["L", "R"] as const) {
    const points =
      suffix === "L"
        ? ribbonLoop
        : mirrorX(ribbonLoop);

    path(
      `bunny-ribbon-loop-${suffix}`,
      "bunny-ribbon",
      0, 0,
      points,
      accent,
      {
        fill: {
          gradient: linear(
            C.ribbonLight,
            C.ribbonDark,
            23, 19,
            accent,
          ),
        },
        stroke: stroke(W.inner),
      },
    );

    line(
      `bunny-ribbon-crease-${suffix}`,
      "bunny-ribbon",
      0, 0,
      suffix === "L"
        ? smooth([
            [-5, 0, 165, 0, 3],
            [-12, -2, 195, 3, 0],
          ])
        : smooth([
            [5, 0, 15, 0, 3],
            [12, -2, -15, 3, 0],
          ]),
      C.ribbonDark,
      W.detail,
      0.88,
    );
  }

  oval(
    "bunny-ribbon-knot",
    "bunny-ribbon",
    0, 0,
    12.5, 13,
    accent,
    {
      fill: {
        gradient: linear(
          C.ribbonLight,
          C.ribbonDark,
          13, 14,
          accent,
        ),
      },
      stroke: stroke(W.inner),
    },
  );

  oval(
    "bunny-ribbon-knot-glow",
    "bunny-ribbon",
    -2, -3,
    5, 2.7,
    "#E3FFF2",
    {
      opacity: 0.76,
      rotation: -15,
    },
  );

  // ----------------------------------------------------------
  // 17. Animation helpers
  //
  //   0 -  43 : 呼吸と鼻ひくひく
  //  44 -  67 : 左耳から右耳への反応
  //  68 -  86 : 予備動作
  //  87 -  99 : 蹴り出し・上昇
  // 100 - 120 : 滞空・落下
  // 121 - 128 : 接地・潰れ
  // 129 - 160 : 反動・残留振動
  // 161 - 216 : 呼吸・鼻・まばたき
  // 217 - 249 : 耳の反応
  // 250 - 288 : ニュートラルへ復帰
  // ----------------------------------------------------------

  const rate =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const frame = (n: number): number =>
    n === 0
      ? 0
      : Math.max(1, Math.round(n / rate));

  const duration = frame(END);

  // 頂点トラックについては、登録直前にも検証する。
  // 古い形式や存在しない頂点は tracks に追加しない。

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: readonly Key[],
  ): void => {
    if (
      target.includes("#p") &&
      !isValidVertexTrack(shapes, target, property)
    ) {
      return;
    }

    const byFrame = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const mapped = Math.min(duration, frame(f));

      const key: Keyframe = {
        frame: mapped,
        value,
      };

      if (f < END) {
        key.easing = easing ?? E.smooth;
      }

      byFrame.set(mapped, key);
    }

    const first = keys[0];

    if (first) {
      byFrame.set(duration, {
        frame: duration,
        value: first[1],
      });
    }

    tracks.push({
      target,
      property,
      keyframes: Array.from(byFrame.values()).sort(
        (a, b) => a.frame - b.frame,
      ),
    });
  };

  // 頂点専用の登録経路。
  // property は型レベルでも許可された5種類に限定する。
  // 実際の shape / subpath / point から参照先を構築する。

  const vertexTrack = (
    shapeId: string,
    subpathIndex: number,
    pointIndex: number,
    property: VertexProperty,
    keys: readonly Key[],
  ): void => {
    const shape = shapes.find((s) => s.id === shapeId);

    const target = makeVertexTarget(
      shape,
      subpathIndex,
      pointIndex,
      property,
    );

    if (target === undefined) {
      return;
    }

    tr(target, property, keys);
  };

  // ----------------------------------------------------------
  // 18. Primary motion: hop
  // ----------------------------------------------------------

  tr("bunny-hop", "y", [
    [0, 103],
    [68, 103],
    [84, 103, E.anticipate],
    [87, 103, E.launch],
    [94, 94, E.settle],
    [103, 90, E.smooth],
    [108, 91, E.fall],
    [116, 96, E.fall],
    [121, 103, E.smooth],
    [END, 103],
  ]);

  tr("bunny-hop", "scaleX", [
    [0, 1],
    [64, 1],
    [72, 1.018, E.anticipate],
    [82, 1.055, E.anticipate],
    [86, 1.085, E.launch],
    [91, 0.952, E.settle],
    [100, 0.982],
    [110, 1.008],
    [119, 0.974, E.fall],
    [124, 1.092, E.settle],
    [136, 0.982],
    [148, 1.014],
    [160, 1],
    [END, 1],
  ]);

  tr("bunny-hop", "scaleY", [
    [0, 1],
    [64, 1],
    [72, 0.98, E.anticipate],
    [82, 0.925, E.anticipate],
    [86, 0.89, E.launch],
    [91, 1.035, E.settle],
    [100, 1.012],
    [110, 0.986],
    [119, 1.018, E.fall],
    [124, 0.885, E.settle],
    [136, 1.018],
    [148, 0.986],
    [160, 1],
    [END, 1],
  ]);

  tr("bunny-hop", "x", [
    [0, -3],
    [68, -3],
    [85, -4, E.launch],
    [104, -1, E.smooth],
    [121, 0, E.settle],
    [145, -3],
    [END, -3],
  ]);

  tr("bunny-hop", "rotation", [
    [0, 0],
    [70, 0],
    [85, -1.1, E.launch],
    [98, 1.4],
    [114, 0.2],
    [124, -1.5, E.settle],
    [140, 0.6],
    [158, 0],
    [END, 0],
  ]);

  // ----------------------------------------------------------
  // 19. Ground reaction
  // ----------------------------------------------------------

  tr("bunny-shadow", "scaleX", [
    [0, 1],
    [68, 1],
    [86, 1.055, E.launch],
    [103, 0.86],
    [121, 1.015, E.settle],
    [125, 1.09, E.settle],
    [141, 1],
    [END, 1],
  ]);

  tr("bunny-shadow", "scaleY", [
    [0, 1],
    [86, 1],
    [103, 0.82],
    [121, 1],
    [125, 1.09],
    [141, 1],
    [END, 1],
  ]);

  tr("bunny-shadow-contact", "opacity", [
    [0, isDark ? 0.32 : 0.21],
    [86, isDark ? 0.32 : 0.21, E.launch],
    [94, 0.035, E.settle],
    [103, 0.008],
    [116, 0.05, E.fall],
    [121, isDark ? 0.32 : 0.21],
    [124, isDark ? 0.4 : 0.28],
    [140, isDark ? 0.32 : 0.21],
    [END, isDark ? 0.32 : 0.21],
  ]);

  tr("bunny-shadow-mid", "opacity", [
    [0, isDark ? 0.22 : 0.13],
    [86, isDark ? 0.22 : 0.13],
    [103, 0.065],
    [121, isDark ? 0.22 : 0.13],
    [END, isDark ? 0.22 : 0.13],
  ]);

  // ----------------------------------------------------------
  // 20. Breathing and soft body follow-through
  // ----------------------------------------------------------

  tr("bunny-body", "scaleX", [
    [0, 1],
    [35, 1.018],
    [65, 1],
    [86, 1.012, E.launch],
    [96, 0.988],
    [124, 1.022],
    [145, 1],
    [184, 1.024],
    [221, 1],
    [252, 1.013],
    [END, 1],
  ]);

  tr("bunny-body", "scaleY", [
    [0, 1],
    [35, 1.028],
    [65, 1],
    [86, 0.986, E.launch],
    [96, 1.018],
    [124, 0.982],
    [145, 1],
    [184, 1.032],
    [221, 1],
    [252, 1.018],
    [END, 1],
  ]);

  tr("bunny-belly", "scaleX", [
    [0, 1],
    [38, 1.018],
    [67, 1],
    [162, 1],
    [187, 1.025],
    [225, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 21. Head overlap
  // ----------------------------------------------------------

  tr("bunny-head", "y", [
    [0, -101],
    [35, -102.2],
    [67, -101],
    [85, -99.5],
    [89, -98.5, E.launch],
    [98, -102.8, E.settle],
    [109, -101.8],
    [121, -102.0, E.fall],
    [128, -96.8, E.settle],
    [140, -103],
    [153, -100.4],
    [164, -101],
    [186, -102.2],
    [215, -101],
    [247, -101.8],
    [END, -101],
  ]);

  tr("bunny-head", "rotation", [
    [0, 0],
    [27, -1.1],
    [52, -2.0],
    [70, -0.8],
    [88, -1.3],
    [101, 1.9],
    [117, 0.7],
    [129, -2.0, E.settle],
    [143, 1.1],
    [160, 0],
    [188, 1.8],
    [210, 0.5],
    [230, -1.3],
    [251, 0.4],
    [END, 0],
  ]);

  tr("bunny-head", "scaleY", [
    [0, 1],
    [86, 1],
    [93, 0.989],
    [103, 1.005],
    [122, 1.007],
    [128, 0.968, E.settle],
    [141, 1.012],
    [158, 1],
    [END, 1],
  ]);

  tr("bunny-head", "scaleX", [
    [0, 1],
    [86, 1],
    [93, 1.011],
    [103, 0.997],
    [122, 0.996],
    [128, 1.026, E.settle],
    [141, 0.992],
    [158, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 22. Ear acting
  // ----------------------------------------------------------

  tr("bunny-ear-L", "rotation", [
    [0, -13],
    [29, -14],
    [43, -13, E.anticipate],
    [47, -9, E.launch],
    [53, -25, E.settle],
    [61, -10],
    [69, -15],
    [77, -13],
    [86, -17, E.launch],
    [92, -25, E.settle],
    [101, -32],
    [110, -24],
    [119, -8, E.fall],
    [127, -5, E.settle],
    [135, -30, E.settle],
    [145, -8],
    [155, -17],
    [166, -13],
    [194, -15],
    [215, -13],
    [222, -10, E.launch],
    [229, -23, E.settle],
    [239, -10],
    [249, -15],
    [260, -13],
    [END, -13],
  ]);

  tr("bunny-ear-R", "rotation", [
    [0, 16],
    [31, 17.5],
    [48, 16],
    [54, 13, E.launch],
    [61, 25, E.settle],
    [70, 13],
    [79, 17],
    [87, 19, E.launch],
    [95, 31, E.settle],
    [105, 35],
    [114, 26],
    [123, 9, E.fall],
    [131, 7, E.settle],
    [140, 32, E.settle],
    [151, 11],
    [162, 21],
    [175, 16],
    [201, 18],
    [220, 16],
    [228, 13, E.launch],
    [236, 24, E.settle],
    [247, 14],
    [257, 18],
    [270, 16],
    [END, 16],
  ]);

  tr("bunny-ear-L", "scaleY", [
    [0, 1],
    [45, 1],
    [53, 0.955],
    [67, 1],
    [87, 1],
    [96, 0.947],
    [107, 0.964],
    [120, 1.018],
    [128, 1.024],
    [136, 0.943, E.settle],
    [147, 1.012],
    [162, 1],
    [222, 1],
    [230, 0.958],
    [247, 1],
    [END, 1],
  ]);

  tr("bunny-ear-R", "scaleY", [
    [0, 1],
    [52, 1],
    [61, 0.955],
    [77, 1],
    [89, 1],
    [100, 0.949],
    [110, 0.966],
    [124, 1.026],
    [132, 1.014],
    [141, 0.945, E.settle],
    [153, 1.012],
    [171, 1],
    [229, 1],
    [237, 0.962],
    [254, 1],
    [END, 1],
  ]);

  tr("bunny-ear-L", "scaleX", [
    [0, 1],
    [87, 1],
    [99, 1.035],
    [120, 0.989],
    [136, 1.042],
    [149, 0.991],
    [163, 1],
    [END, 1],
  ]);

  tr("bunny-ear-R", "scaleX", [
    [0, 1],
    [90, 1],
    [104, 1.032],
    [124, 0.987],
    [141, 1.041],
    [154, 0.992],
    [173, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 23. Ear-tip bending
  //
  // 外周・内耳・反射光に同一の変位場を適用する。
  //
  // 修正済み:
  // 通常の points は subpath 0 に属する。
  // 複合パスでは実在する subpath を順番に走査する。
  // 参照先は必ず shapeId#p{subpathIndex}_{pointIndex}。
  // 頂点の存在を検証した後にだけトラックを登録する。
  // ----------------------------------------------------------

  const bendL: Key[] = [
    [0, 0],
    [45, 0, E.launch],
    [54, -3.0, E.settle],
    [64, 1.5],
    [75, 0],
    [91, 0, E.launch],
    [103, -4.0],
    [115, -1.5],
    [127, 3.2, E.settle],
    [138, -3.7],
    [150, 1.8],
    [166, 0],
    [223, 0],
    [231, -2.8],
    [250, 0],
    [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0],
    [51, 0, E.launch],
    [62, 2.8, E.settle],
    [72, -1.2],
    [83, 0],
    [94, 0, E.launch],
    [107, 3.7],
    [119, 1.5],
    [132, -3.0, E.settle],
    [143, 3.5],
    [155, -1.7],
    [176, 0],
    [230, 0],
    [238, 2.6],
    [257, 0],
    [END, 0],
  ];

  const bendShape = (
    shapeId: string,
    keys: readonly Key[],
    strength = 1,
  ): void => {
    const shape = shapes.find((s) => s.id === shapeId);

    if (!shape || shape.type !== "polygon") {
      return;
    }

    const subpaths = getPathSubpaths(shape);

    for (
      let subpathIndex = 0;
      subpathIndex < subpaths.length;
      subpathIndex++
    ) {
      const points = subpaths[subpathIndex];

      if (!points || points.length === 0) {
        continue;
      }

      for (
        let pointIndex = 0;
        pointIndex < points.length;
        pointIndex++
      ) {
        const p = resolveVertex(
          shape,
          subpathIndex,
          pointIndex,
        );

        if (!p) {
          continue;
        }

        // 前回版と同じ変位量。
        // 付け根は固定し、耳先に近づくほど変位を増やす。

        const u = Math.max(
          0,
          Math.min(1, (-p.y - 12) / 55),
        );

        const weight = u * u * strength;

        if (weight < 0.035) {
          continue;
        }

        const vertexKeys: Key[] = keys.map(
          ([f, delta, easing]): Key => [
            f,
            p.x + delta * weight,
            easing,
          ],
        );

        vertexTrack(
          shapeId,
          subpathIndex,
          pointIndex,
          "x",
          vertexKeys,
        );
      }
    }
  };

  for (const [suffix, keys] of [
    ["L", bendL],
    ["R", bendR],
  ] as const) {
    bendShape(
      `bunny-ear-silhouette-${suffix}`,
      keys,
      1,
    );

    bendShape(
      `bunny-ear-inner-${suffix}`,
      keys,
      1,
    );

    bendShape(
      `bunny-ear-rim-light-${suffix}`,
      keys,
      1,
    );

    bendShape(
      `bunny-ear-inner-glow-${suffix}`,
      keys,
      1,
    );
  }

  // ----------------------------------------------------------
  // 24. Feet
  // ----------------------------------------------------------

  tr("bunny-foot-L", "rotation", [
    [0, 0],
    [87, 0, E.launch],
    [94, -9],
    [105, -13],
    [114, -6],
    [121, 0],
    [END, 0],
  ]);

  tr("bunny-foot-R", "rotation", [
    [0, 0],
    [87, 0, E.launch],
    [96, 7],
    [107, 11],
    [116, 4],
    [121, 0],
    [END, 0],
  ]);

  tr("bunny-foot-L", "y", [
    [0, -9],
    [87, -9],
    [98, -13],
    [108, -14],
    [121, -9],
    [END, -9],
  ]);

  tr("bunny-foot-R", "y", [
    [0, -9],
    [87, -9],
    [100, -12],
    [109, -13],
    [121, -9],
    [END, -9],
  ]);

  for (const suffix of ["L", "R"] as const) {
    tr(`bunny-foot-${suffix}`, "scaleY", [
      [0, 1],
      [82, 1],
      [86, 0.94],
      [96, 1.04],
      [113, 1],
      [121, 1],
      [124, 0.9, E.settle],
      [136, 1.025],
      [148, 1],
      [END, 1],
    ]);

    tr(`bunny-foot-${suffix}`, "scaleX", [
      [0, 1],
      [82, 1],
      [86, 1.035],
      [96, 0.97],
      [113, 1],
      [121, 1],
      [124, 1.055, E.settle],
      [136, 0.99],
      [148, 1],
      [END, 1],
    ]);
  }

  // ----------------------------------------------------------
  // 25. Forepaw overlap
  // ----------------------------------------------------------

  tr("bunny-paw-L", "rotation", [
    [0, 9],
    [36, 7.5],
    [67, 9],
    [86, 12, E.launch],
    [94, 22, E.settle],
    [105, 17],
    [117, 5],
    [128, -3, E.settle],
    [140, 15],
    [153, 7],
    [166, 9],
    [192, 7.5],
    [222, 9],
    [END, 9],
  ]);

  tr("bunny-paw-R", "rotation", [
    [0, -9],
    [39, -7.5],
    [70, -9],
    [88, -12, E.launch],
    [97, -20, E.settle],
    [108, -15],
    [120, -4],
    [131, 2, E.settle],
    [143, -14],
    [157, -7],
    [170, -9],
    [197, -7.5],
    [227, -9],
    [END, -9],
  ]);

  tr("bunny-paw-L", "y", [
    [0, -6],
    [85, -6],
    [97, -9],
    [113, -7],
    [130, -4],
    [145, -6],
    [END, -6],
  ]);

  tr("bunny-paw-R", "y", [
    [0, -6],
    [88, -6],
    [100, -9],
    [116, -7],
    [133, -4],
    [148, -6],
    [END, -6],
  ]);

  // ----------------------------------------------------------
  // 26. Nose twitch
  // ----------------------------------------------------------

  const sniffActivity: Key[] = [
    [0, 0],
    [12, 0, E.launch],
    [15, 0.9, E.settle],
    [19, 0.12, E.launch],
    [23, 1, E.settle],
    [27, 0.08, E.launch],
    [30, 0.65, E.settle],
    [35, 0],
    [54, 0, E.launch],
    [57, 0.58, E.settle],
    [62, 0],
    [77, 0, E.launch],
    [81, 0.82, E.settle],
    [86, 0],
    [144, 0, E.launch],
    [148, 0.7, E.settle],
    [153, 0.12, E.launch],
    [157, 0.98, E.settle],
    [162, 0.06, E.launch],
    [166, 0.65, E.settle],
    [171, 0],
    [182, 0, E.launch],
    [186, 0.9, E.settle],
    [190, 0.08, E.launch],
    [194, 0.74, E.settle],
    [199, 0],
    [232, 0, E.launch],
    [236, 0.66, E.settle],
    [241, 0.05, E.launch],
    [245, 0.88, E.settle],
    [250, 0],
    [268, 0, E.launch],
    [272, 0.46, E.settle],
    [277, 0],
    [END, 0],
  ];

  const drive = (
    source: readonly Key[],
    base: number,
    amplitude: number,
  ): Key[] =>
    source.map(([f, v, easing]): Key => [
      f,
      base + v * amplitude,
      easing,
    ]);

  tr(
    "bunny-nose",
    "y",
    drive(sniffActivity, -3, -1.6),
  );

  tr(
    "bunny-nose",
    "scaleX",
    drive(sniffActivity, 1, 0.115),
  );

  tr(
    "bunny-nose",
    "scaleY",
    drive(sniffActivity, 1, -0.18),
  );

  tr("bunny-nose", "x", [
    [0, 0],
    [12, 0],
    [15, -0.35],
    [23, 0.42],
    [30, -0.28],
    [36, 0],
    [77, 0],
    [81, 0.25],
    [86, 0],
    [144, 0],
    [148, -0.4],
    [157, 0.44],
    [166, -0.2],
    [173, 0],
    [182, 0],
    [186, 0.3],
    [194, -0.35],
    [200, 0],
    [232, 0],
    [236, -0.28],
    [245, 0.3],
    [252, 0],
    [END, 0],
  ]);

  tr(
    "bunny-sniff",
    "y",
    drive(sniffActivity, 19, -0.72),
  );

  tr(
    "bunny-sniff",
    "scaleX",
    drive(sniffActivity, 1, 0.034),
  );

  tr(
    "bunny-sniff",
    "scaleY",
    drive(sniffActivity, 1, -0.045),
  );

  // ----------------------------------------------------------
  // 27. Whisker response
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const delayed: Key[] = sniffActivity.map(
      ([f, v, easing]): Key => [
        f === 0 || f === END
          ? f
          : Math.min(END - 1, f + 1),
        v,
        easing,
      ],
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "rotation",
      drive(delayed, 0, side * -5),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "y",
      drive(delayed, 18, -0.45),
    );
  }

  // ----------------------------------------------------------
  // 28. Blinking
  // ----------------------------------------------------------

  const blink: Key[] = [
    [0, 1],
    [36, 1, E.close],
    [38, 0.7, E.close],
    [41, 0.055, E.linear],
    [42, 0.055, E.open],
    [46, 0.86, E.settle],
    [49, 1],

    [118, 1, E.close],
    [121, 0.62, E.close],
    [124, 0.055, E.linear],
    [126, 0.055, E.open],
    [131, 0.88, E.settle],
    [135, 1],

    [202, 1, E.close],
    [205, 0.055, E.linear],
    [206, 0.055, E.open],
    [211, 1],

    [216, 1, E.close],
    [219, 0.12, E.open],
    [224, 1],

    [END, 1],
  ];

  tr("bunny-eye-L", "scaleY", blink);

  tr(
    "bunny-eye-R",
    "scaleY",
    blink.map(([f, value, easing]): Key => [
      f === 0 || f === END
        ? f
        : f + 1,
      value,
      easing,
    ]),
  );

  const blinkWidth: Key[] = blink.map(
    ([f, value, easing]): Key => [
      f,
      1 + (1 - value) * 0.075,
      easing,
    ],
  );

  tr("bunny-eye-L", "scaleX", blinkWidth);

  tr(
    "bunny-eye-R",
    "scaleX",
    blinkWidth.map(([f, value, easing]): Key => [
      f === 0 || f === END
        ? f
        : f + 1,
      value,
      easing,
    ]),
  );

  tr("bunny-brow-L", "y", [
    [0, -16],
    [36, -16],
    [41, -14.8],
    [49, -16],
    [118, -16],
    [126, -14.1],
    [138, -16],
    [202, -16],
    [206, -15],
    [211, -16],
    [219, -15],
    [226, -16],
    [END, -16],
  ]);

  tr("bunny-brow-R", "y", [
    [0, -16],
    [37, -16],
    [42, -14.8],
    [50, -16],
    [119, -16],
    [127, -14.1],
    [139, -16],
    [203, -16],
    [207, -15],
    [212, -16],
    [220, -15],
    [227, -16],
    [END, -16],
  ]);

  // ----------------------------------------------------------
  // 29. Tail overlap
  // ----------------------------------------------------------

  tr("bunny-tail", "rotation", [
    [0, 0],
    [30, 4],
    [57, -3],
    [78, 0],
    [88, -4, E.launch],
    [98, -11],
    [111, 5],
    [125, 13, E.settle],
    [137, -7],
    [150, 4],
    [164, 0],
    [188, 5],
    [215, -3],
    [242, 3],
    [END, 0],
  ]);

  tr("bunny-tail", "scaleX", [
    [0, 1],
    [86, 1],
    [98, 0.96],
    [120, 1],
    [128, 1.065, E.settle],
    [143, 0.982],
    [158, 1],
    [END, 1],
  ]);

  tr("bunny-tail", "scaleY", [
    [0, 1],
    [86, 1],
    [98, 1.045],
    [120, 1],
    [128, 0.94, E.settle],
    [143, 1.025],
    [158, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 30. Ribbon secondary motion
  // ----------------------------------------------------------

  tr("bunny-ribbon", "rotation", [
    [0, 0],
    [35, 0.8],
    [65, 0],
    [86, -2, E.launch],
    [96, -5.5],
    [109, 2],
    [123, 5.5],
    [135, -3],
    [147, 1.2],
    [160, 0],
    [192, 1],
    [225, 0],
    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "rotation", [
    [0, 0],
    [37, 2],
    [68, -1],
    [87, 0, E.launch],
    [98, -12],
    [110, -7],
    [121, 10],
    [130, 14, E.settle],
    [140, -8],
    [151, 4],
    [163, -1],
    [176, 0],
    [200, 2],
    [230, -1],
    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "scaleY", [
    [0, 1],
    [87, 1],
    [99, 0.94],
    [111, 0.98],
    [124, 1.045],
    [138, 0.967],
    [152, 1.012],
    [169, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 31. Final animation validation
  //
  // 最終登録前に全頂点トラックを再検証する。
  // 通常の shape/group アニメーションには変更を加えない。
  // 不正な頂点参照や未許可 property は出力に含めない。
  // ----------------------------------------------------------

  const validatedTracks = tracks.filter((track) => {
    if (!track.target.includes("#p")) {
      return true;
    }

    return isValidVertexTrack(
      shapes,
      track.target,
      track.property,
    );
  });

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks: validatedTracks,
  });
}
