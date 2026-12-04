// src/chars/bunny.ts
// rive-mcp by ODU33104. Original vector character.
// See LICENSE and AGENTS.md.
//
// Round 5
// Base commit: 1f97404
// Base blob: 9b6aa26ed3d58025ae954c7139e943114cde2a28
//
// Round 4 の主要な cubic Bezier の輪郭と配色を維持。
// アニメーションの演技、跳躍、接地、視線、鼻、耳を改善。
// 接地影のグラデーションを簡略化し、粒状の縁を抑える。
// 耳の変形は全レイヤーに共通の変位場を適用する。
// 頂点参照と許可プロパティを生成時に検証する。
//
// 288 frames / 60 fps / 4.8 seconds at speed=1.
//
// 実装上の判断:
// - Round 4 の造形を基本としてコードを整理。
// - 跳躍の予備動作を短くし、空中と接地の差を明確化。
// - 全身を機械的に左右移動させず、その場で跳ねる演技に変更。
// - 閉眼は専用の曲線と目の縮小を組み合わせる。
// - 頂点トラックの不要な増加を抑制。
//
// GitHub の Round 4 ソースは確認済み。
// 本修正版のコンパイルおよびランタイム描画は未検証。
// GitHub への書き込みは行っていない。

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec,
} from "../rivWriter.js";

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

type Cubic = readonly [
  Vec,
  Vec,
  Vec,
  Vec,
];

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

// ============================================================
// 01. Numeric helpers
// ============================================================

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
    const x = Number.parseInt(
      a.slice(i, i + 2),
      16,
    );

    const y = Number.parseInt(
      b.slice(i, i + 2),
      16,
    );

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
  return Math.hypot(
    b.x - a.x,
    b.y - a.y,
  );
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
  return (
    ((a - b + 180) % 360 + 360) % 360
  ) - 180;
}

function smootherStep(u: number): number {
  const t = clamp(u, 0, 1);

  return t * t * t *
    (t * (t * 6 - 15) + 10);
}

// ============================================================
// 02. Cubic Bezier geometry
//
// Round 4 で改善した明示的な cubic 曲線を維持する。
// De Casteljau 分割は曲線の元の形状を変更しない。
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

  const [left, right] = splitCubic(
    curve,
    0.5,
  );

  subdivide(
    left,
    output,
    maxLength,
    depth + 1,
  );

  subdivide(
    right,
    output,
    maxLength,
    depth + 1,
  );
}

