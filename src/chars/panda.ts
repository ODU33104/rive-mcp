// src/chars/panda.ts
//
// Bamboo Panda r3 — redesigned character and animation.
//
// Based on the r2 implementation at:
// ODU33104/rive-mcp, branch chars-wip
// Source blob: fa35bdee2a2294f50a0ee0b809fd07d9b3536d58
//
// r3 design:
// - Soft, round silhouette instead of rounded polygon geometry.
// - Large ivory head, compact seated body and small rounded ears.
// - Both eyes remain visible throughout the eating action.
// - Bamboo enters the mouth from the lower right.
// - Right paw holds bamboo; left paw rests against the belly.
// - Forearms deform between their shoulder and paw anchors.
// - Feet remain grounded while the upper body shifts its weight.
// - Coordinated gaze, anticipation, biting, chewing and swallowing.
// - Delayed ear and leaf motion.
// - Reduced outlines and restrained surface details.
//
// Compatibility:
// - Original buildChar export and SceneSpec contract.
// - All gradients are nested under fill.gradient.
// - Mirrored vertices use rotation/distance.
// - Asymmetric vertices use rotation/inDistance/outDistance.
// - No detached vertex animation.
// - 60 fps, 240–300 frames, seamless loop.
//
// Verification:
// - Reviewed against GitHub rivWriter.ts.
// - Actual r3 TypeScript build and Rive runtime rendering
//   remain unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec,
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Property = TrackSpec["property"];

type XY = [number, number];

type PoseKey = [
  frame: number,
  value: number,
  curve?: "smooth" | "in" | "out" | "hold" | "linear",
];

type Pose = {
  x: number;
  y: number;
  rotation: number;
  sx: number;
  sy: number;
};

const FPS = 60;
const END = 288;

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

const KAPPA = 0.5522847498307936;

function clamp(
  n: number,
  min: number,
  max: number,
): number {
  return Math.min(max, Math.max(min, n));
}

function lerp(
  a: number,
  b: number,
  t: number,
): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function smootherstep(t: number): number {
  const u = clamp(t, 0, 1);

  return u * u * u *
    (u * (u * 6 - 15) + 10);
}

function periodicFrame(frame: number): number {
  return ((frame % END) + END) % END;
}

function evaluate(
  keys: PoseKey[],
  frame: number,
): number {
  const f = clamp(frame, 0, END);

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;

    if (f > b[0]) continue;
    if (f === b[0]) return b[1];

    const t = clamp(
      (f - a[0]) / (b[0] - a[0]),
      0,
      1,
    );

    let u: number;

    switch (a[2]) {
      case "hold":
        u = 0;
        break;

      case "linear":
        u = t;
        break;

      case "in":
        u = t * t * t;
        break;

      case "out":
        u = 1 - Math.pow(1 - t, 3);
        break;

      default:
        u = smootherstep(t);
        break;
    }

    return lerp(a[1], b[1], u);
  }

  return keys[keys.length - 1]![1];
}

function rotate(
  x: number,
  y: number,
  degrees: number,
): XY {
  const a = degrees * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);

  return [
    x * c - y * s,
    x * s + y * c,
  ];
}

