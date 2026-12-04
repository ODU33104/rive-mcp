// src/chars/panda.ts
//
// Bamboo Panda r4
// Based on chars-wip, commit 1d25f09.
// Previous source blob:
// a315f1d7827afa7a1be63440d9a923e36acfef41
//
// Round 4:
// - Rounder head with continuous cubic curvature.
// - Organic, diagonally oriented eye patches.
// - Actual eyelid aperture animation with clipped eyes.
// - No vertical compression of the iris or pupil.
// - Integrated shoulder, forearm and paw silhouettes.
// - One-handed bamboo grip with continuous contact.
// - Bamboo tip enters the mouth during each bite.
// - Grounded feet with deeper overlap into the torso.
// - Reduced head displacement and softer weight shifts.
// - Restrained highlights and unified stroke tokens.
//
// Contract:
// - Self-contained TypeScript.
// - Existing buildChar export.
// - SceneSpec groups/shapes/animations.
// - Nominal 256 x 256 coordinate space.
// - 240–300 frames, 60 fps, looping.
//
// Vertex compatibility:
// - Mirrored: x, y, rotation, distance.
// - Asymmetric: x, y, rotation, inDistance, outDistance.
// - No detached vertex animation.
//
// Verification:
// - Reviewed against rivWriter.ts at 1d25f09.
// - Actual r4 compilation and runtime rendering unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec,
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Property = TrackSpec["property"];

type XY = [number, number];

type Curve =
  | "smooth"
  | "in"
  | "out"
  | "linear"
  | "hold";

