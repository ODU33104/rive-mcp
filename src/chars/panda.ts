// src/chars/panda.ts
//
// Bamboo Panda r5
//
// Based on:
// ODU33104/rive-mcp
// Branch: chars-wip
// Commit: a5b11df
// Previous blob: 580c642674013d1826594c781a6f4572d148b5ad
//
// r5 priorities:
// 1. A mechanically locked bamboo-and-paw assembly.
// 2. Readable shoulder, elbow, wrist and paw anatomy.
// 3. Visible seated weight transfer.
// 4. Clear anticipation, reach, bite and recovery.
// 5. Preserve the successful r4 head and eyelid design.
//
// Vertex compatibility:
// Mirrored: x, y, rotation, distance.
// Asymmetric: x, y, rotation, inDistance, outDistance.
//
// No detached vertex animation.
// No additional imports.
// 60 fps, 240–300 frames, continuous idle loop.
//
// Runtime rendering still requires verification.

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

const END = 288;
const FPS = 60;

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
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function wrap(f: number): number {
  return ((f % END) + END) % END;
}

function at(keys: Key[], frame: number): number {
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
      case "linear":
        t = u;
        break;

      case "hold":
        t = 0;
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
  angle: number,
): XY {
  const a = angle * RAD;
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

function normalize(x: number, y: number): XY {
  const length = Math.hypot(x, y);

  if (length < 1e-8) return [1, 0];

  return [x / length, y / length];
}

function unwrap(
  angle: number,
  reference: number,
): number {
  let a = angle;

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
  tension = 0.34,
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

    const ax = x - prev[0];
    const ay = y - prev[1];

    const bx = next[0] - x;
    const by = next[1] - y;

    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);

    let tx = 0;
    let ty = 0;

    if (la > 1e-8) {
      tx += ax / la;
      ty += ay / la;
    }

    if (lb > 1e-8) {
      tx += bx / lb;
      ty += by / lb;
    }

    if (Math.hypot(tx, ty) < 1e-8) {
      tx = next[0] - prev[0];
      ty = next[1] - prev[1];
    }

    return cubic(
      x,
      y,
      Math.atan2(ty, tx) * DEG,
      la * tension,
      lb * tension,
    );
  });
}

