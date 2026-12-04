// src/chars/panda.ts
//
// Bamboo Panda r6
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
// Base commit: 4a9ef11
// Base blob: f3fc04c47b92b4ab0ba8ef79e725bd18050cb1e9
//
// r6:
// - Larger, thicker bamboo with readable exposed segments.
// - Preserve rigid bamboo/paw attachment.
// - Coordinated pelvis, torso and hind-foot weight transfer.
// - Grounded loaded foot and lightly lifted unloaded foot.
// - Volumetric belly shading and chest contact shadow.
// - Cleaner wrist overlaps.
// - Stronger chewing performance.
// - Preserve cubic head silhouette and clipped eyelid aperture.
//
// Self-contained.
// 60 fps, 240–300 frames.
// No detached vertex animation.
//
// Runtime rendering and compilation require verification.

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

type Key = [
  frame: number,
  value: number,
  easing?: "smooth" | "in" | "out" | "linear" | "hold",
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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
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
        t = u === 1 ? 1 : 0;
        break;
      case "in":
        t = u * u * u;
        break;
      case "out":
        t = 1 - Math.pow(1 - u, 3);
        break;
      default:
        t = smootherstep(u);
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

function transform(p: XY, pose: Pose): XY {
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
  const n = Math.hypot(x, y);

  return n > 1e-8
    ? [x / n, y / n]
    : [1, 0];
}

function unwrap(angle: number, reference: number): number {
  let a = angle;

  while (a - reference > 180) a -= 360;
  while (a - reference < -180) a += 360;

  return a;
}

function cubic(
  x: number,
  y: number,
  rotation: number,
  incoming: number,
  outgoing = incoming,
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance: incoming,
      outDistance: outgoing,
    },
  };
}

function ellipsePath(rx: number, ry: number): Point[] {
  return [
    cubic(0, -ry, 0, rx * K),
    cubic(rx, 0, 90, ry * K),
    cubic(0, ry, 180, rx * K),
    cubic(-rx, 0, 270, ry * K),
  ];
}

function handles(p: Point): XY {
  const c = p.cubic!;

  return [
    c.inDistance ?? c.distance ?? 0,
    c.outDistance ?? c.distance ?? 0,
  ];
}

function mirrored(p: Point): boolean {
  const [a, b] = handles(p);
  return a === b;
}