type Key = [
  frame: number,
  value: number,
  curve?: Curve,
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
const K = 0.5522847498307936;

function clamp(
  v: number,
  lo: number,
  hi: number,
): number {
  return Math.max(lo, Math.min(hi, v));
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

function wrap(f: number): number {
  return ((f % END) + END) % END;
}

function at(
  keys: Key[],
  frame: number,
): number {
  const f = wrap(frame);

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;

    if (f > b[0]) continue;
    if (f === b[0]) return b[1];

    const u = clamp(
      (f - a[0]) / (b[0] - a[0]),
      0,
      1,
    );

    let t: number;

    switch (a[2]) {
      case "hold":
        t = 0;
        break;

      case "linear":
        t = u;
        break;

      case "in":
        t = u * u * u;
        break;

      case "out":
        t = 1 - Math.pow(1 - u, 3);
        break;

      default:
        t = smootherstep(u);
        break;
    }

    return lerp(a[1], b[1], t);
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
  p: XY,
  pose: Pose,
): XY {
  const v = rotate(
    p[0] * pose.sx,
    p[1] * pose.sy,
    pose.rotation,
  );

  return [
    pose.x + v[0],
    pose.y + v[1],
  ];
}

function unwrap(
  a: number,
  reference: number,
): number {
  while (a - reference > 180) a -= 360;
  while (a - reference < -180) a += 360;
  return a;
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

function ellipsePath(
  rx: number,
  ry: number,
): Point[] {
  return [
    cubic(0, -ry, 0, rx * K),
    cubic(rx, 0, 90, ry * K),
    cubic(0, ry, 180, rx * K),
    cubic(-rx, 0, 270, ry * K),
  ];
}

function smooth(
  anchors: XY[],
  tension = 0.36,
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

function gradient(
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
      x: w * 0.28,
      y: h * 0.48,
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
  a: string,
  b: string,
  radius: number,
): Gradient {
  return {
    type: "radial",

    start: {
      x: 0,
      y: 0,
    },

    end: {
      x: radius,
      y: 0,
    },

    stops: [
      { color: a, position: 0 },
      { color: b, position: 1 },
    ],
  };
}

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

  const a =
    c.inDistance ??
    c.distance ??
    0;

  const b =
    c.outDistance ??
    c.distance ??
    0;

  return a === b
    ? "mirrored"
    : "asymmetric";
}

const VERTEX_PROPERTIES:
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

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

  const duration = clamp(
    Math.round(
      END /
        (
          Number.isFinite(speed) && speed > 0
            ? speed
            : 1
        ),
    ),
    240,
    300,
  );

  // ==========================================================
  // 01. Color and material
  //
  // Warm ivory and charcoal.
  // Dark theme uses a restrained medium-gray silhouette edge,
  // rather than the thick pale-blue outline of previous rounds.
  // ==========================================================

  const C = {
    ink: dark ? "#737B84" : "#34383D",
    detail: "#2C3035",

    coalTop: "#52565C",
    coal: "#393D43",
    coalMid: "#30343A",
    coalDeep: "#24272D",
    coalLight: "#747981",
    coalBounce: "#4C545B",

    ivoryTop: "#FFFFFA",
    ivory: "#FCF8EF",
    ivoryMid: "#F2EFE6",
    ivoryShade: "#D6DBDA",
    ivoryDeep: "#C5CDCE",

    earTop: "#9B898B",
    ear: "#7B6B73",
    earDeep: "#5C535D",

    blushTop: "#F4D1C7",
    blush: "#E8AAA2",
    blushDeep: "#D99190",

    padTop: "#D5BFC1",
    pad: "#BDA5AC",
    padDeep: "#A18B97",

    sclera: "#FFFDF7",
    scleraShade: "#E9E3D7",

    irisTop: "#493730",
    iris: "#805C43",
    irisBottom: "#B88D5F",
    pupil: "#202025",

    noseTop: "#5F6369",
    noseDeep: "#282B31",

    mouth: "#51313A",
    mouthDeep: "#302027",
    tongue: "#D98B98",
    tongueTop: "#F2B8BE",

    bambooInk: dark
      ? "#83AA76"
      : "#44664B",

    bambooTop: "#C6E299",
    bamboo: "#88B96C",
    bambooDeep: "#4C8554",
    bambooLight: "#E1EDB6",

    leafTop: "#B5D98A",
    leaf: "#76AC61",
    leafDeep: "#438052",
    vein: "#D9EAB0",

    ground: dark
      ? "#09131C"
      : "#64716F",
  };

  const W = {
    outer: 1.85,
    secondary: 1.25,
    detail: 1.05,
    fine: 0.72,
  };

  function stroke(
    thickness = W.outer,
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
      gradient: gradient(
        C.ivoryTop,
        C.ivoryShade,
        w,
        h,
        C.ivory,
      ),
    };
  }

  function blackFur(
    w: number,
    h: number,
  ): Fill {
    return {
      gradient: gradient(
        C.coalTop,
        C.coalDeep,
        w,
        h,
        C.coal,
      ),
    };
  }

  const SIDES = [
    ["L", -1],
    ["R", 1],
  ] as const;

  // ==========================================================
  // 02. Scene construction
  // ==========================================================

  const groupMap = new Map<string, Group>();
  const shapeMap = new Map<string, ShapeSpec>();

  const ids = new Set<string>([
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

  function reserve(id: string): void {
    if (ids.has(id)) {
      throw new Error(
        `Panda r4: duplicate id ${id}`,
      );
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
    reserve(id);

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
    reserve(spec.id);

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
    fill?: Fill,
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
      ...(fill ? { fill } : {}),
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
    color = C.detail,
    thickness = W.detail,
    opacity = 1,
    extra: Partial<ShapeSpec> = {},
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
      ...extra,
    });
  }

  // ==========================================================
  // 03. Track generation
  //
  // Evaluate procedural motion at the actual output duration.
  // Reduce linear samples with a bounded interpolation error.
  // All tracks explicitly close at their initial value.
  // ==========================================================

  function compact(
    values: number[],
    tolerance: number,
  ): number[] {
    const frames = new Set<number>([
      0,
      duration,
    ]);

    function visit(
      a: number,
      b: number,
    ): void {
      if (b <= a + 1) return;

      let error = tolerance;
      let index = -1;

      for (let i = a + 1; i < b; i++) {
        const estimate = lerp(
          values[a]!,
          values[b]!,
          (i - a) / (b - a),
        );

        const d = Math.abs(
          values[i]! - estimate,
        );

        if (d > error) {
          error = d;
          index = i;
        }
      }

      if (index >= 0) {
        frames.add(index);

        visit(a, index);
        visit(index, b);
      }
    }

    visit(0, duration);

    return [...frames].sort(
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
        `Panda r4: sample count ${target}`,
      );
    }

    values[duration] = values[0]!;

    if (
      values.some(
        (v) => !Number.isFinite(v),
      )
    ) {
      throw new Error(
        `Panda r4: invalid value ${target}:${property}`,
      );
    }

    if (
      skipConstant &&
      values.every(
        (v) =>
          Math.abs(v - values[0]!) < 1e-8,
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
    const values = Array.from(
      { length: duration + 1 },
      (_, f) => fn(f * END / duration),
    );

    trackValues(
      target,
      property,
      values,
      tolerance,
    );
  }

  function animatePose(
    id: string,
    fn: (frame: number) => Pose,
  ): void {
    const node = groupMap.get(id);

    if (!node) {
      throw new Error(
        `Panda r4: missing group ${id}`,
      );
    }

    const p = fn(0);

    node.x = p.x;
    node.y = p.y;
    node.rotation = p.rotation;
    node.scaleX = p.sx;
    node.scaleY = p.sy;

    tr(id, "x", (f) => fn(f).x, 0.005);
    tr(id, "y", (f) => fn(f).y, 0.005);

    tr(
      id,
      "rotation",
      (f) => fn(f).rotation,
      0.01,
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

  function animateContour(
    id: string,
    geometry: (frame: number) => Point[],
  ): void {
    const shape = shapeMap.get(id);

    if (!shape?.points) {
      throw new Error(
        `Panda r4: contour not found ${id}`,
      );
    }

    const frames = Array.from(
      { length: duration + 1 },
      (_, f) =>
        geometry(f * END / duration),
    );

    frames[duration] = frames[0]!;

    // Classify the exact geometry actually emitted
    // into the Rive file.
    shape.points = frames[0]!;

    const base = shape.points;

    for (const points of frames) {
      if (points.length !== base.length) {
        throw new Error(
          `Panda r4: changing topology ${id}`,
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
        frames.map((pts) => pts[i]!.x),
        0.005,
        true,
      );

      trackValues(
        target,
        "y",
        frames.map((pts) => pts[i]!.y),
        0.005,
        true,
      );

      if (kind === "straight") {
        continue;
      }

      if (kind === "detached") {
        throw new Error(
          `Panda r4: detached vertex ${target}`,
        );
      }

      const angles: number[] = [];
      const incoming: number[] = [];
      const outgoing: number[] = [];

      let reference =
        p.cubic!.rotation;

      for (const pts of frames) {
        const c = pts[i]!.cubic;

        if (!c) {
          throw new Error(
            `Panda r4: missing cubic ${target}`,
          );
        }

        const angle = unwrap(
          c.rotation,
          reference,
        );

        reference = angle;
        angles.push(angle);

        incoming.push(
          c.inDistance ??
          c.distance ??
          0,
        );

        outgoing.push(
          c.outDistance ??
          c.distance ??
          0,
        );
      }

      trackValues(
        target,
        "rotation",
        angles,
        0.012,
        true,
      );

      if (kind === "mirrored") {
        for (let f = 0; f < incoming.length; f++) {
          if (
            Math.abs(
              incoming[f]! -
              outgoing[f]!,
            ) > 1e-7
          ) {
            throw new Error(
              `Panda r4: mirrored handle mismatch ${target}`,
            );
          }
        }

        trackValues(
          target,
          "distance",
          incoming,
          0.005,
          true,
        );
      } else {
        trackValues(
          target,
          "inDistance",
          incoming,
          0.005,
          true,
        );

        trackValues(
          target,
          "outDistance",
          outgoing,
          0.005,
          true,
        );
      }
    }
  }

  // ==========================================================
  // 04. Performance timeline
  //
  // Two distinct bites:
  // - Gaze precedes the reaching action.
  // - Bamboo reaches the mouth before jaw compression.
  // - Chewing continues after the bamboo withdraws.
  // - The second bite is slower and more contented.
  // ==========================================================

  const leanKeys: Key[] = [
    [0, 0],
    [22, -0.10],
    [43, -0.30],
    [65, 0.46, "out"],
    [82, 0.65],
    [105, 0.24],
    [129, 0.08],
    [147, -0.65, "out"],
    [163, -0.30],
    [185, 0.35],
    [202, 0.55],
    [224, 0.18],
    [245, -0.12],
    [267, 0],
    [END, 0],
  ];

  const weightKeys: Key[] = [
    [0, 0],
    [30, 0],
    [45, -0.24],
    [64, -0.08],
    [77, 0.58],
    [94, 0.22],
    [112, 0.30],
    [131, 0.08],
    [147, 0.74, "out"],
    [159, -0.12],
    [175, 0.02],
    [192, 0.40],
    [207, 0.60],
    [228, 0.32],
    [247, -0.08],
    [268, 0],
    [END, 0],
  ];

  const reachKeys: Key[] = [
    [0, 0],
    [31, 0],
    [43, -0.07],
    [57, 0.48, "out"],
    [68, 1],
    [78, 1],
    [90, 0.55],
    [105, 0.18],
    [126, 0],
    [158, 0],
    [174, 0.36],
    [185, 1],
    [198, 1],
    [211, 0.55],
    [231, 0.08],
    [249, 0],
    [END, 0],
  ];

  // Positive values open the jaw.
  // Negative values compress the cheeks and close the mouth.
  const chewKeys: Key[] = [
    [0, 0],

    [52, 0],
    [64, 0.68],
    [69, 1.0, "in"],
    [75, -0.50, "out"],

    [84, 0.42, "in"],
    [90, -0.70, "out"],

    [101, 0.34, "in"],
    [107, -0.50, "out"],

    [118, 0.22, "in"],
    [124, -0.28, "out"],
    [137, 0],

    [172, 0],
    [181, 0.48],
    [187, 0.94, "in"],
    [193, -0.68, "out"],

    [204, 0.34, "in"],
    [211, -0.68, "out"],

    [223, 0.23, "in"],
    [230, -0.38, "out"],

    [240, 0.10],
    [251, 0],

    [END, 0],
  ];

  const joyKeys: Key[] = [
    [0, 0.12],
    [36, 0.12],
    [61, 0.26],
    [88, 0.42],
    [115, 0.66],
    [142, 0.82],
    [161, 0.42],
    [184, 0.48],
    [209, 1],
    [233, 0.84],
    [257, 0.22],
    [274, 0.12],
    [END, 0.12],
  ];

  const gazeKeys: Key[] = [
    [0, 0],
    [27, 0],
    [36, 1, "out"],
    [66, 1],
    [81, 0.70],
    [106, 0.18],
    [126, 0],
    [146, -0.12],
    [163, 0],
    [173, 0.92, "out"],
    [195, 1],
    [217, 0.36],
    [238, 0],
    [END, 0],
  ];

  const reactionKeys: Key[] = [
    [0, 0],
    [74, 0],
    [78, -1, "out"],
    [85, 0.44],
    [91, -0.42],
    [99, 0.18],
    [108, -0.22],
    [119, 0],

    [192, 0],
    [196, -0.9, "out"],
    [203, 0.42],
    [211, -0.36],
    [221, 0.13],
    [234, 0],

    [END, 0],
  ];

  // Both eyes close together.
  // A fractional-frame delay is used, not a separate wink.
  const blinkKeys: Key[] = [
    [0, 1],

    [23, 1, "in"],
    [27, 0, "hold"],
    [29, 0, "out"],
    [36, 1],

    [91, 1, "in"],
    [95, 0, "hold"],
    [97, 0, "out"],
    [105, 1],

    [136, 1],
    [142, 0, "hold"],
    [150, 0, "out"],
    [159, 1],

    [204, 1],
    [211, 0, "hold"],
    [218, 0, "out"],
    [228, 1],

    [259, 1, "in"],
    [263, 0, "hold"],
    [265, 0, "out"],
    [272, 1],

    [END, 1],
  ];

  const lean = (f: number): number =>
    at(leanKeys, f);

  const weight = (f: number): number =>
    at(weightKeys, f);

  const reach = (f: number): number =>
    at(reachKeys, f);

  const joy = (f: number): number =>
    at(joyKeys, f);

  const gaze = (f: number): number =>
    at(gazeKeys, f);

  const reaction = (f: number): number =>
    at(reactionKeys, f);

  const open = (f: number): number =>
    Math.max(0, at(chewKeys, f));

  const bite = (f: number): number =>
    clamp(
      -at(chewKeys, f) / 0.70,
      0,
      1,
    );

  const breath = (f: number): number =>
    0.5 -
    0.5 * Math.cos(
      4 * Math.PI * f / END,
    );

  // ==========================================================
  // 05. Principal poses
  //
  // Reduce lateral head movement.
  // The body and head rock as related masses.
  // The bamboo and arm endpoints share one calculation.
  // ==========================================================

  function bodyPose(f: number): Pose {
    const l = lean(f);
    const w = weight(f);
    const b = breath(f);

    return {
      x: 2.9 * l,

      y:
        42 +
        1.9 * w -
        1.0 * b,

      rotation: 3.4 * l,

      sx:
        1 +
        0.037 * w +
        0.012 * b,

      sy:
        1 -
        0.031 * w +
        0.012 * b,
    };
  }

  function headPose(f: number): Pose {
    const l = lean(f - 3);
    const r = reach(f - 2);
    const w = weight(f - 3);

    return {
      x:
        1.2 * l +
        0.7 * r,

      y:
        -77 +
        1.8 * r +
        1.2 * w +
        0.6 * bite(f) -
        0.45 * breath(f),

      rotation:
        -1.7 * l +
        2.2 * r +
        0.8 * bite(f),

      sx:
        1 +
        0.014 * w +
        0.008 * bite(f),

      sy:
        1 -
        0.014 * w -
        0.007 * bite(f),
    };
  }

  function jawY(f: number): number {
    return (
      26.0 +
      1.8 * open(f) -
      0.7 * bite(f)
    );
  }

  function jawScaleX(f: number): number {
    return (
      1 +
      0.06 * bite(f)
    );
  }

  // The edible tip is located slightly inside the actual
  // right-side mouth contour, not next to the outside lip.
  function mouthContact(f: number): XY {
    return transform(
      [
        9.2 * jawScaleX(f),
        jawY(f) + 3.0,
      ],
      headPose(f),
    );
  }

  function bambooPose(f: number): Pose {
    const r = smootherstep(
      clamp(reach(f), 0, 1),
    );

    const target = mouthContact(f);

    return {
      x: lerp(
        36 + 0.5 * lean(f),
        target[0] - 1.2,
        r,
      ),

      y: lerp(
        -24 + 0.8 * breath(f),
        target[1],
        r,
      ),

      rotation:
        lerp(43, 27, r) +
        1.5 * reaction(f) +
        0.8 * lean(f),

      sx: 1,
      sy: 1,
    };
  }

  function rightGrip(f: number): XY {
    return transform(
      [34, 0],
      bambooPose(f),
    );
  }

  function leftGrip(f: number): XY {
    return [
      -25 + 1.8 * lean(f - 3),

      21 -
        1.8 * weight(f - 2) -
        0.8 * breath(f),
    ];
  }

  // ==========================================================
  // 06. Hierarchy
  // ==========================================================

  g("panda-shadow", "root", 0, 101);

  g("panda-body", "root", 0, 42);

  g("panda-tail", "panda-body", 47, 34);

  g("panda-head", "panda-body", 0, -77);

  g("panda-jaw", "panda-head", 0, 26);

  g("panda-mouth", "panda-jaw", 0, 3);

  g("panda-bamboo", "panda-body");

  g(
    "panda-leaf-cluster",
    "panda-bamboo",
    52,
    0,
  );

  g("panda-grip-detail", "panda-body");

  for (const [suffix, side] of SIDES) {
    g(
      `panda-foot-${suffix}`,
      "root",
      side * 34,
      80,
      {
        rotation: -side * 10,
      },
    );

    g(
      `panda-ear-${suffix}`,
      "panda-head",
      side * 45,
      -46,
      {
        rotation: side * 7,
      },
    );

    g(
      `panda-patch-${suffix}`,
      "panda-head",
      side * 27.5,
      -1,
      {
        rotation: -side * 19,
      },
    );

    g(
      `panda-eye-${suffix}`,
      `panda-patch-${suffix}`,
      -side * 1.5,
      -3.5,
    );

    // The mask is defined later as an invisible path.
    // Iris and pupil are never squashed.
    g(
      `panda-eye-content-${suffix}`,
      `panda-eye-${suffix}`,
      0,
      0,
      {
        clipBy: `panda-eye-mask-${suffix}`,
      },
    );

    g(
      `panda-iris-${suffix}`,
      `panda-eye-content-${suffix}`,
    );

    g(
      `panda-brow-${suffix}`,
      "panda-head",
      side * 27,
      -31,
    );

    g(
      `panda-cheek-${suffix}`,
      "panda-head",
      side * 40,
      24,
    );
  }

  // ==========================================================
  // 07. Ground shadow
  // ==========================================================

  oval(
    "panda-ground-soft",
    "panda-shadow",
    0, 0,
    152, 20,
    C.ground,
    {
      opacity: dark ? 0.30 : 0.13,

      fill: {
        color: C.ground,
        feather: {
          strength: 6.5,
        },
      },
    },
  );

  oval(
    "panda-ground-middle",
    "panda-shadow",
    0, -1,
    132, 12,
    C.ground,
    {
      opacity: dark ? 0.25 : 0.13,
    },
  );

  oval(
    "panda-ground-contact",
    "panda-shadow",
    0, -3,
    103, 7,
    C.ground,
    {
      opacity: dark ? 0.40 : 0.16,
    },
  );

  // ==========================================================
  // 08. Tail
  //
  // Small and unobtrusive. Slightly visible at the right hip.
  // ==========================================================

  path(
    "panda-tail-fur",
    "panda-tail",
    0, 0,
    ellipsePath(17, 18.5),
    whiteFur(34, 37),
    {
      stroke: stroke(),
      rotation: -12,
    },
  );

  oval(
    "panda-tail-light",
    "panda-tail",
    -4, -6,
    15, 10,
    C.ivoryTop,
    {
      opacity: 0.45,

      fill: {
        color: C.ivoryTop,
        feather: {
          strength: 3,
        },
      },
    },
  );

  // ==========================================================
  // 09. Compact pear-shaped torso
  //
  // The torso extends beneath the feet.
  // The dark shoulder marking follows its curved surface.
  // ==========================================================

  const torsoPoints: Point[] = [
    cubic(0, -60, 0, 29, 29),

    cubic(
      47, -39,
      57,
      22, 24,
    ),

    cubic(
      64, 8,
      89,
      22, 23,
    ),

    cubic(
      48, 43,
      144,
      20, 20,
    ),

    cubic(
      0, 56,
      180,
      28, 28,
    ),

    cubic(
      -48, 43,
      216,
      20, 20,
    ),

    cubic(
      -64, 8,
      271,
      23, 22,
    ),

    cubic(
      -47, -39,
      303,
      24, 22,
    ),
  ];

  path(
    "panda-torso",
    "panda-body",
    0, 0,
    torsoPoints,
    whiteFur(128, 116),
    {
      stroke: stroke(),
    },
  );

  // Soft shoulder saddle with no hard horizontal edge.
  path(
    "panda-shoulder-saddle",
    "panda-body",
    0, 0,
    [
      cubic(0, -58, 0, 28, 28),

      cubic(
        44, -41,
        55,
        20, 20,
      ),

      cubic(
        58, -11,
        91,
        13, 13,
      ),

      cubic(
        48, 12,
        141,
        10, 11,
      ),

      cubic(
        22, 2,
        198,
        13, 12,
      ),

      cubic(
        0, -2,
        180,
        11, 11,
      ),

      cubic(
        -22, 2,
        162,
        12, 13,
      ),

      cubic(
        -48, 12,
        219,
        11, 10,
      ),

      cubic(
        -58, -11,
        269,
        13, 13,
      ),

      cubic(
        -44, -41,
        305,
        20, 20,
      ),
    ],
    blackFur(120, 75),
    {
      clipBy: "panda-torso",
    },
  );

  oval(
    "panda-belly-volume",
    "panda-body",
    -5, 22,
    100, 69,
    C.ivoryTop,
    {
      opacity: 0.63,

      fill: {
        gradient: gradient(
          C.ivoryTop,
          "#E7E9E0",
          100,
          69,
          "#F9F5E9",
        ),

        feather: {
          strength: 4,
        },
      },

      clipBy: "panda-torso",
    },
  );

  oval(
    "panda-belly-light",
    "panda-body",
    -17, 18,
    52, 35,
    C.ivoryTop,
    {
      opacity: 0.36,

      fill: {
        color: C.ivoryTop,
        feather: {
          strength: 9,
        },
      },

      clipBy: "panda-torso",
    },
  );

  line(
    "panda-belly-crease",
    "panda-body",
    0, 30,
    [
      cubic(-6, 0, 26, 0, 2.8),
      cubic(0, 2.0, 0, 3, 3),
      cubic(6, 0, -26, 2.8, 0),
    ],
    "#C9D0CE",
    W.fine,
    0.55,
  );

  // ==========================================================
  // 10. Arm geometry
  //
  // Major r4 change:
  //
  // Shoulder, elbow, wrist and paw form ONE closed contour.
  // The grip is the distal rounded end of that contour.
  // There is no independently outlined hand object.
  //
  // Use a locally constructed capsule-like limb with
  // continuous cubic tangents and a broad proximal attachment.
  // ==========================================================

  function armGeometry(
    side: number,
    f: number,
  ): Point[] {
    const grip =
      side < 0
        ? leftGrip(f)
        : rightGrip(f);

    const shoulder: XY = [
      side * 43,
      -23 + 0.8 * weight(f),
    ];

    const dx = grip[0] - shoulder[0];
    const dy = grip[1] - shoulder[1];

    const distance = Math.max(
      1e-5,
      Math.hypot(dx, dy),
    );

    const ux = dx / distance;
    const uy = dy / distance;

    const nx = -uy;
    const ny = ux;

    const elbow: XY = [
      lerp(
        shoulder[0],
        grip[0],
        0.53,
      ) + side * 4.4,

      lerp(
        shoulder[1],
        grip[1],
        0.53,
      ) + 4.0,
    ];

    const shoulderR = 14.8;
    const elbowR = 13.0;

    const pawR =
      side > 0
        ? 13.6 + 0.3 * bite(f)
        : 14.1;

    const pawDepth =
      side > 0 ? 15.2 : 15.8;

    const anchors: XY[] = [
      [
        shoulder[0] - ux * 10,
        shoulder[1] - uy * 10,
      ],

      [
        shoulder[0] + nx * shoulderR,
        shoulder[1] + ny * shoulderR,
      ],

      [
        elbow[0] + nx * elbowR,
        elbow[1] + ny * elbowR,
      ],

      [
        grip[0] + nx * pawR,
        grip[1] + ny * pawR,
      ],

      [
        grip[0] + ux * pawDepth,
        grip[1] + uy * pawDepth,
      ],

      [
        grip[0] - nx * pawR,
        grip[1] - ny * pawR,
      ],

      [
        elbow[0] - nx * elbowR,
        elbow[1] - ny * elbowR,
      ],

      [
        shoulder[0] - nx * shoulderR,
        shoulder[1] - ny * shoulderR,
      ],
    ];

    // Fixed unequal handle ratio guarantees stable
    // CubicAsymmetricVertex classification.
    return smooth(
      anchors,
      0.39,
    ).map((p) => {
      const c = p.cubic!;

      const d = Math.max(
        0.2,
        (
          (c.inDistance ?? 0) +
          (c.outDistance ?? 0)
        ) * 0.5,
      );

      return cubic(
        p.x,
        p.y,
        c.rotation,
        d * 0.94,
        d * 1.06,
      );
    });
  }

  // The left arm is rendered behind the head.
  // Its shoulder is deeply embedded into the torso.
  path(
    "panda-arm-L",
    "panda-body",
    0, 0,
    armGeometry(-1, 0),
    blackFur(117, 96),
    {
      stroke: stroke(
        W.secondary,
        C.ink,
      ),
    },
  );

  animateContour(
    "panda-arm-L",
    (f) => armGeometry(-1, f),
  );

  // Soft light instead of the prominent second arm outline.
  oval(
    "panda-arm-L-light",
    "panda-body",
    -47, -7,
    15, 34,
    C.coalLight,
    {
      opacity: 0.20,
      rotation: 18,

      fill: {
        color: C.coalLight,

        feather: {
          strength: 6,
        },
      },

      clipBy: "panda-arm-L",
    },
  );

  g(
    "panda-left-fingers",
    "panda-body",
  );

  for (let i = 0; i < 2; i++) {
    line(
      `panda-left-crease-${i}`,
      "panda-left-fingers",
      -4 + i * 6,
      0,
      [
        cubic(-2, -4, 65, 0, 2),
        cubic(0, 1, 80, 2, 2),
        cubic(-1, 4, 120, 1.7, 0),
      ],
      C.coalDeep,
      W.fine,
      0.70,
    );
  }

  animatePose(
    "panda-left-fingers",
    (f) => {
      const p = leftGrip(f);

      return {
        x: p[0],
        y: p[1] + 6,
        rotation: -15 + 2.0 * lean(f),
        sx: 1,
        sy: 1,
      };
    },
  );

  // ==========================================================
  // 11. Grounded feet
  //
  // Feet are true four-segment cubic ellipses.
  // No polygon-like corners.
  // They overlap more deeply into the lower torso.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const foot = `panda-foot-${suffix}`;

    path(
      `panda-foot-fur-${suffix}`,
      foot,
      0, 0,
      ellipsePath(26.8, 24.8),
      blackFur(54, 50),
      {
        stroke: stroke(),
      },
    );

    path(
      `panda-foot-sole-${suffix}`,
      foot,
      0, 1.5,
      ellipsePath(21.8, 20.2),
      {
        gradient: gradient(
          "#45484E",
          "#282B31",
          44,
          41,
        ),
      },
    );

    path(
      `panda-foot-pad-${suffix}`,
      foot,
      0, 7.4,
      [
        cubic(0, -8.8, 0, 6.4, 6.4),

        cubic(
          11.5, -1.2,
          78,
          5.2, 5.2,
        ),

        cubic(
          7.7, 7.5,
          155,
          4.8, 5.2,
        ),

        cubic(
          -7.7, 7.5,
          205,
          5.2, 4.8,
        ),

        cubic(
          -11.5, -1.2,
          282,
          5.2, 5.2,
        ),
      ],
      {
        gradient: gradient(
          C.padTop,
          C.padDeep,
          24,
          17,
          C.pad,
        ),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `panda-foot-toe-${suffix}-${i}`,
        foot,
        -10.7 + i * 10.7,
        i === 1 ? -11.8 : -9.0,
        6.1,
        7.8,
        C.pad,
        {
          rotation: (i - 1) * 16,

          fill: {
            gradient: gradient(
              C.padTop,
              C.padDeep,
              6.1,
              7.8,
            ),
          },
        },
      );
    }

    oval(
      `panda-foot-pad-light-${suffix}`,
      foot,
      -3, 3.8,
      9, 3.8,
      "#E3C9C6",
      {
        rotation: -12,
        opacity: 0.42,

        fill: {
          color: "#E3C9C6",
          feather: {
            strength: 2.0,
          },
        },
      },
    );

    line(
      `panda-foot-rim-${suffix}`,
      foot,
      0, 0,
      [
        cubic(-20, 0, -95, 0, 7),

        cubic(
          -15, -15,
          -42,
          6.5, 6.5,
        ),

        cubic(-3, -20, 0, 6, 0),
      ],
      C.coalLight,
      1.25,
      0.42,
    );
  }

  // ==========================================================
  // 12. Rounded ears
  //
  // Large dark disks remain characteristic of the panda.
  // Inner ear color is softened without extra contour lines.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const ear = `panda-ear-${suffix}`;

    path(
      `panda-ear-fur-${suffix}`,
      ear,
      0, 0,
      ellipsePath(23.8, 24.4),
      blackFur(48, 49),
      {
        stroke: stroke(),
      },
    );

    oval(
      `panda-ear-inner-${suffix}`,
      ear,
      side * -0.6,
      -0.4,
      32, 33,
      C.ear,
      {
        fill: {
          gradient: gradient(
            C.earTop,
            C.earDeep,
            32,
            33,
            C.ear,
          ),
        },
      },
    );

    oval(
      `panda-ear-inner-light-${suffix}`,
      ear,
      -4, -6,
      18, 12,
      "#AF9A9A",
      {
        rotation: -16,
        opacity: 0.24,

        fill: {
          color: "#AF9A9A",
          feather: {
            strength: 4,
          },
        },
      },
    );

    line(
      `panda-ear-rim-light-${suffix}`,
      ear,
      0, 0,
      [
        cubic(-18, -5, -76, 0, 6),

        cubic(
          -11, -18,
          -26,
          6, 6,
        ),

        cubic(3, -20, 10, 6, 0),
      ],
      C.coalLight,
      1.2,
      0.45,
    );
  }

  // ==========================================================
  // 13. Head shape
  //
  // Four principal cubic segments.
  //
  // The wider cheek region is built directly into the
  // handles rather than adding corner-like intermediate
  // points to a rounded polygon.
  //
  // Crown y=-55; chin y=49.
  // Width approximately 142.
  // ==========================================================

  function headGeometry(f: number): Point[] {
    const fullness =
      0.9 * bite(f - 1.5);

    const chin =
      49 +
      0.85 * open(f) -
      0.35 * bite(f);

    const rx =
      69.5 + fullness;

    return [
      cubic(
        0, -55,
        0,
        42, 42,
      ),

      cubic(
        rx, 1.8,
        90,
        33, 30,
      ),

      cubic(
        0, chin,
        180,
        43, 43,
      ),

      cubic(
        -rx, 1.8,
        270,
        30, 33,
      ),
    ];
  }

  path(
    "panda-head-fur",
    "panda-head",
    0, 0,
    headGeometry(0),
    whiteFur(139, 104),
    {
      stroke: stroke(),
    },
  );

  animateContour(
    "panda-head-fur",
    headGeometry,
  );

  // Subtle broad light, clipped to the actual head shape.
  oval(
    "panda-head-soft-light",
    "panda-head",
    -17, -27,
    98, 47,
    C.ivoryTop,
    {
      opacity: 0.65,

      fill: {
        color: C.ivoryTop,

        feather: {
          strength: 13,
        },
      },

      clipBy: "panda-head-fur",
    },
  );

  // Soft lower bounce shadow.
  // Avoid a second hard contour around the chin.
  oval(
    "panda-head-under-shade",
    "panda-head",
    9, 42,
    119, 25,
    C.ivoryDeep,
    {
      opacity: 0.26,

      fill: {
        color: C.ivoryDeep,

        feather: {
          strength: 9,
        },
      },

      clipBy: "panda-head-fur",
    },
  );

  line(
    "panda-head-rim-light",
    "panda-head",
    0, 0,
    [
      cubic(
        -46, -32,
        141,
        0, 10,
      ),

      cubic(
        -61, -11,
        110,
        10, 10,
      ),

      cubic(
        -63, 5,
        82,
        8, 0,
      ),
    ],
    "#FFFFFF",
    1.65,
    0.60,
    {
      clipBy: "panda-head-fur",
    },
  );

  // ==========================================================
  // 14. Eye patches
  //
  // Diagonal teardrop-ellipses.
  // Narrower toward the forehead, fuller toward the cheek.
  // The four cubic transitions avoid the angular bottom
  // corners seen in r3.
  // ==========================================================

  const patchPoints: Point[] = [
    cubic(
      -1, -23.8,
      0,
      10.5, 10.5,
    ),

    cubic(
      18.5, -1.0,
      86,
      12.5, 14,
    ),

    cubic(
      2.2, 24.0,
      180,
      12.5, 12.5,
    ),

    cubic(
      -18.0, 0.8,
      270,
      13.5, 12.5,
    ),
  ];

  for (const [suffix, side] of SIDES) {
    const patch = `panda-patch-${suffix}`;

    path(
      `panda-patch-fur-${suffix}`,
      patch,
      0, 0,
      mirror(patchPoints, side),
      {
        gradient: gradient(
          "#4A4E54",
          C.coalDeep,
          39,
          49,
          "#35393F",
        ),
      },
    );

    oval(
      `panda-patch-light-${suffix}`,
      patch,
      -3.5, -15,
      19, 8,
      C.coalLight,
      {
        opacity: 0.18,
        rotation: -12,

        fill: {
          color: C.coalLight,

          feather: {
            strength: 3,
          },
        },

        clipBy: `panda-patch-fur-${suffix}`,
      },
    );
  }

  // ==========================================================
  // 15. Eyelid aperture
  //
  // Critical correction:
  //
  // r3 reduced eye.scaleY, flattening the sclera,
  // iris, pupil and highlights together.
  //
  // r4 instead animates the actual aperture path.
  // The eye content is clipped to that path.
  //
  // Iris and pupil retain their original aspect ratio.
  // ==========================================================

  function eyeOpen(
    f: number,
    side: number,
  ): number {
    const lag =
      side < 0 ? 0 : 0.35;

    const blink = at(
      blinkKeys,
      f - lag,
    );

    const expression =
      1 -
      0.10 * joy(f) -
      0.035 * bite(f) +
      0.025 * open(f);

    return clamp(
      blink * expression,
      0,
      1,
    );
  }

  // A symmetric-handle aperture with changing upper and
  // lower boundaries. All vertices remain mirrored.
  //
  // At closure, the aperture converges to the happy eyelid
  // arc rather than shrinking a circular eyeball.
  function eyeAperture(
    f: number,
    side: number,
  ): Point[] {
    const o = eyeOpen(f, side);

    const rx = 12.1;

    const cornerY =
      -0.4 +
      0.6 * joy(f);

    const closedY =
      -2.0 -
      1.2 * joy(f);

    const upperY =
      lerp(
        closedY - 0.025,
        -12.3,
        o,
      );

    const lowerY =
      lerp(
        closedY + 0.025,
        10.8,
        o,
      );

    // The corner handles become very short at full closure,
    // preventing self-intersection of the narrow aperture.
    const cornerHandle =
      0.025 + 6.8 * o;

    const horizontalHandle =
      7.3;

    return [
      cubic(
        0, upperY,
        0,
        horizontalHandle,
      ),

      cubic(
        rx, cornerY,
        90,
        cornerHandle,
      ),

      cubic(
        0, lowerY,
        180,
        horizontalHandle,
      ),

      cubic(
        -rx, cornerY,
        270,
        cornerHandle,
      ),
    ];
  }

  function upperLidGeometry(
    f: number,
    side: number,
  ): Point[] {
    const p = eyeAperture(f, side);

    const left = p[3]!;
    const top = p[0]!;
    const right = p[1]!;

    return [
      cubic(
        left.x,
        left.y,
        270,
        0,
        left.cubic!.outDistance ?? 0,
      ),

      cubic(
        top.x,
        top.y,
        0,
        top.cubic!.inDistance ?? 0,
        top.cubic!.outDistance ?? 0,
      ),

      cubic(
        right.x,
        right.y,
        90,
        right.cubic!.inDistance ?? 0,
        0,
      ),
    ];
  }

  function closedEyeGeometry(
    f: number,
  ): Point[] {
    const h = joy(f);

    return [
      cubic(
        -12.1,
        -0.4 + 0.6 * h,
        -17,
        0, 4.6,
      ),

      cubic(
        0,
        -2.0 - 1.2 * h,
        0,
        5.4, 5.4,
      ),

      cubic(
        12.1,
        -0.4 + 0.6 * h,
        17,
        4.6, 0,
      ),
    ];
  }

  for (const [suffix, side] of SIDES) {
    const eye = `panda-eye-${suffix}`;

    const mask =
      `panda-eye-mask-${suffix}`;

    const content =
      `panda-eye-content-${suffix}`;

    const iris =
      `panda-iris-${suffix}`;

    // Invisible clipping source.
    // No Fill or Stroke is attached to this shape.
    path(
      mask,
      eye,
      0, 0,
      eyeAperture(0, side),
    );

    animateContour(
      mask,
      (f) =>
        eyeAperture(f, side),
    );

    // The entire sclera remains full-sized behind the
    // moving aperture.
    oval(
      `panda-sclera-${suffix}`,
      content,
      0, 0,
      27.5, 28,
      C.sclera,
      {
        fill: {
          gradient: gradient(
            "#FFFFFF",
            C.scleraShade,
            28,
            28,
            C.sclera,
          ),
        },
      },
    );

    oval(
      `panda-iris-disc-${suffix}`,
      iris,
      0, 0,
      17.8, 19.4,
      C.iris,
      {
        fill: {
          gradient: {
            type: "linear",

            start: {
              x: 0,
              y: -9.7,
            },

            end: {
              x: 0,
              y: 9.7,
            },

            stops: [
              {
                color: C.irisTop,
                position: 0,
              },

              {
                color: C.iris,
                position: 0.55,
              },

              {
                color: C.irisBottom,
                position: 1,
              },
            ],
          },
        },

        stroke: stroke(
          0.85,
          "#48372F",
        ),
      },
    );

    oval(
      `panda-pupil-${suffix}`,
      iris,
      0, -0.8,
      11.8, 14.0,
      C.pupil,
    );

    oval(
      `panda-eye-highlight-${suffix}`,
      iris,
      -3.2, -4.9,
      5.5, 5.8,
      "#FFFFFF",
    );

    oval(
      `panda-eye-highlight-small-${suffix}`,
      iris,
      3.5, 4.1,
      2.4, 2.5,
      "#F3DFC2",
      {
        opacity: 0.92,
      },
    );

    line(
      `panda-iris-reflection-${suffix}`,
      iris,
      0, 0,
      [
        cubic(-5, 4.5, 32, 0, 2.5),

        cubic(
          0, 6.5,
          0,
          2.8, 2.8,
        ),

        cubic(5, 4.5, -32, 2.5, 0),
      ],
      "#CAA277",
      0.82,
      0.70,
    );

    // Visible sclera edge follows the same aperture.
    const rim =
      `panda-eye-rim-${suffix}`;

    path(
      rim,
      eye,
      0, 0,
      eyeAperture(0, side),
      undefined,
      {
        stroke: stroke(
          0.85,
          "#25272C",
        ),
      },
    );

    animateContour(
      rim,
      (f) =>
        eyeAperture(f, side),
    );

    const upper =
      `panda-upper-lid-${suffix}`;

    line(
      upper,
      eye,
      0, 0,
      upperLidGeometry(0, side),
      "#202328",
      1.65,
    );

    animateContour(
      upper,
      (f) =>
        upperLidGeometry(f, side),
    );

    const closed =
      `panda-closed-eye-${suffix}`;

    line(
      closed,
      eye,
      0, 0,
      closedEyeGeometry(0),
      "#C9CECD",
      1.55,
      0,
    );

    animateContour(
      closed,
      closedEyeGeometry,
    );

    // At very small openings, fade the clipped content
    // and blend into a clean closed-eye line.
    // The eyeball itself is never scaled.
    function contentVisibility(
      f: number,
    ): number {
      return smoothstep(
        eyeOpen(f, side) / 0.12,
      );
    }

    tr(
      content,
      "opacity",
      contentVisibility,
      0.001,
    );

    tr(
      rim,
      "opacity",
      contentVisibility,
      0.001,
    );

    tr(
      upper,
      "opacity",
      contentVisibility,
      0.001,
    );

    tr(
      closed,
      "opacity",
      (f) =>
        1 - contentVisibility(f),
      0.001,
    );

    // Convert the desired common gaze direction to
    // the local coordinates of the tilted patch.
    function irisPosition(
      f: number,
    ): XY {
      const look = gaze(f);

      const gx =
        1.75 * look +
        0.2;

      const gy =
        1.45 * Math.max(0, look) -
        0.22 * joy(f);

      return rotate(
        gx,
        gy,
        side * 19,
      );
    }

    tr(
      iris,
      "x",
      (f) => irisPosition(f)[0],
      0.004,
    );

    tr(
      iris,
      "y",
      (f) => irisPosition(f)[1],
      0.004,
    );

    // Subtle pupil response during anticipation.
    // Uniform scaling preserves its roundness.
    tr(
      `panda-pupil-${suffix}`,
      "scaleX",
      (f) =>
        1 + 0.035 * open(f),
      0.0005,
    );

    tr(
      `panda-pupil-${suffix}`,
      "scaleY",
      (f) =>
        1 + 0.035 * open(f),
      0.0005,
    );
  }

  // ==========================================================
  // 16. Brows
  //
  // Small expressive brow curves.
  // Avoid detached, oversized eyebrow symbols.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const brow = `panda-brow-${suffix}`;

    line(
      `panda-brow-line-${suffix}`,
      brow,
      0, 0,
      mirror([
        cubic(-6.8, 0.6, -26, 0, 2.6),

        cubic(
          0, -1.8,
          0,
          3.4, 3.4,
        ),

        cubic(6.8, 0.8, 24, 2.8, 0),
      ], side),
      "#8B908E",
      1.25,
      0.78,
    );

    tr(
      brow,
      "y",
      (f) =>
        -31 -
        1.7 * Math.max(0, gaze(f)) +
        0.9 * joy(f),
      0.005,
    );

    tr(
      brow,
      "rotation",
      (f) =>
        -side * 3.0 * gaze(f) +
        side * 2.0 * joy(f),
      0.01,
    );
  }

  // ==========================================================
  // 17. Cheek volume
  //
  // Warm translucent blush with soft edges.
  // Slight alternating expansion follows chewing.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const cheek = `panda-cheek-${suffix}`;

    oval(
      `panda-cheek-halo-${suffix}`,
      cheek,
      0, 0,
      29, 19,
      C.blushTop,
      {
        opacity: 0.58,
        rotation: side * -8,

        fill: {
          color: C.blushTop,

          feather: {
            strength: 5.5,
          },
        },
      },
    );

    oval(
      `panda-cheek-core-${suffix}`,
      cheek,
      0, 0,
      21, 11.5,
      C.blush,
      {
        opacity: 0.64,
        rotation: side * -8,

        fill: {
          gradient: gradient(
            C.blushTop,
            C.blushDeep,
            21,
            11.5,
          ),

          feather: {
            strength: 2.8,
          },
        },
      },
    );

    oval(
      `panda-cheek-light-${suffix}`,
      cheek,
      -3.5, -2.0,
      7.5, 2.8,
      "#FFF2E5",
      {
        opacity: 0.38,

        fill: {
          color: "#FFF2E5",

          feather: {
            strength: 1.8,
          },
        },
      },
    );

    const lag =
      suffix === "L" ? 1.8 : 3.2;

    function fullness(f: number): number {
      const alternate =
        0.88 +
        0.12 *
          Math.sin(
            f * Math.PI / 12 + side,
          );

      return bite(f - lag) *
        alternate;
    }

    tr(
      cheek,
      "x",
      (f) =>
        side * (
          40 +
          1.8 * fullness(f) -
          0.3 * joy(f)
        ),
      0.005,
    );

    tr(
      cheek,
      "y",
      (f) =>
        24 -
        0.55 * fullness(f) -
        0.9 * joy(f),
      0.005,
    );

    tr(
      cheek,
      "scaleX",
      (f) =>
        1 +
        0.11 * fullness(f) +
        0.025 * joy(f),
      0.0005,
    );

    tr(
      cheek,
      "scaleY",
      (f) =>
        1 +
        0.075 * fullness(f),
      0.0005,
    );

    tr(
      `panda-cheek-core-${suffix}`,
      "opacity",
      (f) =>
        0.64 +
        0.13 * fullness(f) +
        0.07 * joy(f),
      0.001,
    );
  }

  // ==========================================================
  // 18. Integrated muzzle
  //
  // Soft ivory highlights without a separate circular mask.
  // ==========================================================

  oval(
    "panda-muzzle-volume",
    "panda-head",
    0, 24,
    47, 33,
    C.ivoryTop,
    {
      opacity: 0.85,

      fill: {
        gradient: gradient(
          "#FFFDF5",
          "#EDE8DC",
          47,
          33,
        ),

        feather: {
          strength: 3,
        },
      },
    },
  );

  oval(
    "panda-lower-muzzle-light",
    "panda-jaw",
    0, 9,
    33, 15,
    C.ivoryTop,
    {
      opacity: 0.45,

      fill: {
        color: C.ivoryTop,

        feather: {
          strength: 4,
        },
      },
    },
  );

  // ==========================================================
  // 19. Mouth contour
  //
  // Unlike r3, the mouth itself changes geometry.
  // The smile and open mouth share the same corner positions.
  // Jaw movement and bamboo contact derive from this pose.
  // ==========================================================

  function mouthGeometry(f: number): Point[] {
    const a = open(f);
    const h = joy(f);

    const width =
      11.1 +
      0.7 * h +
      0.4 * bite(f);

    const upper =
      -1.1 -
      3.1 * a;

    const lower =
      1.3 +
      9.8 * a;

    return [
      cubic(
        0, upper,
        0,
        6.8, 6.8,
      ),

      cubic(
        width, -0.4,
        80,
        1.6 + a * 2.8,
        1.6 + a * 2.8,
      ),

      cubic(
        0, lower,
        180,
        6.1, 6.1,
      ),

      cubic(
        -width, -0.4,
        280,
        1.6 + a * 2.8,
        1.6 + a * 2.8,
      ),
    ];
  }

  path(
    "panda-mouth-cavity",
    "panda-mouth",
    0, 0,
    mouthGeometry(0),
    {
      gradient: gradient(
        C.mouthDeep,
        C.mouth,
        25,
        16,
      ),
    },
  );

  animateContour(
    "panda-mouth-cavity",
    mouthGeometry,
  );

  oval(
    "panda-tongue",
    "panda-mouth",
    0, 7.2,
    15.0, 7.2,
    C.tongue,
    {
      fill: {
        gradient: gradient(
          C.tongueTop,
          C.tongue,
          15,
          7.2,
        ),
      },

      clipBy: "panda-mouth-cavity",
    },
  );

  oval(
    "panda-teeth",
    "panda-mouth",
    0, -3.0,
    15.2, 3.3,
    C.ivoryTop,
    {
      opacity: 0.70,
      clipBy: "panda-mouth-cavity",
    },
  );

  function mouthVisibility(
    f: number,
  ): number {
    return smootherstep(
      open(f) / 0.20,
    );
  }

  tr(
    "panda-mouth",
    "opacity",
    mouthVisibility,
    0.001,
  );

  tr(
    "panda-tongue",
    "y",
    (f) =>
      2.0 + 5.7 * open(f),
    0.006,
  );

  tr(
    "panda-tongue",
    "opacity",
    (f) =>
      0.4 +
      0.55 * open(f),
    0.001,
  );

  tr(
    "panda-teeth",
    "opacity",
    (f) =>
      0.22 +
      0.54 * open(f),
    0.001,
  );

  for (const [suffix, side] of SIDES) {
    const id =
      `panda-smile-${suffix}`;

    function smileGeometry(f: number): Point[] {
      const h = joy(f);
      const b = bite(f);

      return mirror([
        cubic(
          0, 0,
          65,
          0, 3.0,
        ),

        cubic(
          5.8,
          4.2 - 0.55 * h,
          0,
          3.5, 3.5,
        ),

        cubic(
          12.3 + 0.6 * h,
          -0.2 -
            1.6 * h -
            0.4 * b,

          -41,
          3.8, 0,
        ),
      ], side);
    }

    line(
      id,
      "panda-jaw",
      0, 0,
      smileGeometry(0),
      C.detail,
      1.65,
    );

    animateContour(
      id,
      smileGeometry,
    );

    tr(
      id,
      "opacity",
      (f) =>
        1 - mouthVisibility(f),
      0.001,
    );
  }

  // ==========================================================
  // 20. Nose
  //
  // Rounded inverted triangle, softened corner transitions.
  // ==========================================================

  path(
    "panda-nose",
    "panda-head",
    0, 17.0,
    [
      cubic(
        -9.6, -2.8,
        -48,
        3.5, 3.8,
      ),

      cubic(
        0, -6.0,
        0,
        6, 6,
      ),

      cubic(
        9.6, -2.8,
        48,
        3.8, 3.5,
      ),

      cubic(
        5.6, 3.6,
        140,
        3.1, 3.1,
      ),

      cubic(
        0, 6.4,
        180,
        3.3, 3.3,
      ),

      cubic(
        -5.6, 3.6,
        220,
        3.1, 3.1,
      ),
    ],
    {
      gradient: gradient(
        C.noseTop,
        C.noseDeep,
        20,
        13,
      ),
    },
    {
      stroke: stroke(
        0.85,
        C.detail,
      ),
    },
  );

  oval(
    "panda-nose-highlight",
    "panda-head",
    -2.4, 13.9,
    8.5, 2.8,
    "#B0B5B4",
    {
      rotation: -10,
      opacity: 0.62,

      fill: {
        color: "#B0B5B4",

        feather: {
          strength: 1.1,
        },
      },
    },
  );

  line(
    "panda-philtrum",
    "panda-head",
    0, 23.0,
    [
      cubic(0, 0, 90, 0, 1.0),
      cubic(0, 3.0, 90, 1.0, 0),
    ],
    C.detail,
    1.1,
  );

  // ==========================================================
  // 21. Bamboo stalk
  //
  // The local origin is the edible end.
  // The rest of the stalk extends down/right.
  //
  // The stalk is drawn before the gripping arm, allowing
  // the continuous paw silhouette to occlude it naturally.
  // ==========================================================

  const bamboo = "panda-bamboo";

  const STEM = 72;

  path(
    "panda-bamboo-stalk",
    bamboo,
    0, 0,
    [
      cubic(
        1.0, -3.9,
        0,
        1.8, 9.0,
      ),

      cubic(
        34, -4.35,
        0,
        12, 12,
      ),

      cubic(
        69.5, -4.6,
        0,
        11, 2.0,
      ),

      cubic(
        STEM, 0,
        90,
        2.6, 2.6,
      ),

      cubic(
        69.5, 4.6,
        180,
        2.0, 11,
      ),

      cubic(
        34, 4.35,
        180,
        12, 12,
      ),

      cubic(
        1.0, 3.9,
        180,
        9.0, 1.8,
      ),

      cubic(
        -1.2, 0,
        270,
        2.2, 2.2,
      ),
    ],
    {
      gradient: {
        type: "linear",

        start: {
          x: 34,
          y: -4.6,
        },

        end: {
          x: 34,
          y: 4.6,
        },

        stops: [
          {
            color: C.bambooTop,
            position: 0,
          },

          {
            color: C.bamboo,
            position: 0.38,
          },

          {
            color: C.bambooDeep,
            position: 1,
          },
        ],
      },
    },
    {
      stroke: stroke(
        1.1,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-tip",
    bamboo,
    0.1, 0,
    3.0, 6.9,
    "#E1E9B2",
    {
      stroke: stroke(
        0.7,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-tip-center",
    bamboo,
    0.1, 0,
    1.25, 3.8,
    "#9FBA76",
  );

  oval(
    "panda-bamboo-bottom",
    bamboo,
    71.0, 0,
    3.2, 8.0,
    "#CDE2A0",
    {
      stroke: stroke(
        0.75,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-bottom-center",
    bamboo,
    71.1, 0,
    1.4, 4.2,
    "#9BBA71",
  );

  const nodes = [18, 45, 63];

  nodes.forEach((x, i) => {
    path(
      `panda-bamboo-node-${i}`,
      bamboo,
      x, 0,
      [
        cubic(-1.5, -4.65, 0, 0.9, 1.1),

        cubic(
          1.8, -4.5,
          88,
          0.9, 2.8,
        ),

        cubic(
          1.8, 4.5,
          100,
          2.8, 0.9,
        ),

        cubic(
          -1.5, 4.65,
          180,
          1.1, 0.9,
        ),

        cubic(
          -2.2, 0,
          270,
          2.2, 2.2,
        ),
      ],
      {
        gradient: gradient(
          C.bambooTop,
          C.bambooDeep,
          4.5,
          10,
          C.bamboo,
        ),
      },
      {
        stroke: stroke(
          0.7,
          C.bambooInk,
        ),
      },
    );
  });

  const stemHighlights: XY[] = [
    [4, 14],
    [22, 40],
    [49, 59],
    [67, 70],
  ];

  stemHighlights.forEach(
    ([a, b], i) => {
      line(
        `panda-bamboo-highlight-${i}`,
        bamboo,
        0, -2.0,
        [
          cubic(
            a, 0,
            0,
            0,
            (b - a) * 0.33,
          ),

          cubic(
            b, 0,
            0,
            (b - a) * 0.33,
            0,
          ),
        ],
        C.bambooLight,
        1.0,
        0.85,
      );
    },
  );

  // ==========================================================
  // 22. Bamboo leaves
  //
  // Keep the foliage compact and outside the face.
  // Each leaf's blade and vein share the same bending field.
  // ==========================================================

  type Leaf = {
    id: string;
    length: number;
    width: number;
    rotation: number;
    delay: number;
    amplitude: number;
  };

  const leaves: Leaf[] = [];

  function leafPoints(
    length: number,
    width: number,
  ): Point[] {
    return [
      cubic(
        0, 0,
        -10,
        0.3,
        length * 0.19,
      ),

      cubic(
        length * 0.40,
        -width * 0.48,
        0,
        length * 0.16,
        length * 0.16,
      ),

      cubic(
        length, 0,
        0,
        0, 0,
      ),

      cubic(
        length * 0.48,
        width * 0.48,
        180,
        length * 0.18,
        length * 0.15,
      ),
    ];
  }

  function leaf(
    id: string,
    x: number,
    y: number,
    length: number,
    width: number,
    rotation: number,
    delay: number,
    amplitude: number,
  ): void {
    g(
      id,
      "panda-leaf-cluster",
      x, y,
      {
        rotation,
      },
    );

    leaves.push({
      id,
      length,
      width,
      rotation,
      delay,
      amplitude,
    });

    path(
      `${id}-blade`,
      id,
      0, 0,
      leafPoints(length, width),
      {
        gradient: {
          type: "linear",

          start: {
            x: length * 0.2,
            y: -width * 0.55,
          },

          end: {
            x: length * 0.6,
            y: width * 0.55,
          },

          stops: [
            {
              color: C.leafTop,
              position: 0,
            },

            {
              color: C.leaf,
              position: 0.46,
            },

            {
              color: C.leafDeep,
              position: 1,
            },
          ],
        },
      },
      {
        stroke: stroke(
          0.9,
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
          length * 0.16,
        ),

        cubic(
          length * 0.46,
          0.2,
          0,
          length * 0.15,
          length * 0.15,
        ),

        cubic(
          length * 0.89,
          0,
          -3,
          length * 0.12,
          0,
        ),
      ],
      C.vein,
      0.78,
      0.82,
    );
  }

  line(
    "panda-bamboo-branch-upper",
    "panda-leaf-cluster",
    0, 0,
    [
      cubic(0, 0, -55, 0, 3.2),

      cubic(
        4, -8,
        -50,
        3.4, 3.4,
      ),

      cubic(9, -12, -26, 3.0, 0),
    ],
    C.bambooInk,
    1.35,
  );

  leaf(
    "panda-leaf-a",
    7, -10,
    25, 10.5,
    -71,
    5,
    6.3,
  );

  leaf(
    "panda-leaf-b",
    5, -8,
    25, 11.5,
    -28,
    7,
    -5.0,
  );

  leaf(
    "panda-leaf-c",
    2, -3,
    17, 8.0,
    -112,
    8,
    4.5,
  );

  line(
    "panda-bamboo-branch-lower",
    "panda-leaf-cluster",
    10, 1,
    [
      cubic(0, 0, 54, 0, 3),
      cubic(4, 7, 48, 3, 3),
      cubic(8, 10, 25, 3, 0),
    ],
    C.bambooInk,
    1.25,
  );

  leaf(
    "panda-leaf-d",
    15, 8,
    20, 9.5,
    25,
    4,
    -5.3,
  );

  leaf(
    "panda-leaf-e",
    12, 5,
    18, 8.0,
    80,
    6,
    4.1,
  );

  // ==========================================================
  // 23. Right arm and grip
  //
  // Drawn after bamboo.
  // The stem passes underneath the integrated paw contour.
  //
  // A broad proximal shoulder plus rounded distal paw
  // replaces the two disconnected-looking outlined parts.
  // ==========================================================

  path(
    "panda-arm-R",
    "panda-body",
    0, 0,
    armGeometry(1, 0),
    blackFur(110, 96),
    {
      stroke: stroke(
        W.secondary,
        C.ink,
      ),
    },
  );

  animateContour(
    "panda-arm-R",
    (f) => armGeometry(1, f),
  );

  // A local shoulder light, clipped to the moving arm.
  oval(
    "panda-arm-R-light",
    "panda-body",
    46, -18,
    16, 22,
    C.coalLight,
    {
      rotation: -18,
      opacity: 0.18,

      fill: {
        color: C.coalLight,

        feather: {
          strength: 6,
        },
      },

      clipBy: "panda-arm-R",
    },
  );

  // Restore the natural head-over-shoulder overlap.
  //
  // This small region is part of the lower head surface,
  // not an additional full head shape. It covers only
  // possible proximal arm intrusion beneath the cheek.
  path(
    "panda-right-cheek-overlap",
    "panda-head",
    0, 0,
    [
      cubic(
        39, 36,
        -27,
        0, 9.0,
      ),

      cubic(
        58, 23,
        -55,
        10, 9,
      ),

      cubic(
        62, 27,
        106,
        3.4, 5.0,
      ),

      cubic(
        43, 41,
        151,
        9, 8,
      ),

      cubic(
        28, 44,
        180,
        7, 0,
      ),
    ],
    {
      color: "#E4E6DF",

      feather: {
        strength: 3.6,
      },
    },
    {
      opacity: 0.68,
      clipBy: "panda-head-fur",
    },
  );

  // Grip thumb is a small shaded lobe.
  // No complete outline surrounds it.
  path(
    "panda-gripping-thumb",
    "panda-grip-detail",
    0, 0,
    [
      cubic(
        -10, -6.2,
        -66,
        3.2, 3.5,
      ),

      cubic(
        -4.0, -11.0,
        0,
        3.6, 3.6,
      ),

      cubic(
        2.2, -5.0,
        83,
        3.5, 3.5,
      ),

      cubic(
        -1.8, 2.0,
        152,
        3.0, 3.0,
      ),

      cubic(
        -9.0, 1.0,
        240,
        3.4, 3.4,
      ),
    ],
    {
      gradient: gradient(
        "#5B5E64",
        C.coalMid,
        13,
        16,
      ),
    },
    {
      clipBy: "panda-arm-R",
    },
  );

  line(
    "panda-gripping-thumb-crease",
    "panda-grip-detail",
    0, 0,
    [
      cubic(-4.5, -6, 65, 0, 2.4),

      cubic(
        -2.5, -0.5,
        94,
        2.4, 2.2,
      ),

      cubic(-4.0, 4, 120, 2.1, 0),
    ],
    C.coalDeep,
    0.95,
    0.76,
    {
      clipBy: "panda-arm-R",
    },
  );

  for (let i = 0; i < 2; i++) {
    line(
      `panda-gripping-finger-${i}`,
      "panda-grip-detail",
      3.0 + i * 4.4,
      2.2,
      [
        cubic(
          -1.0, -4.2,
          72,
          0, 1.8,
        ),

        cubic(
          0.2, 0,
          86,
          1.8, 1.8,
        ),

        cubic(
          -0.8, 3.5,
          115,
          1.6, 0,
        ),
      ],
      C.coalDeep,
      W.fine,
      0.68,
      {
        clipBy: "panda-arm-R",
      },
    );
  }

  oval(
    "panda-grip-light",
    "panda-grip-detail",
    -3.8, -9.0,
    16, 7,
    C.coalLight,
    {
      rotation: -16,
      opacity: 0.23,

      fill: {
        color: C.coalLight,

        feather: {
          strength: 3.2,
        },
      },

      clipBy: "panda-arm-R",
    },
  );

  // ==========================================================
  // 24. Lip occlusion
  //
  // The stem tip is slightly inside the mouth.
  // Its visible cut surface fades at contact.
  //
  // A short foreground lip curve establishes overlap
  // without adding a detached mouth-colored dot.
  // ==========================================================

  function lipContact(f: number): number {
    return smootherstep(
      (
        clamp(reach(f), 0, 1) -
        0.88
      ) / 0.12,
    );
  }

  line(
    "panda-contact-lip",
    "panda-jaw",
    0, 0,
    [
      cubic(
        6.2, -0.3,
        0,
        0, 2.6,
      ),

      cubic(
        10.5, 0.3,
        52,
        2.6, 2.4,
      ),

      cubic(
        11.1, 4.1,
        105,
        2.2, 0,
      ),
    ],
    C.mouthDeep,
    1.35,
    0,
  );

  tr(
    "panda-contact-lip",
    "opacity",
    (f) =>
      lipContact(f) *
      (
        0.64 +
        0.30 * bite(f)
      ),
    0.001,
  );

  tr(
    "panda-bamboo-tip",
    "opacity",
    (f) =>
      1 - 0.94 * lipContact(f),
    0.001,
  );

  tr(
    "panda-bamboo-tip-center",
    "opacity",
    (f) =>
      1 - lipContact(f),
    0.001,
  );

  // ==========================================================
  // 25. Principal animation
  // ==========================================================

  animatePose(
    "panda-body",
    bodyPose,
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
    "panda-grip-detail",
    (f) => {
      const p = rightGrip(f);
      const b = bambooPose(f);

      return {
        x: p[0],
        y: p[1],

        rotation:
          b.rotation -
          22 +
          1.2 * bite(f),

        sx:
          1 +
          0.025 * bite(f),

        sy:
          1 -
          0.025 * bite(f),
      };
    },
  );

  // ==========================================================
  // 26. Feet and weight
  //
  // Mathematical ellipse support distance keeps the
  // rotated and scaled foot touching a common floor.
  // ==========================================================

  const FLOOR = 105.0;

  for (const [suffix, side] of SIDES) {
    const id = `panda-foot-${suffix}`;

    function footPose(f: number): Pose {
      const pressure = clamp(
        side * lean(f) * 0.6 +
        weight(f) * 0.28,
        -0.25,
        1,
      );

      const sx =
        1 + 0.035 * pressure;

      const sy =
        1 - 0.042 * pressure;

      const rotation =
        -side * 10 -
        side * 1.2 * pressure;

      const a = rotation * RAD;

      const rx = 26.8 * sx;
      const ry = 24.8 * sy;

      const support = Math.sqrt(
        Math.pow(rx * Math.sin(a), 2) +
        Math.pow(ry * Math.cos(a), 2),
      );

      return {
        x:
          side * (
            34 +
            0.35 * pressure
          ),

        y: FLOOR - support,

        rotation,
        sx,
        sy,
      };
    }

    animatePose(
      id,
      footPose,
    );
  }

  tr(
    "panda-shadow",
    "x",
    (f) =>
      1.8 * lean(f),
    0.005,
  );

  tr(
    "panda-shadow",
    "scaleX",
    (f) =>
      1 +
      0.027 * Math.abs(lean(f)) +
      0.035 * weight(f),
    0.0005,
  );

  tr(
    "panda-shadow",
    "scaleY",
    (f) =>
      1 +
      0.04 * weight(f),
    0.0005,
  );

  // ==========================================================
  // 27. Ear inertia
  //
  // The ears react to the difference between delayed and
  // current body motion, rather than swinging independently.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const lag =
      suffix === "L" ? 5.0 : 6.5;

    const id = `panda-ear-${suffix}`;

    tr(
      id,
      "rotation",
      (f) =>
        side * 7 +
        7.5 * (
          lean(f - lag) -
          lean(f)
        ) +
        side * 1.8 *
          reaction(f - lag),
      0.012,
    );

    tr(
      id,
      "scaleY",
      (f) =>
        1 -
        0.028 *
          weight(f - lag),
      0.0005,
    );

    tr(
      id,
      "scaleX",
      (f) =>
        1 +
        0.018 *
          weight(f - lag),
      0.0005,
    );

    tr(
      id,
      "y",
      (f) =>
        -46 +
        0.7 *
          weight(f - lag),
      0.005,
    );
  }

  tr(
    "panda-tail",
    "rotation",
    (f) =>
      -4.0 * lean(f - 7) +
      3.0 * (
        lean(f - 7) -
        lean(f)
      ),
    0.01,
  );

  tr(
    "panda-tail",
    "scaleY",
    (f) =>
      1 -
      0.035 *
        weight(f - 5),
    0.0005,
  );

  // ==========================================================
  // 28. Jaw acting
  // ==========================================================

  tr(
    "panda-jaw",
    "y",
    jawY,
    0.005,
  );

  tr(
    "panda-jaw",
    "scaleX",
    jawScaleX,
    0.0005,
  );

  tr(
    "panda-jaw",
    "scaleY",
    (f) =>
      1 +
      0.045 * open(f) -
      0.025 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose",
    "scaleX",
    (f) =>
      1 +
      0.018 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose",
    "scaleY",
    (f) =>
      1 -
      0.021 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose-highlight",
    "scaleX",
    (f) =>
      1 +
      0.018 * bite(f),
    0.0005,
  );

  // ==========================================================
  // 29. Leaf follow-through
  //
  // Secondary motion is delayed and decays after bites.
  // The blade and vein are bent coherently.
  // ==========================================================

  tr(
    "panda-leaf-cluster",
    "rotation",
    (f) =>
      4.6 * reaction(f - 4) +
      7.0 * (
        reach(f - 4) -
        reach(f)
      ),
    0.012,
  );

  for (const leaf of leaves) {
    function motion(f: number): number {
      return reaction(f - leaf.delay);
    }

    tr(
      leaf.id,
      "rotation",
      (f) =>
        leaf.rotation +
        leaf.amplitude * motion(f),
      0.012,
    );

    tr(
      leaf.id,
      "scaleY",
      (f) =>
        1 -
        0.023 *
          Math.abs(motion(f)),
      0.0005,
    );

    tr(
      leaf.id,
      "scaleX",
      (f) =>
        1 +
        0.012 *
          Math.abs(motion(f)),
      0.0005,
    );

    for (const suffix of ["blade", "vein"]) {
      const id = `${leaf.id}-${suffix}`;

      const shape = shapeMap.get(id);

      if (!shape?.points) {
        throw new Error(
          `Panda r4: leaf part missing ${id}`,
        );
      }

      const base = shape.points;

      function bent(f: number): Point[] {
        const amount =
          leaf.length *
          0.065 *
          motion(f);

        return base.map((p) => {
          const c = p.cubic!;

          const u = clamp(
            p.x / leaf.length,
            0,
            1,
          );

          const dy =
            amount * u * u;

          const derivative =
            2 * amount * u /
            leaf.length;

          const tx = Math.cos(
            c.rotation * RAD,
          );

          const ty = Math.sin(
            c.rotation * RAD,
          );

          const vx = tx;

          const vy =
            ty + derivative * tx;

          const delta =
            Math.atan2(
              tx * vy - ty * vx,
              tx * vx + ty * vy,
            ) * DEG;

          const lengthScale =
            Math.hypot(vx, vy);

          return cubic(
            p.x,
            p.y + dy,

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
        id,
        bent,
      );
    }

    void leaf.width;
  }

  // ==========================================================
  // 30. Small bite fragment
  //
  // One subtle green fleck at each bite.
  // This is a brief contact reaction, not a particle effect.
  // ==========================================================

  g(
    "panda-bite-fleck",
    "panda-body",
    0,
    0,
    {
      opacity: 0,
    },
  );

  path(
    "panda-bite-fleck-shape",
    "panda-bite-fleck",
    0, 0,
    [
      cubic(-2, 0, -40, 0.8, 0.8),
      cubic(0, -1.4, 0, 1.0, 1.0),
      cubic(2.1, 0, 85, 0.8, 0.8),
      cubic(0, 1.4, 180, 1.0, 1.0),
    ],
    {
      color: C.bambooTop,
    },
  );

  type FleckPose = {
    x: number;
    y: number;
    rotation: number;
    scale: number;
    opacity: number;
  };

  function fleckPose(f: number): FleckPose {
    let start = -1;

    for (const s of [75, 193]) {
      if (f >= s && f <= s + 14) {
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
      (f - start) / 14,
      0,
      1,
    );

    const origin = mouthContact(start);

    return {
      x:
        origin[0] +
        11 * u,

      y:
        origin[1] -
        5 * u +
        9 * u * u,

      rotation: 70 * u,

      scale:
        0.8 -
        0.3 * u,

      opacity:
        0.80 *
        smoothstep(u / 0.15) *
        (
          1 -
          smoothstep(
            (u - 0.40) / 0.60,
          )
        ),
    };
  }

  tr(
    "panda-bite-fleck",
    "x",
    (f) => fleckPose(f).x,
    0.006,
  );

  tr(
    "panda-bite-fleck",
    "y",
    (f) => fleckPose(f).y,
    0.006,
  );

  tr(
    "panda-bite-fleck",
    "rotation",
    (f) => fleckPose(f).rotation,
    0.02,
  );

  tr(
    "panda-bite-fleck",
    "scaleX",
    (f) => fleckPose(f).scale,
    0.001,
  );

  tr(
    "panda-bite-fleck",
    "scaleY",
    (f) => fleckPose(f).scale,
    0.001,
  );

  tr(
    "panda-bite-fleck",
    "opacity",
    (f) => fleckPose(f).opacity,
    0.001,
  );

  // ==========================================================
  // 31. Static pose synchronization
  //
  // Every animated transform is initialized to its
  // frame-zero value.
  //
  // Vertex geometry has already been synchronized by
  // animateContour(), preserving writer classification.
  // ==========================================================

  for (const track of tracks) {
    if (track.target.includes("#")) {
      continue;
    }

    const node =
      groupMap.get(track.target) ??
      shapeMap.get(track.target);

    const value =
      track.keyframes[0]?.value;

    if (!node || value === undefined) {
      continue;
    }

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

  // ==========================================================
  // 32. Scene validation
  //
  // Validate the final emitted scene rather than assuming
  // that valid TypeScript implies valid Rive runtime objects.
  // ==========================================================

  const parentIds = new Set<string>([
    "root",

    ...groups.map(
      (node) => node.id,
    ),

    ...(scene.bones ?? []).map(
      (bone) => bone.id,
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
        `Panda r4: non-finite ${label}`,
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
        `Panda r4: non-positive ${label}`,
      );
    }
  }

  function opacity(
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
        `Panda r4: invalid opacity ${label}`,
      );
    }
  }

  function validateTransform(
    node: Group | ShapeSpec,
  ): void {
    finite(node.x, `${node.id}.x`);
    finite(node.y, `${node.id}.y`);

    finite(
      node.rotation,
      `${node.id}.rotation`,
    );

    positive(
      node.scaleX,
      `${node.id}.scaleX`,
    );

    positive(
      node.scaleY,
      `${node.id}.scaleY`,
    );

    opacity(
      node.opacity,
      node.id,
    );

    if (
      node.parent &&
      !parentIds.has(node.parent)
    ) {
      throw new Error(
        `Panda r4: unknown parent ${node.id}`,
      );
    }

    if (node.parent === node.id) {
      throw new Error(
        `Panda r4: cyclic parent ${node.id}`,
      );
    }

    if (
      node.clipBy &&
      !shapeMap.has(node.clipBy)
    ) {
      throw new Error(
        `Panda r4: unknown clip ${node.id}:${node.clipBy}`,
      );
    }
  }

  function validateFill(
    fill: ShapeSpec["fill"],
    id: string,
  ): void {
    if (!fill) return;

    if (fill.feather) {
      const f = fill.feather;

      finite(
        f.strength,
        `${id}.feather.strength`,
      );

      finite(
        f.offsetX,
        `${id}.feather.offsetX`,
      );

      finite(
        f.offsetY,
        `${id}.feather.offsetY`,
      );

      if (
        f.strength !== undefined &&
        f.strength < 0
      ) {
        throw new Error(
          `Panda r4: negative feather ${id}`,
        );
      }
    }

    const grad = fill.gradient;

    if (!grad) return;

    if (grad.stops.length < 2) {
      throw new Error(
        `Panda r4: insufficient stops ${id}`,
      );
    }

    if (grad.start) {
      finite(
        grad.start.x,
        `${id}.gradient.start.x`,
      );

      finite(
        grad.start.y,
        `${id}.gradient.start.y`,
      );
    }

    if (grad.end) {
      finite(
        grad.end.x,
        `${id}.gradient.end.x`,
      );

      finite(
        grad.end.y,
        `${id}.gradient.end.y`,
      );
    }

    let previous = -Infinity;

    for (const stop of grad.stops) {
      const p = stop.position;

      if (p === undefined) continue;

      if (
        !Number.isFinite(p) ||
        p < 0 ||
        p > 1 ||
        p < previous
      ) {
        throw new Error(
          `Panda r4: invalid gradient stop ${id}`,
        );
      }

      previous = p;
    }
  }

  for (const node of groupMap.values()) {
    validateTransform(node);
  }

  for (const shape of shapeMap.values()) {
    validateTransform(shape);
    validateFill(shape.fill, shape.id);

    if (shape.stroke) {
      positive(
        shape.stroke.thickness,
        `${shape.id}.stroke.thickness`,
      );
    }

    if (shape.type === "ellipse") {
      if (
        shape.width === undefined ||
        shape.height === undefined
      ) {
        throw new Error(
          `Panda r4: missing ellipse size ${shape.id}`,
        );
      }

      positive(
        shape.width,
        `${shape.id}.width`,
      );

      positive(
        shape.height,
        `${shape.id}.height`,
      );
    }

    if (shape.type !== "polygon") {
      continue;
    }

    const minimum =
      shape.closed === false
        ? 2
        : 3;

    if (
      !shape.points ||
      shape.points.length < minimum
    ) {
      throw new Error(
        `Panda r4: incomplete path ${shape.id}`,
      );
    }

    for (const p of shape.points) {
      finite(
        p.x,
        `${shape.id}.point.x`,
      );

      finite(
        p.y,
        `${shape.id}.point.y`,
      );

      if (
        !p.cubic ||
        p.radius !== undefined
      ) {
        throw new Error(
          `Panda r4: expected cubic ${shape.id}`,
        );
      }

      const c = p.cubic;

      if (
        c.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r4: unexpected detached vertex ${shape.id}`,
        );
      }

      finite(
        c.rotation,
        `${shape.id}.cubic.rotation`,
      );

      const a =
        c.inDistance ??
        c.distance ??
        0;

      const b =
        c.outDistance ??
        c.distance ??
        0;

      if (
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a < 0 ||
        b < 0
      ) {
        throw new Error(
          `Panda r4: invalid handle ${shape.id}`,
        );
      }
    }
  }

  // ==========================================================
  // 33. Track validation
  //
  // In particular, a CubicMirroredVertex must never receive
  // inDistance or outDistance.
  //
  // Classify from final frame-zero path geometry exactly
  // as rivWriter.ts does.
  // ==========================================================

  const trackIds = new Set<string>();

  for (const track of tracks) {
    const identity =
      `${track.target}:${track.property}`;

    if (trackIds.has(identity)) {
      throw new Error(
        `Panda r4: duplicate track ${identity}`,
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
          `Panda r4: malformed vertex ${track.target}`,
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
          `Panda r4: vertex not found ${track.target}`,
        );
      }

      const kind = vertexKind(p);

      if (
        !VERTEX_PROPERTIES[kind].has(
          track.property,
        )
      ) {
        throw new Error(
          `Panda r4: unsupported vertex property ` +
          `${identity} (${kind})`,
        );
      }
    } else if (
      !ids.has(track.target)
    ) {
      throw new Error(
        `Panda r4: unknown track target ${identity}`,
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
        `Panda r4: broken loop ${identity}`,
      );
    }

    let previousFrame = -1;

    for (const key of keys) {
      const value = key.value;

      if (
        !Number.isInteger(key.frame) ||
        key.frame <= previousFrame ||
        key.frame < 0 ||
        key.frame > duration ||
        value === undefined ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Panda r4: invalid keyframe ${identity}`,
        );
      }

      previousFrame = key.frame;

      if (
        track.property === "opacity" &&
        (
          value < 0 ||
          value > 1
        )
      ) {
        throw new Error(
          `Panda r4: opacity out of bounds ${identity}`,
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
          `Panda r4: invalid scale ${identity}`,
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
          `Panda r4: negative handle ${identity}`,
        );
      }
    }
  }

  // ==========================================================
  // 34. Register complete idle loop
  //
  // Nominal:
  // 288 frames / 60 fps / 4.8 seconds.
  //
  // The original public builder contract is unchanged.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
