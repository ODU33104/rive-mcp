// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// Revision: based on commit 19e3b27, fetched from GitHub.
//
// 改善方針:
// 1. 耳先・頭・足の輪郭を連続した接線の cubic で再構成。
// 2. 非対称な長耳、ミルクティー色の毛、ミントのリボンを維持。
// 3. 頭と首元のリボンを同じ階層に置き、接続を安定させる。
// 4. 視線、眉、鼻、口元の連動によって表情を改善。
// 5. 放物線状の跳躍、接地を維持する潰れ、耳の遅延変形。
// 6. 頂点参照は実在する shape#p{subpath}_{point} のみ。
//
// 占有率:
// 縦方向の占有率を維持しながら横方向を拡大する。
// ただし、長耳を持つ自然なシルエットのまま、実塗り面積55%を
// 達成することは難しいため、55%達成済みとはしない。
//
// 検証状況:
// 元コードと rivWriter.ts の頂点型・プロパティ制約を確認済み。
// この改訂版のコンパイル、Rive実描画、動画検証は未実施。
// GitHubへの書き込みは行っていない。

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Gradient = NonNullable<NonNullable<ShapeSpec["fill"]>["gradient"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Keyframe = TrackSpec["keyframes"][number];
type Ease = NonNullable<Keyframe["easing"]>;

type VertexProperty = Extract<
  TrackSpec["property"],
  "x" | "y" | "rotation" | "inDistance" | "outDistance"
>;

type Key = [frame: number, value: number, easing?: Ease];

type Vertex = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance?: number,
];

type XY = readonly [number, number];

const END = 288;

const E = {
  smooth: [0.42, 0, 0.58, 1] as Ease,
  settle: [0.16, 0.72, 0.32, 1] as Ease,
  anticipate: [0.52, 0, 0.82, 0.55] as Ease,
  launch: [0.14, 0.56, 0.34, 1] as Ease,
  fall: [0.48, 0, 0.86, 0.7] as Ease,
  close: [0.5, 0, 0.85, 0.7] as Ease,
  open: [0.12, 0.7, 0.35, 1] as Ease,
  linear: "linear" as Ease,
  hold: "hold" as Ease,
};

const VERTEX_PROPERTIES: ReadonlySet<string> = new Set([
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance",
]);

const SIDES = [
  ["L", -1],
  ["R", 1],
] as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mix(a: string, b: string, t: number): string {
  const u = clamp(t, 0, 1);

  return "#" + [1, 3, 5].map((i) => {
    const x = Number.parseInt(a.slice(i, i + 2), 16);
    const y = Number.parseInt(b.slice(i, i + 2), 16);

    return Math.round(x + (y - x) * u)
      .toString(16)
      .padStart(2, "0");
  }).join("");
}