function mirror(
  points: Point[],
  side: number,
): Point[] {
  return points.map((p) => ({
    ...p,

    x: side * p.x,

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
      x: -w * 0.30,
      y: -h * 0.46,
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

function handleLengths(p: Point): XY {
  const c = p.cubic!;

  return [
    c.inDistance ?? c.distance ?? 0,
    c.outDistance ?? c.distance ?? 0,
  ];
}

function isMirrored(p: Point): boolean {
  const [a, b] = handleLengths(p);
  return a === b;
}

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

  const dark = theme === "dark";

  // ==========================================================
  // 01. Art direction
  // ==========================================================

  const C = {
    ink: dark ? "#717A83" : "#35393E",
    detail: "#292C31",

    coalTop: "#53575D",
    coal: "#373B41",
    coalDeep: "#25282D",
    coalShadow: "#2B2E34",
    coalLight: "#747981",

    ivoryTop: "#FFFFFA",
    ivory: "#FCF8EF",
    ivoryShade: "#D9DEDC",
    ivoryDeep: "#CCD2CF",

    earTop: "#9A898E",
    ear: "#786A73",
    earDeep: "#5A515C",

    blushTop: "#F5D2C7",
    blush: "#E6AAA1",
    blushDeep: "#D58E8D",

    padTop: "#D7C0C1",
    pad: "#BDA6AC",
    padDeep: "#9D8894",

    sclera: "#FFFDF8",
    scleraShade: "#E7E0D5",

    irisDark: "#48362C",
    iris: "#78543C",
    irisLight: "#BC905E",
    pupil: "#1D2025",

    noseTop: "#62676D",
    nose: "#292C31",

    mouth: "#58333E",
    mouthDeep: "#33232B",

    tongueTop: "#F0B1B6",
    tongue: "#D68A99",

    bambooInk: dark
      ? "#83A976"
      : "#41684A",

    bambooTop: "#C4E195",
    bamboo: "#83B66B",
    bambooDeep: "#4B8553",
    bambooLight: "#E2EDB7",

    leafTop: "#B9DB8D",
    leaf: "#74AC61",
    leafDeep: "#407D51",
    vein: "#D9EAB3",

    ground: dark
      ? "#09131D"
      : "#67736F",
  };

  const W = {
    outer: 1.8,
    inner: 1.15,
    detail: 1.05,
    fine: 0.72,
  };

  const SIDES = [
    ["L", -1],
    ["R", 1],
  ] as const;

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

  // ==========================================================
  // 02. Scene helpers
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
        `Panda r5: duplicate id ${id}`,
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

  function softOval(
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    opacity: number,
    feather: number,
    extra: Partial<ShapeSpec> = {},
  ): void {
    oval(
      id,
      parent,
      x,
      y,
      width,
      height,
      color,
      {
        opacity,

        fill: {
          color,
          feather: {
            strength: feather,
          },
        },

        ...extra,
      },
    );
  }

  // ==========================================================
  // 03. Animation sampling
  //
  // Preserve a bounded interpolation error while reducing
  // redundant sampled keyframes.
  // ==========================================================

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
        `Panda r5: invalid sample count ${target}`,
      );
    }

    values[duration] = values[0]!;

    if (values.some((v) => !Number.isFinite(v))) {
      throw new Error(
        `Panda r5: non-finite ${target}:${property}`,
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

    tracks.push({
      target,
      property,

      keyframes: compact(
        values,
        tolerance,
      ).map((frame) => ({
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

      Array.from(
        { length: duration + 1 },
        (_, frame) =>
          fn(frame * END / duration),
      ),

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
        `Panda r5: unknown pose group ${id}`,
      );
    }

    const p = fn(0);

    node.x = p.x;
    node.y = p.y;
    node.rotation = p.rotation;
    node.scaleX = p.sx;
    node.scaleY = p.sy;

    tr(id, "x", (f) => fn(f).x, 0.004);
    tr(id, "y", (f) => fn(f).y, 0.004);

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
        `Panda r5: unknown contour ${id}`,
      );
    }

    const frames = Array.from(
      { length: duration + 1 },
      (_, frame) =>
        geometry(frame * END / duration),
    );

    frames[duration] = frames[0]!;

    shape.points = frames[0]!;

    const base = shape.points;

    for (const points of frames) {
      if (points.length !== base.length) {
        throw new Error(
          `Panda r5: changing topology ${id}`,
        );
      }
    }

    for (let i = 0; i < base.length; i++) {
      const target = `${id}#p0_${i}`;
      const p = base[i]!;

      if (
        !p.cubic ||
        p.cubic.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r5: invalid animated cubic ${target}`,
        );
      }

      const mirrored = isMirrored(p);

      const angles: number[] = [];
      const incoming: number[] = [];
      const outgoing: number[] = [];

      let reference = p.cubic.rotation;

      for (const points of frames) {
        const v = points[i]!;

        if (!v.cubic) {
          throw new Error(
            `Panda r5: missing cubic ${target}`,
          );
        }

        const angle = unwrap(
          v.cubic.rotation,
          reference,
        );

        reference = angle;
        angles.push(angle);

        const [a, b] = handleLengths(v);

        if (
          mirrored &&
          Math.abs(a - b) > 1e-7
        ) {
          throw new Error(
            `Panda r5: mirrored mismatch ${target}`,
          );
        }

        incoming.push(a);
        outgoing.push(b);
      }

      trackValues(
        target,
        "x",
        frames.map((pts) => pts[i]!.x),
        0.004,
        true,
      );

      trackValues(
        target,
        "y",
        frames.map((pts) => pts[i]!.y),
        0.004,
        true,
      );

      trackValues(
        target,
        "rotation",
        angles,
        0.01,
        true,
      );

      if (mirrored) {
        trackValues(
          target,
          "distance",
          incoming,
          0.004,
          true,
        );
      } else {
        trackValues(
          target,
          "inDistance",
          incoming,
          0.004,
          true,
        );

        trackValues(
          target,
          "outDistance",
          outgoing,
          0.004,
          true,
        );
      }
    }
  }

  // ==========================================================
  // 04. Acting timeline
  //
  // Nominal 288 frames:
  //
  //  0–24: relaxed seated pose
  // 24–44: gaze and backward anticipation
  // 44–68: body rolls forward, bamboo is lifted
  // 68–78: first bite, physical mouth contact
  // 78–125: bamboo lowers, alternating cheek compression
  // 125–161: swallow, body settles in opposite direction
  // 161–188: second anticipatory lift
  // 188–201: second bite
  // 201–248: relaxed chewing and satisfied expression
  // 248–288: return to initial pose
  //
  // At nominal speed:
  // t0.3 = frame 18.
  // t1.2 = frame 72.
  // ==========================================================

  const rockKeys: Key[] = [
    [0, 0],
    [18, -0.20],
    [35, -0.48],
    [43, -0.64],
    [57, 0.34, "out"],
    [68, 0.96],
    [76, 1.00],
    [89, 0.62],
    [108, 0.28],
    [127, 0.08],
    [145, -0.86, "out"],
    [159, -0.54],
    [171, -0.30],
    [183, 0.64, "out"],
    [195, 0.86],
    [212, 0.42],
    [231, -0.20],
    [249, -0.12],
    [268, 0],
    [END, 0],
  ];

  const liftKeys: Key[] = [
    [0, 0],
    [18, 0],
    [34, -0.08],
    [43, -0.12],
    [55, 0.45, "out"],
    [67, 1],
    [78, 1],
    [91, 0.68],
    [108, 0.22],
    [128, 0],
    [160, 0],
    [173, 0.28],
    [186, 1],
    [200, 1],
    [215, 0.56],
    [237, 0.06],
    [252, 0],
    [END, 0],
  ];

  const squashKeys: Key[] = [
    [0, 0],
    [18, 0.10],
    [35, 0.40],
    [44, 0.58],
    [58, -0.55],
    [68, -0.76],
    [77, 0.44, "out"],
    [90, 0.18],
    [108, 0.35],
    [125, 0.12],
    [145, 0.80, "out"],
    [157, -0.25],
    [171, 0.30],
    [186, -0.56],
    [196, 0.52],
    [212, 0.25],
    [232, 0.42],
    [249, -0.10],
    [269, 0],
    [END, 0],
  ];

  const chewKeys: Key[] = [
    [0, 0],
    [53, 0],
    [62, 0.46],
    [68, 1.0],
    [72, 0.72, "in"],
    [78, -0.75, "out"],

    [86, 0.32, "in"],
    [93, -0.68, "out"],

    [103, 0.28, "in"],
    [110, -0.56, "out"],

    [120, 0.16],
    [127, -0.30],
    [138, 0],

    [175, 0],
    [181, 0.38],
    [188, 0.94, "in"],
    [196, -0.75, "out"],

    [205, 0.32, "in"],
    [213, -0.60, "out"],

    [223, 0.20, "in"],
    [231, -0.42, "out"],

    [241, 0.12],
    [252, 0],
    [END, 0],
  ];

  const happyKeys: Key[] = [
    [0, 0.14],
    [28, 0.14],
    [57, 0.25],
    [80, 0.44],
    [107, 0.58],
    [140, 0.88],
    [163, 0.35],
    [185, 0.48],
    [205, 0.88],
    [224, 1],
    [244, 0.48],
    [267, 0.14],
    [END, 0.14],
  ];

  const gazeKeys: Key[] = [
    [0, 0],
    [22, 0],
    [33, 1, "out"],
    [66, 1],
    [87, 0.64],
    [111, 0.12],
    [142, -0.08],
    [160, 0],
    [172, 1, "out"],
    [195, 0.80],
    [219, 0.16],
    [245, 0],
    [END, 0],
  ];

  const impulseKeys: Key[] = [
    [0, 0],

    [43, 0],
    [51, 0.34],
    [62, -0.26],
    [69, 0],

    [76, 0],
    [81, -1, "out"],
    [87, 0.46],
    [94, -0.52],
    [102, 0.22],
    [111, -0.24],
    [123, 0],

    [172, 0],
    [180, 0.30],
    [188, 0],

    [194, 0],
    [199, -0.9, "out"],
    [206, 0.44],
    [214, -0.38],
    [223, 0.16],
    [238, 0],

    [END, 0],
  ];

  const blinkKeys: Key[] = [
    [0, 1],

    [23, 1, "in"],
    [27, 0, "hold"],
    [29, 0, "out"],
    [36, 1],

    [94, 1, "in"],
    [98, 0, "hold"],
    [100, 0, "out"],
    [108, 1],

    [137, 1],
    [143, 0, "hold"],
    [151, 0, "out"],
    [161, 1],

    [202, 1],
    [207, 0.12],
    [211, 0, "hold"],
    [220, 0, "out"],
    [230, 1],

    [259, 1, "in"],
    [263, 0, "hold"],
    [265, 0, "out"],
    [273, 1],

    [END, 1],
  ];

  const rock = (f: number): number =>
    at(rockKeys, f);

  const lift = (f: number): number =>
    at(liftKeys, f);

  const squash = (f: number): number =>
    at(squashKeys, f);

  const happy = (f: number): number =>
    at(happyKeys, f);

  const gaze = (f: number): number =>
    at(gazeKeys, f);

  const impulse = (f: number): number =>
    at(impulseKeys, f);

  const opening = (f: number): number =>
    Math.max(0, at(chewKeys, f));

  const bite = (f: number): number =>
    clamp(
      -at(chewKeys, f) / 0.75,
      0,
      1,
    );

  const breath = (f: number): number =>
    0.5 -
    0.5 * Math.cos(
      4 * Math.PI * f / END,
    );

  // ==========================================================
  // 05. Grounded body mechanics
  //
  // The body rig rotates around the lower torso rather than
  // around its own center.
  //
  // Its neutral center is (0, 42).
  // The seated pivot is (0, 81).
  //
  // The upper body moves substantially more than r4 while
  // the feet remain attached to the ground coordinate system.
  // ==========================================================

  function bodyPose(f: number): Pose {
    const r = rock(f);
    const q = squash(f);
    const b = breath(f);

    const rotation = 6.8 * r;

    const sx =
      1 + 0.050 * q + 0.012 * b;

    const sy =
      1 - 0.060 * q + 0.015 * b;

    const center = rotate(
      0,
      -39 * sy,
      rotation,
    );

    return {
      x: center[0] + 3.4 * r,

      y:
        81 +
        center[1] +
        1.3 * q,

      rotation,
      sx,
      sy,
    };
  }

  function headPose(f: number): Pose {
    const r = rock(f - 4);
    const l = lift(f - 2);
    const q = squash(f - 3);

    return {
      x:
        1.8 * r +
        1.5 * l,

      y:
        -77 -
        2.5 * l +
        2.4 * q +
        0.7 * bite(f),

      rotation:
        -3.8 * r +
        1.5 * l +
        1.2 * bite(f),

      sx:
        1 +
        0.020 * q +
        0.010 * bite(f),

      sy:
        1 -
        0.020 * q -
        0.008 * bite(f),
    };
  }

  function jawPose(f: number): Pose {
    return {
      x: 0,

      y:
        26 +
        1.5 * opening(f) -
        0.55 * bite(f),

      rotation: 0,

      sx:
        1 + 0.045 * bite(f),

      sy:
        1 +
        0.04 * opening(f) -
        0.025 * bite(f),
    };
  }

  // ==========================================================
  // 06. Locked bamboo grip
  //
  // The grip group is the physical coordinate system.
  //
  // Local x=0:
  //   The center of the gripping paw.
  //
  // Local x=-29:
  //   The edible end of the bamboo.
  //
  // Local x=+29:
  //   The far end of the bamboo.
  //
  // The entire stalk, leaves, thumb, fingers, paw shadow,
  // paw highlights and gripping paw share this parent.
  //
  // There is NO independent animated bamboo translation.
  // ==========================================================

  const TIP = -29;
  const STEM_END = 29;

  function mouthContact(f: number): XY {
    const jaw = transform(
      [7.2, 3.1],
      jawPose(f),
    );

    return transform(
      jaw,
      headPose(f),
    );
  }

  function gripPose(f: number): Pose {
    const l = lift(f);

    const amount = smootherstep(
      clamp(l, 0, 1),
    );

    // Resting paw is above the right hind foot and
    // closer to the center than in r4.
    const rest: XY = [
      40 - 1.3 * rock(f),
      3.0 + 2.0 * squash(f),
    ];

    const angle =
      lerp(58, 30, amount) +
      1.3 * impulse(f);

    const offset = rotate(
      TIP,
      0,
      angle,
    );

    const mouth = mouthContact(f);

    // Align the bamboo's local edible end with the mouth.
    const target: XY = [
      mouth[0] - offset[0],
      mouth[1] - offset[1],
    ];

    return {
      x:
        lerp(
          rest[0],
          target[0],
          amount,
        ) +
        Math.min(0, l) * 8,

      y:
        lerp(
          rest[1],
          target[1],
          amount,
        ) -
        Math.min(0, l) * 14,

      rotation: angle,

      // Do not squash this group:
      // it would also deform the rigid bamboo.
      sx: 1,
      sy: 1,
    };
  }

  function leftPawPose(f: number): Pose {
    const r = rock(f - 5);
    const q = squash(f - 4);

    const l = smootherstep(
      clamp(lift(f - 5), 0, 1),
    );

    return {
      x:
        -24 +
        4.8 * l +
        2.0 * r,

      y:
        17 -
        9.2 * l -
        2.4 * q +
        0.8 * breath(f),

      rotation:
        -32 -
        16 * l +
        4.2 * r,

      sx:
        1 + 0.035 * q,

      sy:
        1 - 0.030 * q,
    };
  }

  // ==========================================================
  // 07. Hierarchy
  // ==========================================================

  g("panda-shadow", "root", 0, 103);

  g("panda-body", "root", 0, 42);

  g("panda-tail", "panda-body", 49, 34);

  g("panda-head", "panda-body", 0, -77);

  g("panda-jaw", "panda-head", 0, 26);

  g("panda-mouth", "panda-jaw", 0, 3);

  g("panda-paw-L", "panda-body");

  g("panda-grip-R", "panda-body");

  // Bamboo is a static child of the grip.
  g("panda-bamboo", "panda-grip-R", 0, 0);

  // The gripping paw is also a static child of the grip.
  g("panda-paw-R", "panda-grip-R", 0, 0);

  g(
    "panda-leaf-cluster",
    "panda-bamboo",
    21,
    0,
  );

  for (const [suffix, side] of SIDES) {
    g(
      `panda-foot-${suffix}`,
      "root",
      side * 35,
      80,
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

    // Counter-rotate eye assemblies to avoid tilted gaze.
    g(
      `panda-eye-${suffix}`,
      `panda-patch-${suffix}`,
      -side * 1.5,
      -3.5,
      {
        rotation: side * 19,
      },
    );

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
  // 08. Ground contact
  // ==========================================================

  softOval(
    "panda-ground-ambient",
    "panda-shadow",
    0, 0,
    153, 20,
    C.ground,
    dark ? 0.28 : 0.12,
    6,
  );

  oval(
    "panda-ground-middle",
    "panda-shadow",
    0, -1,
    135, 13,
    C.ground,
    {
      opacity: dark ? 0.27 : 0.13,
    },
  );

  oval(
    "panda-ground-core",
    "panda-shadow",
    0, -3,
    110, 7,
    C.ground,
    {
      opacity: dark ? 0.40 : 0.15,
    },
  );

  // ==========================================================
  // 09. Tail
  // ==========================================================

  path(
    "panda-tail-fur",
    "panda-tail",
    0, 0,
    ellipsePath(17, 18),
    whiteFur(34, 36),
    {
      stroke: stroke(),
      rotation: -12,
    },
  );

  softOval(
    "panda-tail-light",
    "panda-tail",
    -4, -6,
    16, 10,
    C.ivoryTop,
    0.36,
    3,
  );

  // ==========================================================
  // 10. Torso
  //
  // Wider, rounder lower torso.
  // The central white belly extends underneath the feet.
  // ==========================================================

  const torso: Point[] = [
    cubic(0, -60, 0, 28),

    cubic(
      46, -41,
      58,
      21, 24,
    ),

    cubic(
      65, 6,
      91,
      23, 24,
    ),

    cubic(
      47, 47,
      147,
      19, 20,
    ),

    cubic(0, 57, 180, 28),

    cubic(
      -47, 47,
      213,
      20, 19,
    ),

    cubic(
      -65, 6,
      269,
      24, 23,
    ),

    cubic(
      -46, -41,
      302,
      24, 21,
    ),
  ];

  path(
    "panda-torso",
    "panda-body",
    0, 0,
    torso,
    whiteFur(132, 117),
    {
      stroke: stroke(),
    },
  );

  // Curved shoulder marking.
  // No separate gray horizontal belt or heavy belly shadow.

  path(
    "panda-shoulder-saddle",
    "panda-body",
    0, 0,
    [
      cubic(0, -59, 0, 28),

      cubic(
        45, -40,
        57,
        20, 21,
      ),

      cubic(
        59, -10,
        96,
        13, 13,
      ),

      cubic(
        47, 11,
        148,
        10, 12,
      ),

      cubic(
        19, -2,
        201,
        13, 12,
      ),

      cubic(0, -5, 180, 11),

      cubic(
        -19, -2,
        159,
        12, 13,
      ),

      cubic(
        -47, 11,
        212,
        12, 10,
      ),

      cubic(
        -59, -10,
        264,
        13, 13,
      ),

      cubic(
        -45, -40,
        303,
        21, 20,
      ),
    ],
    blackFur(120, 72),
    {
      clipBy: "panda-torso",
    },
  );

  softOval(
    "panda-belly-light",
    "panda-body",
    -13, 22,
    72, 48,
    C.ivoryTop,
    0.64,
    12,
    {
      clipBy: "panda-torso",
    },
  );

  softOval(
    "panda-belly-under-shade",
    "panda-body",
    10, 51,
    99, 21,
    C.ivoryDeep,
    0.26,
    8,
    {
      clipBy: "panda-torso",
    },
  );

  line(
    "panda-belly-crease",
    "panda-body",
    0, 34,
    [
      cubic(-6, 0, 24, 0, 2.6),
      cubic(0, 1.9, 0, 3),
      cubic(6, 0, -24, 2.6, 0),
    ],
    "#CAD0CC",
    W.fine,
    0.48,
  );

  // ==========================================================
  // 11. Grounded hind feet
  //
  // Draw the feet before the forepaws.
  // This ensures the hand does not disappear under a foot.
  // ==========================================================

  const FOOT_RX = 25.7;
  const FOOT_RY = 24.0;
  const FLOOR = 106;

  for (const [suffix, side] of SIDES) {
    const foot = `panda-foot-${suffix}`;

    path(
      `panda-foot-fur-${suffix}`,
      foot,
      0, 0,
      ellipsePath(
        FOOT_RX,
        FOOT_RY,
      ),
      blackFur(52, 48),
      {
        stroke: stroke(),
      },
    );

    path(
      `panda-foot-sole-${suffix}`,
      foot,
      0, 1.4,
      ellipsePath(20.4, 19.7),
      {
        gradient: gradient(
          "#41454B",
          "#282B31",
          41,
          40,
        ),
      },
    );

    path(
      `panda-foot-pad-${suffix}`,
      foot,
      0, 7.0,
      [
        cubic(0, -8.4, 0, 6.0),

        cubic(
          11.1, -1.2,
          76,
          4.8, 4.8,
        ),

        cubic(
          7.4, 7.5,
          154,
          4.8, 5.0,
        ),

        cubic(
          -7.4, 7.5,
          206,
          5.0, 4.8,
        ),

        cubic(
          -11.1, -1.2,
          284,
          4.8, 4.8,
        ),
      ],
      {
        gradient: gradient(
          C.padTop,
          C.padDeep,
          23,
          17,
          C.pad,
        ),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `panda-foot-toe-${suffix}-${i}`,
        foot,
        -10.3 + i * 10.3,
        i === 1 ? -11.0 : -8.5,
        6.1,
        7.6,
        C.pad,
        {
          rotation: (i - 1) * 14,

          fill: {
            gradient: gradient(
              C.padTop,
              C.padDeep,
              6.1,
              7.6,
            ),
          },
        },
      );
    }

    softOval(
      `panda-foot-pad-light-${suffix}`,
      foot,
      -3, 3.7,
      8, 3.0,
      "#E7D0CD",
      0.43,
      1.8,
    );

    line(
      `panda-foot-rim-light-${suffix}`,
      foot,
      0, 0,
      [
        cubic(-19, 0, -90, 0, 6),

        cubic(
          -14, -14,
          -43,
          6, 6,
        ),

        cubic(-3, -19, 0, 5, 0),
      ],
      C.coalLight,
      1.2,
      0.42,
    );

    function footPose(f: number): Pose {
      const pressure = clamp(
        side * rock(f) * 0.65 +
        squash(f) * 0.35,
        -0.55,
        1,
      );

      const sx =
        1 + 0.047 * pressure;

      const sy =
        1 - 0.050 * pressure;

      const rotation =
        -side * 12 -
        side * 2.4 * pressure;

      const a = rotation * RAD;

      const support = Math.hypot(
        FOOT_RX * sx * Math.sin(a),
        FOOT_RY * sy * Math.cos(a),
      );

      return {
        x:
          side * (
            35 +
            0.9 * pressure
          ),

        y: FLOOR - support,

        rotation,
        sx,
        sy,
      };
    }

    animatePose(foot, footPose);
  }

  // ==========================================================
  // 12. Anatomical arm construction
  //
  // Each arm is a tapered curved tube:
  //
  // shoulder -> elbow -> wrist.
  //
  // The paw is not part of this deforming tube.
  // The wrist stops underneath an independent rounded paw.
  //
  // This avoids both r3's stretched sleeve and r4's
  // collapsing shoulder-to-paw silhouette.
  // ==========================================================

  type ArmPose = {
    shoulder: XY;
    elbow: XY;
    wrist: XY;
  };

  function armPose(
    side: number,
    f: number,
  ): ArmPose {
    const l = smootherstep(
      clamp(lift(f), 0, 1),
    );

    if (side < 0) {
      const paw = leftPawPose(f);

      return {
        shoulder: [
          -43,
          -27 + 0.8 * squash(f),
        ],

        elbow: [
          -48 + 4.4 * l,
          -1 - 3.5 * l,
        ],

        wrist: [
          paw.x - 3.5,
          paw.y - 2.0,
        ],
      };
    }

    const grip = gripPose(f);

    return {
      shoulder: [
        43,
        -27 + 0.7 * squash(f),
      ],

      elbow: [
        52 + 2.5 * l,
        2.0 - 11.0 * l,
      ],

      wrist: [
        grip.x + 2.0,
        grip.y + 2.0,
      ],
    };
  }

  // Quadratic centerline.
  // The control point places the elbow without introducing
  // a rigid corner or stretch-scaled arm.

  function armCenter(
    pose: ArmPose,
    t: number,
  ): XY {
    const u = 1 - t;

    return [
      u * u * pose.shoulder[0] +
      2 * u * t * pose.elbow[0] +
      t * t * pose.wrist[0],

      u * u * pose.shoulder[1] +
      2 * u * t * pose.elbow[1] +
      t * t * pose.wrist[1],
    ];
  }

  function armTangent(
    pose: ArmPose,
    t: number,
  ): XY {
    const u = 1 - t;

    return normalize(
      2 * u *
        (pose.elbow[0] - pose.shoulder[0]) +
      2 * t *
        (pose.wrist[0] - pose.elbow[0]),

      2 * u *
        (pose.elbow[1] - pose.shoulder[1]) +
      2 * t *
        (pose.wrist[1] - pose.elbow[1]),
    );
  }

  function armRadius(
    t: number,
  ): number {
    return (
      12.5 * (1 - t) +
      7.8 * t +
      1.0 * Math.sin(Math.PI * t)
    );
  }

  function armGeometry(
    side: number,
    f: number,
  ): Point[] {
    const pose = armPose(side, f);

    const ts = [
      0,
      0.30,
      0.64,
      1,
    ];

    const left: XY[] = [];
    const right: XY[] = [];

    for (const t of ts) {
      const p = armCenter(pose, t);
      const d = armTangent(pose, t);

      const r = armRadius(t);

      const nx = -d[1];
      const ny = d[0];

      left.push([
        p[0] + nx * r,
        p[1] + ny * r,
      ]);

      right.push([
        p[0] - nx * r,
        p[1] - ny * r,
      ]);
    }

    const start = armTangent(pose, 0);
    const end = armTangent(pose, 1);

    const anchors: XY[] = [
      [
        pose.shoulder[0] - start[0] * 8,
        pose.shoulder[1] - start[1] * 8,
      ],

      ...left,

      [
        pose.wrist[0] + end[0] * 5.6,
        pose.wrist[1] + end[1] * 5.6,
      ],

      ...right.reverse(),
    ];

    // Stable unequal handles deliberately select
    // CubicAsymmetricVertex for every arm anchor.

    return smooth(
      anchors,
      0.32,
    ).map((p) => {
      const c = p.cubic!;
      const [a, b] = handleLengths(p);

      const d = Math.max(
        0.12,
        (a + b) * 0.5,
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

  for (const [suffix, side] of SIDES) {
    const id = `panda-arm-${suffix}`;

    path(
      id,
      "panda-body",
      0, 0,
      armGeometry(side, 0),
      blackFur(105, 89),
      {
        stroke: stroke(
          W.inner,
          C.ink,
        ),
      },
    );

    animateContour(
      id,
      (f) => armGeometry(side, f),
    );

    // This highlight is a narrow curved strip following
    // the arm centerline, not an isolated oval patch.

    const highlightId =
      `panda-arm-light-${suffix}`;

    function armLight(f: number): Point[] {
      const pose = armPose(side, f);

      const anchors: XY[] = [];

      for (const t of [0.18, 0.36, 0.58]) {
        const p = armCenter(pose, t);
        const d = armTangent(pose, t);

        const offset =
          armRadius(t) * 0.48;

        anchors.push([
          p[0] - side * d[1] * offset,
          p[1] + side * d[0] * offset,
        ]);
      }

      return smooth(
        anchors,
        0.31,
        false,
      ).map((p, i) => {
        const c = p.cubic!;

        const [a, b] = handleLengths(p);

        // Keep endpoints asymmetric.
        // Keep the middle vertex mirrored.
        if (i === 0) {
          return cubic(
            p.x, p.y,
            c.rotation,
            0,
            Math.max(0.1, b),
          );
        }

        if (i === 2) {
          return cubic(
            p.x, p.y,
            c.rotation,
            Math.max(0.1, a),
            0,
          );
        }

        const d = (a + b) * 0.5;

        return cubic(
          p.x, p.y,
          c.rotation,
          d,
        );
      });
    }

    line(
      highlightId,
      "panda-body",
      0, 0,
      armLight(0),
      C.coalLight,
      1.5,
      0.34,
      {
        clipBy: id,
      },
    );

    animateContour(
      highlightId,
      armLight,
    );
  }

  // ==========================================================
  // 13. Ears
  //
  // Preserve the improved r4 rounded silhouettes.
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
      -side * 0.6,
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

    softOval(
      `panda-ear-inner-light-${suffix}`,
      ear,
      -4, -6,
      18, 11,
      "#B5A0A1",
      0.22,
      4,
      {
        rotation: -16,
      },
    );

    line(
      `panda-ear-rim-${suffix}`,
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
      0.43,
    );
  }

  // ==========================================================
  // 14. Head
  //
  // Preserve the successful four-point cubic r4 head.
  // Only the cheek breadth and chin move during chewing.
  // ==========================================================

  function headGeometry(f: number): Point[] {
    const rx =
      69.5 + 1.2 * bite(f - 2);

    const chin =
      49 +
      0.95 * opening(f) -
      0.55 * bite(f);

    return [
      cubic(0, -55, 0, 42),

      cubic(
        rx, 1.8,
        90,
        33, 30,
      ),

      cubic(0, chin, 180, 43),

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

  softOval(
    "panda-forehead-light",
    "panda-head",
    -18, -27,
    98, 47,
    C.ivoryTop,
    0.64,
    13,
    {
      clipBy: "panda-head-fur",
    },
  );

  softOval(
    "panda-chin-bounce",
    "panda-head",
    8, 42,
    119, 23,
    C.ivoryDeep,
    0.24,
    9,
    {
      clipBy: "panda-head-fur",
    },
  );

  line(
    "panda-head-rim",
    "panda-head",
    0, 0,
    [
      cubic(-45, -33, 140, 0, 10),

      cubic(
        -61, -12,
        110,
        10, 10,
      ),

      cubic(-63, 5, 82, 8, 0),
    ],
    "#FFFFFF",
    1.45,
    0.58,
  );

  // ==========================================================
  // 15. Black eye patches
  // ==========================================================

  const patchPoints: Point[] = [
    cubic(-1, -23.8, 0, 10.5),

    cubic(
      18.5, -1,
      86,
      12.5, 14,
    ),

    cubic(2.2, 24, 180, 12.5),

    cubic(
      -18, 0.8,
      270,
      13.5, 12.5,
    ),
  ];

  for (const [suffix, side] of SIDES) {
    const patch = `panda-patch-${suffix}`;

    path(
      `panda-eye-patch-${suffix}`,
      patch,
      0, 0,
      mirror(patchPoints, side),
      {
        gradient: gradient(
          "#4D5055",
          C.coalDeep,
          39,
          49,
          C.coal,
        ),
      },
    );

    softOval(
      `panda-patch-light-${suffix}`,
      patch,
      -3, -15,
      18, 7,
      C.coalLight,
      0.16,
      3.5,
      {
        rotation: -12,
        clipBy: `panda-eye-patch-${suffix}`,
      },
    );
  }

  // ==========================================================
  // 16. Real eyelid aperture
  //
  // Preserve clipping rather than squashing the eyeball.
  // The iris and pupil maintain a constant aspect ratio.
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

    return clamp(
      blink *
        (
          1 -
          0.11 * happy(f) -
          0.045 * bite(f) +
          0.035 * opening(f)
        ),
      0,
      1,
    );
  }

  function aperture(
    f: number,
    side: number,
  ): Point[] {
    const a = eyeOpen(f, side);

    const cornerY =
      0.1 + 0.3 * happy(f);

    const closedY =
      -2.2 - 1.3 * happy(f);

    const upper =
      lerp(
        closedY - 0.025,
        -12.3,
        a,
      );

    const lower =
      lerp(
        closedY + 0.025,
        10.9,
        a,
      );

    const handle =
      0.025 + 6.7 * a;

    return [
      cubic(0, upper, 0, 7.0),
      cubic(12.0, cornerY, 90, handle),
      cubic(0, lower, 180, 7.0),
      cubic(-12.0, cornerY, 270, handle),
    ];
  }

  function upperLid(
    f: number,
    side: number,
  ): Point[] {
    const points = aperture(f, side);

    const left = points[3]!;
    const top = points[0]!;
    const right = points[1]!;

    return [
      cubic(
        left.x,
        left.y,
        270,
        0,
        handleLengths(left)[1],
      ),

      cubic(
        top.x,
        top.y,
        0,
        7,
      ),

      cubic(
        right.x,
        right.y,
        90,
        handleLengths(right)[0],
        0,
      ),
    ];
  }

  function closedLid(f: number): Point[] {
    const h = happy(f);

    return [
      cubic(
        -11.3,
        0.1,
        -23,
        0, 4.5,
      ),

      cubic(
        0,
        -2.4 - 1.4 * h,
        0,
        5.3,
      ),

      cubic(
        11.3,
        0.1,
        23,
        4.5, 0,
      ),
    ];
  }

  for (const [suffix, side] of SIDES) {
    const eye = `panda-eye-${suffix}`;

    const content =
      `panda-eye-content-${suffix}`;

    const iris =
      `panda-iris-${suffix}`;

    const mask =
      `panda-eye-mask-${suffix}`;

    // Invisible geometric clipping source.
    path(
      mask,
      eye,
      0, 0,
      aperture(0, side),
    );

    animateContour(
      mask,
      (f) => aperture(f, side),
    );

    oval(
      `panda-sclera-${suffix}`,
      content,
      0, 0,
      28, 28,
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
      17.8, 19.2,
      C.iris,
      {
        fill: {
          gradient: {
            type: "linear",

            start: {
              x: 0,
              y: -9.6,
            },

            end: {
              x: 0,
              y: 9.6,
            },

            stops: [
              {
                color: C.irisDark,
                position: 0,
              },
              {
                color: C.iris,
                position: 0.52,
              },
              {
                color: C.irisLight,
                position: 1,
              },
            ],
          },
        },

        stroke: stroke(
          0.78,
          "#47372E",
        ),
      },
    );

    oval(
      `panda-pupil-${suffix}`,
      iris,
      0, -0.65,
      11.6, 13.6,
      C.pupil,
    );

    oval(
      `panda-eye-primary-glint-${suffix}`,
      iris,
      -3.1, -4.8,
      5.4, 5.7,
      "#FFFFFF",
    );

    oval(
      `panda-eye-secondary-glint-${suffix}`,
      iris,
      3.5, 4.0,
      2.3, 2.5,
      "#F5E1C5",
      {
        opacity: 0.92,
      },
    );

    line(
      `panda-iris-light-${suffix}`,
      iris,
      0, 0,
      [
        cubic(-4.8, 4.4, 32, 0, 2.5),
        cubic(0, 6.4, 0, 2.8),
        cubic(4.8, 4.4, -32, 2.5, 0),
      ],
      "#CDA477",
      0.8,
      0.68,
    );

    const rim =
      `panda-eye-rim-${suffix}`;

    path(
      rim,
      eye,
      0, 0,
      aperture(0, side),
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
      (f) => aperture(f, side),
    );

    const upper =
      `panda-upper-lid-${suffix}`;

    line(
      upper,
      eye,
      0, 0,
      upperLid(0, side),
      "#212329",
      1.55,
    );

    animateContour(
      upper,
      (f) => upperLid(f, side),
    );

    const closed =
      `panda-closed-lid-${suffix}`;

    line(
      closed,
      eye,
      0, 0,
      closedLid(0),
      "#CFD2CF",
      1.5,
      0,
    );

    animateContour(
      closed,
      closedLid,
    );

    const visibility = (
      f: number,
    ): number =>
      smoothstep(
        eyeOpen(f, side) / 0.13,
      );

    tr(content, "opacity", visibility);
    tr(rim, "opacity", visibility);
    tr(upper, "opacity", visibility);

    tr(
      closed,
      "opacity",
      (f) => 1 - visibility(f),
    );

    tr(
      iris,
      "x",
      (f) =>
        0.15 +
        2.05 * gaze(f),
      0.004,
    );

    tr(
      iris,
      "y",
      (f) =>
        0.1 +
        1.45 *
          Math.max(0, gaze(f)) -
        0.25 * happy(f),
      0.004,
    );

    const pupil =
      `panda-pupil-${suffix}`;

    tr(
      pupil,
      "scaleX",
      (f) =>
        1 + 0.045 * opening(f),
      0.0005,
    );

    tr(
      pupil,
      "scaleY",
      (f) =>
        1 + 0.045 * opening(f),
      0.0005,
    );
  }

  // ==========================================================
  // 17. Brows
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const brow = `panda-brow-${suffix}`;

    line(
      `panda-brow-line-${suffix}`,
      brow,
      0, 0,
      mirror([
        cubic(-6.7, 0.5, -24, 0, 2.6),
        cubic(0, -1.9, 0, 3.4),
        cubic(6.7, 0.7, 25, 2.7, 0),
      ], side),
      "#8A908E",
      1.25,
      0.75,
    );

    tr(
      brow,
      "y",
      (f) =>
        -31 -
        1.9 * Math.max(0, gaze(f)) +
        0.95 * happy(f),
      0.005,
    );

    tr(
      brow,
      "rotation",
      (f) =>
        -side * 3.4 * gaze(f) +
        side * 2.5 * happy(f),
      0.01,
    );
  }

  // ==========================================================
  // 18. Cheek acting
  //
  // Delayed asymmetric expansion during chewing.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const cheek = `panda-cheek-${suffix}`;

    softOval(
      `panda-cheek-halo-${suffix}`,
      cheek,
      0, 0,
      28, 18,
      C.blushTop,
      0.60,
      5.4,
      {
        rotation: -side * 8,
      },
    );

    oval(
      `panda-cheek-core-${suffix}`,
      cheek,
      0, 0,
      21, 11.2,
      C.blush,
      {
        opacity: 0.64,
        rotation: -side * 8,

        fill: {
          gradient: gradient(
            C.blushTop,
            C.blushDeep,
            21,
            11.2,
          ),

          feather: {
            strength: 2.7,
          },
        },
      },
    );

    softOval(
      `panda-cheek-light-${suffix}`,
      cheek,
      -3.5, -2,
      7.2, 2.6,
      "#FFF2E5",
      0.39,
      1.6,
    );

    function fullness(f: number): number {
      const lag =
        side < 0 ? 2 : 4;

      return bite(f - lag) *
        (
          0.85 +
          0.15 * Math.sin(
            2 * Math.PI * f / 24 + side,
          )
        );
    }

    tr(
      cheek,
      "x",
      (f) =>
        side *
        (
          40 +
          2.0 * fullness(f) -
          0.4 * happy(f)
        ),
      0.005,
    );

    tr(
      cheek,
      "y",
      (f) =>
        24 -
        0.6 * fullness(f) -
        1.0 * happy(f),
      0.005,
    );

    tr(
      cheek,
      "scaleX",
      (f) =>
        1 +
        0.14 * fullness(f) +
        0.025 * happy(f),
      0.0005,
    );

    tr(
      cheek,
      "scaleY",
      (f) =>
        1 +
        0.10 * fullness(f),
      0.0005,
    );

    tr(
      `panda-cheek-core-${suffix}`,
      "opacity",
      (f) =>
        0.64 +
        0.14 * fullness(f) +
        0.065 * happy(f),
    );
  }

  // ==========================================================
  // 19. Muzzle
  // ==========================================================

  softOval(
    "panda-muzzle",
    "panda-head",
    0, 24,
    47, 33,
    C.ivoryTop,
    0.86,
    4,
  );

  softOval(
    "panda-muzzle-lower-light",
    "panda-jaw",
    0, 9,
    33, 15,
    C.ivoryTop,
    0.46,
    4,
  );

  // ==========================================================
  // 20. Mouth
  //
  // The actual cavity geometry opens and closes.
  // Jaw transforms are shared with the mouth contact solver.
  // ==========================================================

  function mouthGeometry(f: number): Point[] {
    const a = opening(f);

    const w =
      11.2 +
      0.65 * happy(f) +
      0.35 * bite(f);

    return [
      cubic(
        0,
        -1.0 - 3.1 * a,
        0,
        6.7,
      ),

      cubic(
        w,
        -0.3,
        85,
        1.6 + 2.9 * a,
      ),

      cubic(
        0,
        1.2 + 9.8 * a,
        180,
        6.1,
      ),

      cubic(
        -w,
        -0.3,
        275,
        1.6 + 2.9 * a,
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
    "panda-mouth-tongue",
    "panda-mouth",
    0, 7,
    15, 7.5,
    C.tongue,
    {
      fill: {
        gradient: gradient(
          C.tongueTop,
          C.tongue,
          15,
          7.5,
        ),
      },

      clipBy: "panda-mouth-cavity",
    },
  );

  oval(
    "panda-mouth-teeth",
    "panda-mouth",
    0, -3,
    14.5, 3.0,
    C.ivoryTop,
    {
      clipBy: "panda-mouth-cavity",
      opacity: 0.7,
    },
  );

  const mouthVisibility = (
    f: number,
  ): number =>
    smootherstep(
      opening(f) / 0.19,
    );

  tr(
    "panda-mouth",
    "opacity",
    mouthVisibility,
  );

  tr(
    "panda-mouth-tongue",
    "y",
    (f) =>
      2.1 + 5.5 * opening(f),
    0.005,
  );

  tr(
    "panda-mouth-tongue",
    "opacity",
    (f) =>
      0.38 + 0.57 * opening(f),
  );

  tr(
    "panda-mouth-teeth",
    "opacity",
    (f) =>
      0.20 + 0.54 * opening(f),
  );

  for (const [suffix, side] of SIDES) {
    const id = `panda-smile-${suffix}`;

    function smileGeometry(f: number): Point[] {
      return mirror([
        cubic(0, 0, 65, 0, 3.0),

        cubic(
          5.8,
          4.2 - 0.65 * happy(f),
          0,
          3.5,
        ),

        cubic(
          12.1 + 0.7 * happy(f),
          -0.2 -
            1.7 * happy(f) -
            0.5 * bite(f),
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
      1.6,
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
    );
  }

  // ==========================================================
  // 21. Nose
  // ==========================================================

  path(
    "panda-nose",
    "panda-head",
    0, 17,
    [
      cubic(-9.6, -2.8, -48, 3.5, 3.8),
      cubic(0, -6, 0, 6),
      cubic(9.6, -2.8, 48, 3.8, 3.5),
      cubic(5.6, 3.6, 140, 3.1),
      cubic(0, 6.4, 180, 3.3),
      cubic(-5.6, 3.6, 220, 3.1),
    ],
    {
      gradient: gradient(
        C.noseTop,
        C.nose,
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

  softOval(
    "panda-nose-light",
    "panda-head",
    -2.4, 13.9,
    8.3, 2.7,
    "#B1B6B5",
    0.61,
    1.1,
    {
      rotation: -10,
    },
  );

  line(
    "panda-philtrum",
    "panda-head",
    0, 23,
    [
      cubic(0, 0, 90, 0, 1.0),
      cubic(0, 3.0, 90, 1.0, 0),
    ],
    C.detail,
    1.1,
  );

  // ==========================================================
  // 22. Left forepaw
  //
  // A readable rounded paw overlapping the tapered wrist.
  // The arm and paw have compatible charcoal gradients.
  // A light wrist crease is preferable to a complete
  // bright boundary around the hand.
  // ==========================================================

  const leftPaw = "panda-paw-L";

  const pawPoints: Point[] = [
    cubic(0, -12.1, 0, 7.5),

    cubic(
      13.1, -2.0,
      82,
      6.4, 6.2,
    ),

    cubic(
      9.3, 10.8,
      146,
      5.8, 6.3,
    ),

    cubic(0, 13.1, 180, 6.0),

    cubic(
      -11.8, 6.5,
      244,
      6.3, 6.0,
    ),

    cubic(
      -11.7, -6.4,
      306,
      6.0, 6.1,
    ),
  ];

  path(
    "panda-paw-L-fur",
    leftPaw,
    0, 0,
    pawPoints,
    blackFur(27, 26),
    {
      stroke: stroke(
        0.95,
        C.coalShadow,
      ),
    },
  );

  softOval(
    "panda-paw-L-light",
    leftPaw,
    -3.5, -5.0,
    15, 8,
    C.coalLight,
    0.22,
    3.0,
    {
      rotation: -12,
    },
  );

  // Two short toe separations at the actual distal end.
  // They must remain visible above the hind foot.

  for (let i = 0; i < 2; i++) {
    line(
      `panda-paw-L-toe-${i}`,
      leftPaw,
      -4.2 + i * 7.0,
      7.0,
      [
        cubic(-0.4, -2.5, 76, 0, 1.5),
        cubic(0.4, 0, 90, 1.5),
        cubic(0, 2.3, 110, 1.4, 0),
      ],
      C.coalDeep,
      W.fine,
      0.70,
    );
  }

  // ==========================================================
  // 23. Bamboo assembly
  //
  // Stem length is reduced from r4's 72 units to 58.
  //
  // Grip center = local x=0.
  // Exposed stem before the paw ≈ 15 units.
  // Exposed stem after the paw ≈ 15 units.
  //
  // The whole prop remains closer to the torso.
  // The leaves extend outward without occupying the face.
  // ==========================================================

  const bamboo = "panda-bamboo";

  // The rear finger is drawn first, behind the stalk.
  // This creates a real wrapping relationship.

  oval(
    "panda-grip-rear-finger",
    "panda-paw-R",
    -4.8, 3.7,
    22, 22,
    C.coal,
    {
      fill: blackFur(22, 22),

      stroke: stroke(
        W.inner,
        C.ink,
      ),
    },
  );

  // Cylindrical bamboo stalk.

  path(
    "panda-bamboo-stalk",
    bamboo,
    0, 0,
    [
      cubic(TIP, 0, 270, 2.3),

      cubic(
        TIP + 2.5,
        -4.2,
        0,
        2.0, 9.0,
      ),

      cubic(0, -4.4, 0, 10),

      cubic(
        STEM_END - 2.5,
        -4.6,
        0,
        9.0, 2.0,
      ),

      cubic(
        STEM_END,
        0,
        90,
        2.5,
      ),

      cubic(
        STEM_END - 2.5,
        4.6,
        180,
        2.0, 9.0,
      ),

      cubic(0, 4.4, 180, 10),

      cubic(
        TIP + 2.5,
        4.2,
        180,
        9.0, 2.0,
      ),
    ],
    {
      gradient: {
        type: "linear",

        start: {
          x: 0,
          y: -4.6,
        },

        end: {
          x: 0,
          y: 4.6,
        },

        stops: [
          {
            color: C.bambooTop,
            position: 0,
          },
          {
            color: C.bamboo,
            position: 0.42,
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
        1.05,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-tip",
    bamboo,
    TIP + 0.7, 0,
    3.0, 7.4,
    "#E1EAB3",
    {
      stroke: stroke(
        0.7,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-tip-core",
    bamboo,
    TIP + 0.7, 0,
    1.35, 3.9,
    "#A8C37B",
  );

  oval(
    "panda-bamboo-end",
    bamboo,
    STEM_END - 0.9, 0,
    3.4, 8.0,
    "#CDDEA0",
    {
      stroke: stroke(
        0.7,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-end-core",
    bamboo,
    STEM_END - 0.8, 0,
    1.4, 4.2,
    "#A1BE76",
  );

  // Two visible joints on opposite sides of the paw.
  // Avoid putting every joint underneath the grip.

  const bambooNodes = [
    -20,
    19,
  ];

  bambooNodes.forEach((x, i) => {
    path(
      `panda-bamboo-node-${i}`,
      bamboo,
      x, 0,
      [
        cubic(-1.7, -4.8, 0, 1.0),

        cubic(
          1.5, -4.7,
          88,
          1.0, 2.8,
        ),

        cubic(
          1.5, 4.7,
          92,
          2.8, 1.0,
        ),

        cubic(-1.7, 4.8, 180, 1.0),

        cubic(-2.1, 0, 270, 2.6),
      ],
      {
        gradient: gradient(
          C.bambooTop,
          C.bambooDeep,
          4,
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

  const highlightSegments: XY[] = [
    [-26, -23],
    [-17, -5],
    [5, 16],
    [22, 26],
  ];

  highlightSegments.forEach(
    ([a, b], i) => {
      line(
        `panda-bamboo-light-${i}`,
        bamboo,
        0, -2.1,
        [
          cubic(
            a, 0,
            0,
            0,
            (b - a) / 3,
          ),

          cubic(
            b, 0,
            0,
            (b - a) / 3,
            0,
          ),
        ],
        C.bambooLight,
        1.0,
        0.88,
      );
    },
  );

  // ==========================================================
  // 24. Compact bamboo foliage
  //
  // Four leaves instead of a large fan.
  // The foliage begins beyond the gripping paw.
  // No leaf can drift independently away from its branch.
  // ==========================================================

  type Leaf = {
    id: string;
    rotation: number;
    lag: number;
    amplitude: number;
  };

  const leaves: Leaf[] = [];

  function leaf(
    id: string,
    x: number,
    y: number,
    length: number,
    width: number,
    rotation: number,
    lag: number,
    amplitude: number,
  ): void {
    g(
      id,
      "panda-leaf-cluster",
      x,
      y,
      {
        rotation,
      },
    );

    leaves.push({
      id,
      rotation,
      lag,
      amplitude,
    });

    path(
      `${id}-blade`,
      id,
      0, 0,
      [
        cubic(
          0, 0,
          -12,
          0.25,
          length * 0.18,
        ),

        cubic(
          length * 0.40,
          -width * 0.47,
          0,
          length * 0.16,
        ),

        cubic(
          length,
          0,
          0,
          0,
        ),

        cubic(
          length * 0.49,
          width * 0.48,
          180,
          length * 0.17,
          length * 0.15,
        ),
      ],
      {
        gradient: {
          type: "linear",

          start: {
            x: length * 0.18,
            y: -width * 0.55,
          },

          end: {
            x: length * 0.65,
            y: width * 0.55,
          },

          stops: [
            {
              color: C.leafTop,
              position: 0,
            },

            {
              color: C.leaf,
              position: 0.44,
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
          0.85,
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
          0.15,
          0,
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
      0.73,
      0.80,
    );

    line(
      `${id}-light`,
      id,
      0, 0,
      [
        cubic(
          length * 0.17,
          -width * 0.15,
          -15,
          0,
          length * 0.09,
        ),

        cubic(
          length * 0.42,
          -width * 0.31,
          0,
          length * 0.10,
        ),

        cubic(
          length * 0.67,
          -width * 0.16,
          15,
          length * 0.10,
          0,
        ),
      ],
      C.vein,
      W.fine,
      0.48,
    );
  }

  line(
    "panda-bamboo-twig-upper",
    "panda-leaf-cluster",
    0, 0,
    [
      cubic(0, 0, -63, 0, 3.0),
      cubic(3, -6, -48, 3.0),
      cubic(7, -10, -30, 3.0, 0),
    ],
    C.bambooInk,
    1.3,
  );

  leaf(
    "panda-leaf-upper-a",
    7, -10,
    23, 9.5,
    -82,
    5,
    8.0,
  );

  leaf(
    "panda-leaf-upper-b",
    3, -6,
    22, 10,
    -35,
    7,
    -6.0,
  );

  line(
    "panda-bamboo-twig-lower",
    "panda-leaf-cluster",
    3, 0,
    [
      cubic(0, 0, 58, 0, 2.8),
      cubic(3, 6, 42, 2.8),
      cubic(7, 8, 20, 2.8, 0),
    ],
    C.bambooInk,
    1.25,
  );

  leaf(
    "panda-leaf-lower-a",
    10, 8,
    18, 8.5,
    20,
    4,
    -6.2,
  );

  leaf(
    "panda-leaf-lower-b",
    6, 6,
    17, 7.8,
    78,
    6,
    5.0,
  );

  // ==========================================================
  // 25. Front gripping paw
  //
  // All of these shapes are children of panda-paw-R,
  // whose parent is panda-grip-R.
  //
  // They are never independently translated or rotated.
  //
  // Draw order:
  // rear finger -> bamboo -> front paw -> thumb -> creases.
  //
  // This is an explicit wrapping relationship.
  // ==========================================================

  const rightPaw = "panda-paw-R";

  const rightPawPoints: Point[] = [
    cubic(-2, -13.5, 0, 7.5),

    cubic(
      11.0, -8.0,
      63,
      6.6, 6.4,
    ),

    cubic(
      13.8, 3.3,
      108,
      6.0, 6.0,
    ),

    cubic(
      5.8, 12.9,
      158,
      6.2, 6.2,
    ),

    cubic(
      -7.9, 12.0,
      220,
      6.5, 5.9,
    ),

    cubic(
      -13.6, 2.0,
      267,
      6.3, 6.3,
    ),

    cubic(
      -11.8, -7.8,
      317,
      5.4, 5.8,
    ),
  ];

  path(
    "panda-paw-R-front",
    rightPaw,
    0, 0,
    rightPawPoints,
    blackFur(28, 27),
    {
      stroke: stroke(
        W.inner,
        C.ink,
      ),
    },
  );

  // A small thumb reaches across the stalk near the
  // negative-X edge of the paw.

  path(
    "panda-paw-R-thumb",
    rightPaw,
    0, 0,
    [
      cubic(
        -13.3, -1.1,
        -94,
        3.0, 3.4,
      ),

      cubic(
        -10.8, -9.2,
        -28,
        3.4, 3.7,
      ),

      cubic(
        -4.1, -8.1,
        62,
        3.6, 3.8,
      ),

      cubic(
        -3.6, 0.2,
        111,
        3.8, 3.6,
      ),

      cubic(
        -8.4, 4.2,
        188,
        3.4, 3.2,
      ),
    ],
    {
      gradient: gradient(
        "#60646A",
        "#30343A",
        12,
        15,
        "#45494F",
      ),
    },
    {
      stroke: stroke(
        0.8,
        C.coalShadow,
      ),
    },
  );

  line(
    "panda-paw-R-thumb-fold",
    rightPaw,
    0, 0,
    [
      cubic(-5.2, -7, 72, 0, 2.7),

      cubic(
        -3.6, -1,
        95,
        2.7,
      ),

      cubic(-6.3, 4.5, 136, 2.5, 0),
    ],
    C.coalDeep,
    0.9,
    0.76,
  );

  // Toe curves follow the rounded paw surface.
  // No human glove outline.

  for (let i = 0; i < 2; i++) {
    line(
      `panda-paw-R-toe-${i}`,
      rightPaw,
      5.1 + i * 4.0,
      1.4,
      [
        cubic(-1, -4.0, 65, 0, 1.9),

        cubic(
          0.5, 0,
          90,
          1.8,
        ),

        cubic(-0.4, 3.8, 120, 1.6, 0),
      ],
      C.coalDeep,
      W.fine,
      0.70,
    );
  }

  softOval(
    "panda-paw-R-light",
    rightPaw,
    -0.8, -8.4,
    16, 7,
    C.coalLight,
    0.27,
    3.2,
    {
      rotation: -9,
      clipBy: "panda-paw-R-front",
    },
  );

  line(
    "panda-paw-R-rim-light",
    rightPaw,
    0, 0,
    [
      cubic(-1.5, -10.5, 0, 0, 3.2),
      cubic(5.5, -9, 28, 3.2),
      cubic(9.5, -5, 52, 2.6, 0),
    ],
    C.coalLight,
    1.1,
    0.47,
  );

  // ==========================================================
  // 26. Mouth contact occlusion
  //
  // The stalk's edible end is solved from the actual
  // animated mouth coordinate.
  //
  // A short foreground lip restores the overlap at contact.
  // The cut-face highlight disappears while it is inside
  // the mouth, but the rest of the stalk remains visible.
  // ==========================================================

  const contact = (
    f: number,
  ): number =>
    smootherstep(
      (
        clamp(lift(f), 0, 1) -
        0.88
      ) / 0.12,
    );

  line(
    "panda-contact-lip",
    "panda-jaw",
    0, 0,
    [
      cubic(4.0, -0.3, 0, 0, 2.0),

      cubic(
        7.7, 0.5,
        32,
        2.0, 1.8,
      ),

      cubic(9.4, 3.2, 85, 1.8, 0),
    ],
    C.mouthDeep,
    1.35,
    0,
  );

  tr(
    "panda-contact-lip",
    "opacity",
    (f) =>
      contact(f) *
      (
        0.58 +
        0.36 * bite(f)
      ),
  );

  tr(
    "panda-bamboo-tip",
    "opacity",
    (f) =>
      1 - 0.96 * contact(f),
  );

  tr(
    "panda-bamboo-tip-core",
    "opacity",
    (f) =>
      1 - contact(f),
  );

  // ==========================================================
  // 27. Main pose tracks
  //
  // No bamboo or right-paw transform tracks are generated.
  // Only their common parent is animated.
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
    "panda-jaw",
    jawPose,
  );

  animatePose(
    "panda-paw-L",
    leftPawPose,
  );

  animatePose(
    "panda-grip-R",
    gripPose,
  );

  // ==========================================================
  // 28. Weight-dependent shadow
  // ==========================================================

  tr(
    "panda-shadow",
    "x",
    (f) =>
      3.1 * rock(f),
    0.005,
  );

  tr(
    "panda-shadow",
    "scaleX",
    (f) =>
      1 +
      0.045 * Math.abs(rock(f)) +
      0.055 * squash(f),
    0.0005,
  );

  tr(
    "panda-shadow",
    "scaleY",
    (f) =>
      1 + 0.055 * squash(f),
    0.0005,
  );

  // ==========================================================
  // 29. Ear and tail inertia
  //
  // The delayed difference between body poses produces
  // follow-through rather than independent oscillation.
  // ==========================================================

  for (const [suffix, side] of SIDES) {
    const ear = `panda-ear-${suffix}`;

    const lag =
      side < 0 ? 5 : 7;

    tr(
      ear,
      "rotation",
      (f) =>
        side * 7 +
        11.0 *
          (
            rock(f - lag) -
            rock(f)
          ) +
        side * 2.0 *
          impulse(f - lag),
      0.012,
    );

    tr(
      ear,
      "scaleX",
      (f) =>
        1 +
        0.025 * squash(f - lag),
      0.0005,
    );

    tr(
      ear,
      "scaleY",
      (f) =>
        1 -
        0.038 * squash(f - lag),
      0.0005,
    );

    tr(
      ear,
      "y",
      (f) =>
        -46 +
        1.1 * squash(f - lag),
      0.005,
    );
  }

  tr(
    "panda-tail",
    "rotation",
    (f) =>
      -5.5 * rock(f - 7) +
      4.2 *
        (
          rock(f - 7) -
          rock(f)
        ),
    0.012,
  );

  tr(
    "panda-tail",
    "scaleY",
    (f) =>
      1 -
      0.05 * squash(f - 5),
    0.0005,
  );

  // ==========================================================
  // 30. Nose reaction
  // ==========================================================

  tr(
    "panda-nose",
    "scaleX",
    (f) =>
      1 + 0.026 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose",
    "scaleY",
    (f) =>
      1 - 0.025 * bite(f),
    0.0005,
  );

  tr(
    "panda-nose-light",
    "scaleX",
    (f) =>
      1 + 0.026 * bite(f),
    0.0005,
  );

  // ==========================================================
  // 31. Leaf follow-through
  //
  // Branch rotation and leaf rotation are local.
  // Their origins remain attached to the rigid bamboo.
  //
  // Blade, vein and highlight are in the same leaf group.
  // No independent vertex motion can separate their details.
  // ==========================================================

  tr(
    "panda-leaf-cluster",
    "rotation",
    (f) =>
      6.0 * impulse(f - 4) +
      11.0 *
        (
          lift(f - 4) -
          lift(f)
        ),
    0.012,
  );

  for (const leaf of leaves) {
    const motion = (
      f: number,
    ): number =>
      impulse(f - leaf.lag);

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
        0.055 * Math.abs(motion(f)),
      0.0005,
    );

    tr(
      leaf.id,
      "scaleX",
      (f) =>
        1 +
        0.018 * Math.abs(motion(f)),
      0.0005,
    );
  }

  // ==========================================================
  // 32. A restrained bite fragment
  //
  // Brief contact accent, only during the two bites.
  // The crumb starts at the solved mouth contact point.
  // ==========================================================

  g(
    "panda-bite-fleck",
    "panda-body",
    0, 0,
    {
      opacity: 0,
    },
  );

  path(
    "panda-bite-fleck-shape",
    "panda-bite-fleck",
    0, 0,
    [
      cubic(-1.9, 0, -40, 0.8),
      cubic(0, -1.3, 0, 1.0),
      cubic(2.1, 0, 85, 0.8),
      cubic(0, 1.3, 180, 1.0),
    ],
    {
      color: C.bambooTop,
    },
  );

  type Fleck = {
    x: number;
    y: number;
    rotation: number;
    scale: number;
    opacity: number;
  };

  function fleckPose(f: number): Fleck {
    let start = -1;

    for (const s of [77, 195]) {
      if (f >= s && f <= s + 13) {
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
      (f - start) / 13,
      0,
      1,
    );

    const p = mouthContact(start);

    return {
      x: p[0] + 9 * u,

      y:
        p[1] -
        5.0 * u +
        9.0 * u * u,

      rotation: 80 * u,

      scale:
        0.8 - 0.3 * u,

      opacity:
        0.75 *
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
    0.005,
  );

  tr(
    "panda-bite-fleck",
    "y",
    (f) => fleckPose(f).y,
    0.005,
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
  );

  tr(
    "panda-bite-fleck",
    "scaleY",
    (f) => fleckPose(f).scale,
  );

  tr(
    "panda-bite-fleck",
    "opacity",
    (f) => fleckPose(f).opacity,
  );

  // ==========================================================
  // 33. Structural grip validation
  //
  // The bamboo and right paw must remain static siblings
  // under the same moving grip node.
  //
  // This invariant prevents the primary r4 regression.
  // ==========================================================

  const bambooGroup =
    groupMap.get("panda-bamboo");

  const rightPawGroup =
    groupMap.get("panda-paw-R");

  if (
    !bambooGroup ||
    !rightPawGroup ||
    bambooGroup.parent !== "panda-grip-R" ||
    rightPawGroup.parent !== "panda-grip-R"
  ) {
    throw new Error(
      "Panda r5: bamboo and paw must share grip parent",
    );
  }

  for (const group of [
    bambooGroup,
    rightPawGroup,
  ]) {
    if (
      group.x !== 0 ||
      group.y !== 0 ||
      (group.rotation ?? 0) !== 0 ||
      (group.scaleX ?? 1) !== 1 ||
      (group.scaleY ?? 1) !== 1
    ) {
      throw new Error(
        `Panda r5: non-identity grip child ${group.id}`,
      );
    }
  }

  const rigidProperties = new Set<Property>([
    "x",
    "y",
    "rotation",
    "scaleX",
    "scaleY",
  ]);

  for (const track of tracks) {
    if (
      (
        track.target === "panda-bamboo" ||
        track.target === "panda-paw-R"
      ) &&
      rigidProperties.has(track.property)
    ) {
      throw new Error(
        "Panda r5: independent rigid grip animation",
      );
    }
  }

  // Check the continuous procedural contact solver
  // throughout both contact plateaus.
  //
  // This checks scene-space geometry, not runtime pixels.

  for (
    let f = 0;
    f <= END;
    f += 0.25
  ) {
    if (lift(f) < 0.999999) continue;

    const p = transform(
      [TIP, 0],
      gripPose(f),
    );

    const target =
      mouthContact(f);

    const error = Math.hypot(
      p[0] - target[0],
      p[1] - target[1],
    );

    if (error > 0.002) {
      throw new Error(
        `Panda r5: mouth contact error at ${f}`,
      );
    }
  }

  // ==========================================================
  // 34. Static pose synchronization
  //
  // All animated group/shape transforms are initialized
  // to their exact frame-zero values.
  //
  // Vertex base geometry was already synchronized by
  // animateContour().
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
  // 35. Geometry validation
  // ==========================================================

  const validParents = new Set<string>([
    "root",
    ...groups.map((g) => g.id),
    ...(scene.bones ?? []).map((b) => b.id),
  ]);

  function finite(
    v: number | undefined,
    label: string,
  ): void {
    if (
      v !== undefined &&
      !Number.isFinite(v)
    ) {
      throw new Error(
        `Panda r5: non-finite ${label}`,
      );
    }
  }

  function positive(
    v: number | undefined,
    label: string,
  ): void {
    finite(v, label);

    if (v !== undefined && v <= 0) {
      throw new Error(
        `Panda r5: invalid positive value ${label}`,
      );
    }
  }

  function validateNode(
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

    finite(
      node.opacity,
      `${node.id}.opacity`,
    );

    if (
      node.opacity !== undefined &&
      (
        node.opacity < 0 ||
        node.opacity > 1
      )
    ) {
      throw new Error(
        `Panda r5: invalid opacity ${node.id}`,
      );
    }

    if (
      node.parent &&
      !validParents.has(node.parent)
    ) {
      throw new Error(
        `Panda r5: invalid parent ${node.id}`,
      );
    }

    if (node.parent === node.id) {
      throw new Error(
        `Panda r5: cyclic parent ${node.id}`,
      );
    }

    if (
      node.clipBy &&
      !shapeMap.has(node.clipBy)
    ) {
      throw new Error(
        `Panda r5: missing clip ${node.id}`,
      );
    }
  }

  for (const group of groupMap.values()) {
    validateNode(group);
  }

  for (const shape of shapeMap.values()) {
    validateNode(shape);

    if (shape.stroke) {
      positive(
        shape.stroke.thickness,
        `${shape.id}.stroke.thickness`,
      );
    }

    const fill = shape.fill;

    if (fill?.feather) {
      const feather = fill.feather;

      finite(
        feather.strength,
        `${shape.id}.feather.strength`,
      );

      finite(
        feather.offsetX,
        `${shape.id}.feather.offsetX`,
      );

      finite(
        feather.offsetY,
        `${shape.id}.feather.offsetY`,
      );

      if (
        feather.strength !== undefined &&
        feather.strength < 0
      ) {
        throw new Error(
          `Panda r5: negative feather ${shape.id}`,
        );
      }
    }

    if (fill?.gradient) {
      const grad = fill.gradient;

      if (grad.stops.length < 2) {
        throw new Error(
          `Panda r5: insufficient gradient stops ${shape.id}`,
        );
      }

      if (grad.start) {
        finite(
          grad.start.x,
          `${shape.id}.gradient.start.x`,
        );

        finite(
          grad.start.y,
          `${shape.id}.gradient.start.y`,
        );
      }

      if (grad.end) {
        finite(
          grad.end.x,
          `${shape.id}.gradient.end.x`,
        );

        finite(
          grad.end.y,
          `${shape.id}.gradient.end.y`,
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
            `Panda r5: invalid gradient ${shape.id}`,
          );
        }

        previous = p;
      }
    }

    if (shape.type === "ellipse") {
      if (
        shape.width === undefined ||
        shape.height === undefined
      ) {
        throw new Error(
          `Panda r5: missing ellipse size ${shape.id}`,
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
      shape.closed === false ? 2 : 3;

    if (
      !shape.points ||
      shape.points.length < minimum
    ) {
      throw new Error(
        `Panda r5: incomplete path ${shape.id}`,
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
        p.radius !== undefined ||
        p.cubic.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r5: invalid cubic ${shape.id}`,
        );
      }

      finite(
        p.cubic.rotation,
        `${shape.id}.cubic.rotation`,
      );

      const [a, b] = handleLengths(p);

      if (
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a < 0 ||
        b < 0
      ) {
        throw new Error(
          `Panda r5: invalid handle ${shape.id}`,
        );
      }
    }
  }

  // ==========================================================
  // 36. Animation validation
  //
  // Match the actual writer vertex classification.
  // Never emit inDistance/outDistance for mirrored vertices.
  // ==========================================================

  const mirroredProperties =
    new Set<Property>([
      "x",
      "y",
      "rotation",
      "distance",
    ]);

  const asymmetricProperties =
    new Set<Property>([
      "x",
      "y",
      "rotation",
      "inDistance",
      "outDistance",
    ]);

  const usedTracks = new Set<string>();

  for (const track of tracks) {
    const identity =
      `${track.target}:${track.property}`;

    if (usedTracks.has(identity)) {
      throw new Error(
        `Panda r5: duplicate track ${identity}`,
      );
    }

    usedTracks.add(identity);

    if (track.target.includes("#")) {
      const match =
        /^(.+)#p0_(\d+)$/.exec(
          track.target,
        );

      if (!match) {
        throw new Error(
          `Panda r5: invalid vertex ${track.target}`,
        );
      }

      const p =
        shapeMap.get(
          match[1]!,
        )?.points?.[
          Number(match[2])
        ];

      if (
        !p?.cubic ||
        p.cubic.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r5: missing cubic ${track.target}`,
        );
      }

      const allowed =
        isMirrored(p)
          ? mirroredProperties
          : asymmetricProperties;

      if (!allowed.has(track.property)) {
        throw new Error(
          `Panda r5: unsupported property ${identity}`,
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(
        `Panda r5: unknown target ${identity}`,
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
        `Panda r5: discontinuous loop ${identity}`,
      );
    }

    let previousFrame = -1;

    for (const key of keys) {
      const v = key.value;

      if (
        !Number.isInteger(key.frame) ||
        key.frame <= previousFrame ||
        key.frame < 0 ||
        key.frame > duration ||
        v === undefined ||
        !Number.isFinite(v)
      ) {
        throw new Error(
          `Panda r5: invalid keyframe ${identity}`,
        );
      }

      previousFrame = key.frame;

      if (
        track.property === "opacity" &&
        (v < 0 || v > 1)
      ) {
        throw new Error(
          `Panda r5: invalid opacity ${identity}`,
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
          `Panda r5: invalid scale ${identity}`,
        );
      }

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
          `Panda r5: negative handle ${identity}`,
        );
      }
    }
  }

  // ==========================================================
  // 37. Register idle animation
  //
  // Existing public contract remains unchanged.
  //
  // r5 visual targets:
  // - Both eyes remain unobstructed.
  // - Bamboo is visible on both sides of the gripping paw.
  // - Right paw and bamboo cannot drift independently.
  // - Left paw is readable above the hind foot.
  // - The body visibly rolls from anticipation into a bite.
  // - Head and ears follow with a controlled delay.
  // - Feet remain grounded.
  // - Blinks use actual aperture clipping.
  // - Two distinct bites and a continuous return to idle.
  //
  // Final visual scoring requires runtime rendering.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