function mirror(points: Point[], side: number): Point[] {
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

function smooth(
  anchors: XY[],
  tension = 0.34,
  closed = true,
): Point[] {
  const n = anchors.length;

  return anchors.map(([x, y], i) => {
    const a = anchors[
      closed
        ? (i + n - 1) % n
        : Math.max(0, i - 1)
    ]!;

    const b = anchors[
      closed
        ? (i + 1) % n
        : Math.min(n - 1, i + 1)
    ]!;

    const ax = x - a[0];
    const ay = y - a[1];
    const bx = b[0] - x;
    const by = b[1] - y;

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
      tx = b[0] - a[0];
      ty = b[1] - a[1];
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

function asymmetricPath(points: Point[]): Point[] {
  return points.map((p) => {
    const [a, b] = handles(p);

    const d = Math.max(
      0.15,
      (a + b) * 0.5,
    );

    return cubic(
      p.x,
      p.y,
      p.cubic!.rotation,
      d * 0.94,
      d * 1.06,
    );
  });
}

function linear(
  start: XY,
  end: XY,
  stops: Array<[number, string]>,
): Gradient {
  return {
    type: "linear",
    start: { x: start[0], y: start[1] },
    end: { x: end[0], y: end[1] },
    stops: stops.map(([position, color]) => ({
      position,
      color,
    })),
  };
}

function radial(
  center: XY,
  radius: number,
  stops: Array<[number, string]>,
): Gradient {
  return {
    type: "radial",
    start: {
      x: center[0],
      y: center[1],
    },
    end: {
      x: center[0] + radius,
      y: center[1],
    },
    stops: stops.map(([position, color]) => ({
      position,
      color,
    })),
  };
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

  const SIDES = [
    ["L", -1],
    ["R", 1],
  ] as const;

  // ========================================================
  // 01. Material palette
  //
  // Warm key light from upper left.
  // Cool reflected light from lower right.
  // Chest and belly shadows have different temperatures.
  // ========================================================

  const C = {
    ink: dark ? "#747D86" : "#383B40",
    detail: "#292C31",

    coalLight: "#696F76",
    coalTop: "#52565D",
    coal: "#383C43",
    coalMid: "#30343A",
    coalDeep: "#22262C",

    ivoryTop: "#FFFFFA",
    ivory: "#FCF8EF",
    ivoryMid: "#F2EFE5",
    ivoryShade: "#D6DBD9",
    ivoryDeep: "#BCC7C8",

    bellyLight: "#FFFDF3",
    bellyMid: "#F3EFE3",
    bellySide: "#D9DEDA",
    bellyDeep: "#BAC6C7",

    chestShadow: "#9DAAAC",
    contactShadow: "#8C999E",

    earTop: "#9E8B90",
    ear: "#786971",
    earDeep: "#59515A",

    blushTop: "#F5D0C5",
    blush: "#E5A59D",
    blushDeep: "#D58B8B",

    padTop: "#D8C0C0",
    pad: "#BDA4AC",
    padDeep: "#9A8491",

    sclera: "#FFFDF8",
    scleraShade: "#E6DFD4",

    irisTop: "#48362D",
    iris: "#79543B",
    irisLight: "#C09662",
    pupil: "#1C1F24",

    noseTop: "#63676D",
    nose: "#272A30",

    mouth: "#593440",
    mouthDeep: "#312129",
    tongue: "#D88998",
    tongueTop: "#F0B1B8",

    bambooInk: dark ? "#83A974" : "#43694A",
    bambooTop: "#D0E8A3",
    bambooLight: "#B6D98C",
    bamboo: "#84B76A",
    bambooDeep: "#477E4E",
    bambooDark: "#356843",
    bambooGlint: "#E8F0C0",

    leafTop: "#BCDDA0",
    leaf: "#76AC62",
    leafDeep: "#3C7950",
    leafVein: "#DCEAB3",

    ground: dark ? "#09131D" : "#697774",
  };

  const W = {
    outer: 1.8,
    inner: 1.1,
    detail: 1.0,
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

  function whiteFur(w: number, h: number): Fill {
    return {
      gradient: linear(
        [-w * 0.28, -h * 0.48],
        [w * 0.32, h * 0.50],
        [
          [0, C.ivoryTop],
          [0.52, C.ivory],
          [0.81, C.ivoryShade],
          [1, C.ivoryDeep],
        ],
      ),
    };
  }

  function blackFur(w: number, h: number): Fill {
    return {
      gradient: linear(
        [-w * 0.30, -h * 0.48],
        [w * 0.30, h * 0.48],
        [
          [0, C.coalTop],
          [0.45, C.coal],
          [1, C.coalDeep],
        ],
      ),
    };
  }

  function twoTone(
    a: string,
    b: string,
    w: number,
    h: number,
  ): Fill {
    return {
      gradient: linear(
        [-w * 0.3, -h * 0.5],
        [w * 0.3, h * 0.5],
        [
          [0, a],
          [1, b],
        ],
      ),
    };
  }

  // ========================================================
  // 02. Scene helpers
  // ========================================================

  const groupMap = new Map<string, Group>();
  const shapeMap = new Map<string, ShapeSpec>();

  const ids = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id),
  ]);

  let z = 1;

  for (let i = 0; i < shapes.length; i++) {
    z = Math.max(z, (shapes[i]!.z ?? i) + 1);
  }

  function reserve(id: string): void {
    if (ids.has(id)) {
      throw new Error(`Panda r6: duplicate id ${id}`);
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
          feather: { strength: feather },
        },
        ...extra,
      },
    );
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

  // ========================================================
  // 03. Animation sampling
  //
  // Sample the continuous pose functions.
  // Compact with an explicit interpolation-error tolerance.
  // Synchronize every static transform to frame zero.
  // ========================================================

  function compact(
    values: number[],
    tolerance: number,
  ): number[] {
    const keep = new Set<number>([0, duration]);

    function visit(a: number, b: number): void {
      if (b <= a + 1) return;

      let error = tolerance;
      let index = -1;

      for (let i = a + 1; i < b; i++) {
        const estimate = lerp(
          values[a]!,
          values[b]!,
          (i - a) / (b - a),
        );

        const d = Math.abs(values[i]! - estimate);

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

    return [...keep].sort((a, b) => a - b);
  }

  function trackValues(
    target: string,
    property: Property,
    values: number[],
    tolerance = 0.001,
  ): void {
    if (values.length !== duration + 1) {
      throw new Error(
        `Panda r6: invalid sample count ${target}`,
      );
    }

    values[duration] = values[0]!;

    if (values.some((v) => !Number.isFinite(v))) {
      throw new Error(
        `Panda r6: non-finite ${target}:${property}`,
      );
    }

    if (
      values.every(
        (v) => Math.abs(v - values[0]!) < 1e-8,
      )
    ) {
      return;
    }

    tracks.push({
      target,
      property,
      keyframes: compact(values, tolerance).map(
        (frame) => ({
          frame,
          value: values[frame]!,
          easing: "linear",
        }),
      ),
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

    const node =
      groupMap.get(target) ??
      shapeMap.get(target);

    if (node) {
      const v = values[0]!;

      switch (property) {
        case "x":
          node.x = v;
          break;
        case "y":
          node.y = v;
          break;
        case "rotation":
          node.rotation = v;
          break;
        case "scaleX":
          node.scaleX = v;
          break;
        case "scaleY":
          node.scaleY = v;
          break;
        case "opacity":
          node.opacity = v;
          break;
      }
    }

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
    if (!groupMap.has(id)) {
      throw new Error(`Panda r6: missing group ${id}`);
    }

    tr(id, "x", (f) => fn(f).x, 0.004);
    tr(id, "y", (f) => fn(f).y, 0.004);

    tr(
      id,
      "rotation",
      (f) => fn(f).rotation,
      0.01,
    );

    tr(id, "scaleX", (f) => fn(f).sx, 0.0005);
    tr(id, "scaleY", (f) => fn(f).sy, 0.0005);
  }

  function animateContour(
    id: string,
    geometry: (frame: number) => Point[],
  ): void {
    const shape = shapeMap.get(id);

    if (!shape?.points) {
      throw new Error(`Panda r6: missing path ${id}`);
    }

    const frames = Array.from(
      { length: duration + 1 },
      (_, f) => geometry(f * END / duration),
    );

    frames[duration] = frames[0]!;

    shape.points = frames[0]!;

    const base = shape.points;

    if (frames.some((p) => p.length !== base.length)) {
      throw new Error(`Panda r6: topology change ${id}`);
    }

    for (let i = 0; i < base.length; i++) {
      const p = base[i]!;
      const target = `${id}#p0_${i}`;

      if (
        !p.cubic ||
        p.cubic.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r6: unsupported vertex ${target}`,
        );
      }

      const symmetric = mirrored(p);

      const angles: number[] = [];
      const incoming: number[] = [];
      const outgoing: number[] = [];

      let reference = p.cubic.rotation;

      for (const frame of frames) {
        const v = frame[i]!;
        const c = v.cubic!;

        const a = unwrap(c.rotation, reference);

        reference = a;
        angles.push(a);

        const [di, dout] = handles(v);

        if (
          symmetric &&
          Math.abs(di - dout) > 1e-7
        ) {
          throw new Error(
            `Panda r6: mirrored handle mismatch ${target}`,
          );
        }

        incoming.push(di);
        outgoing.push(dout);
      }

      trackValues(
        target,
        "x",
        frames.map((pts) => pts[i]!.x),
        0.004,
      );

      trackValues(
        target,
        "y",
        frames.map((pts) => pts[i]!.y),
        0.004,
      );

      trackValues(
        target,
        "rotation",
        angles,
        0.01,
      );

      if (symmetric) {
        trackValues(
          target,
          "distance",
          incoming,
          0.004,
        );
      } else {
        trackValues(
          target,
          "inDistance",
          incoming,
          0.004,
        );

        trackValues(
          target,
          "outDistance",
          outgoing,
          0.004,
        );
      }
    }
  }

  // ========================================================
  // 04. Acting timeline
  //
  // f18  : initial pose / slight leftward loading.
  // f35  : gaze anticipation.
  // f44  : seated compression.
  // f68  : lift bamboo / extend torso.
  // f72  : first visible bite.
  // f80  : settle onto right foot.
  // f145 : relaxed leftward rocking and swallow.
  // f188 : second bite.
  // f216 : contented chewing.
  // f288 : seamless return.
  // ========================================================

  const rockKeys: Key[] = [
    [0, 0],
    [18, -0.20],
    [35, -0.48],
    [43, -0.62],
    [57, 0.30, "out"],
    [68, 0.92],
    [76, 1.00],
    [91, 0.62],
    [110, 0.27],
    [128, 0.05],
    [145, -0.83],
    [159, -0.54],
    [171, -0.30],
    [183, 0.55],
    [195, 0.86],
    [214, 0.39],
    [232, -0.20],
    [250, -0.12],
    [270, 0],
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
    [58, -0.50],
    [68, -0.65],
    [77, 0.42],
    [91, 0.23],
    [110, 0.36],
    [128, 0.10],
    [145, 0.76],
    [157, -0.23],
    [171, 0.25],
    [186, -0.50],
    [196, 0.56],
    [214, 0.23],
    [232, 0.40],
    [250, -0.10],
    [270, 0],
    [END, 0],
  ];

  const chewKeys: Key[] = [
    [0, 0],
    [53, 0],
    [62, 0.44],
    [68, 1],
    [72, 0.72, "in"],
    [78, -0.78, "out"],

    [86, 0.30, "in"],
    [93, -0.74, "out"],

    [103, 0.26, "in"],
    [110, -0.62, "out"],

    [120, 0.14],
    [127, -0.32],
    [138, 0],

    [175, 0],
    [182, 0.42],
    [188, 0.96, "in"],
    [196, -0.78, "out"],

    [205, 0.34, "in"],
    [213, -0.66, "out"],

    [223, 0.23, "in"],
    [231, -0.46, "out"],

    [241, 0.12],
    [252, 0],
    [END, 0],
  ];

  const joyKeys: Key[] = [
    [0, 0.14],
    [28, 0.14],
    [57, 0.26],
    [80, 0.42],
    [107, 0.62],
    [140, 0.86],
    [161, 0.34],
    [185, 0.48],
    [205, 0.88],
    [224, 1],
    [245, 0.46],
    [270, 0.14],
    [END, 0.14],
  ];

  const gazeKeys: Key[] = [
    [0, 0],
    [22, 0],
    [33, 1, "out"],
    [66, 1],
    [87, 0.60],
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
    [150, 0, "out"],
    [161, 1],

    [204, 1],
    [211, 0, "hold"],
    [219, 0, "out"],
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

  const joy = (f: number): number =>
    at(joyKeys, f);

  const gaze = (f: number): number =>
    at(gazeKeys, f);

  const impulse = (f: number): number =>
    at(impulseKeys, f);

  const opening = (f: number): number =>
    Math.max(0, at(chewKeys, f));

  const bite = (f: number): number =>
    clamp(-at(chewKeys, f) / 0.78, 0, 1);

  const reach = (f: number): number =>
    smootherstep(clamp(lift(f), 0, 1));

  const breath = (f: number): number =>
    0.5 - 0.5 * Math.cos(4 * Math.PI * f / END);

  // ========================================================
  // 05. Pelvis and support mechanics
  //
  // r5's feet moved only ~0.9 units.
  //
  // r6 uses a shared pelvis trajectory:
  // - Up to 8.5 units of lateral displacement.
  // - Seated compression and release.
  // - Loaded foot rolls and spreads.
  // - Unloaded foot follows with a small lift.
  //
  // The two feet remain separate root-space objects so that
  // their floor contact can be solved independently.
  // ========================================================

  const FLOOR = 105.5;
  const FOOT_RX = 25.7;
  const FOOT_RY = 24.0;

  function pelvisX(f: number): number {
    return (
      8.5 * rock(f - 2) +
      1.2 * (
        rock(f) -
        rock(f - 5)
      )
    );
  }

  function pelvisY(f: number): number {
    return (
      81.0 +
      2.0 * squash(f) +
      0.8 * Math.abs(rock(f))
    );
  }

  function load(
    side: number,
    f: number,
  ): number {
    return clamp(
      side * rock(f - 1),
      -1,
      1,
    );
  }

  function bodyPose(f: number): Pose {
    const r = rock(f);
    const q = squash(f);
    const b = breath(f);

    const angle = 5.5 * r;

    const sx =
      1 +
      0.050 * q +
      0.010 * b;

    const sy =
      1 -
      0.055 * q +
      0.012 * b;

    const offset = rotate(
      0,
      -39 * sy,
      angle,
    );

    return {
      x: pelvisX(f) + offset[0],
      y: pelvisY(f) + offset[1],
      rotation: angle,
      sx,
      sy,
    };
  }

  function headPose(f: number): Pose {
    const r = rock(f - 4);
    const q = squash(f - 3);
    const l = lift(f - 2);

    return {
      x: 1.2 * r + 0.8 * l,

      y:
        -77 -
        2.0 * l +
        2.2 * q +
        0.85 * bite(f),

      rotation:
        -3.8 * r +
        1.4 * l +
        1.4 * bite(f),

      sx:
        1 +
        0.018 * q +
        0.016 * bite(f),

      sy:
        1 -
        0.018 * q -
        0.012 * bite(f),
    };
  }

  function footPose(
    side: number,
    f: number,
  ): Pose {
    const p = load(side, f);
    const q = squash(f - 2);

    const loaded =
      smootherstep(Math.max(0, p));

    const unloaded =
      smootherstep(Math.max(0, -p));

    const sx =
      1 +
      0.092 * loaded -
      0.040 * unloaded +
      0.012 * q;

    const sy =
      1 -
      0.105 * loaded +
      0.035 * unloaded -
      0.012 * q;

    const rotation =
      -side * 11 +
      side * (
        4.8 * loaded -
        6.8 * unloaded
      );

    const a = rotation * RAD;

    const support = Math.hypot(
      FOOT_RX * sx * Math.sin(a),
      FOOT_RY * sy * Math.cos(a),
    );

    const shift =
      pelvisX(f - 3) *
      lerp(0.32, 0.78, unloaded);

    const spread =
      side * (
        2.4 * loaded -
        1.5 * unloaded
      );

    // Loaded foot stays on the floor.
    // Unloaded foot rolls upward by at most 4.8 units.
    const footLift = 4.8 * unloaded;

    return {
      x: side * 35 + shift + spread,
      y: FLOOR - support - footLift,
      rotation,
      sx,
      sy,
    };
  }

  function jawPose(f: number): Pose {
    return {
      x: 0,

      y:
        26 +
        1.8 * opening(f) -
        0.8 * bite(f),

      rotation: 0,

      sx: 1 + 0.055 * bite(f),

      sy:
        1 +
        0.045 * opening(f) -
        0.030 * bite(f),
    };
  }

  // ========================================================
  // 06. Bamboo and paw attachment
  //
  // Bamboo length: 78 units.
  // Radius: approximately 6 units.
  //
  // Local coordinates:
  // edible tip = (-39, 0)
  // grip center = (0, 0)
  // far end = (+39, 0)
  //
  // Both paw and stalk remain under the same rigid group.
  // ========================================================

  const TIP = -39;
  const STEM_END = 39;

  function mouthContact(f: number): XY {
    return transform(
      transform(
        [6.9, 3.0],
        jawPose(f),
      ),
      headPose(f),
    );
  }

  function gripPose(f: number): Pose {
    const l = lift(f);
    const r = reach(f);

    // Resting prop sits across the upper belly.
    // The edible tip is visible below the chin.
    //
    // During the lift, the angle becomes more horizontal
    // without moving the stalk through the eyes.
    const angle =
      lerp(38, 23, r) +
      1.5 * impulse(f);

    const offset = rotate(
      TIP,
      0,
      angle,
    );

    const target = mouthContact(f);

    const targetGrip: XY = [
      target[0] - offset[0],
      target[1] - offset[1],
    ];

    const rest: XY = [
      29 - 1.0 * rock(f),
      4.0 + 1.5 * squash(f),
    ];

    return {
      x:
        lerp(
          rest[0],
          targetGrip[0],
          r,
        ) +
        Math.min(0, l) * 5,

      y:
        lerp(
          rest[1],
          targetGrip[1],
          r,
        ) -
        Math.min(0, l) * 10,

      rotation: angle,

      sx: 1,
      sy: 1,
    };
  }

  function leftPawPose(f: number): Pose {
    const r = rock(f - 5);
    const l = reach(f - 5);
    const q = squash(f - 4);

    return {
      x:
        -23 +
        4.5 * l +
        2.0 * r,

      y:
        8.0 -
        8.0 * l -
        1.8 * q,

      rotation:
        -38 -
        12 * l +
        3.5 * r,

      sx: 1 + 0.026 * q,
      sy: 1 - 0.026 * q,
    };
  }

  // ========================================================
  // 07. Hierarchy
  // ========================================================

  g("panda-shadow", "root", 0, 103);
  g("panda-body", "root", 0, 42);
  g("panda-tail", "panda-body", 49, 36);

  g("panda-head", "panda-body", 0, -77);
  g("panda-jaw", "panda-head", 0, 26);
  g("panda-mouth", "panda-jaw", 0, 3);

  g("panda-paw-L", "panda-body");
  g("panda-grip-R", "panda-body");

  g("panda-bamboo", "panda-grip-R");
  g("panda-paw-R", "panda-grip-R");

  g(
    "panda-leaf-cluster",
    "panda-bamboo",
    31,
    0,
  );

  for (const [suffix, side] of SIDES) {
    g(`panda-foot-${suffix}`, "root");
    g(`panda-foot-shadow-${suffix}`, "root");

    g(
      `panda-ear-${suffix}`,
      "panda-head",
      side * 45,
      -46,
      { rotation: side * 7 },
    );

    g(
      `panda-patch-${suffix}`,
      "panda-head",
      side * 27.5,
      -1,
      { rotation: -side * 19 },
    );

    g(
      `panda-eye-${suffix}`,
      `panda-patch-${suffix}`,
      -side * 1.5,
      -3.5,
      { rotation: side * 19 },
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

  // ========================================================
  // 08. Ground and foot-contact shadows
  // ========================================================

  softOval(
    "panda-ground-ambient",
    "panda-shadow",
    0, 0,
    155, 21,
    C.ground,
    dark ? 0.28 : 0.13,
    7,
  );

  oval(
    "panda-ground-middle",
    "panda-shadow",
    0, -1,
    135, 12,
    C.ground,
    {
      opacity: dark ? 0.28 : 0.12,
    },
  );

  oval(
    "panda-ground-core",
    "panda-shadow",
    0, -3,
    108, 7,
    C.ground,
    {
      opacity: dark ? 0.38 : 0.15,
    },
  );

  for (const [suffix, side] of SIDES) {
    const id = `panda-foot-shadow-${suffix}`;

    softOval(
      `${id}-shape`,
      id,
      0, 0,
      42, 8,
      C.ground,
      dark ? 0.42 : 0.18,
      2.8,
    );

    tr(
      id,
      "x",
      (f) => footPose(side, f).x,
      0.005,
    );

    tr(
      id,
      "y",
      () => FLOOR + 0.4,
    );

    tr(
      id,
      "scaleX",
      (f) =>
        1 +
        0.12 * Math.max(0, load(side, f)),
      0.0005,
    );

    tr(
      id,
      "opacity",
      (f) =>
        1 -
        0.56 * smootherstep(
          Math.max(0, -load(side, f)),
        ),
    );
  }

  // ========================================================
  // 09. Tail
  // ========================================================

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
    "panda-tail-highlight",
    "panda-tail",
    -4, -6,
    16, 10,
    C.ivoryTop,
    0.36,
    3,
  );

  // ========================================================
  // 10. Volumetric torso
  //
  // The white fur is no longer a nearly flat surface.
  //
  // Geometry:
  // - Broad lower abdomen.
  // - Rounded, compressed seated base.
  //
  // Lighting:
  // - Radial diffuse key light.
  // - Cool lower-right form shadow.
  // - Broad contact shadow under the chest.
  // - Additional narrow shadow near the ground.
  // ========================================================

  function torsoGeometry(f: number): Point[] {
    const q = squash(f);
    const r = rock(f);

    return [
      cubic(0, -60, 0, 29),

      cubic(
        46, -40,
        58,
        21, 24,
      ),

      cubic(
        65 + 1.2 * q,
        7 + 0.6 * r,
        91,
        24, 24,
      ),

      cubic(
        48 + 1.4 * r,
        46,
        146,
        21, 20,
      ),

      cubic(
        1.5 * r,
        57,
        180,
        29,
      ),

      cubic(
        -48 + 1.4 * r,
        46,
        214,
        20, 21,
      ),

      cubic(
        -65 - 1.2 * q,
        7 - 0.6 * r,
        269,
        24, 24,
      ),

      cubic(
        -46, -40,
        302,
        24, 21,
      ),
    ];
  }

  path(
    "panda-torso",
    "panda-body",
    0, 0,
    torsoGeometry(0),
    {
      gradient: radial(
        [-20, 3],
        86,
        [
          [0, C.bellyLight],
          [0.39, C.bellyMid],
          [0.72, C.bellySide],
          [1, C.bellyDeep],
        ],
      ),
    },
    {
      stroke: stroke(),
    },
  );

  animateContour(
    "panda-torso",
    torsoGeometry,
  );

  // An internal bounce light lifts the lower left edge.

  softOval(
    "panda-belly-bounce",
    "panda-body",
    -29, 27,
    42, 56,
    "#FFFCF1",
    0.36,
    10,
    {
      clipBy: "panda-torso",
      rotation: -17,
    },
  );

  // Cool side shadow remains anchored to body curvature.

  softOval(
    "panda-belly-side-shade",
    "panda-body",
    47, 29,
    42, 75,
    C.bellyDeep,
    0.31,
    12,
    {
      clipBy: "panda-torso",
      rotation: 17,
    },
  );

  // Lowermost fur is compressed against the seated surface.

  softOval(
    "panda-seat-occlusion",
    "panda-body",
    2, 54,
    112, 22,
    C.contactShadow,
    0.36,
    8,
    {
      clipBy: "panda-torso",
    },
  );

  // ========================================================
  // 11. Chest shadow and shoulder marking
  //
  // Shadow follows the curved lower edge of the dark chest.
  // Draw it beneath the shoulder marking so its upper edge
  // disappears naturally under the dark fur.
  // ========================================================

  const chestEdge: Point[] = [
    cubic(-55, -8, -28, 0, 12),

    cubic(
      -27, -16,
      -7,
      15, 16,
    ),

    cubic(
      9, -13,
      16,
      17, 16,
    ),

    cubic(
      53, 5,
      42,
      15, 0,
    ),

    cubic(
      44, 18,
      170,
      0, 12,
    ),

    cubic(
      4, 5,
      194,
      17, 17,
    ),

    cubic(
      -32, 6,
      168,
      14, 13,
    ),

    cubic(
      -55, 12,
      225,
      8, 0,
    ),
  ];

  path(
    "panda-chest-contact-shadow",
    "panda-body",
    0, 0,
    chestEdge,
    {
      gradient: linear(
        [0, -8],
        [0, 19],
        [
          [0, "#929FA1"],
          [0.48, "#B9C2C1"],
          [1, "#E5E7DC"],
        ],
      ),
      feather: {
        strength: 5.5,
      },
    },
    {
      opacity: 0.67,
      clipBy: "panda-torso",
    },
  );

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
        47, 10,
        148,
        10, 12,
      ),

      cubic(
        19, -3,
        200,
        13, 12,
      ),

      cubic(0, -7, 180, 12),

      cubic(
        -19, -3,
        160,
        12, 13,
      ),

      cubic(
        -47, 10,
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
    {
      gradient: linear(
        [-35, -52],
        [20, 15],
        [
          [0, C.coalTop],
          [0.46, C.coal],
          [1, C.coalDeep],
        ],
      ),
    },
    {
      clipBy: "panda-torso",
    },
  );

  // A broad diffuse light models the convex belly.
  // Its upper edge remains below the shoulder marking.

  softOval(
    "panda-belly-key-light",
    "panda-body",
    -13, 22,
    63, 43,
    C.bellyLight,
    0.56,
    10,
    {
      clipBy: "panda-torso",
      rotation: -14,
    },
  );

  // Small fold rather than a decorative belly symbol.

  line(
    "panda-belly-fold",
    "panda-body",
    -1, 34,
    [
      cubic(-7, 0, 25, 0, 3.0),
      cubic(0, 2.1, 0, 3.5),
      cubic(7, 0, -25, 3.0, 0),
    ],
    "#AAB7B6",
    0.82,
    0.46,
  );

  tr(
    "panda-belly-key-light",
    "x",
    (f) =>
      -13 -
      3.8 * rock(f) -
      0.8 * breath(f),
    0.005,
  );

  tr(
    "panda-belly-key-light",
    "scaleY",
    (f) =>
      1 +
      0.08 * breath(f) -
      0.055 * squash(f),
    0.0005,
  );

  tr(
    "panda-chest-contact-shadow",
    "opacity",
    (f) =>
      0.64 +
      0.10 * Math.max(0, squash(f)),
  );

  tr(
    "panda-seat-occlusion",
    "opacity",
    (f) =>
      0.34 +
      0.12 * Math.max(0, squash(f)),
  );

  // ========================================================
  // 12. Hind feet
  //
  // Each foot has its own pressure-dependent shape.
  // Pads inherit the same transform.
  // The unloaded foot can rise slightly off its shadow.
  // ========================================================

  for (const [suffix, side] of SIDES) {
    const foot = `panda-foot-${suffix}`;

    path(
      `panda-foot-fur-${suffix}`,
      foot,
      0, 0,
      ellipsePath(FOOT_RX, FOOT_RY),
      blackFur(52, 48),
      {
        stroke: stroke(),
      },
    );

    path(
      `panda-foot-sole-${suffix}`,
      foot,
      0, 1.2,
      ellipsePath(21.0, 19.8),
      {
        gradient: radial(
          [-7, -6],
          33,
          [
            [0, "#50545A"],
            [0.52, "#373B42"],
            [1, "#24282E"],
          ],
        ),
      },
    );

    path(
      `panda-foot-main-pad-${suffix}`,
      foot,
      0, 7.0,
      [
        cubic(0, -8.4, 0, 6.0),
        cubic(11.1, -1.2, 76, 4.8),
        cubic(7.4, 7.5, 154, 4.8, 5.0),
        cubic(-7.4, 7.5, 206, 5.0, 4.8),
        cubic(-11.1, -1.2, 284, 4.8),
      ],
      {
        gradient: radial(
          [-3.8, -4.0],
          17,
          [
            [0, C.padTop],
            [0.55, C.pad],
            [1, C.padDeep],
          ],
        ),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `panda-foot-toe-${suffix}-${i}`,
        foot,
        -10.4 + i * 10.4,
        i === 1 ? -11.0 : -8.5,
        6.3, 7.8,
        C.pad,
        {
          rotation: (i - 1) * 14,
          fill: twoTone(
            C.padTop,
            C.padDeep,
            6.3,
            7.8,
          ),
        },
      );
    }

    softOval(
      `panda-foot-pad-light-${suffix}`,
      foot,
      -3, 3.4,
      9, 3.8,
      "#E9D2CD",
      0.40,
      1.8,
    );

    line(
      `panda-foot-rim-${suffix}`,
      foot,
      0, 0,
      [
        cubic(-19, 0, -90, 0, 6),
        cubic(-14, -14, -43, 6),
        cubic(-3, -19, 0, 5, 0),
      ],
      C.coalLight,
      1.15,
      0.42,
    );

    animatePose(
      foot,
      (f) => footPose(side, f),
    );
  }

  // ========================================================
  // 13. Tapered arm mechanics
  //
  // The wrist ends inside the paw rather than extending
  // beyond it. This removes the visible cuff loops in r5.
  //
  // A narrower wrist is combined with a broad shoulder.
  // The complete arm contour is filled without a full
  // contrasting outline at the wrist.
  // ========================================================

  type ArmPose = {
    shoulder: XY;
    control: XY;
    wrist: XY;
  };

  function armPose(
    side: number,
    f: number,
  ): ArmPose {
    const l = reach(f);
    const q = squash(f);

    if (side < 0) {
      const p = leftPawPose(f);

      return {
        shoulder: [-43, -27 + 0.7 * q],

        control: [
          -52 + 3.5 * l,
          -1 - 4.5 * l,
        ],

        wrist: [
          p.x - 3.0,
          p.y - 1.4,
        ],
      };
    }

    const p = gripPose(f);

    return {
      shoulder: [43, -27 + 0.7 * q],

      control: [
        52 + 2.0 * l,
        3.0 - 6.0 * l,
      ],

      wrist: [
        p.x + 1.0,
        p.y + 1.0,
      ],
    };
  }

  function armCenter(
    p: ArmPose,
    t: number,
  ): XY {
    const u = 1 - t;

    return [
      u * u * p.shoulder[0] +
      2 * u * t * p.control[0] +
      t * t * p.wrist[0],

      u * u * p.shoulder[1] +
      2 * u * t * p.control[1] +
      t * t * p.wrist[1],
    ];
  }

  function armTangent(
    p: ArmPose,
    t: number,
  ): XY {
    const u = 1 - t;

    return normalize(
      2 * u * (
        p.control[0] - p.shoulder[0]
      ) +
      2 * t * (
        p.wrist[0] - p.control[0]
      ),

      2 * u * (
        p.control[1] - p.shoulder[1]
      ) +
      2 * t * (
        p.wrist[1] - p.control[1]
      ),
    );
  }

  function armRadius(t: number): number {
    return (
      lerp(13.0, 7.0, t) +
      1.15 * Math.sin(Math.PI * t)
    );
  }

  function armGeometry(
    side: number,
    f: number,
  ): Point[] {
    const p = armPose(side, f);

    const left: XY[] = [];
    const right: XY[] = [];

    for (const t of [0, 0.30, 0.62, 1]) {
      const c = armCenter(p, t);
      const d = armTangent(p, t);
      const r = armRadius(t);

      left.push([
        c[0] - d[1] * r,
        c[1] + d[0] * r,
      ]);

      right.push([
        c[0] + d[1] * r,
        c[1] - d[0] * r,
      ]);
    }

    const start = armTangent(p, 0);
    const end = armTangent(p, 1);

    return asymmetricPath(
      smooth(
        [
          [
            p.shoulder[0] - start[0] * 9,
            p.shoulder[1] - start[1] * 9,
          ],

          ...left,

          [
            p.wrist[0] + end[0] * 3.2,
            p.wrist[1] + end[1] * 3.2,
          ],

          ...right.reverse(),
        ],
        0.33,
      ),
    );
  }

  for (const [suffix, side] of SIDES) {
    const id = `panda-arm-${suffix}`;

    path(
      id,
      "panda-body",
      0, 0,
      armGeometry(side, 0),
      blackFur(105, 83),
      {
        stroke: stroke(
          0.95,
          dark ? "#535B64" : "#30343A",
        ),
      },
    );

    animateContour(
      id,
      (f) => armGeometry(side, f),
    );

    // Shoulder highlights are diffuse and clipped.
    // No long rigid stripe extends through the wrist.

    softOval(
      `panda-arm-highlight-${suffix}`,
      "panda-body",
      side * 45,
      -18,
      17, 29,
      C.coalLight,
      0.19,
      5.0,
      {
        clipBy: id,
        rotation: side * -15,
      },
    );

    // A short interior elbow crease makes the bend legible
    // without creating a second silhouette.

    const crease = `panda-elbow-crease-${suffix}`;

    function elbowCrease(f: number): Point[] {
      const p = armPose(side, f);

      const anchors: XY[] = [];

      for (const t of [0.35, 0.49, 0.62]) {
        const c = armCenter(p, t);
        const d = armTangent(p, t);

        const r =
          side * armRadius(t) * 0.34;

        anchors.push([
          c[0] - d[1] * r,
          c[1] + d[0] * r,
        ]);
      }

      return smooth(
        anchors,
        0.31,
        false,
      ).map((v, i) => {
        const [a, b] = handles(v);
        const angle = v.cubic!.rotation;

        if (i === 0) {
          return cubic(
            v.x, v.y,
            angle,
            0,
            Math.max(0.1, b),
          );
        }

        if (i === 2) {
          return cubic(
            v.x, v.y,
            angle,
            Math.max(0.1, a),
            0,
          );
        }

        return cubic(
          v.x,
          v.y,
          angle,
          (a + b) * 0.5,
        );
      });
    }

    line(
      crease,
      "panda-body",
      0, 0,
      elbowCrease(0),
      "#777E84",
      0.85,
      0.28,
      {
        clipBy: id,
      },
    );

    animateContour(crease, elbowCrease);
  }

  // ========================================================
  // 14. Ears
  // ========================================================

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
      -0.5,
      32, 33,
      C.ear,
      {
        fill: {
          gradient: radial(
            [-5, -7],
            24,
            [
              [0, C.earTop],
              [0.58, C.ear],
              [1, C.earDeep],
            ],
          ),
        },
      },
    );

    softOval(
      `panda-ear-inner-light-${suffix}`,
      ear,
      -4, -6,
      17, 11,
      "#B6A0A0",
      0.20,
      4,
    );

    line(
      `panda-ear-rim-${suffix}`,
      ear,
      0, 0,
      [
        cubic(-18, -5, -76, 0, 6),
        cubic(-11, -18, -26, 6),
        cubic(3, -20, 10, 6, 0),
      ],
      C.coalLight,
      1.15,
      0.43,
    );
  }

  // ========================================================
  // 15. Head
  //
  // Preserve r5's four-point continuous cubic silhouette.
  // Increase cheek expansion slightly during mastication.
  // ========================================================

  function headGeometry(f: number): Point[] {
    const rx =
      69.5 +
      1.7 * bite(f - 2);

    const chin =
      49 +
      1.4 * opening(f) -
      0.7 * bite(f);

    return [
      cubic(0, -55, 0, 42),

      cubic(
        rx, 1.8,
        90,
        33, 30,
      ),

      cubic(
        0, chin,
        180,
        43,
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

  softOval(
    "panda-forehead-light",
    "panda-head",
    -18, -27,
    99, 46,
    C.ivoryTop,
    0.65,
    13,
    {
      clipBy: "panda-head-fur",
    },
  );

  softOval(
    "panda-chin-bounce",
    "panda-head",
    9, 42,
    118, 24,
    C.ivoryDeep,
    0.28,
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
      cubic(-61, -12, 110, 10),
      cubic(-63, 5, 82, 8, 0),
    ],
    "#FFFFFF",
    1.4,
    0.56,
    {
      clipBy: "panda-head-fur",
    },
  );

  // ========================================================
  // 16. Eye patches
  // ========================================================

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
      blackFur(39, 49),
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

  // ========================================================
  // 17. Eye aperture
  //
  // Iris/pupil remain circular.
  // Only the clipping aperture changes shape.
  // Mirrored aperture vertices animate "distance".
  // No incompatible inDistance/outDistance tracks.
  // ========================================================

  function eyeOpen(
    f: number,
    side: number,
  ): number {
    const lag = side < 0 ? 0 : 0.25;

    return clamp(
      at(blinkKeys, f - lag) *
      (
        1 -
        0.11 * joy(f) -
        0.07 * bite(f) +
        0.045 * opening(f)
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
      0.1 + 0.3 * joy(f);

    const closedY =
      -2.2 - 1.3 * joy(f);

    const upperY = lerp(
      closedY - 0.025,
      -12.3,
      a,
    );

    const lowerY = lerp(
      closedY + 0.025,
      10.9,
      a,
    );

    const d =
      0.025 + 6.7 * a;

    return [
      cubic(0, upperY, 0, 7),
      cubic(12, cornerY, 90, d),
      cubic(0, lowerY, 180, 7),
      cubic(-12, cornerY, 270, d),
    ];
  }

  function upperLid(
    f: number,
    side: number,
  ): Point[] {
    const p = aperture(f, side);

    return [
      cubic(
        p[3]!.x,
        p[3]!.y,
        270,
        0,
        handles(p[3]!)[1],
      ),

      cubic(
        p[0]!.x,
        p[0]!.y,
        0,
        7,
      ),

      cubic(
        p[1]!.x,
        p[1]!.y,
        90,
        handles(p[1]!)[0],
        0,
      ),
    ];
  }

  function closedLid(f: number): Point[] {
    const h = joy(f);

    return [
      cubic(-11.3, 0.1, -23, 0, 4.5),

      cubic(
        0,
        -2.4 - 1.4 * h,
        0,
        5.3,
      ),

      cubic(11.3, 0.1, 23, 4.5, 0),
    ];
  }

  for (const [suffix, side] of SIDES) {
    const eye = `panda-eye-${suffix}`;
    const content = `panda-eye-content-${suffix}`;
    const iris = `panda-iris-${suffix}`;
    const mask = `panda-eye-mask-${suffix}`;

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
        fill: twoTone(
          "#FFFFFF",
          C.scleraShade,
          28,
          28,
        ),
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
          gradient: linear(
            [0, -9.6],
            [0, 9.6],
            [
              [0, C.irisTop],
              [0.52, C.iris],
              [1, C.irisLight],
            ],
          ),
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
      `panda-eye-glint-${suffix}`,
      iris,
      -3.1, -4.8,
      5.4, 5.7,
      "#FFFFFF",
    );

    oval(
      `panda-eye-small-glint-${suffix}`,
      iris,
      3.5, 4.0,
      2.3, 2.5,
      "#F5E1C5",
      {
        opacity: 0.92,
      },
    );

    line(
      `panda-iris-reflection-${suffix}`,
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

    const rim = `panda-eye-rim-${suffix}`;

    path(
      rim,
      eye,
      0, 0,
      aperture(0, side),
      undefined,
      {
        stroke: stroke(0.85, "#25272C"),
      },
    );

    animateContour(
      rim,
      (f) => aperture(f, side),
    );

    const upper = `panda-upper-lid-${suffix}`;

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

    const closed = `panda-closed-lid-${suffix}`;

    line(
      closed,
      eye,
      0, 0,
      closedLid(0),
      "#CED2CF",
      1.5,
      0,
    );

    animateContour(closed, closedLid);

    const visible = (f: number): number =>
      smoothstep(eyeOpen(f, side) / 0.13);

    tr(content, "opacity", visible);
    tr(rim, "opacity", visible);
    tr(upper, "opacity", visible);

    tr(
      closed,
      "opacity",
      (f) => 1 - visible(f),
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
        1.55 * Math.max(0, gaze(f)) -
        0.25 * joy(f),
      0.004,
    );

    tr(
      `panda-pupil-${suffix}`,
      "scaleX",
      (f) =>
        1 + 0.045 * opening(f),
      0.0005,
    );

    tr(
      `panda-pupil-${suffix}`,
      "scaleY",
      (f) =>
        1 + 0.045 * opening(f),
      0.0005,
    );
  }

  // ========================================================
  // 18. Brows
  // ========================================================

  for (const [suffix, side] of SIDES) {
    const brow = `panda-brow-${suffix}`;

    line(
      `panda-brow-line-${suffix}`,
      brow,
      0, 0,
      mirror(
        [
          cubic(-6.7, 0.5, -24, 0, 2.6),
          cubic(0, -1.9, 0, 3.4),
          cubic(6.7, 0.7, 25, 2.7, 0),
        ],
        side,
      ),
      "#8A908E",
      1.25,
      0.75,
    );

    tr(
      brow,
      "y",
      (f) =>
        -31 -
        2.2 * Math.max(0, gaze(f)) +
        1.3 * joy(f) +
        0.5 * bite(f),
      0.005,
    );

    tr(
      brow,
      "rotation",
      (f) =>
        -side * 3.4 * gaze(f) +
        side * 2.5 * joy(f),
      0.01,
    );
  }

  // ========================================================
  // 19. Cheek volume and chewing
  //
  // Alternate delayed fullness on both cheeks.
  // The movement is more visible than r5 but remains small
  // relative to the main head silhouette.
  // ========================================================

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
        rotation: -side * 8,
        opacity: 0.64,
        fill: {
          gradient: radial(
            [-3, -2],
            16,
            [
              [0, C.blushTop],
              [0.50, C.blush],
              [1, C.blushDeep],
            ],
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
      0.40,
      1.6,
    );

    const lag = side < 0 ? 2 : 4;

    const fullness = (f: number): number =>
      bite(f - lag) *
      (
        0.78 +
        0.22 * Math.sin(
          f * Math.PI / 12 + side,
        )
      );

    tr(
      cheek,
      "x",
      (f) =>
        side * (
          40 +
          2.7 * fullness(f) -
          0.4 * joy(f)
        ),
      0.005,
    );

    tr(
      cheek,
      "y",
      (f) =>
        24 -
        0.9 * fullness(f) -
        1.0 * joy(f),
      0.005,
    );

    tr(
      cheek,
      "scaleX",
      (f) =>
        1 +
        0.19 * fullness(f) +
        0.025 * joy(f),
      0.0005,
    );

    tr(
      cheek,
      "scaleY",
      (f) =>
        1 +
        0.13 * fullness(f),
      0.0005,
    );

    tr(
      `panda-cheek-core-${suffix}`,
      "opacity",
      (f) =>
        0.64 +
        0.14 * fullness(f) +
        0.065 * joy(f),
    );
  }

  // ========================================================
  // 20. Muzzle and jaw
  // ========================================================

  oval(
    "panda-muzzle",
    "panda-head",
    0, 24,
    47, 33,
    C.ivoryTop,
    {
      opacity: 0.88,
      fill: {
        gradient: radial(
          [-5, -6],
          29,
          [
            [0, "#FFFFF8"],
            [0.60, "#FBF7EB"],
            [1, "#E4E2D6"],
          ],
        ),
        feather: {
          strength: 3.5,
        },
      },
    },
  );

  softOval(
    "panda-jaw-volume",
    "panda-jaw",
    0, 9,
    34, 15,
    C.ivoryTop,
    0.43,
    4,
  );

  function mouthGeometry(f: number): Point[] {
    const a = opening(f);

    const width =
      11.2 +
      0.65 * joy(f) +
      0.45 * bite(f);

    return [
      cubic(
        0,
        -1.0 - 3.1 * a,
        0,
        6.7,
      ),

      cubic(
        width, -0.3,
        85,
        1.6 + 2.9 * a,
      ),

      cubic(
        0,
        1.2 + 10.4 * a,
        180,
        6.1,
      ),

      cubic(
        -width, -0.3,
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
    twoTone(
      C.mouthDeep,
      C.mouth,
      25,
      16,
    ),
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
      fill: twoTone(
        C.tongueTop,
        C.tongue,
        15,
        7.5,
      ),
      clipBy: "panda-mouth-cavity",
    },
  );

  oval(
    "panda-mouth-teeth",
    "panda-mouth",
    0, -3,
    14.5, 3.2,
    C.ivoryTop,
    {
      clipBy: "panda-mouth-cavity",
    },
  );

  const mouthVisible = (f: number): number =>
    smootherstep(opening(f) / 0.19);

  tr(
    "panda-mouth",
    "opacity",
    mouthVisible,
  );

  tr(
    "panda-mouth-tongue",
    "y",
    (f) =>
      2.1 + 5.7 * opening(f),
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
      0.20 + 0.55 * opening(f),
  );

  for (const [suffix, side] of SIDES) {
    const id = `panda-smile-${suffix}`;

    function smileGeometry(f: number): Point[] {
      return mirror(
        [
          cubic(0, 0, 65, 0, 3.0),

          cubic(
            5.8,
            4.2 - 0.7 * joy(f),
            0,
            3.5,
          ),

          cubic(
            12.1 + 0.8 * joy(f),
            -0.2 -
              1.7 * joy(f) -
              0.8 * bite(f),
            -41,
            3.8, 0,
          ),
        ],
        side,
      );
    }

    line(
      id,
      "panda-jaw",
      0, 0,
      smileGeometry(0),
      C.detail,
      1.6,
    );

    animateContour(id, smileGeometry);

    tr(
      id,
      "opacity",
      (f) => 1 - mouthVisible(f),
    );
  }

  // ========================================================
  // 21. Nose
  // ========================================================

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
    twoTone(
      C.noseTop,
      C.nose,
      20,
      13,
    ),
    {
      stroke: stroke(0.85, C.detail),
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
      cubic(0, 0, 90, 0, 1),
      cubic(0, 3, 90, 1, 0),
    ],
    C.detail,
    1.1,
  );

  // ========================================================
  // 22. Left paw
  //
  // Raised above the foot pads.
  // No thick contrasting wrist ring.
  // ========================================================

  const leftPaw = "panda-paw-L";

  path(
    "panda-paw-L-fur",
    leftPaw,
    0, 0,
    [
      cubic(0, -11.8, 0, 7),
      cubic(12.9, -2, 82, 6.2),
      cubic(9.1, 10.5, 146, 5.8, 6.1),
      cubic(0, 12.8, 180, 6),
      cubic(-11.6, 6.5, 244, 6.1, 5.8),
      cubic(-11.5, -6.3, 306, 5.9),
    ],
    {
      gradient: radial(
        [-4, -5],
        19,
        [
          [0, C.coalTop],
          [0.53, C.coal],
          [1, C.coalDeep],
        ],
      ),
    },
    {
      stroke: stroke(0.8, C.coalMid),
    },
  );

  softOval(
    "panda-paw-L-highlight",
    leftPaw,
    -3.8, -4.8,
    14, 8,
    C.coalLight,
    0.22,
    3,
  );

  for (let i = 0; i < 2; i++) {
    line(
      `panda-paw-L-toe-${i}`,
      leftPaw,
      -4.1 + i * 6.8,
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

  // ========================================================
  // 23. Larger bamboo
  //
  // 78 units long, approximately 12 units in diameter.
  //
  // More prominent exposed segments on both sides of the
  // gripping paw. Four clearly readable nodes.
  //
  // Draw order:
  // rear gripping lobe -> stalk -> leaves -> front paw.
  // ========================================================

  const bamboo = "panda-bamboo";
  const rightPaw = "panda-paw-R";

  oval(
    "panda-grip-rear-lobe",
    rightPaw,
    -4.5, 4.0,
    23, 23,
    C.coal,
    {
      fill: blackFur(23, 23),
    },
  );

  path(
    "panda-bamboo-stalk",
    bamboo,
    0, 0,
    [
      cubic(TIP, 0, 270, 3.2),

      cubic(
        TIP + 3.2, -5.7,
        0,
        2.1, 12.0,
      ),

      cubic(
        0, -5.9,
        0,
        14.0,
      ),

      cubic(
        STEM_END - 3.2, -6.1,
        0,
        12.0, 2.3,
      ),

      cubic(
        STEM_END, 0,
        90,
        3.3,
      ),

      cubic(
        STEM_END - 3.2, 6.1,
        180,
        2.3, 12.0,
      ),

      cubic(
        0, 5.9,
        180,
        14.0,
      ),

      cubic(
        TIP + 3.2, 5.7,
        180,
        12.0, 2.1,
      ),
    ],
    {
      gradient: linear(
        [0, -6.1],
        [0, 6.1],
        [
          [0, C.bambooTop],
          [0.17, C.bambooLight],
          [0.40, C.bamboo],
          [0.78, C.bambooDeep],
          [1, C.bambooDark],
        ],
      ),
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
    TIP + 0.8, 0,
    4.1, 9.7,
    "#E2EDB4",
    {
      stroke: stroke(
        0.75,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-tip-core",
    bamboo,
    TIP + 0.9, 0,
    1.8, 5.8,
    "#A0BA76",
  );

  oval(
    "panda-bamboo-end",
    bamboo,
    STEM_END - 0.9, 0,
    4.2, 10.2,
    "#CFE1A2",
    {
      stroke: stroke(
        0.75,
        C.bambooInk,
      ),
    },
  );

  oval(
    "panda-bamboo-end-core",
    bamboo,
    STEM_END - 0.9, 0,
    1.8, 5.8,
    "#91B06C",
  );

  const bambooNodes = [
    -29,
    -18,
    19,
    32,
  ];

  for (let i = 0; i < bambooNodes.length; i++) {
    const x = bambooNodes[i]!;

    path(
      `panda-bamboo-node-${i}`,
      bamboo,
      x, 0,
      [
        cubic(-2.1, -6.1, 0, 1.0),

        cubic(
          1.8, -6.0,
          88,
          1.1, 3.8,
        ),

        cubic(
          1.8, 6.0,
          92,
          3.8, 1.1,
        ),

        cubic(-2.1, 6.1, 180, 1.0),
        cubic(-2.7, 0, 270, 3.2),
      ],
      {
        gradient: linear(
          [0, -6.5],
          [0, 6.5],
          [
            [0, "#E1EDB0"],
            [0.40, C.bambooLight],
            [1, C.bambooDeep],
          ],
        ),
      },
      {
        stroke: stroke(
          0.65,
          C.bambooInk,
        ),
      },
    );
  }

  const stemHighlights: XY[] = [
    [-36, -32],
    [-26, -21],
    [-15, -4],
    [4, 16],
    [22, 29],
    [35, 37],
  ];

  for (let i = 0; i < stemHighlights.length; i++) {
    const [a, b] = stemHighlights[i]!;

    line(
      `panda-bamboo-glint-${i}`,
      bamboo,
      0, -3.5,
      [
        cubic(a, 0, 0, 0, (b - a) / 3),
        cubic(b, 0, 0, (b - a) / 3, 0),
      ],
      C.bambooGlint,
      1.25,
      0.91,
    );
  }

  // Lower cylinder reflection.

  line(
    "panda-bamboo-lower-reflection",
    bamboo,
    0, 4.1,
    [
      cubic(TIP + 5, 0, 0, 0, 18),
      cubic(0, 0.2, 0, 16),
      cubic(STEM_END - 4, 0.1, 0, 12, 0),
    ],
    "#A8CD83",
    0.9,
    0.58,
  );

  // ========================================================
  // 24. Bamboo foliage
  //
  // Larger leaves form a readable upward-facing silhouette.
  // The fan is oriented away from the right foot.
  //
  // No leaf extends downward over the foot pads.
  // ========================================================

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
    angle: number,
    lag: number,
    amplitude: number,
  ): void {
    g(
      id,
      "panda-leaf-cluster",
      x,
      y,
      {
        rotation: angle,
      },
    );

    leaves.push({
      id,
      rotation: angle,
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
          length * 0.20,
        ),

        cubic(
          length * 0.39,
          -width * 0.46,
          0,
          length * 0.16,
        ),

        cubic(
          length, 0,
          0,
          0,
        ),

        cubic(
          length * 0.49,
          width * 0.48,
          180,
          length * 0.18,
          length * 0.16,
        ),
      ],
      {
        gradient: linear(
          [length * 0.2, -width * 0.5],
          [length * 0.65, width * 0.5],
          [
            [0, C.leafTop],
            [0.46, C.leaf],
            [1, C.leafDeep],
          ],
        ),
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
          length * 0.17,
        ),

        cubic(
          length * 0.48, 0.2,
          0,
          length * 0.16,
        ),

        cubic(
          length * 0.91, 0,
          -3,
          length * 0.12,
          0,
        ),
      ],
      C.leafVein,
      0.85,
      0.86,
    );

    path(
      `${id}-upper-surface`,
      id,
      0, 0,
      [
        cubic(
          length * 0.10, -0.2,
          -28,
          0,
          length * 0.09,
        ),

        cubic(
          length * 0.39,
          -width * 0.36,
          0,
          length * 0.12,
        ),

        cubic(
          length * 0.84, -0.4,
          22,
          length * 0.11,
          0,
        ),

        cubic(
          length * 0.43, -0.2,
          180,
          length * 0.13,
        ),
      ],
      {
        color: "#D0E6A5",
      },
      {
        opacity: 0.28,
      },
    );
  }

  // Upper twig; the leaves fan upward in world space.

  line(
    "panda-bamboo-twig-upper",
    "panda-leaf-cluster",
    0, 0,
    [
      cubic(0, 0, -72, 0, 4.2),
      cubic(3, -8, -55, 4),
      cubic(9, -14, -31, 3.6, 0),
    ],
    C.bambooInk,
    1.65,
  );

  leaf(
    "panda-leaf-a",
    9, -14,
    29, 12,
    -91,
    5,
    8,
  );

  leaf(
    "panda-leaf-b",
    5, -10,
    30, 12,
    -41,
    7,
    -6.5,
  );

  leaf(
    "panda-leaf-c",
    2, -5,
    23, 10,
    -138,
    8,
    5.4,
  );

  // Distal leaf branch.
  // Direction is close to the stem axis, not toward the foot.

  line(
    "panda-bamboo-twig-distal",
    "panda-leaf-cluster",
    5, 0,
    [
      cubic(0, 0, -20, 0, 3.2),
      cubic(8, -3, -20, 3.2),
      cubic(13, -5, -24, 3.0, 0),
    ],
    C.bambooInk,
    1.45,
  );

  leaf(
    "panda-leaf-d",
    13, -3,
    22, 10,
    -18,
    4,
    -5.8,
  );

  // ========================================================
  // 25. Front gripping paw
  //
  // Slightly larger than r5 to wrap the thicker bamboo.
  // No complete contrasting cuff ring.
  //
  // The thumb crosses the stem near its entry point.
  // Rear lobe remains beneath the stem.
  // ========================================================

  path(
    "panda-paw-R-front",
    rightPaw,
    0, 0,
    [
      cubic(-2, -14.1, 0, 7.8),

      cubic(
        11.4, -8.5,
        63,
        6.8, 6.5,
      ),

      cubic(
        14.2, 3.4,
        108,
        6.2,
      ),

      cubic(
        6.1, 13.2,
        158,
        6.3,
      ),

      cubic(
        -8.2, 12.3,
        220,
        6.7, 6.0,
      ),

      cubic(
        -14.0, 2.0,
        267,
        6.5,
      ),

      cubic(
        -12.1, -8.1,
        317,
        5.6, 6.0,
      ),
    ],
    {
      gradient: radial(
        [-5, -7],
        23,
        [
          [0, C.coalTop],
          [0.47, C.coal],
          [1, C.coalDeep],
        ],
      ),
    },
    {
      stroke: stroke(
        0.95,
        dark ? "#656D75" : "#30343A",
      ),
    },
  );

  path(
    "panda-paw-R-thumb",
    rightPaw,
    0, 0,
    [
      cubic(-13.6, -0.8, -94, 3.2, 3.6),
      cubic(-11.2, -10.1, -28, 3.6, 3.8),
      cubic(-4.1, -9.0, 62, 3.8, 4.0),
      cubic(-3.2, 0.8, 111, 4.0, 3.8),
      cubic(-8.8, 5.2, 188, 3.6, 3.3),
    ],
    {
      gradient: radial(
        [-10, -7],
        17,
        [
          [0, "#62666C"],
          [0.52, "#45494F"],
          [1, C.coalMid],
        ],
      ),
    },
    {
      stroke: stroke(
        0.72,
        C.coalDeep,
      ),
    },
  );

  line(
    "panda-paw-R-thumb-fold",
    rightPaw,
    0, 0,
    [
      cubic(-5.2, -7.6, 72, 0, 2.8),
      cubic(-3.5, -1, 95, 2.8),
      cubic(-6.2, 5.0, 136, 2.5, 0),
    ],
    C.coalDeep,
    0.85,
    0.76,
  );

  for (let i = 0; i < 2; i++) {
    line(
      `panda-paw-R-toe-${i}`,
      rightPaw,
      5.2 + i * 4.0,
      1.4,
      [
        cubic(-1, -4, 65, 0, 1.9),
        cubic(0.5, 0, 90, 1.8),
        cubic(-0.4, 3.8, 120, 1.6, 0),
      ],
      C.coalDeep,
      W.fine,
      0.70,
    );
  }

  softOval(
    "panda-paw-R-highlight",
    rightPaw,
    -0.8, -8.6,
    16, 7.5,
    C.coalLight,
    0.25,
    3.2,
    {
      clipBy: "panda-paw-R-front",
    },
  );

  // ========================================================
  // 26. Mouth contact
  //
  // Maintain the exact relationship between the bamboo tip
  // and the animated mouth.
  //
  // Hide the exposed cut-face during contact.
  // A short foreground lip creates the biting overlap.
  // ========================================================

  const contact = (f: number): number =>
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
      cubic(3.8, -0.3, 0, 0, 2.4),
      cubic(7.4, 0.6, 32, 2.4, 2.0),
      cubic(9.7, 3.6, 85, 2.2, 0),
    ],
    C.mouthDeep,
    1.55,
    0,
  );

  tr(
    "panda-contact-lip",
    "opacity",
    (f) =>
      contact(f) *
      (
        0.60 +
        0.36 * bite(f)
      ),
  );

  tr(
    "panda-bamboo-tip",
    "opacity",
    (f) =>
      1 - 0.97 * contact(f),
  );

  tr(
    "panda-bamboo-tip-core",
    "opacity",
    (f) =>
      1 - contact(f),
  );

  // ========================================================
  // 27. Main pose animation
  // ========================================================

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

  // ========================================================
  // 28. Ground shadow follows the pelvis
  //
  // Broad shadow follows body mass.
  // Foot-specific shadows have already been solved in
  // section 08.
  // ========================================================

  tr(
    "panda-shadow",
    "x",
    (f) =>
      pelvisX(f) * 0.72,
    0.005,
  );

  tr(
    "panda-shadow",
    "scaleX",
    (f) =>
      1 +
      0.040 * Math.abs(rock(f)) +
      0.055 * squash(f),
    0.0005,
  );

  tr(
    "panda-shadow",
    "scaleY",
    (f) =>
      1 +
      0.05 * squash(f),
    0.0005,
  );

  // ========================================================
  // 29. Secondary motion
  // ========================================================

  for (const [suffix, side] of SIDES) {
    const ear = `panda-ear-${suffix}`;
    const lag = side < 0 ? 5 : 7;

    tr(
      ear,
      "rotation",
      (f) =>
        side * 7 +
        10.0 *
          (
            rock(f - lag) -
            rock(f)
          ) +
        side * 2.3 *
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

  tr(
    "panda-nose",
    "scaleX",
    (f) =>
      1 +
      0.038 * bite(f),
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

  tr(
    "panda-nose-light",
    "scaleX",
    (f) =>
      1 +
      0.038 * bite(f),
    0.0005,
  );

  // ========================================================
  // 30. Bamboo leaf inertia
  //
  // The branch origin remains attached to the stalk.
  // All leaf details share the same local transform.
  //
  // The longer leaves react slightly later to each bite.
  // ========================================================

  tr(
    "panda-leaf-cluster",
    "rotation",
    (f) =>
      5.6 * impulse(f - 4) +
      10.5 *
        (
          lift(f - 4) -
          lift(f)
        ),
    0.012,
  );

  for (const leaf of leaves) {
    const motion = (f: number): number =>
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
        0.045 *
          Math.abs(motion(f)),
      0.0005,
    );

    tr(
      leaf.id,
      "scaleX",
      (f) =>
        1 +
        0.015 *
          Math.abs(motion(f)),
      0.0005,
    );
  }

  // ========================================================
  // 31. Bite fragment
  //
  // A very small accent emitted at each actual bite.
  // It is invisible outside its short lifespan.
  // ========================================================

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
      cubic(-2.2, 0, -40, 0.9),
      cubic(0, -1.6, 0, 1.1),
      cubic(2.3, 0, 85, 0.9),
      cubic(0, 1.6, 180, 1.1),
    ],
    {
      color: C.bambooLight,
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

    for (const s of [77, 195]) {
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

    const p = mouthContact(start);

    return {
      x:
        p[0] +
        11 * u,

      y:
        p[1] -
        5.4 * u +
        9.5 * u * u,

      rotation:
        85 * u,

      scale:
        0.85 -
        0.35 * u,

      opacity:
        0.76 *
        smoothstep(u / 0.15) *
        (
          1 -
          smoothstep(
            (u - 0.38) / 0.62,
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

  // ========================================================
  // 32. Structural grip invariants
  //
  // Bamboo and gripping paw must remain static siblings
  // under panda-grip-R.
  // ========================================================

  for (const id of [
    "panda-bamboo",
    "panda-paw-R",
  ]) {
    const node = groupMap.get(id);

    if (
      !node ||
      node.parent !== "panda-grip-R" ||
      node.x !== 0 ||
      node.y !== 0 ||
      (node.rotation ?? 0) !== 0 ||
      (node.scaleX ?? 1) !== 1 ||
      (node.scaleY ?? 1) !== 1
    ) {
      throw new Error(
        `Panda r6: invalid rigid grip child ${id}`,
      );
    }
  }

  const rigidProps = new Set<Property>([
    "x",
    "y",
    "rotation",
    "scaleX",
    "scaleY",
  ]);

  for (const t of tracks) {
    if (
      (
        t.target === "panda-bamboo" ||
        t.target === "panda-paw-R"
      ) &&
      rigidProps.has(t.property)
    ) {
      throw new Error(
        "Panda r6: independent grip transform",
      );
    }
  }

  // ========================================================
  // 33. Procedural contact validation
  //
  // Check the full contact plateaus, not just one pose.
  // Validate floor support in the same sampling pass.
  //
  // These are numerical scene-space checks. They do not
  // replace actual Rive runtime visual inspection.
  // ========================================================

  for (let f = 0; f <= END; f += 0.25) {
    if (lift(f) >= 0.999999) {
      const actual = transform(
        [TIP, 0],
        gripPose(f),
      );

      const target = mouthContact(f);

      const error = Math.hypot(
        actual[0] - target[0],
        actual[1] - target[1],
      );

      if (error > 0.002) {
        throw new Error(
          `Panda r6: bamboo contact error at ${f}`,
        );
      }
    }

    let grounded = false;

    for (const [, side] of SIDES) {
      const p = footPose(side, f);

      const a = p.rotation * RAD;

      const support = Math.hypot(
        FOOT_RX * p.sx * Math.sin(a),
        FOOT_RY * p.sy * Math.cos(a),
      );

      const bottom = p.y + support;

      if (bottom > FLOOR + 0.001) {
        throw new Error(
          `Panda r6: foot penetrates floor at ${f}`,
        );
      }

      if (Math.abs(bottom - FLOOR) < 0.001) {
        grounded = true;
      }
    }

    if (!grounded) {
      throw new Error(
        `Panda r6: no grounded support at ${f}`,
      );
    }
  }

  // ========================================================
  // 34. Final scene validation
  // ========================================================

  const validParents = new Set<string>([
    "root",
    ...groups.map((node) => node.id),
    ...(scene.bones ?? []).map((bone) => bone.id),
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
        `Panda r6: non-finite ${label}`,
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
        `Panda r6: non-positive ${label}`,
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
        `Panda r6: invalid opacity ${node.id}`,
      );
    }

    if (
      node.parent &&
      !validParents.has(node.parent)
    ) {
      throw new Error(
        `Panda r6: unknown parent ${node.id}`,
      );
    }

    if (node.parent === node.id) {
      throw new Error(
        `Panda r6: cyclic parent ${node.id}`,
      );
    }

    if (
      node.clipBy &&
      !shapeMap.has(node.clipBy)
    ) {
      throw new Error(
        `Panda r6: missing clip ${node.id}`,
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
      const f = fill.feather;

      finite(
        f.strength,
        `${shape.id}.feather.strength`,
      );

      finite(
        f.offsetX,
        `${shape.id}.feather.offsetX`,
      );

      finite(
        f.offsetY,
        `${shape.id}.feather.offsetY`,
      );

      if (
        f.strength !== undefined &&
        f.strength < 0
      ) {
        throw new Error(
          `Panda r6: negative feather ${shape.id}`,
        );
      }
    }

    if (fill?.gradient) {
      const grad = fill.gradient;

      if (grad.stops.length < 2) {
        throw new Error(
          `Panda r6: invalid gradient ${shape.id}`,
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
            `Panda r6: invalid gradient stop ${shape.id}`,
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
          `Panda r6: missing ellipse size ${shape.id}`,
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

    if (shape.type !== "polygon") continue;

    const min =
      shape.closed === false
        ? 2
        : 3;

    if (
      !shape.points ||
      shape.points.length < min
    ) {
      throw new Error(
        `Panda r6: incomplete path ${shape.id}`,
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
          `Panda r6: invalid cubic ${shape.id}`,
        );
      }

      finite(
        p.cubic.rotation,
        `${shape.id}.cubic.rotation`,
      );

      const [a, b] = handles(p);

      if (
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a < 0 ||
        b < 0
      ) {
        throw new Error(
          `Panda r6: invalid cubic handle ${shape.id}`,
        );
      }
    }
  }

  // ========================================================
  // 35. Vertex and track compatibility
  //
  // Classify the exact base vertex emitted into the file.
  // Equal incoming/outgoing handles => mirrored.
  //
  // No detached cubic properties are emitted.
  // ========================================================

  const mirroredProps = new Set<Property>([
    "x",
    "y",
    "rotation",
    "distance",
  ]);

  const asymmetricProps = new Set<Property>([
    "x",
    "y",
    "rotation",
    "inDistance",
    "outDistance",
  ]);

  const trackIds = new Set<string>();

  for (const track of tracks) {
    const key =
      `${track.target}:${track.property}`;

    if (trackIds.has(key)) {
      throw new Error(
        `Panda r6: duplicate track ${key}`,
      );
    }

    trackIds.add(key);

    if (track.target.includes("#")) {
      const match =
        /^(.+)#p0_(\d+)$/.exec(
          track.target,
        );

      if (!match) {
        throw new Error(
          `Panda r6: invalid vertex target ${track.target}`,
        );
      }

      const point =
        shapeMap.get(match[1]!)?.points?.[
          Number(match[2])
        ];

      if (
        !point?.cubic ||
        point.cubic.inRotation !== undefined
      ) {
        throw new Error(
          `Panda r6: missing cubic ${track.target}`,
        );
      }

      const allowed =
        mirrored(point)
          ? mirroredProps
          : asymmetricProps;

      if (!allowed.has(track.property)) {
        throw new Error(
          `Panda r6: unsupported vertex property ${key}`,
        );
      }
    } else if (!ids.has(track.target)) {
      throw new Error(
        `Panda r6: unknown target ${key}`,
      );
    }

    const first = track.keyframes[0];

    const last =
      track.keyframes[
        track.keyframes.length - 1
      ];

    if (
      track.keyframes.length < 2 ||
      !first ||
      !last ||
      first.frame !== 0 ||
      last.frame !== duration ||
      first.value !== last.value
    ) {
      throw new Error(
        `Panda r6: loop discontinuity ${key}`,
      );
    }

    let previous = -1;

    for (const k of track.keyframes) {
      const v = k.value;

      if (
        !Number.isInteger(k.frame) ||
        k.frame <= previous ||
        k.frame < 0 ||
        k.frame > duration ||
        v === undefined ||
        !Number.isFinite(v)
      ) {
        throw new Error(
          `Panda r6: invalid keyframe ${key}`,
        );
      }

      previous = k.frame;

      if (
        track.property === "opacity" &&
        (
          v < 0 ||
          v > 1
        )
      ) {
        throw new Error(
          `Panda r6: opacity out of range ${key}`,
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
          `Panda r6: invalid scale ${key}`,
        );
      }

      if (
        (
          track.property === "distance" ||
          track.property === "inDistance" ||
          track.property === "outDistance"
        ) &&
        v < 0
      ) {
        throw new Error(
          `Panda r6: negative handle ${key}`,
        );
      }
    }
  }

  // ========================================================
  // 36. Register animation
  //
  // Nominal duration: 288 frames / 60 fps = 4.8 seconds.
  //
  // r6 acceptance targets:
  //
  // - Larger bamboo visible on both sides of the paw.
  // - Foliage above the hind-foot pads.
  // - Bamboo and paw retain a rigid shared transform.
  // - First bite remains centered around frame 72.
  // - Pelvis and both feet react to weight transfer.
  // - At least one foot remains grounded.
  // - Loaded foot visibly compresses.
  // - Unloaded foot visibly releases and lifts.
  // - Belly has a diffuse key light, cool form shadow,
  //   chest contact shadow and seated occlusion.
  // - No unnecessary cuff rings.
  // - Preserve natural clipped eyelids.
  //
  // These targets require actual runtime verification
  // before assigning a passing visual score.
  // ========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