function curvesToPoints(
  curves: readonly Cubic[],
  closed: boolean,
  maxLength = 4.5,
): Point[] {
  const segments: Cubic[] = [];

  for (const curve of curves) {
    subdivide(
      curve,
      segments,
      maxLength,
    );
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

    const outDistance = distance(
      p,
      current[1],
    );

    const inDistance = previous
      ? distance(p, previous[2])
      : 0;

    const outAngle = outDistance > 1e-7
      ? direction(p, current[1])
      : previous && inDistance > 1e-7
        ? direction(previous[2], p)
        : direction(p, current[3]);

    const inAngle =
      previous && inDistance > 1e-7
        ? direction(p, previous[2])
        : outAngle + 180;

    const detached =
      inDistance > 1e-7 &&
      outDistance > 1e-7 &&
      Math.abs(
        angleDifference(
          inAngle,
          outAngle + 180,
        ),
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
    const last =
      segments[segments.length - 1]!;

    const p = last[3];

    const inDistance = distance(
      p,
      last[2],
    );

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

  const first = vec(
    start[0],
    start[1],
  );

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

  if (
    closed &&
    distance(first, current) > 1e-6
  ) {
    throw new Error(
      "Bunny: closed cubic path must return to start",
    );
  }

  return curvesToPoints(
    curves,
    closed,
    maxLength,
  );
}

function organic(
  vertices: readonly XY[],
  tension = 0.34,
  closed = true,
  maxLength = 4.5,
): Point[] {
  const n = vertices.length;

  if (n < 2) {
    throw new Error(
      "Bunny: insufficient organic path vertices",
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

  const count = closed
    ? n
    : n - 1;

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

            rotation:
              180 - p.cubic.rotation,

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

// ============================================================
// 04. Vertex topology validation
// ============================================================

function getSubpaths(
  shape: ShapeSpec,
): readonly (readonly Point[])[] {
  if (shape.type !== "polygon") {
    return [];
  }

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map(
      (subpath) => subpath.points,
    );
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
  if (
    property === "x" ||
    property === "y"
  ) {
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
    !supportsVertexProperty(
      point,
      property,
    )
  ) {
    return undefined;
  }

  return (
    `${shape.id}#p${subpathIndex}_${pointIndex}`
  );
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
    supportsVertexProperty(
      point,
      property,
    )
  );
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
    ([frame, value, easing]): Key => [
      frame,
      base + value * amplitude,
      easing,
    ],
  );
}

function delay(
  source: readonly Key[],
  frames: number,
): Key[] {
  return source.map(
    ([frame, value, easing]): Key => [
      frame === 0 || frame === END
        ? frame
        : clamp(
            frame + frames,
            1,
            END - 1,
          ),

      value,
      easing,
    ],
  );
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

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

  const C = {
    ink: dark
      ? "#443148"
      : "#49343E",

    inkSoft: dark
      ? "#795565"
      : "#89636A",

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

    shadow: dark
      ? "#100B18"
      : "#856476",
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
      stroke: stroke(
        thickness,
        color,
      ),
    });
  };

  // ==========================================================
  // 07. Hierarchy
  //
  // layout: 固定のフレーミング
  // hop: 地面を基準とする全身の跳躍
  // body: 胴体と前足
  // head: 頭部と耳、表情、首元のリボン
  //
  // 影は hop の外側に置く。
  // ==========================================================

  g(
    "bunny-shadow",
    "root",
    -3,
    105,
  );

  g(
    "bunny-layout",
    "root",
    -3,
    103,
    {
      scaleX: 1.035,
      scaleY: 0.97,
    },
  );

  g(
    "bunny-hop",
    "bunny-layout",
  );

  g(
    "bunny-tail",
    "bunny-hop",
    47,
    -45,
  );

  g(
    "bunny-body",
    "bunny-hop",
    0,
    -43,
  );

  g(
    "bunny-foot-L",
    "bunny-hop",
    -28,
    -12,
  );

  g(
    "bunny-foot-R",
    "bunny-hop",
    28,
    -12,
  );

  g(
    "bunny-head",
    "bunny-hop",
    -3,
    -103,
  );

  g(
    "bunny-ear-R",
    "bunny-head",
    25,
    -34,
    {
      rotation: 17,
    },
  );

  g(
    "bunny-ear-L",
    "bunny-head",
    -25,
    -34,
    {
      rotation: -13,
    },
  );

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
      {
        opacity: 0,
      },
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
      {
        rotation: -side * 9,
      },
    );
  }

  g(
    "bunny-sniff",
    "bunny-head",
    0,
    19,
  );

  g(
    "bunny-nose",
    "bunny-sniff",
    0,
    -3,
  );

  g(
    "bunny-mouth",
    "bunny-sniff",
    0,
    4,
  );

  g(
    "bunny-ribbon",
    "bunny-head",
    3,
    39,
  );

  g(
    "bunny-ribbon-tail",
    "bunny-ribbon",
    3,
    3,
  );

  // ==========================================================
  // 08. Ground shadow
  //
  // Round 4 の画像で見られた粒状の影の縁に対し、
  // 透明色を含む radial gradient を使用しない。
  //
  // 低不透明度の楕円を重ね、柔らかな接地影を作る。
  // ==========================================================

  const shadowWide = dark ? 0.075 : 0.065;
  const shadowSoft = dark ? 0.11 : 0.085;
  const shadowMid = dark ? 0.17 : 0.12;
  const shadowContact = dark ? 0.3 : 0.21;

  oval(
    "bunny-shadow-wide",
    "bunny-shadow",
    0, 0,
    154, 20,
    C.shadow,
    {
      opacity: shadowWide,
    },
  );

  oval(
    "bunny-shadow-soft",
    "bunny-shadow",
    0, -0.5,
    145, 16,
    C.shadow,
    {
      opacity: shadowSoft,
    },
  );

  oval(
    "bunny-shadow-mid",
    "bunny-shadow",
    0, -1,
    130, 11,
    C.shadow,
    {
      opacity: shadowMid,
    },
  );

  oval(
    "bunny-shadow-contact",
    "bunny-shadow",
    0, -3,
    109, 6,
    C.shadow,
    {
      opacity: shadowContact,
    },
  );

  // ==========================================================
  // 09. Cotton tail
  //
  // Round 4 の輪郭を維持。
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
    {
      opacity: 0.74,
    },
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
    {
      opacity: 0.12,
    },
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
    {
      fill: creamPaint(62, 59),
    },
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
    {
      opacity: 0.36,
    },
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

  // ==========================================================
  // 12. Hind feet
  //
  // Round 4 の滑らかな足裏を維持。
  // 足の頂点上の最大 y は 12。
  // 接地アニメーションではこの値を利用する。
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
      {
        opacity: 0.16,
      },
    );

    path(
      `bunny-foot-highlight-${suffix}`,
      parent,
      -2, -1,
      footHighlight,
      C.furLight,
      {
        opacity: 0.7,
      },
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

  // ==========================================================
  // 13. Ears
  //
  // Round 4 の外耳・内耳の主曲線をそのまま維持する。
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
      `bunny-ear-silhouette-${suffix}`,
      parent,
      0, 0,
      left
        ? earOuterL
        : earOuterR,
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
      left
        ? earInnerL
        : earInnerR,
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
          [
            -16, -27,
            -15, tipY + 25,
            -9, tipY + 12,
          ],
          [
            -6, tipY + 6,
            -3, tipY + 4,
            0, tipY + 4,
          ],
          [
            -6, tipY + 12,
            -10, tipY + 27,
            -11, -31,
          ],
          [-12, -21, -9, -13, -9, -10],
          [-9, -7, -11, -7, -12, -10],
        ],
        true,
        3.5,
      ),
      C.creamLight,
      {
        opacity: 0.72,
      },
    );

    path(
      `bunny-ear-inner-glow-${suffix}`,
      parent,
      0, 0,
      bezier(
        [-5, tipY + 21],
        [
          [
            -3, tipY + 13,
            3, tipY + 11,
            6, tipY + 19,
          ],
          [
            9, tipY + 29,
            7, -30,
            4, -22,
          ],
          [2, -17, -1, -18, -3, -24],
          [
            -7, -34,
            -8, tipY + 30,
            -5, tipY + 21,
          ],
        ],
        true,
        3.5,
      ),
      C.pinkLight,
      {
        opacity: 0.48,
      },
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
      {
        opacity: 0.16,
      },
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

  // ==========================================================
  // 14. Head
  //
  // Round 4 の滑らかな額と頬を維持。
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
    {
      opacity: 0.13,
    },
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
    {
      opacity: 0.38,
    },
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

  // ==========================================================
  // 15. Face mask and cheeks
  // ==========================================================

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

  // ==========================================================
  // 16. Eyes and eyelids
  //
  // 白目・虹彩の基本形状は Round 4 を維持。
  // 視線、目の開き方、閉眼曲線を独立して制御する。
  // ==========================================================

  const brow = bezier(
    [-7, 2],
    [
      [-3, -2, 2, -2, 7, 1],
    ],
    false,
    3,
  );

  const closedLid = bezier(
    [-8.5, 1.4],
    [
      [-4, -2.8, 4, -2.8, 8.5, 1.4],
    ],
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
      side < 0
        ? brow
        : mirrorX(brow),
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
      {
        opacity: 0.11,
      },
    );

    oval(
      `bunny-eye-white-${suffix}`,
      parent,
      0, 0,
      18.5, 24,
      C.creamLight,
      {
        stroke: stroke(W.detail),
      },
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
      {
        opacity: 0.48,
      },
    );

    oval(
      `bunny-eye-shine-main-${suffix}`,
      gaze,
      -2.8, -4.4,
      4.7, 5.6,
      C.eyeLight,
      {
        rotation: -15,
      },
    );

    oval(
      `bunny-eye-shine-small-${suffix}`,
      gaze,
      2.8, 3.4,
      2.2, 2.5,
      C.eyeLight,
      {
        opacity: 0.92,
      },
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
      closedLid,
      C.ink,
      W.inner,
    );
  }

  // ==========================================================
  // 17. Muzzle and mouth
  //
  // 口元の元の形状は維持。
  // 内側の口と前歯を同じグループに保持する。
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
    "bunny-chin-shade",
    "bunny-sniff",
    0, 10,
    31, 11,
    C.creamShadow,
    {
      opacity: 0.32,
    },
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
    {
      fill: creamPaint(26, 22),
    },
  );

  path(
    "bunny-muzzle-R",
    "bunny-sniff",
    1.5, 0,
    mirrorX(muzzle),
    C.creamLight,
    {
      fill: creamPaint(26, 22),
    },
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

  // ==========================================================
  // 19. Whiskers and freckles
  // ==========================================================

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
        {
          opacity: 0.62,
        },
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
      {
        opacity: 0.64,
      },
    );

    path(
      `bunny-paw-shade-${suffix}`,
      parent,
      0, 0,
      pawShade,
      C.furDeep,
      {
        opacity: 0.12,
      },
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

  // ==========================================================
  // 22. Animation infrastructure
  // ==========================================================

  const rate =
    Number.isFinite(speed) &&
    speed > 0
      ? clamp(speed, 0.1, 8)
      : 1;

  const duration = Math.max(
    36,
    Math.round(END / rate),
  );

  const frame = (
    value: number,
  ): number => clamp(
    Math.round(
      value * duration / END,
    ),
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
        `Bunny: unknown animation target ${target}`,
      );
    }

    const identity = `${target}:${property}`;

    if (identities.has(identity)) {
      throw new Error(
        `Bunny: duplicate track ${identity}`,
      );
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
        throw new Error(
          `Bunny: invalid keyframe ${identity}`,
        );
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
      throw new Error(
        `Bunny: invalid source loop ${identity}`,
      );
    }

    const mapped = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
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

    mapped.set(0, {
      frame: 0,
      value: first[1],
      easing: first[2] ?? E.smooth,
    });

    mapped.set(duration, {
      frame: duration,
      value: first[1],
    });

    const keyframes = [
      ...mapped.values(),
    ].sort(
      (a, b) => a.frame - b.frame,
    );

    identities.add(identity);

    // 定数だけのトラックは出力しない。
    // 初期値は各 shape / group の定義で保持される。
    //
    // 動的な値を持つトラックだけを生成して
    // 不要な .riv の肥大化を抑える。

    const constant = keyframes.every(
      (key) =>
        Math.abs(
          (key.value ?? 0) - first[1],
        ) < 1e-8,
    );

    if (constant) {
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
    subpathIndex: number,
    pointIndex: number,
    property: VertexProperty,
    keys: readonly Key[],
  ): void => {
    const target = vertexTarget(
      shapeMap.get(shapeId),
      subpathIndex,
      pointIndex,
      property,
    );

    if (target === undefined) {
      throw new Error(
        `Bunny: invalid vertex ${shapeId}#p${subpathIndex}_${pointIndex}:${property}`,
      );
    }

    tr(
      target,
      property,
      keys,
    );
  };

  // ==========================================================
  // 23. Main acting timeline
  //
  // 000-034: relaxed breathing and short sniffs
  // 035-065: notices something, gaze and ears react
  // 066-087: anticipation
  // 088-114: main hop
  // 115-151: landing, follow-through and recovery
  // 152-197: curious look and cheerful expression
  // 198-215: second anticipation
  // 216-238: small happy hop
  // 239-267: landing and settling
  // 268-288: seamless return to neutral
  //
  // 跳躍軌道のピークを短く明確にする。
  // 全身の y は重力に近い放物線で制御する。
  // ==========================================================

  const hop: Key[] = [
    [0, 0],
    [87, 0, E.linear],
  ];

  const appendArc = (
    from: number,
    to: number,
    height: number,
  ): void => {
    for (let f = from; f <= to; f += 1) {
      const u =
        (f - from) / (to - from);

      hop.push([
        f,
        -4 * height * u * (1 - u),
        E.linear,
      ]);
    }
  };

  appendArc(
    88,
    114,
    18,
  );

  hop.push(
    [115, 0],
    [215, 0, E.linear],
  );

  appendArc(
    216,
    238,
    12,
  );

  hop.push(
    [239, 0],
    [END, 0],
  );

  tr(
    "bunny-hop",
    "y",
    hop,
  );

  // 全身の潰れと伸び。
  //
  // 正の値 = squash
  // 負の値 = stretch
  //
  // 着地の潰れは予備動作より速く、
  // 回復時は小さなオーバーシュートを入れる。

  const squash: Key[] = [
    [0, 0],

    [65, 0],
    [75, 0.22, E.anticipate],
    [83, 0.76, E.anticipate],
    [86, 1, E.launch],

    [90, -0.43, E.settle],
    [95, -0.35],
    [101, 0.02],
    [108, -0.12],
    [114, 0],

    [117, 1.02, E.settle],
    [124, 0.32],
    [131, -0.21],
    [139, 0.09],
    [149, 0],

    [198, 0],
    [207, 0.24, E.anticipate],
    [214, 0.68, E.launch],

    [218, -0.28, E.settle],
    [223, -0.18],
    [229, 0.03],
    [238, 0],

    [241, 0.76, E.settle],
    [249, -0.14],
    [258, 0.05],
    [268, 0],

    [END, 0],
  ];

  tr(
    "bunny-hop",
    "scaleY",
    drive(
      squash,
      1,
      -0.14,
    ),
  );

  tr(
    "bunny-hop",
    "scaleX",
    drive(
      squash,
      1,
      0.085,
    ),
  );

  // 地面に接している間は左右移動させない。
  // 空中の微小な回転だけで軽さを演出する。

  tr(
    "bunny-hop",
    "rotation",
    [
      [0, 0],

      [88, 0],
      [95, -0.65],
      [103, 0.55],
      [109, 0.3],
      [114, 0],

      [216, 0],
      [222, -0.45],
      [230, 0.35],
      [238, 0],

      [END, 0],
    ],
  );

  // ==========================================================
  // 24. Ground shadow reaction
  //
  // 影は地面に固定。
  // 空中にいる時は接地影を薄く、外側を少し広げる。
  // ==========================================================

  const air: Key[] = hop.map(
    ([f, y, easing]): Key => [
      f,
      clamp(
        -y / 18,
        0,
        1,
      ),
      easing,
    ],
  );

  tr(
    "bunny-shadow",
    "scaleX",
    drive(air, 1, 0.13),
  );

  tr(
    "bunny-shadow",
    "scaleY",
    drive(air, 1, 0.1),
  );

  tr(
    "bunny-shadow-wide",
    "opacity",
    drive(
      air,
      shadowWide,
      -shadowWide * 0.12,
    ),
  );

  tr(
    "bunny-shadow-soft",
    "opacity",
    drive(
      air,
      shadowSoft,
      -shadowSoft * 0.28,
    ),
  );

  tr(
    "bunny-shadow-mid",
    "opacity",
    drive(
      air,
      shadowMid,
      -shadowMid * 0.6,
    ),
  );

  tr(
    "bunny-shadow-contact",
    "opacity",
    drive(
      air,
      shadowContact,
      -shadowContact * 0.96,
    ),
  );

  // ==========================================================
  // 25. Breathing
  //
  // 呼吸は静止時間に限定して目立たせる。
  // 跳躍と着地の最中に機械的な周期を重ねない。
  // ==========================================================

  const breath: Key[] = [
    [0, 0],

    [24, 1],
    [48, 0],

    [62, 0.35],
    [80, 0],

    [114, 0],
    [139, 0.35],
    [153, 0],

    [176, 1],
    [198, 0],

    [238, 0],
    [259, 0.65],
    [279, 0],

    [END, 0],
  ];

  tr(
    "bunny-body",
    "scaleX",
    drive(
      breath,
      1,
      0.018,
    ),
  );

  tr(
    "bunny-body",
    "scaleY",
    drive(
      breath,
      1,
      0.026,
    ),
  );

  tr(
    "bunny-belly",
    "scaleX",
    drive(
      delay(breath, 3),
      1,
      0.018,
    ),
  );

  // ==========================================================
  // 26. Head acting and inertia
  //
  // 視線が先に移動する。
  // 頭は数フレーム遅れて傾く。
  // 跳躍開始時は少し遅れ、着地時に沈む。
  // ==========================================================

  tr(
    "bunny-head",
    "y",
    [
      [0, -103],

      [24, -104.2],
      [38, -103],

      [47, -105],
      [59, -105.6],
      [68, -103.8],

      [80, -101.5],
      [86, -100.2],

      [91, -99.6],
      [98, -103.8],
      [105, -105],
      [114, -103.8],

      [120, -98.5, E.settle],
      [131, -104.8],
      [141, -102.5],
      [152, -103],

      [165, -104.1],
      [179, -105.3],
      [190, -104.3],
      [200, -103],

      [214, -100.8],
      [219, -100.2],
      [227, -104.5],
      [238, -103.5],

      [244, -100],
      [253, -104],
      [262, -102.8],
      [273, -103],

      [END, -103],
    ],
  );

  tr(
    "bunny-head",
    "rotation",
    [
      [0, 0],

      [13, -0.9],
      [27, -0.4],
      [35, 0],

      [45, -3],
      [54, -5.8],
      [64, -4.6],
      [75, -1.5],

      [87, -0.8],
      [93, -1.2],
      [101, 2],
      [110, 0.6],
      [114, 0.1],

      [122, -2.8],
      [132, 1.3],
      [141, -0.45],
      [153, 0],

      [163, 1.5],
      [175, 5.8],
      [187, 6.2],
      [198, 2.5],
      [209, 0],

      [218, -1.1],
      [228, 1.15],
      [238, 0],

      [246, -1.8],
      [255, 0.65],
      [266, 0],

      [END, 0],
    ],
  );

  const headImpact: Key[] = [
    [0, 0],

    [83, 0],
    [90, 0.14],
    [102, -0.15],
    [114, 0],

    [122, 1],
    [132, -0.28],
    [142, 0.08],
    [152, 0],

    [213, 0],
    [222, -0.1],
    [238, 0],

    [245, 0.65],
    [255, -0.18],
    [268, 0],

    [END, 0],
  ];

  tr(
    "bunny-head",
    "scaleY",
    drive(
      headImpact,
      1,
      -0.038,
    ),
  );

  tr(
    "bunny-head",
    "scaleX",
    drive(
      headImpact,
      1,
      0.026,
    ),
  );

  // ==========================================================
  // 27. Ear acting
  //
  // 耳を常に振り続けず、動く区間と止まる区間を分離。
  //
  // 左耳:
  // 短い音への反応、跳躍の遅れ、着地後の減衰。
  //
  // 右耳:
  // 左耳より遅れて反応し、少し大きく傾く。
  // ==========================================================

  const earActionL: Key[] = [
    [0, 0],

    [17, 0],
    [23, -1.5],
    [29, 0],

    [38, 0],
    [42, 5, E.launch],
    [48, -16, E.settle],
    [55, 4.8],
    [61, -2.4],
    [68, 0],

    [82, -2.4],
    [88, -4.5],
    [94, -12],
    [103, -21],
    [111, -14],

    [116, -3],
    [121, 10],
    [128, -13],
    [135, 5.5],
    [143, -2.6],
    [154, 0],

    [165, 0],
    [171, 5.5],
    [178, 3.5],
    [185, -9],
    [192, 3.2],
    [199, 0],

    [213, -2.8],
    [222, -13],
    [230, -17],
    [238, -6],

    [244, 7],
    [251, -7],
    [258, 2.8],
    [269, 0],

    [END, 0],
  ];

  const earActionR: Key[] = [
    [0, 0],

    [22, 0],
    [29, 1.6],
    [37, 0],

    [43, 0],
    [49, -5.2, E.launch],
    [56, 16, E.settle],
    [63, -4.5],
    [70, 2.1],
    [77, 0],

    [85, 2.5],
    [91, 5],
    [99, 15],
    [108, 25],
    [117, 16],

    [122, -2],
    [127, -10],
    [134, 13],
    [142, -5],
    [150, 2.4],
    [160, 0],

    [172, 0],
    [178, -4.5],
    [185, -6],
    [192, 12],
    [199, -3.3],
    [208, 0],

    [218, 3],
    [226, 13],
    [234, 19],
    [242, 8],

    [249, -7.5],
    [256, 7.5],
    [263, -2.5],
    [274, 0],

    [END, 0],
  ];

  tr(
    "bunny-ear-L",
    "rotation",
    drive(
      earActionL,
      -13,
      1,
    ),
  );

  tr(
    "bunny-ear-R",
    "rotation",
    drive(
      earActionR,
      17,
      1,
    ),
  );

  const earCompression: Key[] = [
    [0, 0],

    [38, 0],
    [48, 0.25],
    [65, 0],

    [88, 0],
    [98, 0.5],
    [107, 1],
    [114, 0.4],

    [122, -0.24],
    [130, 0.58],
    [140, -0.12],
    [154, 0],

    [216, 0],
    [230, 0.62],
    [241, -0.15],
    [250, 0.36],
    [267, 0],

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
      drive(
        keys,
        1,
        -0.06,
      ),
    );

    tr(
      `bunny-ear-${suffix}`,
      "scaleX",
      drive(
        keys,
        1,
        0.023,
      ),
    );
  }

  // ==========================================================
  // 28. Continuous ear deformation
  //
  // 耳の根元は固定。
  // 先端ほど強く変位させる。
  //
  // X' = X + delta * w(u)
  //
  // w(u) = 6u^5 - 15u^4 + 10u^3
  //
  // 接線も変位場の Jacobian で補正する。
  //
  // DetachedVertex の rotation は変更しない。
  // MirroredVertex の inDistance / outDistance は
  // 登録しない。
  //
  // 頂点参照は実際の points / subpaths から生成する。
  // ==========================================================

  const bendL: Key[] = [
    [0, 0],

    [40, 0],
    [51, -7.2, E.settle],
    [59, 2.7],
    [68, -0.8],
    [77, 0],

    [88, 0],
    [98, -4.5],
    [108, -8.5],
    [116, -1.8],

    [125, 6.3],
    [133, -5.2],
    [141, 2],
    [150, -0.7],
    [160, 0],

    [169, 0],
    [180, -4.2],
    [188, 2.1],
    [199, 0],

    [216, 0],
    [232, -6.3],
    [241, 1.5],
    [250, 4.1],
    [259, -1.6],
    [270, 0],

    [END, 0],
  ];

  const bendR: Key[] = [
    [0, 0],

    [46, 0],
    [58, 6.8, E.settle],
    [66, -2.8],
    [75, 0.8],
    [84, 0],

    [92, 0],
    [103, 4.2],
    [113, 8.3],
    [121, 2.1],

    [130, -5.8],
    [138, 5.1],
    [146, -1.9],
    [155, 0.6],
    [166, 0],

    [176, 0],
    [187, 4.3],
    [195, -1.9],
    [207, 0],

    [220, 0],
    [237, 6.2],
    [246, -1.4],
    [255, -3.8],
    [264, 1.5],
    [276, 0],

    [END, 0],
  ];

  const deformEar = (
    id: string,
    keys: readonly Key[],
    length: number,
  ): void => {
    const shape = shapeMap.get(id);

    if (
      !shape ||
      shape.type !== "polygon"
    ) {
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

            const weight =
              smootherStep(u);

            const slope =
              raw > 0 && raw < 1
                ? -30 * u * u *
                  (1 - u) * (1 - u) /
                  length
                : 0;

            if (
              Math.abs(weight) < 1e-6 &&
              Math.abs(slope) < 1e-6
            ) {
              return;
            }

            if (Math.abs(weight) >= 1e-6) {
              vt(
                id,
                subpathIndex,
                pointIndex,
                "x",
                drive(
                  keys,
                  p.x,
                  weight,
                ),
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

            if (
              supportsVertexProperty(
                p,
                "rotation",
              )
            ) {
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
              if (
                !supportsVertexProperty(
                  p,
                  property,
                )
              ) {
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

  // ==========================================================
  // 29. Hind foot contact mechanics
  //
  // 足の scaleY と y を同時に変更し、
  // 地面にいる間の足裏位置を維持する。
  //
  // 足の回転は十分に浮いている区間に限定する。
  // ==========================================================

  const footSquash: Key[] = [
    [0, 1],

    [66, 1],
    [80, 0.98],
    [86, 0.94],

    [88, 1],
    [94, 1.025],
    [101, 1.04],
    [107, 1.015],
    [114, 1],

    [118, 0.91],
    [126, 0.97],
    [133, 1.015],
    [145, 1],

    [198, 1],
    [209, 0.98],
    [214, 0.95],

    [216, 1],
    [222, 1.018],
    [229, 1.025],
    [238, 1],

    [242, 0.945],
    [251, 1.01],
    [263, 1],

    [END, 1],
  ];

  for (const [suffix, side] of SIDES) {
    const id = `bunny-foot-${suffix}`;

    tr(
      id,
      "rotation",
      [
        [0, 0],

        [88, 0],
        [94, 0],
        [99, side * 5.5],
        [104, side * 6.5],
        [109, 0],
        [114, 0],

        [216, 0],
        [222, 0],
        [227, side * 4],
        [232, 0],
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

          if (f > 88 && f < 114) {
            const u =
              (f - 88) / 26;

            lift =
              -2.8 *
              Math.sin(Math.PI * u);
          } else if (f > 216 && f < 238) {
            const u =
              (f - 216) / 22;

            lift =
              -1.6 *
              Math.sin(Math.PI * u);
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

  // ==========================================================
  // 30. Front paw follow-through
  //
  // 離陸時に少し引き上げる。
  // 空中で胸元に寄せ、着地後に遅れて戻す。
  //
  // 左右の前足は完全に同期させない。
  // ==========================================================

  const pawAction: Key[] = [
    [0, 0],

    [24, 0.8],
    [49, 0],

    [70, 2],
    [82, 6],
    [87, 7.5],

    [94, 4],
    [103, 13],
    [111, 9],

    [119, -5],
    [128, 5.2],
    [137, -1.8],
    [150, 0],

    [169, -2.2],
    [181, -3.2],
    [198, 0],

    [210, 3.5],
    [218, 5],
    [228, 9],

    [242, -4.8],
    [252, 3.2],
    [266, 0],

    [END, 0],
  ];

  const pawLift: Key[] = [
    [0, 0],

    [69, 0],
    [83, -0.9],

    [93, -2.4],
    [103, -4.6],
    [112, -3.1],

    [120, 1.2],
    [132, -0.7],
    [150, 0],

    [167, 0],
    [180, -0.65],
    [198, 0],

    [211, 0],
    [226, -2.8],
    [235, -1.1],

    [244, 1.1],
    [256, -0.4],
    [267, 0],

    [END, 0],
  ];

  for (const [suffix, side] of SIDES) {
    const offset =
      suffix === "L" ? 0 : 2;

    tr(
      `bunny-paw-${suffix}`,
      "rotation",
      drive(
        delay(
          pawAction,
          offset,
        ),
        -side * 9,
        -side,
      ),
    );

    tr(
      `bunny-paw-${suffix}`,
      "y",
      drive(
        delay(
          pawLift,
          offset,
        ),
        -7,
        1,
      ),
    );
  }

  // ==========================================================
  // 31. Nose acting
  //
  // 鼻を高速で連続振動させるのではなく、
  // 短い嗅ぎ動作を複数回まとめて演技にする。
  //
  // 鼻が先行し、口周りとヒゲが 1-2 frame 遅れる。
  // ==========================================================

  const sniff: Key[] = [
    [0, 0],

    [7, 0, E.launch],
    [11, 0.92, E.settle],
    [15, 0.08, E.launch],
    [19, 1, E.settle],
    [23, 0.1, E.launch],
    [27, 0.78],
    [32, 0],

    [42, 0, E.launch],
    [46, 0.9],
    [50, 0.28],
    [54, 0.8],
    [59, 0],

    [66, 0],
    [70, 0.7],
    [75, 0.12],
    [79, 0.86],
    [84, 0],

    [137, 0, E.launch],
    [141, 0.82],
    [146, 0.1, E.launch],
    [150, 1],
    [155, 0.08],
    [159, 0.74],
    [165, 0],

    [174, 0, E.launch],
    [178, 1],
    [182, 0.18, E.launch],
    [186, 0.94],
    [191, 0.1],
    [195, 0.56],
    [200, 0],

    [249, 0, E.launch],
    [253, 0.86],
    [257, 0.1, E.launch],
    [261, 0.95],
    [265, 0.15],
    [270, 0.48],
    [276, 0],

    [END, 0],
  ];

  tr(
    "bunny-nose",
    "y",
    drive(
      sniff,
      -3,
      -2.35,
    ),
  );

  tr(
    "bunny-nose",
    "scaleX",
    drive(
      sniff,
      1,
      0.17,
    ),
  );

  tr(
    "bunny-nose",
    "scaleY",
    drive(
      sniff,
      1,
      -0.2,
    ),
  );

  tr(
    "bunny-nose",
    "x",
    [
      [0, 0],

      [7, 0],
      [11, -0.48],
      [19, 0.52],
      [27, -0.28],
      [33, 0],

      [42, 0],
      [46, -0.35],
      [54, 0.42],
      [60, 0],

      [66, 0],
      [70, 0.35],
      [79, -0.4],
      [84, 0],

      [137, 0],
      [141, -0.48],
      [150, 0.55],
      [159, -0.3],
      [165, 0],

      [174, 0],
      [178, 0.48],
      [186, -0.48],
      [195, 0.28],
      [200, 0],

      [249, 0],
      [253, -0.36],
      [261, 0.4],
      [270, -0.22],
      [277, 0],

      [END, 0],
    ],
  );

  const muzzleSniff = delay(
    sniff,
    1,
  );

  tr(
    "bunny-sniff",
    "y",
    drive(
      muzzleSniff,
      19,
      -0.9,
    ),
  );

  tr(
    "bunny-sniff",
    "scaleX",
    drive(
      muzzleSniff,
      1,
      0.05,
    ),
  );

  tr(
    "bunny-sniff",
    "scaleY",
    drive(
      muzzleSniff,
      1,
      -0.05,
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
      drive(
        keys,
        1,
        0.055,
      ),
    );

    tr(
      `bunny-muzzle-${suffix}`,
      "scaleY",
      drive(
        keys,
        1,
        -0.07,
      ),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "rotation",
      drive(
        delay(keys, 1),
        0,
        -side * 9.5,
      ),
    );

    tr(
      `bunny-whiskers-${suffix}`,
      "y",
      drive(
        keys,
        18,
        -0.8,
      ),
    );
  }

  // ==========================================================
  // 32. Gaze
  //
  // 視線を動かした後に頭と耳を動かす。
  // 視線の移動は短く、注視時間は長くする。
  //
  // 白目から虹彩が飛び出さないよう、
  // x/y の移動量を控えめに維持する。
  // ==========================================================

  const gazeX: Key[] = [
    [0, 0],

    [8, 0, E.settle],
    [12, -1.6],
    [26, -1.6],
    [31, -0.45],
    [37, 0],

    [38, 0, E.settle],
    [42, -2.1],
    [59, -2.1],
    [65, -1.4],
    [75, 0],

    [87, 0],
    [96, 0.55],
    [107, 0.55],
    [114, 0],

    [148, 0],
    [156, 0, E.settle],
    [160, 2.0],
    [184, 2.0],
    [191, 1.2],
    [202, 0],

    [216, 0],
    [225, 0.5],
    [238, 0],

    [260, 0, E.settle],
    [264, -0.7],
    [274, 0],

    [END, 0],
  ];

  const gazeY: Key[] = [
    [0, 0],

    [8, 0],
    [12, -0.35],
    [26, -0.35],
    [37, 0],

    [38, 0],
    [42, -0.75],
    [59, -0.75],
    [75, 0],

    [88, 0],
    [96, -0.8],
    [104, -0.6],
    [114, 0.5],
    [133, 0],

    [156, 0],
    [160, -0.65],
    [184, -0.65],
    [202, 0],

    [216, 0],
    [225, -0.5],
    [238, 0.35],
    [257, 0],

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

  // ==========================================================
  // 33. Facial acting
  //
  // neutral:
  // 元の穏やかな表情。
  //
  // curious:
  // 眉が上がり、口角が少し変化する。
  //
  // happy:
  // 口角、頬、目の細まりが連動する。
  //
  // 口角の変形は中心を固定し、
  // 外側だけを滑らかに動かす。
  // ==========================================================

  const smileActivity: Key[] = [
    [0, 0],

    [10, 0],
    [20, 0.18],
    [32, 0],

    [40, 0],
    [49, -0.28],
    [61, -0.24],
    [75, 0],

    [87, 0],
    [96, 0.42],
    [108, 0.8],
    [114, 0.6],

    [120, -0.18],
    [133, 0.28],
    [148, 0],

    [158, 0],
    [171, 0.72],
    [183, 1],
    [194, 0.82],
    [207, 0.15],

    [216, 0.35],
    [227, 0.9],
    [238, 0.6],
    [248, 0.35],
    [263, 0],

    [END, 0],
  ];

  tr(
    "bunny-mouth",
    "scaleY",
    drive(
      smileActivity,
      1,
      0.34,
    ),
  );

  tr(
    "bunny-mouth",
    "scaleX",
    drive(
      smileActivity,
      1,
      0.08,
    ),
  );

  tr(
    "bunny-mouth",
    "y",
    drive(
      smileActivity,
      4,
      0.72,
    ),
  );

  for (const [suffix, side] of SIDES) {
    const id = `bunny-smile-${suffix}`;

    const shape = shapeMap.get(id);

    if (
      !shape ||
      shape.type !== "polygon"
    ) {
      throw new Error(
        `Bunny: missing smile path ${id}`,
      );
    }

    const smileKeys =
      suffix === "L"
        ? smileActivity
        : delay(smileActivity, 1);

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
              smootherStep(u);

            if (weight < 0.005) {
              return;
            }

            vt(
              id,
              subpathIndex,
              pointIndex,
              "x",
              drive(
                smileKeys,
                p.x,
                side * 0.95 * weight,
              ),
            );

            vt(
              id,
              subpathIndex,
              pointIndex,
              "y",
              drive(
                smileKeys,
                p.y,
                -2.6 * weight,
              ),
            );
          },
        );
      },
    );
  }

  // 頬を笑顔と連動して少し持ち上げる。
  // 鼻の動きだけで頬を大きく振動させない。

  for (const [suffix, side] of SIDES) {
    const keys =
      suffix === "L"
        ? smileActivity
        : delay(smileActivity, 1);

    tr(
      `bunny-cheek-${suffix}`,
      "y",
      drive(
        keys,
        14,
        -1.5,
      ),
    );

    tr(
      `bunny-cheek-${suffix}`,
      "scaleX",
      drive(
        keys,
        1,
        0.045,
      ),
    );

    tr(
      `bunny-cheek-${suffix}`,
      "scaleY",
      drive(
        keys,
        1,
        -0.025,
      ),
    );

    tr(
      `bunny-cheek-${suffix}`,
      "rotation",
      drive(
        keys,
        0,
        -side * 2.6,
      ),
    );
  }

  // ==========================================================
  // 34. Eye acting and blinking
  //
  // 通常の瞬き:
  // 3-4 frame で閉眼。
  // 1-2 frame の閉眼保持。
  // 6-8 frame で開眼。
  //
  // 着地時:
  // 着地直前から反射的に目を閉じる。
  //
  // 笑顔:
  // 完全に閉じず、目を少し細める。
  //
  // 左右の通常瞬きは同期。
  // 感情による変化だけをわずかに非対称にする。
  // ==========================================================

  const blink: Key[] = [
    [0, 1],

    [28, 1, E.close],
    [30, 0.58, E.close],
    [32, 0.04, E.hold],
    [34, 0.04, E.open],
    [38, 0.78, E.settle],
    [42, 1],

    [47, 1],
    [53, 1.055],
    [62, 1.04],
    [74, 1],

    [109, 1, E.close],
    [112, 0.48, E.close],
    [114, 0.04, E.hold],
    [117, 0.04, E.open],
    [121, 0.7, E.settle],
    [128, 1],

    [156, 1],
    [165, 1.035],
    [173, 0.89],
    [184, 0.84],
    [194, 0.89],
    [200, 0.96],

    [203, 1, E.close],
    [206, 0.04, E.hold],
    [208, 0.04, E.open],
    [214, 1],

    [233, 1, E.close],
    [236, 0.48, E.close],
    [238, 0.04, E.hold],
    [240, 0.04, E.open],
    [246, 0.85],
    [250, 1],

    [END, 1],
  ];

  for (const [suffix] of SIDES) {
    const keys = blink.map(
      ([f, value, easing]): Key => {
        let v = value;

        // 片方の目だけ微妙に細くなる演技。
        // 通常の瞬きには左右差を付けない。

        if (
          suffix === "R" &&
          f >= 173 &&
          f <= 194
        ) {
          v -= 0.025;
        }

        return [
          f,
          v,
          easing,
        ];
      },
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
          1 +
            (1 - clamp(value, 0, 1)) *
            0.035,
          easing,
        ],
      ),
    );

    // 開眼時は通常の目だけを表示。
    // 閉眼間際で閉眼線へ切り替える。

    const openOpacity: Key[] = keys.map(
      ([f, value, easing]): Key => [
        f,
        clamp(
          (value - 0.04) / 0.24,
          0,
          1,
        ),
        easing,
      ],
    );

    tr(
      `bunny-eye-${suffix}`,
      "opacity",
      openOpacity,
    );

    tr(
      `bunny-lid-${suffix}`,
      "opacity",
      drive(
        openOpacity,
        1,
        -1,
      ),
    );

    // 閉眼線を目の中心よりわずかに下げる。
    // 開眼へ戻る時に線の位置も元へ戻す。

    tr(
      `bunny-lid-${suffix}`,
      "y",
      keys.map(
        ([f, value, easing]): Key => [
          f,
          -1 +
            (1 - clamp(value, 0, 1)) *
            1.5,
          easing,
        ],
      ),
    );
  }

  // ==========================================================
  // 35. Eyebrow acting
  //
  // 好奇心の表情では片方の眉を明確に上げる。
  // 笑顔の区間では左右とも少し緩める。
  // 着地時は閉眼と連動して眉も下げる。
  // ==========================================================

  const browL: Key[] = [
    [0, -17],

    [9, -17],
    [15, -18.5],
    [25, -17.8],

    [32, -15.7],
    [42, -17],

    [45, -19],
    [52, -21.2],
    [63, -20.1],
    [75, -17],

    [87, -17],
    [99, -19.1],
    [109, -17],

    [115, -14.4],
    [124, -15.7],
    [135, -17],

    [156, -17],
    [165, -18.4],
    [175, -19.6],
    [187, -18.2],
    [199, -17],

    [206, -15.9],
    [214, -17],

    [226, -18.8],
    [238, -15.4],
    [250, -17],
    [270, -17],

    [END, -17],
  ];

  const browR: Key[] = [
    [0, -17],

    [9, -17],
    [17, -17.7],
    [25, -17],

    [32, -15.7],
    [42, -17],

    [48, -17.8],
    [55, -18.4],
    [65, -18.1],
    [77, -17],

    [87, -17],
    [101, -19.3],
    [110, -17],

    [115, -14.4],
    [125, -15.8],
    [136, -17],

    [156, -17],
    [164, -19],
    [173, -21],
    [184, -20.2],
    [195, -18.8],
    [201, -17],

    [206, -15.9],
    [214, -17],

    [228, -19.1],
    [238, -15.4],
    [250, -17],
    [270, -17],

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

  tr(
    "bunny-brow-group-L",
    "rotation",
    [
      [0, 0],

      [39, 0],
      [49, -7],
      [60, -5],
      [75, 0],

      [88, 0],
      [101, 4],
      [115, -2.8],
      [135, 0],

      [158, 0],
      [173, 3.8],
      [187, 2],
      [201, 0],

      [227, 2.6],
      [238, -2.8],
      [254, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-brow-group-R",
    "rotation",
    [
      [0, 0],

      [39, 0],
      [52, 2.2],
      [64, 1.5],
      [77, 0],

      [88, 0],
      [102, -4.5],
      [115, 2.8],
      [136, 0],

      [158, 0],
      [173, -6],
      [186, -4.5],
      [201, 0],

      [228, -2.6],
      [238, 2.8],
      [254, 0],

      [END, 0],
    ],
  );

  // ==========================================================
  // 36. Cotton tail overlap
  //
  // 尻尾は胴体より遅れて動かす。
  // 着地時に小さく持ち上がり、その後に減衰する。
  // ==========================================================

  tr(
    "bunny-tail",
    "rotation",
    [
      [0, 0],

      [24, 2.5],
      [48, -2],
      [68, 0],

      [83, -1.6],
      [94, -4],
      [104, -12],
      [113, -5],

      [122, 13],
      [131, -6.2],
      [140, 2.6],
      [151, -0.8],
      [163, 0],

      [180, 3.6],
      [199, 0],

      [218, -2.5],
      [230, -9],
      [239, -2],

      [247, 8.5],
      [256, -3.4],
      [266, 0],

      [END, 0],
    ],
  );

  const tailStretch: Key[] = [
    [0, 0],

    [88, 0],
    [100, 0.07],
    [110, 0.03],
    [114, 0],

    [122, -0.085],
    [132, 0.025],
    [143, -0.01],
    [155, 0],

    [216, 0],
    [230, 0.045],
    [238, 0],

    [247, -0.055],
    [257, 0.018],
    [268, 0],

    [END, 0],
  ];

  tr(
    "bunny-tail",
    "scaleY",
    drive(
      tailStretch,
      1,
      1,
    ),
  );

  tr(
    "bunny-tail",
    "scaleX",
    drive(
      tailStretch,
      1,
      -0.8,
    ),
  );

  // ==========================================================
  // 37. Ribbon follow-through
  //
  // リボン本体は小さく回転。
  // 先端だけは大きく、数フレーム遅れて動く。
  // ==========================================================

  tr(
    "bunny-ribbon",
    "rotation",
    [
      [0, 0],

      [30, 0.55],
      [55, -0.4],
      [75, 0],

      [89, -1.2],
      [99, -2.5],
      [110, 0.9],

      [121, 3.5],
      [131, -1.8],
      [141, 0.75],
      [153, 0],

      [181, 0.8],
      [204, 0],

      [220, -1.1],
      [230, -1.9],
      [242, 2.8],
      [253, -1.1],
      [267, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-ribbon-tail",
    "rotation",
    [
      [0, 0],

      [31, 1.5],
      [55, -1.2],
      [75, 0],

      [90, 0],
      [99, -8],
      [107, -13.5],
      [116, -3.5],

      [125, 14],
      [133, 9],
      [142, -7],
      [151, 3],
      [161, -1],
      [173, 0],

      [189, 1.8],
      [205, 0],

      [219, -2],
      [232, -8],
      [240, -2.2],

      [249, 10],
      [258, -3.8],
      [270, 0],

      [END, 0],
    ],
  );

  tr(
    "bunny-ribbon-tail",
    "scaleY",
    [
      [0, 1],

      [88, 1],
      [105, 0.935],
      [115, 0.98],

      [125, 1.055],
      [137, 0.97],
      [150, 1.015],
      [166, 1],

      [216, 1],
      [232, 0.96],
      [240, 0.985],
      [249, 1.035],
      [261, 0.99],
      [273, 1],

      [END, 1],
    ],
  );

  // ==========================================================
  // 38. Final geometry validation
  // ==========================================================

  for (const shape of shapes) {
    if (!shape.id.startsWith("bunny-")) {
      continue;
    }

    if (
      !Number.isFinite(shape.x) ||
      !Number.isFinite(shape.y)
    ) {
      throw new Error(
        `Bunny: invalid shape transform ${shape.id}`,
      );
    }

    if (shape.type !== "polygon") {
      continue;
    }

    const subpaths = getSubpaths(
      shape,
    );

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
  // 39. Final animation validation
  //
  // 全ての頂点ターゲットが実在すること。
  // 許可プロパティのみを使用していること。
  // 開始と終了の値が一致すること。
  // キーフレームが昇順かつ有限であること。
  // ==========================================================

  const allowedVertexProperties =
    new Set<string>([
      "x",
      "y",
      "rotation",
      "inDistance",
      "outDistance",
    ]);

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
        !allowedVertexProperties.has(
          track.property,
        ) ||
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
        `Bunny: invalid animation target ${track.target}`,
      );
    }

    const keys = track.keyframes;

    const first = keys[0]!;
    const last = keys[keys.length - 1]!;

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
          `Bunny: unordered keyframes ${identity}`,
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
          `Bunny: negative handle length ${identity}`,
        );
      }
    }
  }

  // ==========================================================
  // 40. Register animation
  // ==========================================================

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