function smooth(vertices: readonly Vertex[]): Point[] {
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

// 隣接頂点から連続した接線を計算する。
// 凹凸の大きい場所ではハンドルを短くし、
// 長い区間での過剰な膨らみや自己交差を抑える。
//
// radius による角丸ポリゴンは使用しない。
function organic(
  vertices: readonly XY[],
  tension = 0.36,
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

    const lenA = Math.hypot(ax, ay);
    const lenB = Math.hypot(bx, by);

    const na = Math.max(lenA, 0.0001);
    const nb = Math.max(lenB, 0.0001);

    const tx = ax / na + bx / nb;
    const ty = ay / na + by / nb;

    const rotation =
      Math.atan2(ty, tx) * 180 / Math.PI;

    const dot = clamp(
      (ax * bx + ay * by) / (na * nb),
      -1,
      1,
    );

    const cornerFactor = Math.sqrt((1 + dot) * 0.5);

    const factor =
      tension * clamp(cornerFactor, 0.42, 1);

    return {
      x,
      y,
      cubic: {
        rotation,
        inDistance:
          !closed && i === 0 ? 0 : lenA * factor,
        outDistance:
          !closed && i === n - 1 ? 0 : lenB * factor,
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
              ? {
                  inRotation: 180 - p.cubic.inRotation,
                }
              : {}),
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
  offsetY = 0,
): Gradient {
  return {
    type: "linear",
    start: {
      x: -width * 0.34,
      y: offsetY - height * 0.46,
    },
    end: {
      x: width * 0.32,
      y: offsetY + height * 0.48,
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
//
// rivWriter.ts:
// Mirrored:   x/y/rotation/distance
// Asymmetric: x/y/rotation/inDistance/outDistance
// Detached:   x/y/inRotation/outRotation/inDistance/outDistance
//
// 今回の許可プロパティとの積集合だけを使用する。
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

  return Array.isArray(shape.points)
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

  const subpath = getPathSubpaths(shape)[subpathIndex];

  if (!subpath || pointIndex >= subpath.length) {
    return undefined;
  }

  const point = subpath[pointIndex];

  return point &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y)
    ? point
    : undefined;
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

  const c = point.cubic;

  if (!c) {
    return false;
  }

  const inD = c.inDistance ?? c.distance ?? 0;
  const outD = c.outDistance ?? c.distance ?? 0;

  const detached = c.inRotation !== undefined;
  const mirrored = !detached && inD === outD;

  if (property === "rotation") {
    return !detached && Number.isFinite(c.rotation);
  }

  if (property === "inDistance") {
    return !mirrored && Number.isFinite(inD);
  }

  if (property === "outDistance") {
    return !mirrored && Number.isFinite(outD);
  }

  return false;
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

  const p = resolveVertex(
    shape,
    subpathIndex,
    pointIndex,
  );

  if (!p || !supportsVertexProperty(p, property)) {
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

  const shape = shapes.find((s) => s.id === match[1]);

  const p = resolveVertex(
    shape,
    Number(match[2]),
    Number(match[3]),
  );

  return p !== undefined &&
    supportsVertexProperty(p, property);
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
  const isDark = theme === "dark";

  // ----------------------------------------------------------
  // 01. Original palette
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

  // 外周線をわずかに細くし、内部パーツの黒い境界を弱める。
  const W = {
    outer: 2.8,
    inner: 1.85,
    face: 1.55,
    detail: 1.05,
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
  ): NonNullable<ShapeSpec["fill"]> => ({
    gradient,
  });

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

  const furPaint = (
    width: number,
    height: number,
    offsetY = 0,
  ) => paint(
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
  ) => paint(
    linear(
      C.creamLight,
      C.creamShadow,
      width,
      height,
      C.cream,
      offsetY,
    ),
  );

  // ----------------------------------------------------------
  // 02. Hierarchy and framing
  //
  // 元の高さをほぼ維持しながら、胴体・頭の幅を拡大する。
  //
  // bunny-hop のローカル原点は足裏の接地点。
  // 後ろ足の下端を y=0 に揃える。
  // 首元のリボンは head の子に変更。
  // ----------------------------------------------------------

  g("bunny-shadow", "root", 0, 109);

  g("bunny-layout", "root", -3, 106, {
    scaleX: 1.15,
    scaleY: 0.94,
  });

  g("bunny-hop", "bunny-layout");

  g("bunny-tail", "bunny-hop", 50, -46);

  g("bunny-body", "bunny-hop", 0, -43);

  g("bunny-foot-L", "bunny-hop", -29, -12);
  g("bunny-foot-R", "bunny-hop", 29, -12);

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
      -side * 0.65,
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
      side * 34,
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

  g("bunny-ribbon", "bunny-head", 3, 39);
  g("bunny-ribbon-tail", "bunny-ribbon", 3, 3);

  // ----------------------------------------------------------
  // 03. Ground shadow
  // ----------------------------------------------------------

  const shadowWide = isDark ? 0.17 : 0.14;
  const shadowMid = isDark ? 0.22 : 0.13;
  const shadowContact = isDark ? 0.32 : 0.21;

  oval(
    "bunny-shadow-wide",
    "bunny-shadow",
    0, 0,
    165, 18,
    C.shadow,
    { opacity: shadowWide },
  );

  oval(
    "bunny-shadow-mid",
    "bunny-shadow",
    0, 0,
    132, 11,
    C.shadow,
    { opacity: shadowMid },
  );

  oval(
    "bunny-shadow-contact",
    "bunny-shadow",
    -3, -2,
    109, 6,
    C.shadow,
    { opacity: shadowContact },
  );

  // ----------------------------------------------------------
  // 04. Cotton tail
  //
  // 元の綿毛状シルエットを維持し、
  // 上部の小さな膨らみだけを残して接線を整理。
  // ----------------------------------------------------------

  path(
    "bunny-tail-silhouette",
    "bunny-tail",
    0, 0,
    smooth([
      [-18, 7, -108, 7, 8],
      [-16, -8, -55, 8, 8],
      [-4, -19, 0, 8, 7],
      [8, -16, 0, 4, 4],
      [18, -17, 30, 5, 6],
      [24, -7, 85, 7, 8],
      [21, 8, 135, 8, 8],
      [9, 17, 165, 8, 8],
      [-5, 17, 190, 7, 7],
    ]),
    C.cream,
    {
      fill: paint(
        linear(
          C.creamLight,
          C.furDark,
          47, 40,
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
    organic([
      [-12, 1],
      [-9, -8],
      [0, -11],
      [9, -7],
      [12, 0],
      [4, 6],
      [-7, 6],
    ]),
    C.creamLight,
    { opacity: 0.8 },
  );

  line(
    "bunny-tail-fold",
    "bunny-tail",
    0, 0,
    smooth([
      [13, 4, 105, 0, 4],
      [6, 11, 160, 4],
      [-1, 12, 190, 3, 0],
    ]),
    C.furDeep,
    W.detail,
    0.36,
  );

  // ----------------------------------------------------------
  // 05. Body
  //
  // 円形のパーツを貼り合わせた印象を減らすため、
  // 胴体の下部を広い一枚の面として構成する。
  // ----------------------------------------------------------

  path(
    "bunny-body-silhouette",
    "bunny-body",
    0, 0,
    smooth([
      [0, -39, 0, 19, 19],
      [30, -28, 43, 16, 17],
      [46, -4, 74, 15, 17],
      [49, 18, 111, 13, 13],
      [31, 34, 160, 14, 15],
      [0, 38, 180, 18, 18],
      [-31, 34, 200, 15, 14],
      [-49, 18, 249, 13, 13],
      [-46, -4, 286, 17, 15],
      [-30, -28, 317, 17, 16],
    ]),
    C.fur,
    {
      fill: furPaint(100, 80),
      stroke: stroke(),
    },
  );

  path(
    "bunny-body-underpaint",
    "bunny-body",
    0, 0,
    organic([
      [39, -3],
      [44, 17],
      [26, 30],
      [0, 34],
      [-29, 27],
      [-15, 25],
      [13, 19],
      [31, 8],
    ]),
    C.furDeep,
    { opacity: 0.16 },
  );

  path(
    "bunny-belly",
    "bunny-body",
    0, 0,
    organic([
      [-2, -23],
      [19, -15],
      [28, 3],
      [24, 21],
      [12, 30],
      [-6, 32],
      [-25, 20],
      [-29, 1],
      [-19, -15],
    ], 0.42),
    C.cream,
    { fill: creamPaint(60, 58) },
  );

  path(
    "bunny-belly-light",
    "bunny-body",
    -5, -5,
    organic([
      [-15, 1],
      [-9, -11],
      [3, -14],
      [12, -5],
      [10, 6],
      [-1, 12],
      [-12, 8],
    ]),
    C.creamLight,
    { opacity: 0.42 },
  );

  // ----------------------------------------------------------
  // 06. Haunches
  //
  // 閉じた太い輪郭を重ねず、
  // 陰影と短い曲線で腰の丸みを示す。
  // ----------------------------------------------------------

  const haunch = organic([
    [-4, -17],
    [12, -14],
    [21, -4],
    [23, 10],
    [12, 21],
    [-5, 22],
    [-16, 14],
    [-18, 0],
    [-12, -11],
  ], 0.42);

  const haunchSeam = organic([
    [-7, -17],
    [-15, -8],
    [-17, 5],
    [-12, 17],
    [-4, 21],
  ], 0.36, false);

  for (const [suffix, side] of SIDES) {
    path(
      `bunny-haunch-${suffix}`,
      "bunny-body",
      side * 30,
      13,
      side < 0 ? mirrorX(haunch) : haunch,
      C.fur,
      {
        rotation: side * 8,
        fill: paint(
          linear(
            C.furLight,
            C.furDark,
            45, 42,
            C.furMid,
          ),
        ),
      },
    );

    line(
      `bunny-haunch-seam-${suffix}`,
      "bunny-body",
      side * 30,
      13,
      side < 0
        ? mirrorX(haunchSeam)
        : haunchSeam,
      C.inkSoft,
      W.inner,
      0.78,
    );

    oval(
      `bunny-haunch-glow-${suffix}`,
      "bunny-body",
      side * 31 - 3,
      7,
      18, 9,
      C.furLight,
      {
        rotation: side * 20,
        opacity: 0.42,
      },
    );
  }

  // ----------------------------------------------------------
  // 07. Hind feet
  //
  // 底を平らに、両端を丸くした連続 cubic。
  // 足の回転中心を足裏に移し、接地時の浮きを抑える。
  // ----------------------------------------------------------

  const footPoints = smooth([
    [-26, 1, -90, 5, 6],
    [-19, -9, -26, 7, 9],
    [0, -13, 0, 10, 10],
    [19, -9, 26, 9, 7],
    [26, 1, 90, 6, 5],
    [22, 9, 155, 6, 7],
    [0, 12, 180, 13, 13],
    [-22, 9, 205, 7, 6],
  ]);

  const footLightPoints = organic([
    [-18, -3],
    [-10, -8],
    [5, -9],
    [17, -4],
    [16, 1],
    [3, 4],
    [-12, 3],
  ], 0.4);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-foot-${suffix}`;

    path(
      `bunny-foot-silhouette-${suffix}`,
      parent,
      0, 0,
      side < 0
        ? mirrorX(footPoints)
        : footPoints,
      C.fur,
      {
        fill: furPaint(54, 26),
        stroke: stroke(),
      },
    );

    path(
      `bunny-foot-shade-${suffix}`,
      parent,
      0, 0,
      organic([
        [-21, 4],
        [-10, 8],
        [10, 8],
        [22, 4],
        [17, 9],
        [0, 10],
        [-17, 9],
      ], 0.28),
      C.furDeep,
      { opacity: 0.16 },
    );

    path(
      `bunny-foot-highlight-${suffix}`,
      parent,
      -2, -1,
      footLightPoints,
      C.furLight,
      { opacity: 0.72 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-foot-toe-${suffix}-${i}`,
        parent,
        side * (8 + i * 7),
        5,
        smooth([
          [0, -3, 93, 0, 2],
          [-0.5 * side, 2, 100, 2, 0],
        ]),
        C.inkSoft,
        W.detail,
        0.72,
      );
    }
  }

  // ----------------------------------------------------------
  // 08. Long ears
  //
  // 最上部に水平接線を置き、角張った耳先を解消。
  // すべてのハンドル長を周辺の曲率に合わせて再調整。
  //
  // 左耳は長く、右耳は短く外側へ傾く。
  // ----------------------------------------------------------

  const earL = smooth([
    [-12, 9, -112, 7, 10],
    [-16, -13, -94, 13, 15],
    [-17, -36, -86, 14, 14],
    [-13, -57, -69, 12, 10],
    [-6, -70, -31, 8, 7],
    [3, -73, 0, 6, 6],
    [11, -66, 54, 7, 10],
    [16, -47, 83, 12, 13],
    [17, -26, 99, 13, 12],
    [11, -5, 117, 11, 8],
    [2, 11, 175, 6, 7],
  ]);

  const earR = smooth([
    [-11, 10, -112, 7, 10],
    [-15, -12, -92, 12, 13],
    [-15, -31, -84, 12, 12],
    [-10, -49, -58, 10, 9],
    [-3, -59, -28, 7, 6],
    [5, -62, 0, 6, 6],
    [13, -55, 55, 7, 9],
    [17, -39, 83, 10, 11],
    [17, -22, 102, 11, 10],
    [11, -4, 122, 10, 8],
    [2, 11, 180, 6, 7],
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
      `bunny-ear-silhouette-${suffix}`,
      parent,
      0, 0,
      left ? earL : earR,
      C.fur,
      {
        fill: furPaint(36, h, -h * 0.38),
        stroke: stroke(),
      },
    );

    path(
      `bunny-ear-inner-${suffix}`,
      parent,
      0, 0,
      left ? innerL : innerR,
      C.pink,
      {
        fill: paint(
          linear(
            C.pinkLight,
            C.pinkDeep,
            20, innerH,
            C.pink,
            -innerH * 0.4,
          ),
        ),
        stroke: stroke(W.detail, C.furDeep),
      },
    );

    path(
      `bunny-ear-rim-light-${suffix}`,
      parent,
      0, 0,
      organic([
        [-12, -11],
        [-13, -30],
        [-11, tipY + 22],
        [-6, tipY + 9],
        [-2, tipY + 5],
        [-5, tipY + 15],
        [-9, tipY + 31],
        [-10, -24],
        [-9, -12],
      ], 0.32),
      C.creamLight,
      { opacity: 0.78 },
    );

    path(
      `bunny-ear-inner-glow-${suffix}`,
      parent,
      0, 0,
      organic([
        [-4, tipY + 24],
        [-2, tipY + 16],
        [3, tipY + 15],
        [6, tipY + 25],
        [5, -28],
        [2, -18],
        [-2, -24],
      ], 0.36),
      C.pinkLight,
      { opacity: 0.56 },
    );

    path(
      `bunny-ear-inner-shade-${suffix}`,
      parent,
      0, 0,
      organic([
        [-7, -22],
        [-3, -13],
        [4, -10],
        [7, -16],
        [5, -5],
        [0, 1],
        [-5, -4],
      ], 0.3),
      C.pinkDeep,
      { opacity: 0.2 },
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
      0.5,
    );
  }

  // ----------------------------------------------------------
  // 09. Head
  //
  // 額から側頭部、頬、顎へ曲率を段階的に変える。
  // 元画像で見えていた額の平坦さ、
  // 左右の頬の折れ曲がりを抑える。
  // ----------------------------------------------------------

  const headPoints = smooth([
    [0, -43, 0, 20, 20],
    [27, -37, 26, 15, 15],
    [46, -22, 56, 14, 14],
    [55, -2, 78, 13, 14],
    [57, 13, 104, 10, 12],
    [45, 29, 141, 13, 14],
    [23, 37, 166, 15, 16],
    [0, 39, 180, 16, 16],
    [-23, 37, 194, 16, 15],
    [-45, 29, 219, 14, 13],
    [-57, 13, 256, 12, 10],
    [-55, -2, 282, 14, 13],
    [-46, -22, 304, 14, 14],
    [-27, -37, 334, 15, 15],
  ]);

  path(
    "bunny-head-silhouette",
    "bunny-head",
    0, 0,
    headPoints,
    C.fur,
    {
      fill: furPaint(118, 86),
      stroke: stroke(),
    },
  );

  path(
    "bunny-head-lower-shade",
    "bunny-head",
    0, 0,
    organic([
      [51, 4],
      [50, 19],
      [30, 31],
      [0, 35],
      [-28, 30],
      [-46, 19],
      [-30, 23],
      [0, 27],
      [29, 18],
    ], 0.35),
    C.furDeep,
    { opacity: 0.15 },
  );

  path(
    "bunny-forehead-light",
    "bunny-head",
    -10, -25,
    organic([
      [-28, 2],
      [-17, -9],
      [0, -13],
      [17, -10],
      [25, -3],
      [17, 5],
      [-3, 7],
      [-20, 8],
    ], 0.42),
    C.creamLight,
    { opacity: 0.42 },
  );

  oval(
    "bunny-forehead-specular",
    "bunny-head",
    -23, -28,
    22, 7,
    C.creamLight,
    { rotation: -18, opacity: 0.83 },
  );

  oval(
    "bunny-forehead-specular-dot",
    "bunny-head",
    -7, -32,
    5, 3,
    C.creamLight,
    { rotation: -13, opacity: 0.74 },
  );

  // ----------------------------------------------------------
  // 10. Face mask and fur detail
  // ----------------------------------------------------------

  path(
    "bunny-face-mask",
    "bunny-head",
    0, 0,
    organic([
      [0, 10],
      [19, 7],
      [34, 8],
      [43, 16],
      [34, 28],
      [13, 34],
      [-13, 34],
      [-34, 28],
      [-43, 16],
      [-34, 8],
      [-19, 7],
    ], 0.37),
    C.cream,
    { fill: creamPaint(90, 34, 20) },
  );

  const tuft = organic([
    [0, 0],
    [-5, 2.1],
    [-10, 0.8],
  ], 0.34, false);

  for (const [suffix, side] of SIDES) {
    for (let i = 0; i < 2; i++) {
      line(
        `bunny-cheek-fur-${suffix}-${i}`,
        "bunny-head",
        side * (43 + i * 3),
        -9 + i * 5,
        side < 0 ? mirrorX(tuft) : tuft,
        C.furDeep,
        W.detail,
        i === 0 ? 0.36 : 0.25,
      );
    }
  }

  // ----------------------------------------------------------
  // 11. Cheeks
  //
  // 白い反射を弱め、周辺のピンクを滑らかに馴染ませる。
  // ----------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    oval(
      `bunny-blush-halo-${suffix}`,
      "bunny-head",
      side * 39, 14,
      25, 16,
      C.blush,
      {
        fill: paint(
          radial(
            C.blush,
            "#00F1A1AF",
            13,
          ),
        ),
        opacity: 0.68,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-core-${suffix}`,
      "bunny-head",
      side * 39, 14,
      20, 10,
      C.blush,
      {
        fill: paint(
          radial(
            C.pink,
            C.blushLight,
            11,
          ),
        ),
        opacity: 0.75,
        rotation: side * -8,
      },
    );

    oval(
      `bunny-blush-shine-${suffix}`,
      "bunny-head",
      side * 39 - 3, 11,
      8, 2.2,
      C.creamLight,
      { opacity: 0.5, rotation: -12 },
    );
  }

  // ----------------------------------------------------------
  // 12. Eyes and expression
  //
  // 白目と瞳を独立。
  // 反射光は虹彩とともに移動し、視線変化を明瞭にする。
  //
  // 完全閉眼時には別の cubic の閉じ目を表示。
  // 瞳の縮小だけで閉眼を表現しない。
  // ----------------------------------------------------------

  const browPoints = smooth([
    [-7, 2, -32, 0, 3],
    [-1, -1, -2, 4],
    [6, 1, 26, 3, 0],
  ]);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-eye-${suffix}`;
    const gaze = `bunny-gaze-${suffix}`;

    line(
      `bunny-brow-${suffix}`,
      `bunny-brow-group-${suffix}`,
      0, 0,
      side < 0
        ? browPoints
        : mirrorX(browPoints),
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
      { opacity: 0.15 },
    );

    oval(
      `bunny-eye-white-${suffix}`,
      parent,
      0, 0,
      16.8, 23,
      C.creamLight,
      { stroke: stroke(W.detail) },
    );

    oval(
      `bunny-eye-iris-${suffix}`,
      gaze,
      0, 0.6,
      12.8, 19.5,
      C.eye,
      {
        fill: paint(
          linear(
            C.pupil,
            C.iris,
            13, 20,
            C.eye,
          ),
        ),
      },
    );

    oval(
      `bunny-eye-pupil-${suffix}`,
      gaze,
      -0.2, -0.8,
      9.2, 14.6,
      C.pupil,
    );

    path(
      `bunny-eye-reflection-${suffix}`,
      gaze,
      0, 5.5,
      organic([
        [-4.6, -0.9],
        [0, 1.2],
        [4.5, -0.9],
        [3.1, 2.1],
        [0, 3.2],
        [-3.2, 2.1],
      ], 0.32),
      C.eyeBounce,
      { opacity: 0.5 },
    );

    oval(
      `bunny-eye-shine-main-${suffix}`,
      gaze,
      -2.8, -4.8,
      4.8, 5.8,
      C.eyeLight,
      { rotation: -15 },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`,
      gaze,
      2.8, 3.6,
      2.2, 2.6,
      C.eyeLight,
      { opacity: 0.92 },
    );

    line(
      `bunny-eye-upper-lid-${suffix}`,
      parent,
      0, 0,
      smooth([
        [-7.7, -2, -87, 0, 5],
        [-4.5, -9.8, -27, 4],
        [1, -11.1, 12, 4],
        [7.6, -3, 75, 5, 0],
      ]),
      C.ink,
      W.face,
    );

    line(
      `bunny-closed-lid-${suffix}`,
      `bunny-lid-${suffix}`,
      0, 0,
      smooth([
        [-8, 1.5, -38, 0, 3],
        [-3.5, -1.6, -12, 3],
        [2, -1.8, 9, 3],
        [8, 1.1, 34, 3, 0],
      ]),
      C.ink,
      W.inner,
    );
  }

  // ----------------------------------------------------------
  // 13. Muzzle
  // ----------------------------------------------------------

  const muzzleL = organic([
    [-2, -10],
    [6, -4],
    [5, 5],
    [-4, 10],
    [-13, 8],
    [-18, 2],
    [-13, -6],
  ], 0.42);

  oval(
    "bunny-chin-shade",
    "bunny-sniff",
    0, 10,
    32, 12,
    C.creamShadow,
    { opacity: 0.5 },
  );

  path(
    "bunny-mouth-interior",
    "bunny-sniff",
    0, 5,
    organic([
      [-8, -2],
      [0, -3.5],
      [8, -2],
      [6, 5.5],
      [0, 8],
      [-6, 5.5],
    ], 0.36),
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
      [-4.5, 1, 230, 2.5],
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
    { fill: creamPaint(25, 22) },
  );

  path(
    "bunny-muzzle-R",
    "bunny-sniff",
    1.5, 0,
    mirrorX(muzzleL),
    C.creamLight,
    { fill: creamPaint(25, 22) },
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

  // ----------------------------------------------------------
  // 14. Nose and whiskers
  // ----------------------------------------------------------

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
      fill: paint(
        linear(
          C.noseLight,
          C.noseDark,
          14, 10,
          C.nose,
        ),
      ),
      stroke: stroke(W.detail, C.noseDark),
    },
  );

  oval(
    "bunny-nose-highlight",
    "bunny-nose",
    -2.1, -2.8,
    4.6, 2.2,
    "#FFE6E5",
    { opacity: 0.89, rotation: -14 },
  );

  const whiskerA = smooth([
    [0, 0, -12, 0, 5],
    [9, -2, -7, 4],
    [19, -2.5, 3, 5, 0],
  ]);

  const whiskerB = smooth([
    [0, 3, 12, 0, 4],
    [8, 5, 17, 4],
    [16, 7, 23, 4, 0],
  ]);

  for (const [suffix, side] of SIDES) {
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
        { opacity: 0.64 },
      );
    });

    line(
      `bunny-whisker-upper-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerA) : whiskerA,
      C.inkSoft,
      W.detail,
      0.7,
    );

    line(
      `bunny-whisker-lower-${suffix}`,
      `bunny-whiskers-${suffix}`,
      0, 0,
      side < 0 ? mirrorX(whiskerB) : whiskerB,
      C.inkSoft,
      W.detail,
      0.56,
    );
  }

  // ----------------------------------------------------------
  // 15. Front paws
  //
  // 首元のリボンとの余白を確保。
  // 角張っていた手先を丸い滴形へ近づける。
  // ----------------------------------------------------------

  const pawPoints = smooth([
    [-7, -8, -53, 5, 5],
    [0, -12, 0, 5, 5],
    [8, -6, 61, 6, 8],
    [12, 8, 88, 8, 8],
    [10, 18, 123, 6, 7],
    [3, 24, 167, 6, 6],
    [-5, 23, 200, 6, 6],
    [-12, 15, 259, 7, 8],
    [-11, 1, 284, 8, 7],
  ]);

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-paw-${suffix}`;

    path(
      `bunny-paw-silhouette-${suffix}`,
      parent,
      0, 0,
      side < 0 ? pawPoints : mirrorX(pawPoints),
      C.fur,
      {
        fill: furPaint(26, 38, 6),
        stroke: stroke(W.inner),
      },
    );

    path(
      `bunny-paw-glow-${suffix}`,
      parent,
      -2, 0,
      organic([
        [-4, -3],
        [1, -7],
        [5, 2],
        [4, 12],
        [0, 16],
        [-5, 9],
      ], 0.42),
      C.furLight,
      { opacity: 0.66 },
    );

    for (let i = 0; i < 2; i++) {
      line(
        `bunny-paw-toe-${suffix}-${i}`,
        parent,
        -3 + i * 6,
        19,
        smooth([
          [0, -3, 95, 0, 2],
          [0, 1, 95, 2, 0],
        ]),
        C.inkSoft,
        W.detail,
        0.72,
      );
    }
  }

  // ----------------------------------------------------------
  // 16. Mint ribbon
  //
  // 元のデザインを維持。
  // 横幅を少し抑え、首と両前足の境界を整理する。
  // ----------------------------------------------------------

  const ribbonLoop = smooth([
    [0, -2, -145, 2, 5],
    [-11, -8, -156, 6, 7],
    [-19, -7, 113, 4, 5],
    [-19, 3, 68, 5, 5],
    [-12, 8, 0, 6, 6],
    [-3, 3, -30, 5, 3],
  ]);

  path(
    "bunny-ribbon-tail-L",
    "bunny-ribbon-tail",
    0, 0,
    smooth([
      [-7, 0, 4, 2, 3],
      [-1, 1, 66, 3],
      [-4, 11, 115, 4],
      [-8, 18, 170, 2],
      [-10, 12, 230, 1],
      [-15, 14, 250, 2],
      [-12, 7, -55, 4],
    ]),
    C.ribbonDark,
    {
      fill: paint(
        linear(accent, C.ribbonDark, 19, 20),
      ),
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
      [10, 12, 105, 4],
      [7, 16, 180, 1],
      [3, 12, 225, 1],
      [0, 15, 230, 1],
      [-2, 8, -105, 4],
    ]),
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
            21, 19,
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
      smooth([
        [side * 5, 0, side < 0 ? 165 : 15, 0, 3],
        [side * 11, -2, side < 0 ? 195 : -15, 3, 0],
      ]),
      C.ribbonDark,
      W.detail,
      0.82,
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
    { rotation: -15, opacity: 0.76 },
  );

  // ----------------------------------------------------------
  // 17. Animation infrastructure
  //
  // 288 frames / 60 fps / 4.8 seconds at speed=1.
  //
  // 極端な speed でもフレーム数が0やInfinityにならない
  // ように制限する。通常の速度変更は既存仕様に準拠。
  // ----------------------------------------------------------

  const rate = Number.isFinite(speed) && speed > 0
    ? clamp(speed, 0.1, 8)
    : 1;

  const duration = Math.max(
    36,
    Math.round(END / rate),
  );

  const frame = (n: number): number =>
    clamp(
      Math.round(n * duration / END),
      0,
      duration,
    );

  const trackKeys = new Set<string>();

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: readonly Key[],
  ): void => {
    if (keys.length === 0) {
      return;
    }

    if (target.includes("#")) {
      if (!isValidVertexTrack(
        shapes,
        target,
        property,
      )) {
        return;
      }
    } else if (
      !shapes.some((s) => s.id === target) &&
      !groups.some((g) => g.id === target)
    ) {
      return;
    }

    const identity = `${target}:${property}`;

    if (trackKeys.has(identity)) {
      throw new Error(
        `Duplicate bunny animation track: ${identity}`,
      );
    }

    const byFrame = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Invalid bunny keyframe: ${identity}`,
        );
      }

      const mapped = frame(f);

      const key: Keyframe = {
        frame: mapped,
        value,
      };

      if (mapped < duration) {
        key.easing = easing ?? E.smooth;
      }

      byFrame.set(mapped, key);
    }

    const first = keys[0]!;

    byFrame.set(0, {
      frame: 0,
      value: first[1],
      easing: first[2] ?? E.smooth,
    });

    byFrame.set(duration, {
      frame: duration,
      value: first[1],
    });

    tracks.push({
      target,
      property,
      keyframes: [...byFrame.values()].sort(
        (a, b) => a.frame - b.frame,
      ),
    });

    trackKeys.add(identity);
  };

  const vertexTrack = (
    shapeId: string,
    subpathIndex: number,
    pointIndex: number,
    property: VertexProperty,
    keys: readonly Key[],
  ): void => {
    const shape = shapes.find(
      (s) => s.id === shapeId,
    );

    const target = makeVertexTarget(
      shape,
      subpathIndex,
      pointIndex,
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
    ([f, v, easing]): Key => [
      f,
      base + v * amplitude,
      easing,
    ],
  );

  const delay = (
    source: readonly Key[],
    amount: number,
  ): Key[] => source.map(
    ([f, v, easing]): Key => [
      f === 0 || f === END
        ? f
        : clamp(f + amount, 1, END - 1),
      v,
      easing,
    ],
  );

  // ----------------------------------------------------------
  // 18. Primary hop
  //
  // 0-57:       呼吸・匂いを嗅ぐ
  // 58-80:      耳を立て、予備動作
  // 81-91:      潰れと蹴り出し
  // 92-120:     跳躍
  // 121-128:    接地と衝撃吸収
  // 129-161:    遅れて収束
  // 162-216:    視線・鼻・耳の反応
  // 217-239:    小さな追い跳ね
  // 240-270:    収束
  // 271-288:    ループ境界へ復帰
  //
  // 主跳躍の頂点は14px程度に留め、
  // 長い耳がアートボードから飛び出すリスクを抑える。
  // ----------------------------------------------------------

  const hopKeys: Key[] = [
    [0, 0],
    [90, 0, E.linear],
  ];

  const appendArc = (
    start: number,
    end: number,
    height: number,
    step: number,
  ): void => {
    for (let f = start; f <= end; f += step) {
      const u = (f - start) / (end - start);

      hopKeys.push([
        f,
        -4 * height * u * (1 - u),
        E.linear,
      ]);
    }

    if ((end - start) % step !== 0) {
      hopKeys.push([end, 0, E.smooth]);
    }
  };

  appendArc(92, 120, 14, 2);

  hopKeys.push(
    [121, 0],
    [216, 0],
  );

  appendArc(218, 238, 7.5, 2);

  hopKeys.push(
    [239, 0],
    [END, 0],
  );

  tr("bunny-hop", "y", hopKeys);

  tr("bunny-hop", "scaleX", [
    [0, 1],
    [58, 1],
    [73, 1.025, E.anticipate],
    [85, 1.09, E.anticipate],
    [90, 1.105, E.launch],
    [96, 0.955, E.settle],
    [106, 0.985],
    [116, 0.97, E.fall],
    [124, 1.105, E.settle],
    [137, 0.98],
    [148, 1.015],
    [162, 1],
    [207, 1],
    [215, 1.05, E.launch],
    [222, 0.98],
    [232, 0.99],
    [241, 1.055, E.settle],
    [252, 0.99],
    [264, 1],
    [END, 1],
  ]);

  tr("bunny-hop", "scaleY", [
    [0, 1],
    [58, 1],
    [73, 0.975, E.anticipate],
    [85, 0.9, E.anticipate],
    [90, 0.865, E.launch],
    [96, 1.025, E.settle],
    [106, 0.985],
    [116, 1.015, E.fall],
    [124, 0.865, E.settle],
    [137, 1.02],
    [148, 0.986],
    [162, 1],
    [207, 1],
    [215, 0.94, E.launch],
    [222, 1.015],
    [232, 0.99],
    [241, 0.925, E.settle],
    [252, 1.008],
    [264, 1],
    [END, 1],
  ]);

  tr("bunny-hop", "x", [
    [0, 0],
    [58, 0],
    [86, -1.5],
    [106, 2.5],
    [120, 3],
    [162, 3],
    [216, 3],
    [238, 0],
    [END, 0],
  ]);

  // 足元を接地点とするため、
  // 接地中はルート全体の回転をゼロに保つ。
  tr("bunny-hop", "rotation", [
    [0, 0],
    [92, 0],
    [98, -1.2],
    [108, 1.15],
    [120, 0],
    [218, 0],
    [227, -0.65],
    [238, 0],
    [END, 0],
  ]);

  // ----------------------------------------------------------
  // 19. Ground reaction
  //
  // 滞空時の影は接地時より広く、淡くする。
  // 接地影を縮めて消すのではなく、
  // 広い影を残しながら接触成分だけを減衰させる。
  // ----------------------------------------------------------

  tr("bunny-shadow", "scaleX", [
    [0, 1],
    [90, 1.03],
    [106, 1.14],
    [120, 1],
    [124, 1.06],
    [143, 1],
    [216, 1],
    [228, 1.075],
    [238, 1],
    [END, 1],
  ]);

  tr("bunny-shadow", "scaleY", [
    [0, 1],
    [92, 1],
    [106, 1.18],
    [120, 1],
    [216, 1],
    [228, 1.08],
    [238, 1],
    [END, 1],
  ]);

  tr("bunny-shadow", "x", [
    [0, 0],
    [86, -1],
    [106, 2],
    [120, 3],
    [216, 3],
    [238, 0],
    [END, 0],
  ]);

  tr("bunny-shadow-contact", "opacity", [
    [0, shadowContact],
    [90, shadowContact, E.launch],
    [96, 0.035],
    [106, 0.008],
    [116, 0.045, E.fall],
    [120, shadowContact],
    [124, shadowContact * 1.15],
    [140, shadowContact],
    [216, shadowContact, E.launch],
    [222, 0.035],
    [228, 0.018],
    [238, shadowContact],
    [END, shadowContact],
  ]);

  tr("bunny-shadow-mid", "opacity", [
    [0, shadowMid],
    [92, shadowMid],
    [106, shadowMid * 0.46],
    [120, shadowMid],
    [218, shadowMid],
    [228, shadowMid * 0.68],
    [238, shadowMid],
    [END, shadowMid],
  ]);

  tr("bunny-shadow-wide", "opacity", [
    [0, shadowWide],
    [92, shadowWide],
    [106, shadowWide * 0.8],
    [120, shadowWide],
    [218, shadowWide],
    [228, shadowWide * 0.9],
    [238, shadowWide],
    [END, shadowWide],
  ]);

  // ----------------------------------------------------------
  // 20. Breathing
  // ----------------------------------------------------------

  tr("bunny-body", "scaleX", [
    [0, 1],
    [32, 1.024],
    [62, 1],
    [90, 1.012],
    [100, 0.986],
    [124, 1.025],
    [148, 1],
    [179, 1.025],
    [207, 1],
    [241, 1.014],
    [266, 1],
    [END, 1],
  ]);

  tr("bunny-body", "scaleY", [
    [0, 1],
    [32, 1.035],
    [62, 1],
    [90, 0.987],
    [100, 1.018],
    [124, 0.982],
    [148, 1],
    [179, 1.032],
    [207, 1],
    [241, 1.014],
    [266, 1],
    [END, 1],
  ]);

  tr("bunny-belly", "scaleX", [
    [0, 1],
    [35, 1.018],
    [65, 1],
    [160, 1],
    [183, 1.025],
    [208, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 21. Head overlap
  //
  // 頭の上下動は本体から遅れて発生する。
  // リボンはheadの子なので、首から独立して浮かない。
  // ----------------------------------------------------------

  tr("bunny-head", "y", [
    [0, -103],
    [34, -104.6],
    [63, -103],
    [84, -101.2],
    [93, -99.8, E.launch],
    [101, -104.5, E.settle],
    [111, -104],
    [120, -104.8],
    [128, -98.8, E.settle],
    [139, -105.2],
    [151, -102],
    [163, -103],
    [183, -104.4],
    [207, -103],
    [219, -101.7],
    [230, -104.6],
    [244, -100.6],
    [255, -103.8],
    [271, -103],
    [END, -103],
  ]);

  tr("bunny-head", "rotation", [
    [0, 0],
    [24, -0.8],
    [47, -3.3],
    [64, -1.4],
    [85, -2.6],
    [101, 2.4],
    [119, 0.8],
    [129, -2.8],
    [143, 1.4],
    [162, 0],
    [183, 3.4],
    [201, 1.1],
    [216, -1],
    [230, 1.5],
    [244, -1.8],
    [257, 0.6],
    [273, 0],
    [END, 0],
  ]);

  tr("bunny-head", "scaleY", [
    [0, 1],
    [90, 1],
    [96, 0.994],
    [106, 1.006],
    [121, 1.008],
    [128, 0.965],
    [140, 1.015],
    [158, 1],
    [218, 1],
    [244, 0.98],
    [257, 1.005],
    [273, 1],
    [END, 1],
  ]);

  tr("bunny-head", "scaleX", [
    [0, 1],
    [90, 1],
    [96, 1.006],
    [106, 0.995],
    [121, 0.995],
    [128, 1.028],
    [140, 0.99],
    [158, 1],
    [218, 1],
    [244, 1.015],
    [257, 0.996],
    [273, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 22. Ear acting
  //
  // 左耳が先に反応し、右耳が数フレーム遅れて反応する。
  // 角度を外向きに逃がしながら、跳躍中の耳の長さを抑える。
  // ----------------------------------------------------------

  tr("bunny-ear-L", "rotation", [
    [0, -13],
    [26, -14],
    [43, -13],
    [48, -7, E.launch],
    [54, -27, E.settle],
    [62, -10],
    [70, -16],
    [82, -13],
    [90, -19, E.launch],
    [98, -31],
    [108, -38],
    [116, -30],
    [123, -15],
    [129, -9],
    [137, -32, E.settle],
    [147, -10],
    [156, -18],
    [166, -13],
    [181, -9],
    [191, -24],
    [203, -11],
    [215, -15],
    [224, -27],
    [233, -22],
    [244, -8],
    [251, -24],
    [261, -11],
    [274, -13],
    [END, -13],
  ]);

  tr("bunny-ear-R", "rotation", [
    [0, 17],
    [30, 18],
    [49, 17],
    [55, 12, E.launch],
    [62, 29, E.settle],
    [72, 13],
    [82, 18],
    [92, 20, E.launch],
    [101, 35],
    [111, 41],
    [120, 30],
    [127, 13],
    [133, 9],
    [142, 35, E.settle],
    [152, 12],
    [163, 21],
    [176, 17],
    [188, 12],
    [198, 27],
    [211, 16],
    [220, 19],
    [229, 31],
    [238, 25],
    [249, 10],
    [256, 27],
    [266, 15],
    [278, 17],
    [END, 17],
  ]);

  tr("bunny-ear-L", "scaleY", [
    [0, 1],
    [44, 1],
    [54, 0.967],
    [70, 1],
    [90, 1],
    [98, 0.915],
    [108, 0.91],
    [120, 0.957],
    [129, 1.022],
    [137, 0.945],
    [148, 1.013],
    [166, 1],
    [215, 1],
    [228, 0.95],
    [244, 1.016],
    [253, 0.96],
    [272, 1],
    [END, 1],
  ]);

  tr("bunny-ear-R", "scaleY", [
    [0, 1],
    [50, 1],
    [62, 0.958],
    [80, 1],
    [92, 1],
    [102, 0.925],
    [111, 0.916],
    [124, 0.96],
    [133, 1.025],
    [142, 0.943],
    [154, 1.014],
    [176, 1],
    [220, 1],
    [233, 0.947],
    [249, 1.018],
    [258, 0.965],
    [278, 1],
    [END, 1],
  ]);

  tr("bunny-ear-L", "scaleX", [
    [0, 1],
    [90, 1],
    [105, 1.045],
    [129, 0.989],
    [137, 1.04],
    [150, 0.99],
    [166, 1],
    [218, 1],
    [229, 1.026],
    [246, 0.992],
    [273, 1],
    [END, 1],
  ]);

  tr("bunny-ear-R", "scaleX", [
    [0, 1],
    [92, 1],
    [110, 1.04],
    [133, 0.988],
    [142, 1.045],
    [155, 0.99],
    [176, 1],
    [223, 1],
    [234, 1.028],
    [251, 0.992],
    [278, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 23. Ear deformation
  //
  // 耳先の横移動だけでなく、接線も同じ変位場で変形。
  // 輪郭、内耳、ハイライトすべてを共通の shear field で
  // 曲げるため、耳の中の模様だけが取り残されにくい。
  //
  // detached / mirrored / asymmetric の違いを検証し、
  // 許可されているプロパティだけを登録する。
  // ----------------------------------------------------------

  const bendL: Key[] = [
    [0, 0],
    [45, 0, E.launch],
    [55, -5.8, E.settle],
    [65, 2.1],
    [79, 0],
    [92, 0, E.launch],
    [105, -7.2],
    [116, -2.2],
    [129, 5.3, E.settle],
    [140, -5.9],
    [152, 2.3],
    [170, 0],
    [184, 0],
    [193, -3.7],
    [206, 0],
    [219, 0],
    [231, -4.7],
    [245, 3.4],
    [254, -2.2],
    [274, 0],
    [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0],
    [51, 0, E.launch],
    [63, 5.2, E.settle],
    [74, -2],
    [86, 0],
    [95, 0, E.launch],
    [110, 6.8],
    [122, 2.1],
    [134, -5.1, E.settle],
    [145, 5.4],
    [157, -2.1],
    [180, 0],
    [190, 0],
    [200, 3.4],
    [213, 0],
    [224, 0],
    [236, 4.2],
    [250, -3],
    [259, 2],
    [278, 0],
    [END, 0],
  ];

  const bendShape = (
    shapeId: string,
    keys: readonly Key[],
  ): void => {
    const shape = shapes.find(
      (s) => s.id === shapeId,
    );

    if (!shape || shape.type !== "polygon") {
      return;
    }

    const subpaths = getPathSubpaths(shape);

    const earLength = shapeId.endsWith("-L")
      ? 62
      : 51;

    for (
      let si = 0;
      si < subpaths.length;
      si++
    ) {
      const points = subpaths[si];

      if (!points || points.length < 2) {
        continue;
      }

      for (
        let pi = 0;
        pi < points.length;
        pi++
      ) {
        const p = resolveVertex(shape, si, pi);

        if (!p) {
          continue;
        }

        const raw = (-p.y - 9) / earLength;
        const u = clamp(raw, 0, 1);

        const weight = u * u;

        if (weight < 0.012) {
          continue;
        }

        vertexTrack(
          shapeId,
          si,
          pi,
          "x",
          drive(keys, p.x, weight),
        );

        const c = p.cubic;

        if (
          !c ||
          c.inRotation !== undefined
        ) {
          continue;
        }

        const slope =
          raw > 0 && raw < 1
            ? -2 * u / earLength
            : 0;

        const theta =
          c.rotation * Math.PI / 180;

        const tx = Math.cos(theta);
        const ty = Math.sin(theta);

        const transformedTangent = (
          delta: number,
        ) => {
          const nx = tx + delta * slope * ty;
          const ny = ty;

          const angle =
            Math.atan2(ny, nx) * 180 / Math.PI;

          const change =
            ((angle - c.rotation + 540) % 360) - 180;

          return {
            rotation: c.rotation + change,
            length: Math.hypot(nx, ny),
          };
        };

        if (supportsVertexProperty(p, "rotation")) {
          vertexTrack(
            shapeId,
            si,
            pi,
            "rotation",
            keys.map(([f, delta, easing]): Key => [
              f,
              transformedTangent(delta).rotation,
              easing,
            ]),
          );
        }

        for (const prop of [
          "inDistance",
          "outDistance",
        ] as const) {
          if (!supportsVertexProperty(p, prop)) {
            continue;
          }

          const base =
            c[prop] ?? c.distance ?? 0;

          vertexTrack(
            shapeId,
            si,
            pi,
            prop,
            keys.map(([f, delta, easing]): Key => [
              f,
              base * transformedTangent(delta).length,
              easing,
            ]),
          );
        }
      }
    }
  };

  for (const [suffix, keys] of [
    ["L", bendL],
    ["R", bendR],
  ] as const) {
    for (const part of [
      "silhouette",
      "inner",
      "rim-light",
      "inner-glow",
      "inner-shade",
      "fold",
    ]) {
      bendShape(
        `bunny-ear-${part}-${suffix}`,
        keys,
      );
    }
  }

  // ----------------------------------------------------------
  // 24. Hind feet
  //
  // 足の回転は滞空中だけ。
  // 接地時は足裏の位置を維持しながら高さを変える。
  // ----------------------------------------------------------

  const footSquash: Key[] = [
    [0, 1],
    [82, 1],
    [90, 0.94],
    [99, 1.035],
    [114, 1],
    [120, 1],
    [124, 0.91, E.settle],
    [136, 1.025],
    [150, 1],
    [210, 1],
    [216, 0.965],
    [227, 1.02],
    [238, 1],
    [242, 0.95],
    [255, 1],
    [END, 1],
  ];

  for (const [suffix, side] of SIDES) {
    const parent = `bunny-foot-${suffix}`;

    tr(parent, "rotation", [
      [0, 0],
      [92, 0],
      [98, side * 8],
      [106, side * 13],
      [114, side * 5],
      [120, 0],
      [218, 0],
      [228, side * 5],
      [238, 0],
      [END, 0],
    ]);

    tr(parent, "scaleY", footSquash);

    tr(
      parent,
      "scaleX",
      footSquash.map(([f, v, easing]): Key => [
        f,
        1 + (1 - v) * 0.6,
        easing,
      ]),
    );

    // 底辺のローカル y は12。
    // scaleYの変化に応じて原点を補正する。
    // 滞空時のみ小さな引き上げを加える。
    tr(
      parent,
      "y",
      footSquash.map(([f, v, easing]): Key => {
        let lift = 0;

        if (f > 92 && f < 120) {
          const u = (f - 92) / 28;
          lift = -2.5 * Math.sin(Math.PI * u);
        }

        if (f > 218 && f < 238) {
          const u = (f - 218) / 20;
          lift = -1.3 * Math.sin(Math.PI * u);
        }

        return [
          f,
          -12 * v + lift,
          easing,
        ];
      }),
    );
  }

  // ----------------------------------------------------------
  // 25. Front paws
  //
  // 予備動作で胸に寄せ、
  // 上昇で一瞬遅れて引き上げる。
  // ----------------------------------------------------------

  tr("bunny-paw-L", "rotation", [
    [0, 9],
    [35, 7.5],
    [65, 9],
    [86, 16],
    [94, 12],
    [102, 23],
    [112, 15],
    [121, 4],
    [130, -3],
    [142, 15],
    [154, 7],
    [167, 9],
    [183, 5],
    [201, 9],
    [216, 14],
    [228, 18],
    [241, 3],
    [253, 12],
    [272, 9],
    [END, 9],
  ]);

  tr("bunny-paw-R", "rotation", [
    [0, -9],
    [38, -7.5],
    [68, -9],
    [88, -15],
    [96, -12],
    [105, -21],
    [115, -13],
    [124, -4],
    [133, 2],
    [145, -14],
    [158, -7],
    [172, -9],
    [189, -5],
    [207, -9],
    [219, -13],
    [231, -17],
    [244, -3],
    [256, -12],
    [275, -9],
    [END, -9],
  ]);

  for (const [suffix] of SIDES) {
    const offset = suffix === "L" ? 0 : 2;

    tr(
      `bunny-paw-${suffix}`,
      "y",
      delay([
        [0, -7],
        [85, -7],
        [100, -11],
        [114, -9],
        [130, -5],
        [147, -7],
        [216, -7],
        [229, -9.5],
        [244, -5.5],
        [260, -7],
        [END, -7],
      ], offset),
    );
  }

  // ----------------------------------------------------------
  // 26. Nose twitch
  //
  // 元の不規則なsniff burstを維持しつつ、
  // 鼻の上下動と口元の収縮を見える大きさにする。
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
    [57, 0.58],
    [62, 0],
    [77, 0, E.launch],
    [81, 0.82],
    [86, 0],
    [144, 0, E.launch],
    [148, 0.7],
    [153, 0.12, E.launch],
    [157, 0.98],
    [162, 0.06, E.launch],
    [166, 0.65],
    [171, 0],
    [182, 0, E.launch],
    [186, 0.9],
    [190, 0.08, E.launch],
    [194, 0.74],
    [199, 0],
    [202, 0, E.launch],
    [205, 0.55],
    [209, 0],
    [259, 0, E.launch],
    [262, 0.72],
    [266, 0.05, E.launch],
    [270, 0.88],
    [276, 0],
    [END, 0],
  ];

  tr(
    "bunny-nose",
    "y",
    drive(sniffActivity, -3, -2.1),
  );

  tr(
    "bunny-nose",
    "scaleX",
    drive(sniffActivity, 1, 0.15),
  );

  tr(
    "bunny-nose",
    "scaleY",
    drive(sniffActivity, 1, -0.22),
  );

  tr("bunny-nose", "x", [
    [0, 0],
    [12, 0],
    [15, -0.45],
    [23, 0.55],
    [30, -0.35],
    [36, 0],
    [77, 0],
    [81, 0.35],
    [86, 0],
    [144, 0],
    [148, -0.48],
    [157, 0.56],
    [166, -0.3],
    [173, 0],
    [182, 0],
    [186, 0.4],
    [194, -0.42],
    [200, 0],
    [259, 0],
    [262, -0.35],
    [270, 0.4],
    [277, 0],
    [END, 0],
  ]);

  tr(
    "bunny-sniff",
    "y",
    drive(sniffActivity, 19, -0.85),
  );

  tr(
    "bunny-sniff",
    "scaleX",
    drive(sniffActivity, 1, 0.055),
  );

  tr(
    "bunny-sniff",
    "scaleY",
    drive(sniffActivity, 1, -0.065),
  );

  for (const [suffix, side] of SIDES) {
    const activity = delay(sniffActivity, 1);

    tr(
      `bunny-muzzle-${suffix}`,
      "scaleX",
      drive(activity, 1, 0.055),
    );

    tr(
      `bunny-muzzle-${suffix}`,
      "scaleY",
      drive(activity, 1, -0.065),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "rotation",
      drive(activity, 0, side * -8),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "y",
      drive(activity, 18, -0.6),
    );
  }

  // ----------------------------------------------------------
  // 27. Gaze and mouth expression
  //
  // 鼻の反応と耳の向きに合わせて視線を移す。
  // 元の顔の比率を維持するため移動量は小さくする。
  // ----------------------------------------------------------

  const gazeX: Key[] = [
    [0, 0],
    [37, 0],
    [41, -1.05, E.settle],
    [58, -1.05],
    [66, -0.3],
    [76, 0],
    [90, 0],
    [100, 0.7],
    [111, 0.45],
    [123, 0],
    [160, 0],
    [174, 1.05, E.settle],
    [194, 1.05],
    [202, 0.3],
    [213, 0],
    [END, 0],
  ];

  const gazeY: Key[] = [
    [0, 0],
    [37, 0],
    [41, -0.7],
    [58, -0.65],
    [76, 0],
    [91, 0],
    [102, -0.55],
    [121, 0.45],
    [141, 0],
    [172, 0],
    [181, -0.4],
    [194, -0.4],
    [211, 0],
    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    tr(
      `bunny-gaze-${suffix}`,
      "x",
      drive(gazeX, -side * 0.65, 1),
    );

    tr(
      `bunny-gaze-${suffix}`,
      "y",
      gazeY,
    );
  }

  tr("bunny-mouth-interior", "scaleY", [
    [0, 1],
    [35, 1],
    [48, 1.12],
    [67, 1],
    [86, 1],
    [101, 1.25],
    [113, 1.18],
    [128, 0.85],
    [149, 1],
    [176, 1],
    [188, 1.2],
    [204, 1],
    [218, 1],
    [229, 1.13],
    [244, 0.95],
    [263, 1],
    [END, 1],
  ]);

  const smileActivity: Key[] = [
    [0, 0],
    [39, 0],
    [56, 0.4],
    [76, 0],
    [92, 0],
    [105, 0.8],
    [116, 0.8],
    [130, -0.3],
    [154, 0],
    [173, 0],
    [190, 1],
    [205, 0.3],
    [216, 0],
    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const id = `bunny-smile-${suffix}`;
    const shape = shapes.find((s) => s.id === id);

    const p = resolveVertex(shape, 0, 3);

    if (!p) {
      continue;
    }

    vertexTrack(
      id, 0, 3, "y",
      drive(smileActivity, p.y, -1.6),
    );

    vertexTrack(
      id, 0, 3, "x",
      drive(smileActivity, p.x, side * 0.9),
    );
  }

  // ----------------------------------------------------------
  // 28. Blinking
  //
  // 通常: 約4framesで閉じ、1frame保持、6framesで開く。
  // 着地: やや強い反射的な閉眼。
  // ダブルブリンク: 2回目を短くする。
  //
  // 閉眼時は瞳を隠し、専用の閉じ目を表示する。
  // ----------------------------------------------------------

  const blink: Key[] = [
    [0, 1],

    [32, 1, E.close],
    [35, 0.62, E.close],
    [37, 0.045, E.linear],
    [38, 0.045, E.open],
    [42, 0.82, E.settle],
    [45, 1],

    [116, 1, E.close],
    [119, 0.55, E.close],
    [122, 0.045, E.linear],
    [125, 0.045, E.open],
    [130, 0.84, E.settle],
    [134, 1],

    [190, 1, E.close],
    [194, 0.045, E.linear],
    [195, 0.045, E.open],
    [200, 1],

    [205, 1, E.close],
    [208, 0.075, E.open],
    [213, 1],

    [236, 1, E.close],
    [240, 0.12, E.open],
    [246, 1],

    [END, 1],
  ];

  for (const [suffix, side] of SIDES) {
    const offset = suffix === "L" ? 0 : 1;
    const eyeKeys = delay(blink, offset);

    tr(
      `bunny-eye-${suffix}`,
      "scaleY",
      eyeKeys,
    );

    tr(
      `bunny-eye-${suffix}`,
      "scaleX",
      eyeKeys.map(([f, v, easing]): Key => [
        f,
        1 + (1 - v) * 0.055,
        easing,
      ]),
    );

    tr(
      `bunny-eye-${suffix}`,
      "opacity",
      eyeKeys.map(([f, v, easing]): Key => [
        f,
        clamp((v - 0.045) / 0.24, 0, 1),
        easing,
      ]),
    );

    tr(
      `bunny-lid-${suffix}`,
      "opacity",
      eyeKeys.map(([f, v, easing]): Key => [
        f,
        1 - clamp((v - 0.045) / 0.24, 0, 1),
        easing,
      ]),
    );

    tr(
      `bunny-brow-group-${suffix}`,
      "y",
      delay([
        [0, -17],
        [32, -17],
        [38, -15.7],
        [46, -17],
        [55, -18.4],
        [70, -17],
        [90, -17],
        [104, -19],
        [116, -17.5],
        [125, -14.8],
        [140, -17],
        [174, -17],
        [185, suffix === "L" ? -19 : -20.2],
        [197, -16.2],
        [213, -17],
        [240, -15.8],
        [253, -17],
        [END, -17],
      ], offset),
    );

    tr(
      `bunny-brow-group-${suffix}`,
      "rotation",
      [
        [0, 0],
        [39, 0],
        [54, side * 5],
        [72, 0],
        [92, 0],
        [104, side * -5],
        [126, side * 4],
        [149, 0],
        [174, 0],
        [186, side * -6],
        [213, 0],
        [END, 0],
      ],
    );
  }

  // ----------------------------------------------------------
  // 29. Tail overlap
  // ----------------------------------------------------------

  tr("bunny-tail", "rotation", [
    [0, 0],
    [30, 3],
    [58, -3],
    [80, 0],
    [93, -4],
    [103, -12],
    [113, 3],
    [126, 12],
    [139, -6],
    [151, 3],
    [168, 0],
    [190, 4],
    [211, -2],
    [230, -7],
    [244, 8],
    [255, -3],
    [273, 0],
    [END, 0],
  ]);

  const tailStretch: Key[] = [
    [0, 1],
    [92, 1],
    [103, 1.065],
    [120, 1],
    [128, 0.92],
    [142, 1.025],
    [162, 1],
    [218, 1],
    [230, 1.035],
    [244, 0.96],
    [261, 1],
    [END, 1],
  ];

  tr("bunny-tail", "scaleY", tailStretch);

  tr(
    "bunny-tail",
    "scaleX",
    tailStretch.map(([f, v, easing]): Key => [
      f,
      1 + (1 - v) * 0.8,
      easing,
    ]),
  );

  // ----------------------------------------------------------
  // 30. Ribbon overlap
  //
  // headに追従したうえで、布端だけが遅れて揺れる。
  // ----------------------------------------------------------

  tr("bunny-ribbon", "rotation", [
    [0, 0],
    [35, 0.6],
    [65, 0],
    [92, -1.5],
    [103, -3],
    [114, 1.5],
    [127, 3.5],
    [140, -1.8],
    [153, 0.7],
    [165, 0],
    [188, 0.8],
    [216, 0],
    [231, -2],
    [245, 2.4],
    [260, 0],
    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "rotation", [
    [0, 0],
    [37, 2],
    [68, -1],
    [92, 0, E.launch],
    [104, -13],
    [116, -6],
    [128, 13],
    [136, 16, E.settle],
    [146, -8],
    [156, 4],
    [168, -1],
    [180, 0],
    [202, 2],
    [216, 0],
    [232, -8],
    [245, 10],
    [255, -4],
    [274, 0],
    [END, 0],
  ]);

  tr("bunny-ribbon-tail", "scaleY", [
    [0, 1],
    [92, 1],
    [105, 0.94],
    [116, 0.98],
    [128, 1.045],
    [142, 0.967],
    [156, 1.012],
    [174, 1],
    [218, 1],
    [232, 0.965],
    [245, 1.025],
    [264, 1],
    [END, 1],
  ]);

  // ----------------------------------------------------------
  // 31. Final validation
  //
  // 登録する全トラックを再確認。
  // 不正な頂点参照を含むアニメーションは出力しない。
  // 全トラックの開始値と終了値を一致させる。
  // ----------------------------------------------------------

  const validatedTracks = tracks.filter((track) => {
    if (!track.target.includes("#")) {
      return (
        shapes.some((s) => s.id === track.target) ||
        groups.some((g) => g.id === track.target)
      );
    }

    return isValidVertexTrack(
      shapes,
      track.target,
      track.property,
    );
  });

  for (const track of validatedTracks) {
    const first = track.keyframes[0];

    const last =
      track.keyframes[track.keyframes.length - 1];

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

    for (
      let i = 1;
      i < track.keyframes.length;
      i++
    ) {
      const prev = track.keyframes[i - 1]!;
      const current = track.keyframes[i]!;

      if (current.frame <= prev.frame) {
        throw new Error(
          `Unordered bunny keys: ${track.target}:${track.property}`,
        );
      }
    }
  }

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks: validatedTracks,
  });
}