function transform(
  point: XY,
  pose: Pose,
): XY {
  const v = rotate(
    point[0] * pose.sx,
    point[1] * pose.sy,
    pose.rotation,
  );

  return [
    pose.x + v[0],
    pose.y + v[1],
  ];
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
 * Smooth cubic contour through organic anchors.
 *
 * Tangents are calculated from normalized neighboring segments.
 * Handle lengths remain proportional to the actual segment lengths.
 *
 * There is no StraightVertex.radius approximation.
 */
function smooth(
  anchors: XY[],
  tension = 0.38,
  closed = true,
): Point[] {
  const n = anchors.length;

  return anchors.map(([x, y], i) => {
    const prev = anchors[
      closed
        ? (i + n - 1) % n
        : Math.max(0, i - 1)
    ]!;

    const next = anchors[
      closed
        ? (i + 1) % n
        : Math.min(n - 1, i + 1)
    ]!;

    const px = x - prev[0];
    const py = y - prev[1];

    const nx = next[0] - x;
    const ny = next[1] - y;

    const lp = Math.hypot(px, py);
    const ln = Math.hypot(nx, ny);

    let tx = 0;
    let ty = 0;

    if (lp > 1e-8) {
      tx += px / lp;
      ty += py / lp;
    }

    if (ln > 1e-8) {
      tx += nx / ln;
      ty += ny / ln;
    }

    if (Math.hypot(tx, ty) < 1e-8) {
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
  return points.map((p) => ({
    ...p,
    x: p.x * side,

    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic,
            rotation:
              side === 1
                ? p.cubic.rotation
                : 180 - p.cubic.rotation,
          },
        }
      : {}),
  }));
}

/**
 * True four-segment cubic ellipse.
 *
 * Useful for silhouettes that need mathematically smooth
 * cardinal points rather than many hand-placed anchors.
 */
function ellipsePath(
  rx: number,
  ry: number,
): Point[] {
  return [
    cubic(
      0, -ry,
      0,
      rx * KAPPA,
    ),

    cubic(
      rx, 0,
      90,
      ry * KAPPA,
    ),

    cubic(
      0, ry,
      180,
      rx * KAPPA,
    ),

    cubic(
      -rx, 0,
      270,
      ry * KAPPA,
    ),
  ];
}

function linearGradient(
  a: string,
  b: string,
  w: number,
  h: number,
  middle?: string,
): Gradient {
  return {
    type: "linear",

    start: {
      x: -w * 0.32,
      y: -h * 0.48,
    },

    end: {
      x: w * 0.30,
      y: h * 0.48,
    },

    stops: middle
      ? [
          {
            color: a,
            position: 0,
          },
          {
            color: middle,
            position: 0.48,
          },
          {
            color: b,
            position: 1,
          },
        ]
      : [
          {
            color: a,
            position: 0,
          },
          {
            color: b,
            position: 1,
          },
        ],
  };
}

function unwrapAngle(
  angle: number,
  reference: number,
): number {
  let a = angle;

  while (a - reference > 180) a -= 360;
  while (a - reference < -180) a += 360;

  return a;
}

// ============================================================
// Vertex classification
//
// Must remain identical to the writer's classification:
// equal incoming/outgoing lengths become CubicMirroredVertex.
// ============================================================

type VertexKind =
  | "straight"
  | "mirrored"
  | "asymmetric"
  | "detached";

function vertexKind(p: Point): VertexKind {
  const c = p.cubic;

  if (!c) return "straight";

  if (c.inRotation !== undefined) {
    return "detached";
  }

  const a = c.inDistance ?? c.distance ?? 0;
  const b = c.outDistance ?? c.distance ?? 0;

  return a === b
    ? "mirrored"
    : "asymmetric";
}

const ALLOWED_VERTEX_PROPERTIES:
  Record<VertexKind, ReadonlySet<Property>> = {

  straight: new Set<Property>([
    "x",
    "y",
    "radius",
  ]),

  mirrored: new Set<Property>([
    "x",
    "y",
    "rotation",
    "distance",
  ]),

  asymmetric: new Set<Property>([
    "x",
    "y",
    "rotation",
    "inDistance",
    "outDistance",
  ]),

  detached: new Set<Property>([
    "x",
    "y",
    "inRotation",
    "outRotation",
    "inDistance",
    "outDistance",
  ]),
};

// ============================================================
// Main character builder
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  // Preserve the species-specific palette.
  // Do not recolor panda fur using the generic accent palette.
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const isDark = theme === "dark";

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(END / safeSpeed),
    240,
    300,
  );

  // ==========================================================
  // 01. Art direction
  //
  // Less blue than r2.
  // Near-black fur with a warm ivory head and belly.
  //
  // Avoid making every interior feature an outlined object.
  // Strong outlines are reserved for structural silhouettes.
  // ==========================================================

  const C = {
    ink: isDark
      ? "#78838E"
      : "#30343B",

    darkInk: "#25292F",

    blackTop: "#50565F",
    black: "#343942",
    blackMid: "#292F37",
    blackDeep: "#20252D",

    blackLight: "#666E77",
    blackBounce: "#47515C",

    whiteTop: "#FFFFFA",
    white: "#FCF8EF",
    whiteMid: "#F0EEE6",
    whiteShadow: "#CDD4D7",
    whiteBounce: "#E4E9E8",

    muzzle: "#FFF9EE",
    muzzleShadow: "#E4DED3",

    earInnerTop: "#96878D",
    earInner: "#75666F",
    earInnerDeep: "#58505C",

    blushLight: "#F4D0C6",
    blush: "#E5A4A0",
    blushDeep: "#D58D90",

    padLight: "#CDB6B8",
    pad: "#B49CA5",
    padDeep: "#927C8B",

    sclera: "#FFFDF7",
    scleraShadow: "#E4DDD3",

    irisTop: "#57423C",
    iris: "#795743",
    irisLight: "#AB835E",

    pupil: "#171B21",

    noseTop: "#535A61",
    nose: "#282D35",

    mouth: "#442B35",
    mouthDeep: "#30202A",

    tongue: "#D88995",
    tongueLight: "#F0B2B5",

    bambooInk: isDark
      ? "#84B181"
      : "#41684B",

    bambooDark: "#438052",
    bamboo: "#80B76D",
    bambooLight: "#B7DC90",
    bambooGlint: "#DDEDB2",

    leafDark: "#397850",
    leaf: "#6BA961",
    leafLight: "#A9D78A",
    leafVein: "#CDE5A5",

    shadow: isDark
      ? "#080F18"
      : "#6B7580",
  };

  const W = {
    silhouette: 2.25,
    secondary: 1.55,
    detail: 1.20,
    fine: 0.80,
  };

  function stroke(
    thickness = W.silhouette,
    color = C.ink,
  ): Stroke {
    return {
      color,
      thickness,
      cap: "round",
      join: "round",
    };
  }

  function whiteFur(
    w: number,
    h: number,
  ): Fill {
    return {
      gradient: linearGradient(
        C.whiteTop,
        C.whiteShadow,
        w,
        h,
        C.white,
      ),
    };
  }

  function blackFur(
    w: number,
    h: number,
  ): Fill {
    return {
      gradient: linearGradient(
        C.blackTop,
        C.blackDeep,
        w,
        h,
        C.black,
      ),
    };
  }

  // ==========================================================
  // 02. Scene helpers
  // ==========================================================

  const groupMap = new Map<string, Group>();
  const shapeMap = new Map<string, ShapeSpec>();

  const allIds = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id),
  ]);

  let z = 1;

  for (let i = 0; i < shapes.length; i++) {
    z = Math.max(
      z,
      (shapes[i]!.z ?? i) + 1,
    );
  }

  function unique(id: string): void {
    if (allIds.has(id)) {
      throw new Error(
        `Panda r3: duplicate id ${id}`,
      );
    }

    allIds.add(id);
  }

  function g(
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {},
  ): void {
    unique(id);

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
    unique(spec.id);

    spec.z = z++;

    shapes.push(spec);
    shapeMap.set(spec.id, spec);
  }

  function path(
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    fill: Fill,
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
      fill,
      ...extra,
    });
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

  function line(
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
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
      stroke: stroke(thickness, color),
      opacity,
    });
  }

  const SIDES = [
    ["L", -1],
    ["R", 1],
  ] as const;

  // ==========================================================
  // 03. Animation sampling
  //
  // The original r2 timeline used several overlapping
  // transforms with unrelated pivots.
  //
  // r3 defines coherent poses first and derives all dependent
  // transforms from those poses.
  //
  // Sample at the actual output duration, avoiding duplicate
  // frame numbers when speed changes.
  // ==========================================================

  function sampleValues(
    fn: (frame: number) => number,
  ): number[] {
    const values = Array.from(
      { length: duration + 1 },
      (_, f) => fn(f * END / duration),
    );

    values[duration] = values[0]!;

    return values;
  }

  function compact(
    values: number[],
    tolerance: number,
  ): number[] {
    const keep = new Set<number>([
      0,
      duration,
    ]);

    function visit(
      a: number,
      b: number,
    ): void {
      if (b <= a + 1) return;

      let largestError = tolerance;
      let index = -1;

      const va = values[a]!;
      const vb = values[b]!;

      for (let i = a + 1; i < b; i++) {
        const t = (i - a) / (b - a);
        const estimate = lerp(va, vb, t);

        const error = Math.abs(
          values[i]! - estimate,
        );

        if (error > largestError) {
          largestError = error;
          index = i;
        }
      }

      if (index !== -1) {
        keep.add(index);

        visit(a, index);
        visit(index, b);
      }
    }

    visit(0, duration);

    return [...keep].sort(
      (a, b) => a - b,
    );
  }

  function trackValues(
    target: string,
    property: Property,
    values: number[],
    tolerance = 0.001,
    skipConstant = false,
  ): void {
    if (values.length !== duration + 1) {
      throw new Error(
        `Panda r3: invalid samples ${target}`,
      );
    }

    values[duration] = values[0]!;

    if (
      values.some(
        (v) => !Number.isFinite(v),
      )
    ) {
      throw new Error(
        `Panda r3: non-finite sample ${target}:${property}`,
      );
    }

    if (
      skipConstant &&
      values.every(
        (v) =>
          Math.abs(v - values[0]!) < 1e-7,
      )
    ) {
      return;
    }

    const frames = compact(
      values,
      tolerance,
    );

    tracks.push({
      target,
      property,

      keyframes: frames.map((frame) => ({
        frame,
        value: values[frame]!,
        easing: "linear",
      })),
    });
  }

  function tr(
    target: string,
    property: Property,
    fn: (frame: number) => number,
    tolerance = 0.001,
  ): void {
    trackValues(
      target,
      property,
      sampleValues(fn),
      tolerance,
    );
  }

  function animatePose(
    id: string,
    fn: (frame: number) => Pose,
  ): void {
    const initial = fn(0);
    const node = groupMap.get(id);

    if (!node) {
      throw new Error(
        `Panda r3: missing pose group ${id}`,
      );
    }

    node.x = initial.x;
    node.y = initial.y;
    node.rotation = initial.rotation;
    node.scaleX = initial.sx;
    node.scaleY = initial.sy;

    tr(
      id,
      "x",
      (f) => fn(f).x,
      0.006,
    );

    tr(
      id,
      "y",
      (f) => fn(f).y,
      0.006,
    );

    tr(
      id,
      "rotation",
      (f) => fn(f).rotation,
      0.012,
    );

    tr(
      id,
      "scaleX",
      (f) => fn(f).sx,
      0.0005,
    );

    tr(
      id,
      "scaleY",
      (f) => fn(f).sy,
      0.0005,
    );
  }

  // ==========================================================
  // 04. Acting timeline
  //
  // 0–30:
  //   Relaxed idle. Eyes visible. Bamboo below the face.
  //
  // 30–65:
  //   Look at bamboo, inhale, raise paw.
  //
  // 65–90:
  //   First bite. Mouth contacts the exposed bamboo tip.
  //
  // 90–134:
  //   Distinct chewing rhythm. Bamboo moves away.
  //
  // 134–166:
  //   Swallow, settle weight to the left, soft blink.
  //
  // 166–213:
  //   Second bite with a more contented expression.
  //
  // 213–254:
  //   Chewing slows. Paw lowers. Ears and leaves settle.
  //
  // 254–288:
  //   Return to relaxed idle.
  // ==========================================================

  const leanKeys: PoseKey[] = [
    [0, 0],
    [25, -0.12],
    [46, -0.32],
    [68, 0.64, "out"],
    [85, 0.82],
    [110, 0.44],
    [130, 0.14],
    [148, -0.82, "out"],
    [166, -0.38],
    [184, 0.54],
    [201, 0.77],
    [224, 0.36],
    [245, -0.16],
    [263, 0.07],
    [278, 0],
    [END, 0],
  ];

  const compressionKeys: PoseKey[] = [
    [0, 0],
    [29, 0],
    [44, -0.35],
    [62, -0.12],
    [80, 0.42],
    [93, 0.08],
    [111, 0.28],
    [130, 0.04],
    [147, 0.90, "out"],
    [159, -0.20],
    [171, 0.13],
    [184, -0.16],
    [200, 0.52],
    [215, 0.26],
    [231, 0.52],
    [244, -0.13],
    [264, 0],
    [END, 0],
  ];

  const reachKeys: PoseKey[] = [
    [0, 0],
    [31, 0],
    [44, -0.10],
    [59, 0.66, "out"],
    [69, 1],
    [84, 1],
    [97, 0.55],
    [119, 0.24],
    [138, 0],
    [163, 0],
    [175, 0.40, "out"],
    [187, 1],
    [200, 1],
    [215, 0.66],
    [236, 0.16],
    [254, 0],
    [END, 0],
  ];

  const chewKeys: PoseKey[] = [
    [0, 0],

    [48, 0],
    [60, 0.24],
    [69, 1.00, "in"],
    [75, -0.46, "out"],

    [83, 0.78, "in"],
    [90, -0.34, "out"],

    [100, 0.64, "in"],
    [106, -0.42, "out"],

    [117, 0.40, "in"],
    [124, -0.22, "out"],
    [136, 0],

    [174, 0],
    [184, 0.92, "in"],
    [191, -0.46, "out"],

    [200, 0.68, "in"],
    [207, -0.36, "out"],

    [217, 0.50, "in"],
    [224, -0.26, "out"],

    [235, 0.24],
    [242, -0.10],
    [253, 0],

    [END, 0],
  ];

  const contentKeys: PoseKey[] = [
    [0, 0.10],
    [35, 0.10],
    [58, 0.22],
    [86, 0.35],
    [111, 0.55],
    [135, 0.68],
    [149, 0.86],
    [165, 0.46],
    [185, 0.65],
    [205, 1],
    [222, 0.90],
    [245, 0.42],
    [267, 0.10],
    [END, 0.10],
  ];

  const gazeKeys: PoseKey[] = [
    [0, 0],
    [29, 0],
    [40, 0.92, "out"],
    [65, 1],
    [92, 0.65],
    [119, 0.28],
    [140, -0.10],
    [156, -0.18],
    [169, 0.05],
    [181, 0.92, "out"],
    [205, 0.72],
    [230, 0.25],
    [258, 0],
    [END, 0],
  ];

  const impulseKeys: PoseKey[] = [
    [0, 0],

    [68, 0],
    [76, -1, "out"],
    [82, 0.48],
    [89, -0.60, "out"],
    [95, 0.29],
    [106, -0.55, "out"],
    [113, 0.25],
    [126, -0.20],
    [137, 0],

    [183, 0],
    [192, -0.95, "out"],
    [199, 0.44],
    [207, -0.62],
    [215, 0.27],
    [226, -0.26],
    [237, 0.12],
    [250, 0],

    [END, 0],
  ];

  const blinkKeys: PoseKey[] = [
    [0, 1],

    [22, 1, "in"],
    [26, 0.055, "hold"],
    [28, 0.055, "out"],
    [35, 1],

    [83, 1, "in"],
    [87, 0.055, "hold"],
    [89, 0.055, "out"],
    [97, 1],

    [138, 1],
    [145, 0.055, "hold"],
    [150, 0.055, "out"],
    [161, 1],

    [197, 1],
    [204, 0.055, "hold"],
    [214, 0.055, "out"],
    [226, 1],

    [253, 1, "in"],
    [257, 0.055, "hold"],
    [259, 0.055, "out"],
    [266, 1],

    [END, 1],
  ];

  const lean = (f: number): number =>
    evaluate(
      leanKeys,
      periodicFrame(f),
    );

  const compression = (f: number): number =>
    evaluate(
      compressionKeys,
      periodicFrame(f),
    );

  const reach = (f: number): number =>
    evaluate(
      reachKeys,
      periodicFrame(f),
    );

  const chewing = (f: number): number =>
    evaluate(
      chewKeys,
      periodicFrame(f),
    );

  const mouthOpen = (f: number): number =>
    Math.max(0, chewing(f));

  const bite = (f: number): number =>
    clamp(
      -chewing(f) / 0.46,
      0,
      1,
    );

  const happy = (f: number): number =>
    evaluate(
      contentKeys,
      periodicFrame(f),
    );

  const gaze = (f: number): number =>
    evaluate(
      gazeKeys,
      periodicFrame(f),
    );

  const impulse = (f: number): number =>
    evaluate(
      impulseKeys,
      periodicFrame(f),
    );

  const breathe = (f: number): number =>
    (
      1 -
      Math.cos(
        4 * Math.PI * f / END,
      )
    ) * 0.5;

  // ==========================================================
  // 05. Body and head pose
  //
  // The upper-body rig pivots near the seated center.
  // The feet are not descendants of this moving rig.
  // ==========================================================

  function upperPose(f: number): Pose {
    const l = lean(f);
    const c = compression(f);
    const b = breathe(f);

    return {
      x: 4.1 * l,

      y:
        40 +
        2.8 * c -
        1.6 * b,

      rotation: 5.2 * l,

      sx:
        1 +
        0.042 * c +
        0.010 * b,

      sy:
        1 -
        0.035 * c +
        0.018 * b,
    };
  }

  function headPose(f: number): Pose {
    const l = lean(f - 4);
    const r = reach(f - 2);
    const c = compression(f - 3);

    return {
      x:
        2.1 * l +
        1.6 * r,

      y:
        -77 +
        2.2 * r +
        2.0 * c +
        0.7 * bite(f) -
        0.5 * breathe(f),

      rotation:
        -2.5 * l +
        3.6 * r +
        1.4 * bite(f),

      sx:
        1 +
        0.017 * c +
        0.012 * bite(f),

      sy:
        1 -
        0.018 * c -
        0.012 * bite(f),
    };
  }

  function bambooPose(f: number): Pose {
    const r = smootherstep(
      clamp(reach(f), 0, 1),
    );

    const h = headPose(f);

    // The right mouth corner is the contact target.
    // Unlike r2, the edible tip is the end of the stalk.
    // No additional stem continues upward across the eyes.

    const contact = transform(
      [
        13.5,
        29.5 +
          1.0 * mouthOpen(f) -
          0.6 * bite(f),
      ],
      h,
    );

    const rest: XY = [
      35 + 1.5 * lean(f),
      -30 + 1.5 * breathe(f),
    ];

    return {
      x:
        lerp(
          rest[0],
          contact[0] + 1.1,
          r,
        ),

      y:
        lerp(
          rest[1],
          contact[1] + 0.4,
          r,
        ),

      rotation:
        lerp(49, 29, r) +
        2.2 * impulse(f) +
        1.8 * lean(f),

      sx: 1,
      sy: 1,
    };
  }

  function rightPawPose(
    f: number,
  ): Pose {
    const bamboo = bambooPose(f);

    const center = transform(
      [37, 0],
      bamboo,
    );

    return {
      x: center[0],
      y: center[1],

      rotation:
        bamboo.rotation - 24 +
        2.0 * bite(f),

      sx:
        1 + 0.025 * bite(f),

      sy:
        1 - 0.035 * bite(f),
    };
  }

  function leftPawPose(
    f: number,
  ): Pose {
    return {
      x:
        -27 +
        3.2 * lean(f - 3),

      y:
        15 -
        2.8 * compression(f - 2) -
        1.4 * breathe(f),

      rotation:
        -32 +
        5.2 * lean(f - 3),

      sx:
        1 + 0.018 * compression(f),

      sy:
        1 - 0.022 * compression(f),
    };
  }

  // ==========================================================
  // 06. Hierarchy
  // ==========================================================

  g(
    "panda-shadow",
    "root",
    0,
    99,
  );

  g(
    "panda-upper",
    "root",
    0,
    40,
  );

  g(
    "panda-tail",
    "panda-upper",
    48,
    31,
  );

  g(
    "panda-head",
    "panda-upper",
    0,
    -77,
  );

  g(
    "panda-jaw",
    "panda-head",
    0,
    26,
  );

  g(
    "panda-mouth",
    "panda-jaw",
    0,
    4,
  );

  g(
    "panda-bamboo",
    "panda-upper",
  );

  g(
    "panda-leaves-a",
    "panda-bamboo",
    51,
    0,
  );

  g(
    "panda-leaves-b",
    "panda-bamboo",
    64,
    0,
  );

  g(
    "panda-paw-L",
    "panda-upper",
  );

  g(
    "panda-paw-R",
    "panda-upper",
  );

  for (const [suffix, side] of SIDES) {
    g(
      `panda-foot-${suffix}`,
      "root",
      side * 36,
      80,
      {
        rotation: -side * 12,
      },
    );

    g(
      `panda-ear-${suffix}`,
      "panda-head",
      side * 44,
      -44,
      {
        rotation: side * 8,
      },
    );

    g(
      `panda-patch-${suffix}`,
      "panda-head",
      side * 28,
      0,
      {
        rotation: side * -13,
      },
    );

    g(
      `panda-eye-${suffix}`,
      `panda-patch-${suffix}`,
      0,
      -3,
    );

    g(
      `panda-iris-${suffix}`,
      `panda-eye-${suffix}`,
      0,
      0,
    );

    g(
      `panda-lid-${suffix}`,
      `panda-patch-${suffix}`,
      0,
      -2,
      {
        opacity: 0,
      },
    );

    g(
      `panda-brow-${suffix}`,
      "panda-head",
      side * 28,
      -30,
    );

    g(
      `panda-cheek-${suffix}`,
      "panda-head",
      side * 39,
      25,
    );
  }

  // ==========================================================
  // 07. Contact shadow
  //
  // Broad, quiet ground contact rather than a hard platform.
  // ==========================================================

  oval(
    "panda-shadow-ambient",
    "panda-shadow",
    0, 0,
    151, 20,
    C.shadow,
    {
      opacity: isDark ? 0.26 : 0.12,
      fill: {
        color: C.shadow,
        feather: {
          strength: 6,
        },
      },
    },
  );

  oval(
    "panda-shadow-middle",
    "panda-shadow",
    0, -1,
    124, 12,
    C.shadow,
    {
      opacity: isDark ? 0.32 : 0.15,
    },
  );

  oval(
    "panda-shadow-core",
    "panda-shadow",
    0, -3,
    97, 7,
    C.shadow,
    {
      opacity: isDark ? 0.45 : 0.14,
    },
  );

  // ==========================================================
  // 08. Tail
  //
  // A panda's tail is small and ivory.
  // Keep it subordinate to the seated silhouette.
  // ==========================================================

  path(
    "panda-tail-fur",
    "panda-tail",
    0, 0,
    ellipsePath(18, 19),
    whiteFur(36, 38),
    {
      stroke: stroke(),
      rotation: -16,
    },
  );

  oval(
    "panda-tail-highlight",
    "panda-tail",
    -3, -7,
    15, 8,
    C.whiteTop,
    {
      opacity: 0.48,
      rotation: -24,
    },
  );

  // ==========================================================
  // 09. Pear-shaped torso
  //
  // Deliberate cubic tangent directions:
  // narrow shoulder, round belly, soft bottom.
  //
  // Seven major curvature transitions instead of many
  // corner-like anchors.
  // ==========================================================

  const bodyPoints: Point[] = [
    cubic(
      0, -56,
      0,
      26, 26,
    ),

    cubic(
      43, -39,
      54,
      19, 22,
    ),

    cubic(
      65, 3,
      85,
      21, 22,
    ),

    cubic(
      59, 35,
      125,
      13, 17,
    ),

    cubic(
      0, 53,
      180,
      30, 30,
    ),

    cubic(
      -59, 35,
      235,
      17, 13,
    ),

    cubic(
      -65, 3,
      275,
      22, 21,
    ),

    cubic(
      -43, -39,
      306,
      22, 19,
    ),
  ];

  path(
    "panda-body-fur",
    "panda-upper",
    0, 0,
    bodyPoints,
    whiteFur(132, 109),
    {
      stroke: stroke(),
    },
  );

  // A single uninterrupted dark shoulder marking.
  // No artificial neck seam.

  path(
    "panda-body-shoulder-band",
    "panda-upper",
    0, 0,
    [
      cubic(
        0, -54,
        0,
        25, 25,
      ),

      cubic(
        42, -38,
        52,
        18, 17,
      ),

      cubic(
        59, -10,
        99,
        10, 10,
      ),

      cubic(
        38, 4,
        172,
        13, 15,
      ),

      cubic(
        0, -4,
        180,
        18, 18,
      ),

      cubic(
        -38, 4,
        188,
        15, 13,
      ),

      cubic(
        -59, -10,
        261,
        10, 10,
      ),

      cubic(
        -42, -38,
        308,
        17, 18,
      ),
    ],
    blackFur(120, 60),
  );

  path(
    "panda-belly-light",
    "panda-upper",
    -3, 19,
    ellipsePath(43, 28),
    {
      gradient: linearGradient(
        C.whiteTop,
        "#E9E9E2",
        86,
        56,
        "#F8F4EA",
      ),
    },
    {
      opacity: 0.78,
    },
  );

  path(
    "panda-belly-bounce",
    "panda-upper",
    0, 0,
    [
      cubic(
        -48, 20,
        70,
        0, 10,
      ),

      cubic(
        -27, 40,
        20,
        10, 13,
      ),

      cubic(
        13, 43,
        -8,
        15, 12,
      ),

      cubic(
        42, 31,
        -49,
        10, 0,
      ),

      cubic(
        32, 44,
        151,
        0, 12,
      ),

      cubic(
        -7, 49,
        183,
        18, 17,
      ),

      cubic(
        -39, 38,
        225,
        12, 10,
      ),
    ],
    { color: C.whiteTop },
    {
      opacity: 0.49,
    },
  );

  // One subtle belly crease.
  // Remove the decorative clusters of fur lines from r2.

  line(
    "panda-belly-crease",
    "panda-upper",
    0, 31,
    [
      cubic(
        -7, 0,
        28,
        0, 3,
      ),

      cubic(
        0, 2.5,
        0,
        3.4, 3.4,
      ),

      cubic(
        7, 0,
        -28,
        3, 0,
      ),
    ],
    "#CDD3D2",
    W.fine,
    0.55,
  );

  // ==========================================================
  // 10. Grounded hind paws
  //
  // Four-segment cubic ellipses with broad rounded toe ends.
  // No angular foot outline.
  //
  // Both paws are parented directly to root.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const foot = `panda-foot-${suffix}`;

    const footPoints: Point[] = [
      cubic(
        0, -23,
        0,
        14, 14,
      ),

      cubic(
        24, -8,
        62,
        12, 11,
      ),

      cubic(
        24, 15,
        125,
        12, 10,
      ),

      cubic(
        0, 24,
        180,
        14, 14,
      ),

      cubic(
        -24, 15,
        235,
        10, 12,
      ),

      cubic(
        -24, -8,
        298,
        11, 12,
      ),
    ];

    path(
      `panda-foot-fur-${suffix}`,
      foot,
      0, 0,
      footPoints,
      blackFur(54, 49),
      {
        stroke: stroke(),
      },
    );

    oval(
      `panda-foot-sole-${suffix}`,
      foot,
      0, 2,
      38, 36,
      C.blackDeep,
      {
        fill: {
          gradient: linearGradient(
            "#3B424B",
            "#20262E",
            38,
            36,
          ),
        },
      },
    );

    path(
      `panda-foot-main-pad-${suffix}`,
      foot,
      0, 8,
      [
        cubic(
          0, -8,
          0,
          7, 7,
        ),

        cubic(
          11, -2,
          70,
          5, 5,
        ),

        cubic(
          7, 8,
          154,
          5, 5,
        ),

        cubic(
          -7, 8,
          206,
          5, 5,
        ),

        cubic(
          -11, -2,
          290,
          5, 5,
        ),
      ],
      {
        gradient: linearGradient(
          C.padLight,
          C.padDeep,
          23,
          18,
          C.pad,
        ),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `panda-foot-toe-${suffix}-${i}`,
        foot,
        -11 + i * 11,
        i === 1 ? -11 : -8.5,
        6.3,
        8.0,
        C.pad,
        {
          rotation: (i - 1) * 13,
          fill: {
            gradient: linearGradient(
              C.padLight,
              C.padDeep,
              7,
              9,
            ),
          },
        },
      );
    }

    line(
      `panda-foot-rim-light-${suffix}`,
      foot,
      0, 0,
      [
        cubic(
          -17, 3,
          -90,
          0, 6,
        ),

        cubic(
          -14, -11,
          -48,
          6, 5,
        ),

        cubic(
          -4, -17,
          0,
          5, 0,
        ),
      ],
      C.blackLight,
      1.65,
      0.63,
    );

    oval(
      `panda-foot-pad-light-${suffix}`,
      foot,
      -3, 4.5,
      7, 2.6,
      "#E2C9C7",
      {
        opacity: 0.48,
        rotation: -16,
      },
    );
  }

  // ==========================================================
  // 11. Dynamic organic forearms
  //
  // r2 stretched a complete rigid arm along its local Y axis.
  // This produced long, inflated, disconnected-looking arms.
  //
  // r3 reconstructs each arm from:
  //
  //   shoulder -> elbow -> wrist
  //
  // The silhouette narrows toward the paw.
  // Every animated arm vertex has a stable cubic type.
  // ==========================================================

  function armGeometry(
    suffix: "L" | "R",
    f: number,
  ): Point[] {
    const side = suffix === "L" ? -1 : 1;

    const paw =
      side === -1
        ? leftPawPose(f)
        : rightPawPose(f);

    const shoulder: XY = [
      side * 45,
      -18 +
        1.1 * compression(f),
    ];

    const wrist: XY = [
      paw.x,
      paw.y,
    ];

    const dx = wrist[0] - shoulder[0];
    const dy = wrist[1] - shoulder[1];

    const length = Math.max(
      1e-6,
      Math.hypot(dx, dy),
    );

    const ux = dx / length;
    const uy = dy / length;

    const nx = -uy;
    const ny = ux;

    const elbow: XY = [
      lerp(
        shoulder[0],
        wrist[0],
        0.48,
      ) +
        side * 5.0,

      lerp(
        shoulder[1],
        wrist[1],
        0.48,
      ) +
        6.5 -
        3.0 * clamp(reach(f), 0, 1),
    ];

    const shoulderRadius = 13.5;
    const elbowRadius = 12;
    const wristRadius = 8.8;

    const anchors: XY[] = [
      [
        shoulder[0] - ux * 7,
        shoulder[1] - uy * 7,
      ],

      [
        shoulder[0] + nx * shoulderRadius,
        shoulder[1] + ny * shoulderRadius,
      ],

      [
        elbow[0] + nx * elbowRadius,
        elbow[1] + ny * elbowRadius,
      ],

      [
        wrist[0] + nx * wristRadius,
        wrist[1] + ny * wristRadius,
      ],

      [
        wrist[0] + ux * 7,
        wrist[1] + uy * 7,
      ],

      [
        wrist[0] - nx * wristRadius,
        wrist[1] - ny * wristRadius,
      ],

      [
        elbow[0] - nx * elbowRadius,
        elbow[1] - ny * elbowRadius,
      ],

      [
        shoulder[0] - nx * shoulderRadius,
        shoulder[1] - ny * shoulderRadius,
      ],
    ];

    return smooth(
      anchors,
      0.36,
      true,
    ).map((p) => {
      const c = p.cubic!;

      // Deliberately asymmetric handles.
      //
      // Positive and unequal by construction, so the writer
      // will never emit a Mirrored vertex for these arm paths.

      const d = Math.max(
        0.25,
        (
          (c.inDistance ?? 0) +
          (c.outDistance ?? 0)
        ) * 0.5,
      );

      return cubic(
        p.x,
        p.y,
        c.rotation,
        d * 0.88,
        d * 1.12,
      );
    });
  }

  /**
   * Animate an entire cubic outline.
   *
   * One geometry evaluation per output frame.
   * Rotation is unwrapped relative to its preceding frame.
   *
   * The actual base vertex determines which handle properties
   * can be emitted. A mirrored vertex never receives
   * inDistance or outDistance.
   */
  function animateContour(
    id: string,
    geometry: (
      frame: number,
    ) => Point[],
  ): void {
    const spec = shapeMap.get(id);

    if (!spec?.points) {
      throw new Error(
        `Panda r3: missing contour ${id}`,
      );
    }

    const base = spec.points;

    const frames = Array.from(
      {
        length: duration + 1,
      },
      (_, frame) =>
        geometry(
          frame * END / duration,
        ),
    );

    frames[duration] = frames[0]!;

    for (const points of frames) {
      if (points.length !== base.length) {
        throw new Error(
          `Panda r3: changing topology ${id}`,
        );
      }
    }

    for (let i = 0; i < base.length; i++) {
      const p = base[i]!;
      const target = `${id}#p0_${i}`;

      const kind = vertexKind(p);

      trackValues(
        target,
        "x",
        frames.map(
          (points) => points[i]!.x,
        ),
        0.006,
        true,
      );

      trackValues(
        target,
        "y",
        frames.map(
          (points) => points[i]!.y,
        ),
        0.006,
        true,
      );

      if (kind === "straight") {
        continue;
      }

      if (kind === "detached") {
        throw new Error(
          `Panda r3: detached contour unsupported ${target}`,
        );
      }

      const rotations: number[] = [];
      const inDistances: number[] = [];
      const outDistances: number[] = [];

      let reference =
        p.cubic!.rotation;

      for (let f = 0; f <= duration; f++) {
        const c =
          frames[f]![i]!.cubic;

        if (!c) {
          throw new Error(
            `Panda r3: missing cubic ${target}`,
          );
        }

        const angle = unwrapAngle(
          c.rotation,
          reference,
        );

        rotations.push(angle);
        reference = angle;

        inDistances.push(
          c.inDistance ??
          c.distance ??
          0,
        );

        outDistances.push(
          c.outDistance ??
          c.distance ??
          0,
        );
      }

      rotations[duration] =
        rotations[0]!;

      trackValues(
        target,
        "rotation",
        rotations,
        0.015,
        true,
      );

      if (kind === "mirrored") {
        const distances = inDistances.map(
          (d, f) =>
            (d + outDistances[f]!) * 0.5,
        );

        trackValues(
          target,
          "distance",
          distances,
          0.006,
          true,
        );
      } else {
        trackValues(
          target,
          "inDistance",
          inDistances,
          0.006,
          true,
        );

        trackValues(
          target,
          "outDistance",
          outDistances,
          0.006,
          true,
        );
      }
    }
  }

  for (const [suffix, side] of SIDES) {
    const arm = `panda-arm-${suffix}`;

    path(
      arm,
      "panda-upper",
      0, 0,
      armGeometry(suffix, 0),
      blackFur(92, 75),
      {
        stroke: stroke(),
      },
    );

    // Interior highlight remains embedded in the proximal arm.
    // Avoid another long outline following the full arm.

    oval(
      `panda-arm-light-${suffix}`,
      "panda-upper",
      side * 46,
      -15,
      13,
      22,
      C.blackLight,
      {
        opacity: 0.20,
        rotation: side * -20,

        fill: {
          color: C.blackLight,
          feather: {
            strength: 3,
          },
        },

        clipBy: arm,
      },
    );

    animateContour(
      arm,
      (f) => armGeometry(suffix, f),
    );
  }

  // ==========================================================
  // 12. Ears
  //
  // Mathematical cubic curves. Smaller, rounder and less
  // prominent than the heavy dark rings in r2.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const ear = `panda-ear-${suffix}`;

    path(
      `panda-ear-fur-${suffix}`,
      ear,
      0, 0,
      ellipsePath(24, 25),
      blackFur(48, 50),
      {
        stroke: stroke(),
      },
    );

    path(
      `panda-ear-inner-${suffix}`,
      ear,
      0, 0,
      ellipsePath(15.5, 16.5),
      {
        gradient: linearGradient(
          C.earInnerTop,
          C.earInnerDeep,
          31,
          33,
          C.earInner,
        ),
      },
      {
        opacity: 0.86,
      },
    );

    line(
      `panda-ear-rim-light-${suffix}`,
      ear,
      0, 0,
      mirror([
        cubic(
          -17, -2,
          -90,
          0, 7,
        ),

        cubic(
          -13, -15,
          -40,
          6, 6,
        ),

        cubic(
          1, -19,
          0,
          6, 0,
        ),
      ], side),
      C.blackLight,
      1.55,
      0.62,
    );

    oval(
      `panda-ear-inner-light-${suffix}`,
      ear,
      -4, -7,
      15,
      7,
      "#B1A0A3",
      {
        opacity: 0.19,
        rotation: -18,
      },
    );
  }

  // ==========================================================
  // 13. Head silhouette
  //
  // Main design correction.
  //
  // Four cardinal points and broad continuous cubic handles.
  // The additional cheek anchors establish a soft,
  // slightly bottom-heavy panda head.
  //
  // No nearly straight forehead segment.
  // No polygonal temples.
  // ==========================================================

  const headPoints: Point[] = [
    cubic(
      0, -55,
      0,
      34, 34,
    ),

    cubic(
      53, -32,
      54,
      22, 22,
    ),

    cubic(
      67, 2,
      90,
      17, 19,
    ),

    cubic(
      46, 39,
      144,
      20, 20,
    ),

    cubic(
      0, 49,
      180,
      25, 25,
    ),

    cubic(
      -46, 39,
      216,
      20, 20,
    ),

    cubic(
      -67, 2,
      270,
      19, 17,
    ),

    cubic(
      -53, -32,
      306,
      22, 22,
    ),
  ];

  path(
    "panda-head-fur",
    "panda-head",
    0, 0,
    headPoints,
    whiteFur(134, 104),
    {
      stroke: stroke(),
    },
  );

  // Smooth chin shadow.
  // Its boundary follows the head rather than forming
  // a separate angular ring.

  path(
    "panda-head-chin-shade",
    "panda-head",
    0, 0,
    [
      cubic(
        -62, 12,
        65,
        0, 14,
      ),

      cubic(
        -39, 35,
        22,
        17, 18,
      ),

      cubic(
        0, 41,
        0,
        22, 22,
      ),

      cubic(
        39, 35,
        -22,
        18, 17,
      ),

      cubic(
        62, 12,
        -65,
        14, 0,
      ),

      cubic(
        46, 39,
        145,
        0, 18,
      ),

      cubic(
        0, 47.5,
        180,
        24, 24,
      ),

      cubic(
        -46, 39,
        215,
        18, 0,
      ),
    ],
    {
      color: C.whiteShadow,
    },
    {
      opacity: 0.44,
      clipBy: "panda-head-fur",
    },
  );

  // A wide diffuse forehead light rather than a hard white band.

  oval(
    "panda-forehead-light",
    "panda-head",
    -13, -30,
    82, 32,
    C.whiteTop,
    {
      opacity: 0.72,

      fill: {
        color: C.whiteTop,

        feather: {
          strength: 11,
        },
      },

      clipBy: "panda-head-fur",
    },
  );

  line(
    "panda-head-left-bounce",
    "panda-head",
    0, 0,
    [
      cubic(
        -57, -17,
        105,
        0, 8,
      ),

      cubic(
        -62, -2,
        90,
        7, 7,
      ),

      cubic(
        -59, 12,
        65,
        7, 0,
      ),
    ],
    "#FFFFFF",
    1.9,
    0.64,
  );

  // A minimal fur tuft, not a prominent forehead symbol.

  line(
    "panda-crown-fur",
    "panda-head",
    -3, -42,
    [
      cubic(
        -4, 0,
        -40,
        0, 1.6,
      ),

      cubic(
        0, -2.1,
        0,
        1.5, 1.5,
      ),

      cubic(
        3, -0.7,
        25,
        1.6, 0,
      ),
    ],
    "#D4D9D6",
    W.fine,
    0.45,
  );

  // ==========================================================
  // 14. Eye patches
  //
  // Smooth organic black ovals leaning outward.
  // Avoid angular trapezoids around the eyes.
  // ==========================================================

  const patchPoints: Point[] = [
    cubic(
      -2, -25,
      0,
      11, 11,
    ),

    cubic(
      17, -13,
      62,
      10, 11,
    ),

    cubic(
      20, 8,
      102,
      11, 10,
    ),

    cubic(
      7, 23,
      173,
      10, 10,
    ),

    cubic(
      -13, 15,
      235,
      10, 10,
    ),

    cubic(
      -18, -6,
      286,
      11, 10,
    ),
  ];

  for (const [suffix, side] of SIDES) {
    const patch = `panda-patch-${suffix}`;

    path(
      `panda-eye-patch-${suffix}`,
      patch,
      0, 0,
      mirror(
        patchPoints,
        side,
      ),
      blackFur(42, 49),
    );

    path(
      `panda-eye-patch-shade-${suffix}`,
      patch,
      0, 0,
      mirror([
        cubic(
          14, -5,
          73,
          0, 7,
        ),

        cubic(
          16, 10,
          108,
          7, 7,
        ),

        cubic(
          5, 19,
          175,
          7, 7,
        ),

        cubic(
          -8, 15,
          227,
          6, 0,
        ),

        cubic(
          4, 13,
          -10,
          0, 7,
        ),
      ], side),
      {
        color: C.blackDeep,
      },
      {
        opacity: 0.35,
      },
    );

    line(
      `panda-patch-light-${suffix}`,
      patch,
      0, 0,
      mirror([
        cubic(
          -10, -15,
          -42,
          0, 4,
        ),

        cubic(
          -3, -19,
          0,
          4, 4,
        ),

        cubic(
          6, -16,
          24,
          4, 0,
        ),
      ], side),
      C.blackLight,
      1.45,
      0.44,
    );
  }

  // ==========================================================
  // 15. Expressive eyes
  //
  // Both eyes are fully visible in the neutral pose.
  //
  // Eye opening and eye-patch geometry are independent.
  // Only the sclera/iris assembly compresses when blinking.
  // ==========================================================

  const eyePoints: Point[] = [
    cubic(
      0, -12.5,
      0,
      7.5, 7.5,
    ),

    cubic(
      12.5, 0,
      90,
      7.2, 7.2,
    ),

    cubic(
      0, 12,
      180,
      7.5, 7.5,
    ),

    cubic(
      -12.5, 0,
      270,
      7.2, 7.2,
    ),
  ];

  for (const [suffix, side] of SIDES) {
    const eye = `panda-eye-${suffix}`;
    const iris = `panda-iris-${suffix}`;
    const lid = `panda-lid-${suffix}`;

    path(
      `panda-eye-white-${suffix}`,
      eye,
      0, 0,
      eyePoints.map((p) => ({
        ...p,
        cubic: {
          ...p.cubic!,
        },
      })),
      {
        gradient: linearGradient(
          "#FFFFFF",
          C.scleraShadow,
          25,
          25,
          C.sclera,
        ),
      },
      {
        stroke: stroke(
          1.15,
          C.darkInk,
        ),
      },
    );

    oval(
      `panda-iris-disc-${suffix}`,
      iris,
      0, 0,
      17.2,
      19.6,
      C.iris,
      {
        fill: {
          gradient: linearGradient(
            C.irisTop,
            C.irisLight,
            17.2,
            19.6,
            C.iris,
          ),
        },

        stroke: stroke(
          0.9,
          "#40332F",
        ),
      },
    );

    oval(
      `panda-pupil-${suffix}`,
      iris,
      0, -0.7,
      10.5,
      13.1,
      C.pupil,
    );

    oval(
      `panda-eye-glint-${suffix}`,
      iris,
      -3.3, -4.9,
      5.8,
      5.9,
      "#FFFFFF",
    );

    oval(
      `panda-eye-glint-small-${suffix}`,
      iris,
      3.7, 4.4,
      2.5,
      2.5,
      "#F7E4C9",
      {
        opacity: 0.92,
      },
    );

    line(
      `panda-iris-bottom-light-${suffix}`,
      iris,
      0, 0,
      [
        cubic(
          -5.0, 4.8,
          38,
          0, 2.8,
        ),

        cubic(
          0, 7.0,
          0,
          3, 3,
        ),

        cubic(
          5.0, 4.8,
          -38,
          2.8, 0,
        ),
      ],
      "#BA9871",
      0.9,
      0.70,
    );

    line(
      `panda-upper-eyelid-${suffix}`,
      eye,
      0, 0,
      [
        cubic(
          -12.2, -1.0,
          -79,
          0, 6.5,
        ),

        cubic(
          0, -12.5,
          0,
          7.5, 7.5,
        ),

        cubic(
          12.2, -1.0,
          79,
          6.5, 0,
        ),
      ],
      "#23262D",
      1.75,
    );

    // Relaxed closed eye.
    // Animated into a small cheerful arc when contented.

    line(
      `panda-closed-lid-${suffix}`,
      lid,
      0, 0,
      [
        cubic(
          -10, 0,
          -27,
          0, 4.6,
        ),

        cubic(
          0, -3,
          0,
          4.8, 4.8,
        ),

        cubic(
          10, 0,
          27,
          4.6, 0,
        ),
      ],
      "#CCD0CC",
      1.65,
    );

    // Small brow, close to the patch.
    // No large detached eyebrow symbol.

    line(
      `panda-brow-line-${suffix}`,
      `panda-brow-${suffix}`,
      0, 0,
      mirror([
        cubic(
          -7, 0.8,
          -23,
          0, 2.9,
        ),

        cubic(
          0, -1.9,
          0,
          3.5, 3.5,
        ),

        cubic(
          7, 0.1,
          22,
          2.9, 0,
        ),
      ], side),
      "#858B8B",
      1.4,
      0.78,
    );
  }

  // ==========================================================
  // 16. Cheeks
  //
  // Soft blush without decorative hatch marks.
  // The cheek volume changes during mastication.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const cheek = `panda-cheek-${suffix}`;

    oval(
      `panda-cheek-halo-${suffix}`,
      cheek,
      0, 0,
      26, 15,
      C.blushLight,
      {
        opacity: 0.65,
        rotation: -side * 8,

        fill: {
          color: C.blushLight,

          feather: {
            strength: 4.8,
          },
        },
      },
    );

    oval(
      `panda-cheek-core-${suffix}`,
      cheek,
      0, 0,
      18, 9.5,
      C.blush,
      {
        opacity: 0.77,
        rotation: -side * 8,

        fill: {
          gradient: linearGradient(
            C.blushLight,
            C.blushDeep,
            18,
            9.5,
          ),
        },
      },
    );

    oval(
      `panda-cheek-light-${suffix}`,
      cheek,
      -3, -2.6,
      6.8, 2.1,
      "#FFF3E9",
      {
        rotation: -side * 10,
        opacity: 0.65,
      },
    );
  }

  // ==========================================================
  // 17. Muzzle
  //
  // One soft integrated muzzle, not multiple overlapping
  // circles, mouth symbols and lines.
  // ==========================================================

  path(
    "panda-muzzle",
    "panda-head",
    0, 22,
    [
      cubic(
        0, -12,
        0,
        12, 12,
      ),

      cubic(
        24, -2,
        70,
        10, 9,
      ),

      cubic(
        17, 12,
        153,
        9, 9,
      ),

      cubic(
        0, 15.5,
        180,
        9, 9,
      ),

      cubic(
        -17, 12,
        207,
        9, 9,
      ),

      cubic(
        -24, -2,
        290,
        9, 10,
      ),
    ],
    {
      gradient: linearGradient(
        "#FFFCF3",
        C.muzzleShadow,
        49,
        30,
        C.muzzle,
      ),
    },
    {
      opacity: 0.92,
    },
  );

  path(
    "panda-jaw-soft-light",
    "panda-jaw",
    0, 8,
    ellipsePath(17.5, 8.8),
    {
      color: C.whiteTop,
    },
    {
      opacity: 0.54,
    },
  );

  // ==========================================================
  // 18. Mouth cavity
  //
  // Open mouth reveals the tongue.
  // At rest, the cavity compresses into a simple smile.
  //
  // The visible smile is separate from the open cavity,
  // so their lines cannot pile up as in r2.
  // ==========================================================

  path(
    "panda-mouth-cavity",
    "panda-mouth",
    0, 0,
    [
      cubic(
        -11.5, -3,
        -13,
        3, 5,
      ),

      cubic(
        0, -3.6,
        0,
        6, 6,
      ),

      cubic(
        11.5, -3,
        38,
        5, 3,
      ),

      cubic(
        9, 6,
        136,
        4.5, 5,
      ),

      cubic(
        0, 10,
        180,
        5, 5,
      ),

      cubic(
        -9, 6,
        224,
        5, 4.5,
      ),
    ],
    {
      gradient: linearGradient(
        C.mouthDeep,
        "#633943",
        24,
        15,
        C.mouth,
      ),
    },
    {
      stroke: stroke(
        1.05,
        C.darkInk,
      ),
    },
  );

  path(
    "panda-mouth-tongue",
    "panda-mouth",
    0, 5.0,
    [
      cubic(
        -6.3, -0.1,
        -35,
        2, 3,
      ),

      cubic(
        0, -2.2,
        0,
        3.5, 3.5,
      ),

      cubic(
        6.3, -0.1,
        35,
        3, 2,
      ),

      cubic(
        0, 4.0,
        180,
        4.3, 4.3,
      ),
    ],
    {
      gradient: linearGradient(
        C.tongueLight,
        C.tongue,
        13,
        7,
      ),
    },
    {
      clipBy: "panda-mouth-cavity",
    },
  );

  // A narrow hint of teeth during the open bite.
  // Not two conspicuous white teeth.

  oval(
    "panda-mouth-teeth",
    "panda-mouth",
    0, -3.0,
    13,
    3.0,
    C.whiteTop,
    {
      opacity: 0.74,
      clipBy: "panda-mouth-cavity",
    },
  );

  for (const [suffix, side] of SIDES) {
    line(
      `panda-smile-${suffix}`,
      "panda-jaw",
      0, 0,
      mirror([
        cubic(
          0, 0,
          60,
          0, 3.4,
        ),

        cubic(
          6.5, 4.5,
          0,
          4, 4,
        ),

        cubic(
          13.5, 0.5,
          -40,
          4, 0,
        ),
      ], side),
      C.darkInk,
      1.65,
    );
  }

  // ==========================================================
  // 19. Nose
  //
  // Small rounded triangle.
  // Keep the panda's muzzle visually light and uncluttered.
  // ==========================================================

  path(
    "panda-nose",
    "panda-head",
    0, 16.8,
    [
      cubic(
        -10, -2.5,
        -54,
        3, 4,
      ),

      cubic(
        0, -6.2,
        0,
        6, 6,
      ),

      cubic(
        10, -2.5,
        54,
        4, 3,
      ),

      cubic(
        6, 3.8,
        137,
        3, 3,
      ),

      cubic(
        0, 6.7,
        180,
        3.5, 3.5,
      ),

      cubic(
        -6, 3.8,
        223,
        3, 3,
      ),
    ],
    {
      gradient: linearGradient(
        C.noseTop,
        C.nose,
        20,
        14,
      ),
    },
    {
      stroke: stroke(
        0.95,
        C.darkInk,
      ),
    },
  );

  oval(
    "panda-nose-glint",
    "panda-head",
    -2.5, 13.8,
    8,
    2.5,
    "#AAB0B2",
    {
      opacity: 0.66,
      rotation: -8,
    },
  );

  line(
    "panda-philtrum",
    "panda-head",
    0, 23.4,
    [
      cubic(
        0, 0,
        90,
        0, 1,
      ),

      cubic(
        0, 2.8,
        90,
        1, 0,
      ),
    ],
    C.darkInk,
    1.2,
  );

  // ==========================================================
  // 20. Bamboo stalk
  //
  // Critical composition correction:
  //
  // Local axis is horizontal.
  // The left end (0,0) is the edible tip.
  // The rest of the stalk extends outward to the right.
  //
  // This prevents the upper stalk and leaves from crossing
  // the panda's eye line during the bite.
  // ==========================================================

  const bamboo = "panda-bamboo";

  const STEM_LENGTH = 76;

  path(
    "panda-bamboo-stalk",
    bamboo,
    0, 0,
    [
      cubic(
        1.2, -4.2,
        -17,
        1.3, 3.0,
      ),

      cubic(
        34, -4.8,
        0,
        12, 13,
      ),

      cubic(
        73, -5.2,
        0,
        12, 2.5,
      ),

      cubic(
        STEM_LENGTH, 0,
        90,
        2.8, 2.8,
      ),

      cubic(
        73, 5.2,
        180,
        2.5, 12,
      ),

      cubic(
        34, 4.6,
        180,
        13, 12,
      ),

      cubic(
        1.2, 4.0,
        198,
        3, 1.3,
      ),

      cubic(
        -1.5, 0,
        270,
        2.4, 2.4,
      ),
    ],
    {
      gradient: {
        type: "linear",

        start: {
          x: 35,
          y: -5.2,
        },

        end: {
          x: 35,
          y: 5.2,
        },

        stops: [
          {
            color: C.bambooLight,
            position: 0,
          },

          {
            color: C.bamboo,
            position: 0.38,
          },

          {
            color: C.bambooDark,
            position: 1,
          },
        ],
      },
    },
    {
      stroke: stroke(
        1.35,
        C.bambooInk,
      ),
    },
  );

  // The edible cut tip, not an entire leaf cluster,
  // touches the mouth.

  oval(
    "panda-bamboo-edible-tip",
    bamboo,
    0.4, 0,
    3.5, 7.6,
    "#DCE9B0",
    {
      stroke: stroke(
        0.75,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-edible-core",
    bamboo,
    0.4, 0,
    1.45, 4.2,
    "#AAC67B",
    {
      opacity: 0.82,
    },
  );

  oval(
    "panda-bamboo-tail-cut",
    bamboo,
    74.5, 0,
    3.7, 9.0,
    "#C7DDA0",
    {
      stroke: stroke(
        0.8,
        C.bambooInk,
      ),
    },
  );

  // Bamboo joints are broad enough to remain readable
  // without heavily outlined segment rings.

  const nodePositions = [
    19,
    43,
    66,
  ];

  for (let i = 0; i < nodePositions.length; i++) {
    const x = nodePositions[i]!;

    path(
      `panda-bamboo-node-${i}`,
      bamboo,
      x, 0,
      [
        cubic(
          -2, -5.2,
          0,
          1, 1,
        ),

        cubic(
          2, -4.9,
          83,
          1, 3.5,
        ),

        cubic(
          2.2, 4.7,
          100,
          3.5, 1,
        ),

        cubic(
          -2, 5.2,
          180,
          1, 1,
        ),

        cubic(
          -2.8, 0,
          270,
          2.5, 2.5,
        ),
      ],
      {
        gradient: linearGradient(
          "#BCD88A",
          "#59894F",
          5,
          11,
          C.bamboo,
        ),
      },
      {
        stroke: stroke(
          0.8,
          C.bambooInk,
        ),
      },
    );
  }

  const stemHighlights: XY[] = [
    [5, 15],
    [23, 38],
    [47, 61],
    [69, 73],
  ];

  stemHighlights.forEach(
    ([a, b], i) => {
      line(
        `panda-bamboo-light-${i}`,
        bamboo,
        0, -2.35,
        [
          cubic(
            a, 0,
            0,
            0, (b - a) * 0.33,
          ),

          cubic(
            b, -0.2,
            0,
            (b - a) * 0.33, 0,
          ),
        ],
        C.bambooGlint,
        1.25,
        0.86,
      );
    },
  );

  // ==========================================================
  // 21. Bamboo leaves
  //
  // Leaf clusters are placed on the distal half of the stalk.
  // They grow away from the face.
  //
  // Reduced leaf count, more negative space.
  // No large mass of foliage in front of the eyes.
  // ==========================================================

  function leafGeometry(
    length: number,
    width: number,
    bending = 0,
  ): Point[] {
    return [
      cubic(
        0, 0,
        -12,
        0.5,
        length * 0.20,
      ),

      cubic(
        length * 0.38,
        -width * 0.47 +
          bending * 0.14,

        -3,
        length * 0.15,
        length * 0.16,
      ),

      cubic(
        length,
        bending,
        0,
        0,
        0,
      ),

      cubic(
        length * 0.55,
        width * 0.48 +
          bending * 0.28,

        174,
        length * 0.18,
        length * 0.17,
      ),

      cubic(
        length * 0.18,
        width * 0.22 +
          bending * 0.04,

        204,
        length * 0.09,
        length * 0.07,
      ),
    ];
  }

  type LeafInfo = {
    id: string;
    length: number;
    width: number;
    rotation: number;
    lag: number;
    amplitude: number;
  };

  const leaves: LeafInfo[] = [];

  function leaf(
    id: string,
    parent: string,
    x: number,
    y: number,
    length: number,
    width: number,
    rotation: number,
    lag: number,
    amplitude: number,
    light: boolean,
  ): void {
    g(
      id,
      parent,
      x,
      y,
      {
        rotation,
      },
    );

    leaves.push({
      id,
      length,
      width,
      rotation,
      lag,
      amplitude,
    });

    path(
      `${id}-blade`,
      id,
      0, 0,
      leafGeometry(
        length,
        width,
      ),
      {
        gradient: {
          type: "linear",

          start: {
            x: length * 0.20,
            y: -width * 0.55,
          },

          end: {
            x: length * 0.70,
            y: width * 0.55,
          },

          stops: [
            {
              color: light
                ? "#C1E19C"
                : "#9AC77A",
              position: 0,
            },

            {
              color: light
                ? C.leafLight
                : C.leaf,
              position: 0.45,
            },

            {
              color: C.leafDark,
              position: 1,
            },
          ],
        },
      },
      {
        stroke: stroke(
          1.05,
          C.bambooInk,
        ),
      },
    );

    line(
      `${id}-vein`,
      id,
      0, 0,
      [
        cubic(
          1, 0,
          0,
          0,
          length * 0.18,
        ),

        cubic(
          length * 0.45,
          0.4,
          0,
          length * 0.16,
          length * 0.16,
        ),

        cubic(
          length * 0.88,
          0.3,
          -4,
          length * 0.12,
          0,
        ),
      ],
      C.leafVein,
      0.85,
      0.82,
    );

    line(
      `${id}-light`,
      id,
      0, 0,
      [
        cubic(
          length * 0.16,
          -width * 0.10,
          -20,
          0,
          length * 0.09,
        ),

        cubic(
          length * 0.39,
          -width * 0.30,
          0,
          length * 0.10,
          length * 0.11,
        ),

        cubic(
          length * 0.66,
          -width * 0.19,
          15,
          length * 0.10,
          0,
        ),
      ],
      C.leafVein,
      W.fine,
      0.55,
    );
  }

  line(
    "panda-bamboo-twig-a",
    "panda-leaves-a",
    0, 0,
    [
      cubic(
        -1, 0,
        -58,
        0, 3,
      ),

      cubic(
        4, -10,
        -44,
        4, 3,
      ),

      cubic(
        8, -14,
        -32,
        3, 0,
      ),
    ],
    C.bambooInk,
    1.65,
  );

  leaf(
    "panda-leaf-a1",
    "panda-leaves-a",
    6, -11,
    27, 11,
    -79,
    5,
    7.4,
    true,
  );

  leaf(
    "panda-leaf-a2",
    "panda-leaves-a",
    4, -8,
    26, 12,
    -35,
    7,
    -5.2,
    false,
  );

  leaf(
    "panda-leaf-a3",
    "panda-leaves-a",
    1, -3,
    19, 9,
    -118,
    8,
    5.2,
    true,
  );

  line(
    "panda-bamboo-twig-b",
    "panda-leaves-b",
    0, 0,
    [
      cubic(
        -2, 1,
        62,
        0, 3,
      ),

      cubic(
        2, 8,
        49,
        3, 3,
      ),

      cubic(
        7, 11,
        30,
        3, 0,
      ),
    ],
    C.bambooInk,
    1.5,
  );

  leaf(
    "panda-leaf-b1",
    "panda-leaves-b",
    4, 8,
    20, 9.5,
    17,
    4,
    -6.3,
    true,
  );

  leaf(
    "panda-leaf-b2",
    "panda-leaves-b",
    1, 5,
    17, 8,
    79,
    6,
    4.5,
    false,
  );

  // ==========================================================
  // 22. Bamboo contact occlusion
  //
  // A small mouth-colored overlap covers the end of the stem
  // at the instant of biting.
  //
  // Drawn in head space AFTER bamboo, so the edible end
  // appears to enter the mouth rather than floating over it.
  // The overlay disappears when the paw lowers.
  // ==========================================================

  path(
    "panda-mouth-contact",
    "panda-head",
    12.5, 29.5,
    [
      cubic(
        -3.7, -2.0,
        -22,
        1.3, 1.6,
      ),

      cubic(
        0.4, -2.7,
        0,
        1.9, 1.9,
      ),

      cubic(
        3.6, 0.1,
        90,
        1.8, 1.8,
      ),

      cubic(
        0, 2.9,
        180,
        1.8, 1.8,
      ),

      cubic(
        -3.7, 1.1,
        250,
        1.5, 1.4,
      ),
    ],
    {
      color: C.mouthDeep,
    },
    {
      opacity: 0,
    },
  );

  // ==========================================================
  // 23. Forepaws
  //
  // The right paw grips the stalk at local X=37.
  // The left paw rests on the belly.
  //
  // Both arms overlap their paws continuously.
  // No large human-like thumb or thick glove seams.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const paw = `panda-paw-${suffix}`;

    const pawPoints: Point[] = [
      cubic(
        0, -15.8,
        0,
        8.5, 8.5,
      ),

      cubic(
        15.4, -5,
        76,
        8, 7,
      ),

      cubic(
        12.8, 11.5,
        143,
        7, 7,
      ),

      cubic(
        0, 15.7,
        180,
        7, 7,
      ),

      cubic(
        -13.5, 8.5,
        239,
        7.5, 7,
      ),

      cubic(
        -14.5, -7.3,
        306,
        7, 7.5,
      ),
    ];

    path(
      `panda-paw-fur-${suffix}`,
      paw,
      0, 0,
      mirror(
        pawPoints,
        side,
      ),
      blackFur(33, 33),
      {
        stroke: stroke(
          W.secondary,
        ),
      },
    );

    if (suffix === "R") {
      // A subtle rounded gripping lobe.
      // Integrated into the silhouette rather than outlined
      // as a separate human-like thumb.

      path(
        "panda-paw-R-grip-lobe",
        paw,
        0, 0,
        [
          cubic(
            -10, -9,
            -64,
            3.2, 3.5,
          ),

          cubic(
            -4, -13,
            10,
            3.2, 3.2,
          ),

          cubic(
            1, -6,
            86,
            4, 3.5,
          ),

          cubic(
            -3, 4,
            143,
            3.5, 3.5,
          ),

          cubic(
            -10, 2,
            244,
            3.5, 3.5,
          ),
        ],
        {
          gradient: linearGradient(
            "#555D65",
            C.blackDeep,
            13,
            18,
          ),
        },
      );
    }

    // Only two fine finger creases.

    for (let i = 0; i < 2; i++) {
      line(
        `panda-paw-finger-${suffix}-${i}`,
        paw,
        side * (
          2 + i * 5.1
        ),
        2,
        mirror([
          cubic(
            0, -5,
            47,
            0, 2.2,
          ),

          cubic(
            2.5, -1,
            80,
            2.0, 2.0,
          ),

          cubic(
            2.2, 2.5,
            110,
            1.6, 0,
          ),
        ], side),
        C.blackDeep,
        1.0,
        0.72,
      );
    }

    line(
      `panda-paw-light-${suffix}`,
      paw,
      0, 0,
      mirror([
        cubic(
          -9.5, -4.5,
          -64,
          0, 4.2,
        ),

        cubic(
          -4, -10.5,
          -17,
          3.6, 4.2,
        ),

        cubic(
          4, -10.3,
          16,
          3.8, 0,
        ),
      ], side),
      C.blackLight,
      1.55,
      0.70,
    );

    oval(
      `panda-paw-bounce-${suffix}`,
      paw,
      -side * 5,
      8.0,
      11, 5,
      C.blackBounce,
      {
        opacity: 0.39,
        rotation: -side * 18,
      },
    );
  }

  // ==========================================================
  // 24. Chewing fragments
  //
  // Two very small leaf flecks during strong bites.
  // They briefly separate from the contact point and disappear.
  //
  // No permanent floating decorations.
  // ==========================================================

  for (let i = 0; i < 2; i++) {
    g(
      `panda-crumb-${i}`,
      "panda-upper",
      0,
      0,
      {
        opacity: 0,
      },
    );

    path(
      `panda-crumb-shape-${i}`,
      `panda-crumb-${i}`,
      0, 0,
      [
        cubic(
          -2.2, 0,
          -40,
          0.7, 1.0,
        ),

        cubic(
          0, -1.8,
          0,
          1.1, 1.1,
        ),

        cubic(
          2.6, 0,
          85,
          0.9, 0.9,
        ),

        cubic(
          0, 1.8,
          180,
          1.1, 1.1,
        ),
      ],
      {
        color:
          i === 0
            ? C.bambooLight
            : C.leaf,
      },
    );
  }

  // ==========================================================
  // 25. Apply principal poses
  // ==========================================================

  animatePose(
    "panda-upper",
    upperPose,
  );

  animatePose(
    "panda-head",
    headPose,
  );

  animatePose(
    "panda-bamboo",
    bambooPose,
  );

  animatePose(
    "panda-paw-L",
    leftPawPose,
  );

  animatePose(
    "panda-paw-R",
    rightPawPose,
  );

  // ==========================================================
  // 26. Ground contact and body weight
  //
  // The feet change pressure, not their overall location.
  //
  // A small vertical compensation follows their compression
  // to keep the lowest part of the paw close to the floor.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const foot = `panda-foot-${suffix}`;

    const pressure = (f: number): number =>
      clamp(
        side * lean(f) * 0.65 +
          compression(f) * 0.24,
        -0.25,
        1,
      );

    const footPose = (
      f: number,
    ): Pose => {
      const p = pressure(f);

      const sx =
        1 + 0.042 * p;

      const sy =
        1 - 0.044 * p;

      return {
        x:
          side * 36 +
          side * 0.8 * p,

        y:
          80 +
          24 * (1 - sy),

        rotation:
          -side * 12 -
          side * 1.8 * p,

        sx,
        sy,
      };
    };

    animatePose(
      foot,
      footPose,
    );
  }

  tr(
    "panda-shadow",
    "x",
    (f) =>
      2.7 * lean(f),
    0.008,
  );

  tr(
    "panda-shadow",
    "scaleX",
    (f) =>
      1 +
      0.045 * Math.abs(lean(f)) +
      0.050 * compression(f),
    0.0006,
  );

  tr(
    "panda-shadow",
    "scaleY",
    (f) =>
      1 +
      0.05 * compression(f),
    0.0006,
  );

  // ==========================================================
  // 27. Ear and tail follow-through
  //
  // Motion comes from the difference between current and
  // delayed body/head movement.
  //
  // This avoids arbitrary independent ear oscillations.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const lag =
      suffix === "L" ? 5 : 7;

    const ear = `panda-ear-${suffix}`;

    tr(
      ear,
      "rotation",
      (f) =>
        side * 8 +
        10.5 * (
          lean(f - lag) -
          lean(f)
        ) +
        side * 3.0 *
          impulse(f - lag),
      0.015,
    );

    tr(
      ear,
      "scaleY",
      (f) =>
        1 -
        0.045 *
          compression(f - lag),
      0.0005,
    );

    tr(
      ear,
      "scaleX",
      (f) =>
        1 +
        0.025 *
          compression(f - lag),
      0.0005,
    );

    tr(
      ear,
      "y",
      (f) =>
        -44 +
        1.2 *
          compression(f - lag),
      0.008,
    );
  }

  tr(
    "panda-tail",
    "rotation",
    (f) =>
      -6.0 * lean(f - 8) +
      5.0 * (
        lean(f - 8) -
        lean(f)
      ),
    0.015,
  );

  tr(
    "panda-tail",
    "scaleY",
    (f) =>
      1 -
      0.060 *
        compression(f - 6),
    0.0005,
  );

  // ==========================================================
  // 28. Head contour deformation
  //
  // The cheeks expand slightly under chewing pressure.
  // Crown and temples remain stable.
  //
  // Both cubic handle vectors are transformed using the
  // local deformation Jacobian.
  // ==========================================================

  function headContour(
    f: number,
  ): Point[] {
    const amount =
      bite(f) * 0.75 +
      mouthOpen(f) * 0.25;

    return headPoints.map((p) => {
      const c = p.cubic!;

      const u = clamp(
        (p.y + 3) / 52,
        0,
        1,
      );

      const w = smootherstep(u);

      const derivative =
        u > 0 && u < 1
          ? (
              30 *
              u * u *
              (u - 1) *
              (u - 1)
            ) / 52
          : 0;

      const kx = 0.025 * amount;

      const ky =
        0.9 * mouthOpen(f) -
        1.05 * bite(f);

      const jxx =
        1 + kx * w;

      const jxy =
        p.x * kx * derivative;

      const jyy =
        1 + ky * derivative;

      const tx = Math.cos(
        c.rotation * RAD,
      );

      const ty = Math.sin(
        c.rotation * RAD,
      );

      const vx =
        jxx * tx +
        jxy * ty;

      const vy =
        jyy * ty;

      const delta = Math.atan2(
        tx * vy - ty * vx,
        tx * vx + ty * vy,
      ) * DEG;

      const lengthScale =
        Math.hypot(vx, vy);

      return cubic(
        p.x + p.x * kx * w,
        p.y + ky * w,

        c.rotation + delta,

        (
          c.inDistance ??
          c.distance ??
          0
        ) * lengthScale,

        (
          c.outDistance ??
          c.distance ??
          0
        ) * lengthScale,
      );
    });
  }

  animateContour(
    "panda-head-fur",
    headContour,
  );

  // ==========================================================
  // 29. Jaw and chewing
  //
  // Separate mouth opening from cheek compression.
  //
  // The mouth has an explicit open/closed state blend.
  // Smile strokes fade while the mouth cavity opens.
  // ==========================================================

  tr(
    "panda-jaw",
    "y",
    (f) =>
      26 +
      1.6 * mouthOpen(f) -
      0.7 * bite(f),
    0.006,
  );

  tr(
    "panda-jaw",
    "scaleX",
    (f) =>
      1 +
      0.060 * bite(f) +
      0.018 * happy(f),
    0.0005,
  );

  tr(
    "panda-jaw",
    "scaleY",
    (f) =>
      1 +
      0.045 * mouthOpen(f) -
      0.035 * bite(f),
    0.0005,
  );

  const openVisibility = (
    f: number,
  ): number =>
    smootherstep(
      mouthOpen(f) / 0.24,
    );

  tr(
    "panda-mouth",
    "scaleY",
    (f) =>
      0.07 +
      0.98 * mouthOpen(f),
    0.0006,
  );

  tr(
    "panda-mouth",
    "scaleX",
    (f) =>
      1 -
      0.055 * mouthOpen(f) +
      0.035 * happy(f),
    0.0005,
  );

  tr(
    "panda-mouth",
    "rotation",
    (f) =>
      1.7 * mouthOpen(f) -
      0.8 * bite(f),
    0.015,
  );

  tr(
    "panda-mouth",
    "opacity",
    openVisibility,
    0.001,
  );

  tr(
    "panda-mouth-tongue",
    "opacity",
    (f) =>
      0.38 +
      0.60 * mouthOpen(f),
    0.001,
  );

  tr(
    "panda-mouth-teeth",
    "opacity",
    (f) =>
      0.28 +
      0.62 * mouthOpen(f),
    0.001,
  );

  for (const [suffix, side] of SIDES) {
    const id = `panda-smile-${suffix}`;

    tr(
      id,
      "opacity",
      (f) =>
        1 - openVisibility(f),
      0.001,
    );

    function smileGeometry(
      f: number,
    ): Point[] {
      const h = happy(f);
      const b = bite(f);

      return mirror([
        cubic(
          0, 0,
          60,
          0, 3.4,
        ),

        cubic(
          6.5 + h * 0.65,
          4.5 - h * 0.7,
          0,
          4, 4,
        ),

        cubic(
          13.5 + h * 1.3,
          0.5 -
            h * 2.0 -
            b * 0.5,

          -40,
          4.0 + h * 0.3,
          0,
        ),
      ], side);
    }

    // Synchronize the base geometry with the actual
    // frame-zero expression.

    const smile = shapeMap.get(id)!;

    smile.points = smileGeometry(0);

    animateContour(
      id,
      smileGeometry,
    );
  }

  tr(
    "panda-mouth-contact",
    "opacity",
    (f) => {
      const contact = smootherstep(
        (
          clamp(reach(f), 0, 1) -
          0.86
        ) / 0.14,
      );

      return contact *
        (
          0.30 +
          0.55 * bite(f) +
          0.12 * mouthOpen(f)
        );
    },
    0.001,
  );

  tr(
    "panda-nose",
    "scaleX",
    (f) =>
      1 +
      0.028 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose",
    "scaleY",
    (f) =>
      1 -
      0.035 * bite(f),
    0.0005,
  );

  // ==========================================================
  // 30. Cheek performance
  //
  // Cheek swelling follows the bite by two frames.
  // Alternate sides subtly to suggest real chewing.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const cheek = `panda-cheek-${suffix}`;

    const lag =
      suffix === "L" ? 2 : 3;

    const fullness = (
      f: number,
    ): number => {
      const alternating =
        0.85 +
        0.15 *
          Math.sin(
            f * 0.27 + side,
          );

      return bite(f - lag) *
        alternating;
    };

    tr(
      cheek,
      "x",
      (f) =>
        side * (
          39 +
          1.4 * fullness(f) -
          0.55 * happy(f)
        ),
      0.008,
    );

    tr(
      cheek,
      "y",
      (f) =>
        25 -
        0.8 * fullness(f) -
        1.6 * happy(f),
      0.008,
    );

    tr(
      cheek,
      "scaleX",
      (f) =>
        1 +
        0.12 * fullness(f) +
        0.05 * happy(f),
      0.0005,
    );

    tr(
      cheek,
      "scaleY",
      (f) =>
        1 +
        0.08 * fullness(f) -
        0.035 * happy(f),
      0.0005,
    );

    tr(
      `panda-cheek-core-${suffix}`,
      "opacity",
      (f) =>
        0.74 +
        0.10 * fullness(f) +
        0.08 * happy(f),
      0.001,
    );

    tr(
      `panda-cheek-halo-${suffix}`,
      "opacity",
      (f) =>
        0.62 +
        0.16 * happy(f),
      0.001,
    );

    tr(
      `panda-cheek-light-${suffix}`,
      "opacity",
      (f) =>
        0.58 +
        0.10 * happy(f),
      0.001,
    );
  }

  // ==========================================================
  // 31. Eye performance
  //
  // - Gaze anticipates the hand movement.
  // - Ordinary blinks close quickly and reopen slowly.
  // - Contented eyes close into a gentle upward arc.
  // - Iris, pupil and catchlights always transform together.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const eye = `panda-eye-${suffix}`;
    const iris = `panda-iris-${suffix}`;
    const lid = `panda-lid-${suffix}`;
    const brow = `panda-brow-${suffix}`;

    const lag =
      suffix === "L" ? 0 : 1;

    function eyeOpening(
      f: number,
    ): number {
      const b = evaluate(
        blinkKeys,
        periodicFrame(f - lag),
      );

      const expression =
        1.02 -
        0.18 * happy(f) -
        0.10 * bite(f) +
        0.035 * mouthOpen(f);

      return Math.max(
        0.05,
        b * expression,
      );
    }

    const eyeVisibility = (
      f: number,
    ): number =>
      smootherstep(
        (
          eyeOpening(f) -
          0.065
        ) / 0.16,
      );

    tr(
      eye,
      "scaleY",
      eyeOpening,
      0.0005,
    );

    tr(
      eye,
      "scaleX",
      (f) =>
        1 +
        0.018 * (
          1 - eyeOpening(f)
        ),
      0.0005,
    );

    tr(
      eye,
      "opacity",
      eyeVisibility,
      0.001,
    );

    tr(
      lid,
      "opacity",
      (f) =>
        1 - eyeVisibility(f),
      0.001,
    );

    tr(
      eye,
      "y",
      (f) =>
        -3 +
        0.5 * bite(f) -
        0.75 * happy(f),
      0.006,
    );

    tr(
      lid,
      "y",
      (f) =>
        -2 -
        0.8 * happy(f),
      0.006,
    );

    // Iris travel is kept inside the sclera.

    tr(
      iris,
      "x",
      (f) =>
        0.40 +
        1.95 * gaze(f - lag) -
        side * 0.28 *
          clamp(reach(f), 0, 1),
      0.005,
    );

    tr(
      iris,
      "y",
      (f) =>
        0.15 +
        1.05 *
          clamp(gaze(f - lag), 0, 1) -
        0.55 * happy(f),
      0.005,
    );

    tr(
      iris,
      "scaleX",
      (f) =>
        1 +
        0.025 * mouthOpen(f),
      0.0005,
    );

    tr(
      iris,
      "scaleY",
      (f) =>
        1 +
        0.025 * mouthOpen(f),
      0.0005,
    );

    tr(
      brow,
      "y",
      (f) =>
        -30 -
        2.4 * gaze(f - lag) +
        1.1 * happy(f),
      0.008,
    );

    tr(
      brow,
      "rotation",
      (f) =>
        -side * 3.4 * gaze(f) +
        side * 3.2 * happy(f),
      0.015,
    );

    tr(
      `panda-patch-${suffix}`,
      "rotation",
      (f) =>
        side * -13 -
        side * 1.8 * happy(f),
      0.015,
    );

    const lidShapeId =
      `panda-closed-lid-${suffix}`;

    function lidGeometry(
      f: number,
    ): Point[] {
      const h = happy(f);

      return [
        cubic(
          -10, 0,
          -27 - 8 * h,
          0,
          4.6 + h * 0.3,
        ),

        cubic(
          0,
          -3 - 2.0 * h,
          0,
          4.8 + h * 0.4,
          4.8 + h * 0.4,
        ),

        cubic(
          10, 0,
          27 + 8 * h,
          4.6 + h * 0.3,
          0,
        ),
      ];
    }

    shapeMap.get(lidShapeId)!.points =
      lidGeometry(0);

    animateContour(
      lidShapeId,
      lidGeometry,
    );
  }

  // ==========================================================
  // 32. Leaf inertia
  //
  // Leaves flex after the bite and after stalk acceleration.
  // Motion decays instead of oscillating indefinitely.
  // ==========================================================

  tr(
    "panda-leaves-a",
    "rotation",
    (f) =>
      5.0 * impulse(f - 4) +
      12.0 * (
        reach(f - 4) -
        reach(f)
      ),
    0.015,
  );

  tr(
    "panda-leaves-b",
    "rotation",
    (f) =>
      -4.0 * impulse(f - 6) -
      8.0 * (
        reach(f - 6) -
        reach(f)
      ),
    0.015,
  );

  for (const leafInfo of leaves) {
    const {
      id,
      length,
      width,
      rotation,
      lag,
      amplitude,
    } = leafInfo;

    const movement = (
      f: number,
    ): number =>
      impulse(f - lag);

    tr(
      id,
      "rotation",
      (f) =>
        rotation +
        amplitude * movement(f),
      0.015,
    );

    tr(
      id,
      "scaleY",
      (f) =>
        1 -
        0.036 *
          Math.abs(movement(f)),
      0.0005,
    );

    tr(
      id,
      "scaleX",
      (f) =>
        1 +
        0.018 *
          Math.abs(movement(f)),
      0.0005,
    );

    // The entire leaf detail assembly is deformed using
    // the same bending field. Blade, vein and highlight
    // remain aligned.

    const ids = [
      `${id}-blade`,
      `${id}-vein`,
      `${id}-light`,
    ];

    for (const shapeId of ids) {
      const spec = shapeMap.get(shapeId);

      if (!spec?.points) {
        throw new Error(
          `Panda r3: missing leaf detail ${shapeId}`,
        );
      }

      const base = spec.points;

      function bent(
        f: number,
      ): Point[] {
        const strength =
          movement(f) *
          length * 0.075;

        return base.map((p) => {
          const c = p.cubic!;

          const u = clamp(
            p.x / length,
            0,
            1,
          );

          const dy =
            strength * u * u;

          const derivative =
            2 * strength * u /
            length;

          const tx = Math.cos(
            c.rotation * RAD,
          );

          const ty = Math.sin(
            c.rotation * RAD,
          );

          const vx = tx;

          const vy =
            ty +
            derivative * tx;

          const delta = Math.atan2(
            tx * vy - ty * vx,
            tx * vx + ty * vy,
          ) * DEG;

          const scale =
            Math.hypot(vx, vy);

          return cubic(
            p.x,
            p.y + dy,

            c.rotation + delta,

            (
              c.inDistance ??
              c.distance ??
              0
            ) * scale,

            (
              c.outDistance ??
              c.distance ??
              0
            ) * scale,
          );
        });
      }

      animateContour(
        shapeId,
        bent,
      );
    }

    // Width participates in the geometry creation and
    // remains available for future leaf-specific motion.
    void width;
  }

  // ==========================================================
  // 33. Bite fragments
  //
  // A tiny, short-lived reaction only at the two strongest
  // contact moments. Avoid scattering particles throughout
  // the whole loop.
  // ==========================================================

  type CrumbPose = {
    x: number;
    y: number;
    rotation: number;
    scale: number;
    opacity: number;
  };

  function crumbPose(
    index: number,
    f: number,
  ): CrumbPose {
    const starts = [
      74 + index * 2,
      190 + index * 2,
    ];

    let start = -100;

    for (const s of starts) {
      if (f >= s && f <= s + 15) {
        start = s;
        break;
      }
    }

    if (start < 0) {
      return {
        x: 0,
        y: 0,
        rotation: 0,
        scale: 0.6,
        opacity: 0,
      };
    }

    const u = clamp(
      (f - start) / 15,
      0,
      1,
    );

    const h = headPose(start);

    const origin = transform(
      [16, 31],
      h,
    );

    const appear = smoothstep(
      u / 0.12,
    );

    const vanish =
      1 -
      smootherstep(
        (u - 0.45) / 0.55,
      );

    return {
      x:
        origin[0] +
        (
          index === 0 ? 10 : 15
        ) * u,

      y:
        origin[1] -
        (
          index === 0 ? 7 : 4
        ) * u +
        12 * u * u,

      rotation:
        (
          index === 0 ? 75 : -100
        ) * u,

      scale:
        0.75 - 0.35 * u,

      opacity:
        0.78 * appear * vanish,
    };
  }

  for (let i = 0; i < 2; i++) {
    const id = `panda-crumb-${i}`;

    tr(
      id,
      "x",
      (f) => crumbPose(i, f).x,
      0.01,
    );

    tr(
      id,
      "y",
      (f) => crumbPose(i, f).y,
      0.01,
    );

    tr(
      id,
      "rotation",
      (f) =>
        crumbPose(i, f).rotation,
      0.025,
    );

    tr(
      id,
      "scaleX",
      (f) => crumbPose(i, f).scale,
      0.001,
    );

    tr(
      id,
      "scaleY",
      (f) => crumbPose(i, f).scale,
      0.001,
    );

    tr(
      id,
      "opacity",
      (f) =>
        crumbPose(i, f).opacity,
      0.001,
    );
  }

  // ==========================================================
  // 34. Final validation
  //
  // Catch type-independent geometry errors before passing
  // the scene to the binary writer.
  // ==========================================================

  const parentIds = new Set<string>([
    "root",
    ...groups.map((g) => g.id),
    ...(scene.bones ?? []).map(
      (b) => b.id,
    ),
  ]);

  function finite(
    value: number | undefined,
    label: string,
  ): void {
    if (
      value !== undefined &&
      !Number.isFinite(value)
    ) {
      throw new Error(
        `Panda r3: non-finite ${label}`,
      );
    }
  }

  function positive(
    value: number | undefined,
    label: string,
  ): void {
    finite(value, label);

    if (
      value !== undefined &&
      value <= 0
    ) {
      throw new Error(
        `Panda r3: non-positive ${label}`,
      );
    }
  }

  function validOpacity(
    value: number | undefined,
    label: string,
  ): void {
    finite(value, label);

    if (
      value !== undefined &&
      (
        value < 0 ||
        value > 1
      )
    ) {
      throw new Error(
        `Panda r3: invalid opacity ${label}`,
      );
    }
  }

  function validateGradient(
    fill: ShapeSpec["fill"],
    label: string,
  ): void {
    if (!fill) return;

    if (fill.feather) {
      const feather = fill.feather;

      finite(
        feather.strength,
        `${label}.feather.strength`,
      );

      finite(
        feather.offsetX,
        `${label}.feather.offsetX`,
      );

      finite(
        feather.offsetY,
        `${label}.feather.offsetY`,
      );

      if (
        feather.strength !== undefined &&
        feather.strength < 0
      ) {
        throw new Error(
          `Panda r3: negative feather ${label}`,
        );
      }
    }

    const gradient = fill.gradient;

    if (!gradient) return;

    if (gradient.stops.length < 2) {
      throw new Error(
        `Panda r3: insufficient gradient stops ${label}`,
      );
    }

    if (gradient.start) {
      finite(
        gradient.start.x,
        `${label}.gradient.start.x`,
      );

      finite(
        gradient.start.y,
        `${label}.gradient.start.y`,
      );
    }

    if (gradient.end) {
      finite(
        gradient.end.x,
        `${label}.gradient.end.x`,
      );

      finite(
        gradient.end.y,
        `${label}.gradient.end.y`,
      );
    }

    let previous = -Infinity;

    for (const stop of gradient.stops) {
      const position = stop.position;

      if (position === undefined) {
        continue;
      }

      if (
        !Number.isFinite(position) ||
        position < 0 ||
        position > 1 ||
        position < previous
      ) {
        throw new Error(
          `Panda r3: invalid gradient stop ${label}`,
        );
      }

      previous = position;
    }
  }

  for (const spec of groupMap.values()) {
    if (
      spec.parent &&
      !parentIds.has(spec.parent)
    ) {
      throw new Error(
        `Panda r3: unknown group parent ${spec.id}`,
      );
    }

    if (spec.parent === spec.id) {
      throw new Error(
        `Panda r3: cyclic group ${spec.id}`,
      );
    }

    finite(spec.x, `${spec.id}.x`);
    finite(spec.y, `${spec.id}.y`);

    finite(
      spec.rotation,
      `${spec.id}.rotation`,
    );

    positive(
      spec.scaleX,
      `${spec.id}.scaleX`,
    );

    positive(
      spec.scaleY,
      `${spec.id}.scaleY`,
    );

    validOpacity(
      spec.opacity,
      spec.id,
    );
  }

  for (const spec of shapeMap.values()) {
    if (
      spec.parent &&
      !parentIds.has(spec.parent)
    ) {
      throw new Error(
        `Panda r3: unknown shape parent ${spec.id}`,
      );
    }

    if (
      spec.clipBy &&
      !shapeMap.has(spec.clipBy)
    ) {
      throw new Error(
        `Panda r3: unknown clipping path ${spec.id}`,
      );
    }

    finite(spec.x, `${spec.id}.x`);
    finite(spec.y, `${spec.id}.y`);

    finite(
      spec.rotation,
      `${spec.id}.rotation`,
    );

    positive(
      spec.scaleX,
      `${spec.id}.scaleX`,
    );

    positive(
      spec.scaleY,
      `${spec.id}.scaleY`,
    );

    validOpacity(
      spec.opacity,
      spec.id,
    );

    validateGradient(
      spec.fill,
      spec.id,
    );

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
          `Panda r3: missing ellipse size ${spec.id}`,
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

      continue;
    }

    if (spec.type !== "polygon") {
      continue;
    }

    const points = spec.points;

    const minimum =
      spec.closed === false
        ? 2
        : 3;

    if (
      !points ||
      points.length < minimum
    ) {
      throw new Error(
        `Panda r3: incomplete path ${spec.id}`,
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
          `Panda r3: expected cubic point ${spec.id}`,
        );
      }

      const c = p.cubic;

      finite(
        c.rotation,
        `${spec.id}.cubic.rotation`,
      );

      if (c.inRotation !== undefined) {
        throw new Error(
          `Panda r3: unexpected detached point ${spec.id}`,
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
        !Number.isFinite(inD) ||
        !Number.isFinite(outD) ||
        inD < 0 ||
        outD < 0
      ) {
        throw new Error(
          `Panda r3: invalid handle ${spec.id}`,
        );
      }
    }
  }

  // ==========================================================
  // 35. Animation compatibility validation
  //
  // Validate actual emitted vertex type, not merely the
  // TypeScript union of all available TrackSpec properties.
  // ==========================================================

  const trackIds = new Set<string>();

  for (const track of tracks) {
    const identity =
      `${track.target}:${track.property}`;

    if (trackIds.has(identity)) {
      throw new Error(
        `Panda r3: duplicate track ${identity}`,
      );
    }

    trackIds.add(identity);

    if (track.target.includes("#")) {
      const match =
        /^(.+)#p0_(\d+)$/.exec(
          track.target,
        );

      if (!match) {
        throw new Error(
          `Panda r3: invalid vertex target ${track.target}`,
        );
      }

      const id = match[1]!;
      const index = Number(match[2]);

      const p =
        shapeMap.get(id)?.points?.[index];

      if (!p) {
        throw new Error(
          `Panda r3: unknown vertex ${track.target}`,
        );
      }

      const kind = vertexKind(p);

      if (
        !ALLOWED_VERTEX_PROPERTIES[
          kind
        ].has(track.property)
      ) {
        throw new Error(
          `Panda r3: invalid vertex property ` +
          `${identity} (${kind})`,
        );
      }
    } else if (
      !allIds.has(track.target)
    ) {
      throw new Error(
        `Panda r3: unknown target ${identity}`,
      );
    }

    const keys = track.keyframes;

    const first = keys[0];

    const last =
      keys[keys.length - 1];

    if (
      keys.length < 2 ||
      !first ||
      !last ||
      first.frame !== 0 ||
      last.frame !== duration ||
      first.value !== last.value
    ) {
      throw new Error(
        `Panda r3: discontinuous loop ${identity}`,
      );
    }

    let previousFrame = -1;

    for (const key of keys) {
      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration ||
        key.frame <= previousFrame ||
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Panda r3: invalid keyframe ${identity}`,
        );
      }

      previousFrame = key.frame;

      const value = key.value;

      if (
        track.property === "opacity" &&
        (
          value < 0 ||
          value > 1
        )
      ) {
        throw new Error(
          `Panda r3: opacity out of range ${identity}`,
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY"
        ) &&
        value <= 0
      ) {
        throw new Error(
          `Panda r3: invalid scale ${identity}`,
        );
      }

      if (
        (
          track.property === "distance" ||
          track.property === "inDistance" ||
          track.property === "outDistance" ||
          track.property === "radius"
        ) &&
        value < 0
      ) {
        throw new Error(
          `Panda r3: negative distance ${identity}`,
        );
      }
    }
  }

  // ==========================================================
  // 36. Synchronize static pose to animation frame zero
  //
  // Important for preview systems which render the initial
  // scene before evaluating the idle animation.
  // ==========================================================

  for (const track of tracks) {
    const initial = track.keyframes[0];

    if (
      !initial ||
      initial.value === undefined
    ) {
      continue;
    }

    const value = initial.value;

    if (track.target.includes("#")) {
      const match =
        /^(.+)#p0_(\d+)$/.exec(
          track.target,
        );

      if (!match) continue;

      const p =
        shapeMap.get(
          match[1]!,
        )?.points?.[
          Number(match[2])
        ];

      if (!p) continue;

      switch (track.property) {
        case "x":
          p.x = value;
          break;

        case "y":
          p.y = value;
          break;

        case "rotation":
          if (p.cubic) {
            p.cubic.rotation = value;
          }
          break;

        case "distance":
          if (p.cubic) {
            p.cubic.distance = value;
            p.cubic.inDistance = value;
            p.cubic.outDistance = value;
          }
          break;

        case "inDistance":
          if (p.cubic) {
            p.cubic.inDistance = value;
          }
          break;

        case "outDistance":
          if (p.cubic) {
            p.cubic.outDistance = value;
          }
          break;
      }

      continue;
    }

    const node =
      groupMap.get(track.target) ??
      shapeMap.get(track.target);

    if (!node) continue;

    switch (track.property) {
      case "x":
        node.x = value;
        break;

      case "y":
        node.y = value;
        break;

      case "rotation":
        node.rotation = value;
        break;

      case "scaleX":
        node.scaleX = value;
        break;

      case "scaleY":
        node.scaleY = value;
        break;

      case "opacity":
        node.opacity = value;
        break;
    }
  }

  // Revalidate vertex types after static pose synchronization.
  // Synchronizing frame zero must never change the runtime
  // vertex class into one that rejects its animation tracks.

  for (const track of tracks) {
    if (!track.target.includes("#")) {
      continue;
    }

    const match =
      /^(.+)#p0_(\d+)$/.exec(
        track.target,
      );

    if (!match) {
      throw new Error(
        `Panda r3: malformed synchronized vertex`,
      );
    }

    const p =
      shapeMap.get(
        match[1]!,
      )?.points?.[
        Number(match[2])
      ];

    if (!p) {
      throw new Error(
        `Panda r3: missing synchronized vertex`,
      );
    }

    if (
      !ALLOWED_VERTEX_PROPERTIES[
        vertexKind(p)
      ].has(track.property)
    ) {
      throw new Error(
        `Panda r3: vertex class changed after synchronization ` +
        `${track.target}:${track.property}`,
      );
    }
  }

  // ==========================================================
  // 37. Register idle loop
  //
  // Nominal 288 frames / 60 fps / 4.8 seconds.
  //
  // Final r3 design:
  // - Soft rounded head and compact ears.
  // - Near-black and warm ivory fur.
  // - Unobstructed eyes and readable expression.
  // - Bamboo entering from the lower-right mouth corner.
  // - One-handed bamboo grip with deformable forearms.
  // - Stable seated feet.
  // - Weight transfer, anticipation and chewing.
  // - Asymmetric blinks and delayed secondary movement.
  //
  // Runtime screenshots are still required before declaring
  // the six visual quality criteria satisfied.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
