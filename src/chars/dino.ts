// rive-mcp — dino v5
// Original vector character: a sleepy baby dinosaur.
//
// 修正元: ODU33104/rive-mcp / chars-wip / 2aa6f7b
// Blob: 2872e3b8ca3dc6a09567068a07fa9a0691620b92
// GitHubからブランチ版・コミット版を取得し、SHAの一致を確認済み。
//
// 第4周 → 第5周の変更点:
//
// 1. 口腔と舌の立体感
//    口腔を暗い基底色・奥壁・咽頭・上顎の落ち影・
//    下側の反射光に分離。舌は丸い立体的な輪郭とし、
//    根元の陰影、中央の膨らみ、柔らかな反射光を追加。
//    舌の下端は下顎で隠し、口腔外には出さない。
//
// 2. 閉眼の表情
//    固定幅のstrokeによる閉眼線を廃止。
//    中央が太く両端が細くなる、塗りのあるcubic曲線に変更。
//    あくび中は弧の深さを強め、まぶたの薄い陰影も連動。
//    眼球は変形させず、眼裂マスクによって開閉する。
//
// 3. 下顎の板状の形
//    前端を丸く、下面を膨らませた非対称ベジェ輪郭に変更。
//    inDistance/outDistanceを個別調整し、顎の肉付きを表現。
//    下顎の上縁を口腔境界と共有し、回転時の接続を維持。
//    頬側・下面の陰影と、前面の丸いハイライトを追加。
//
// 頂点アニメーションの互換性:
//    動的頂点はすべてCubicAsymmetricVertexに統一。
//    初期ハンドル長が等しい場合は微小差を設ける。
//    使用する頂点propertyは次の5種類のみ。
//      x / y / rotation / inDistance / outDistance
//    distance / radius / inRotation / outRotation は生成しない。
//    頂点IDは <shapeId>#p<subpathIndex>_<pointIndex>。
//
// 今回は画像を使用していないため採点は行わない。
// 第4周のコードを基に共通処理を整理し、完全置換版として構成。
// 口腔・閉眼・下顎の具体的な形状と配色は今回の設計判断。
// tsc、createRiv、実ランタイム描画は未実施。
// GitHubへの書き込みは行っていない。

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Group = NonNullable<SceneSpec["groups"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Easing = NonNullable<
  TrackSpec["keyframes"][number]["easing"]
>;

type Key = [number, number, Easing?];

type Vec = {
  x: number;
  y: number;
};

type CP = [
  x: number,
  y: number,
  rotation: number,
  distance: number
];

type ACP = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type VertexProperty =
  | "x"
  | "y"
  | "rotation"
  | "inDistance"
  | "outDistance";

type NodeProperty =
  | "x"
  | "y"
  | "rotation"
  | "scaleX"
  | "scaleY"
  | "opacity";

const END = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// A visible difference is unnecessary, but the initial
// serialized handle lengths must not be exactly equal.
const ASYMMETRY_EPSILON = 0.0001;

const VERTEX_PROPS: readonly VertexProperty[] = [
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance"
];

const SOFT: Easing = [0.42, 0, 0.58, 1];
const LIFT: Easing = [0.18, 0.72, 0.32, 1];
const FALL: Easing = [0.58, 0.02, 0.92, 0.72];
const SETTLE: Easing = [0.18, 0.72, 0.32, 1];
const CLOSE: Easing = [0.55, 0, 0.82, 0.45];
const OPEN: Easing = [0.16, 0.72, 0.34, 1];
const SLEEPY: Easing = [0.45, 0.02, 0.62, 1];

function clamp(
  n: number,
  lo: number,
  hi: number
): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function mix(
  a: string,
  b: string,
  amount: number
): string {
  const t = clamp(amount, 0, 1);

  const parse = (c: string) =>
    [1, 3, 5].map(i =>
      parseInt(c.slice(i, i + 2), 16)
    );

  const aa = parse(a);
  const bb = parse(b);

  return "#" + aa.map(
    (v, i) =>
      Math.round(lerp(v, bb[i], t))
        .toString(16)
        .padStart(2, "0")
  ).join("");
}

function rotate(
  x: number,
  y: number,
  angle: number
): Vec {
  const a = angle * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);

  return {
    x: x * c - y * s,
    y: x * s + y * c
  };
}

function unwrapAngle(
  angle: number,
  previous: number
): number {
  while (angle - previous > 180) {
    angle -= 360;
  }

  while (angle - previous < -180) {
    angle += 360;
  }

  return angle;
}

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      distance
    }
  };
}

function curve(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance
    }
  };
}

function points(...vertices: CP[]): Point[] {
  return vertices.map(
    ([x, y, r, d]) =>
      smooth(x, y, r, d)
  );
}

function curves(...vertices: ACP[]): Point[] {
  return vertices.map(
    ([x, y, r, di, dout]) =>
      curve(x, y, r, di, dout)
  );
}

function clonePoint(p: Point): Point {
  return {
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  };
}

function distances(p: Point): {
  inDistance: number;
  outDistance: number;
} {
  return {
    inDistance:
      p.cubic?.inDistance ??
      p.cubic?.distance ??
      0,

    outDistance:
      p.cubic?.outDistance ??
      p.cubic?.distance ??
      0
  };
}

// Convert every animated point to the same handle structure.
// No detached or mirrored vertex properties are animated.
function asymmetric(
  p: Point,
  initial = false
): Point {
  if (!p.cubic) {
    throw new Error(
      "dino: animated path requires cubic vertices"
    );
  }

  if (p.cubic.inRotation !== undefined) {
    throw new Error(
      "dino: detached cubic is not supported in animated paths"
    );
  }

  let {
    inDistance,
    outDistance
  } = distances(p);

  if (
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y) ||
    !Number.isFinite(p.cubic.rotation) ||
    !Number.isFinite(inDistance) ||
    !Number.isFinite(outDistance) ||
    inDistance < 0 ||
    outDistance < 0
  ) {
    throw new Error(
      "dino: invalid animated cubic geometry"
    );
  }

  if (
    initial &&
    inDistance === outDistance
  ) {
    outDistance += ASYMMETRY_EPSILON;
  }

  return curve(
    p.x,
    p.y,
    p.cubic.rotation,
    inDistance,
    outDistance
  );
}

function isAsymmetric(p: Point): boolean {
  if (
    !p.cubic ||
    p.cubic.inRotation !== undefined
  ) {
    return false;
  }

  const d = distances(p);

  return d.inDistance !== d.outDistance;
}

function vertexValue(
  p: Point,
  property: VertexProperty
): number {
  switch (property) {
    case "x":
      return p.x;

    case "y":
      return p.y;

    case "rotation":
      return p.cubic?.rotation ?? 0;

    case "inDistance":
      return distances(p).inDistance;

    case "outDistance":
      return distances(p).outDistance;
  }
}

function gradient(
  light: string,
  dark: string,
  w: number,
  h: number,
  middle?: string
): Gradient {
  return {
    type: "linear",

    start: {
      x: -w * 0.34,
      y: -h * 0.48
    },

    end: {
      x: w * 0.35,
      y: h * 0.48
    },

    stops: middle
      ? [
          { color: light, position: 0 },
          { color: middle, position: 0.48 },
          { color: dark, position: 1 }
        ]
      : [
          { color: light, position: 0 },
          { color: dark, position: 1 }
        ]
  };
}

function directedGradient(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[string, number]>
): Gradient {
  return {
    type: "linear",

    start: {
      x: x1,
      y: y1
    },

    end: {
      x: x2,
      y: y2
    },

    stops: stops.map(
      ([color, position]) => ({
        color,
        position
      })
    )
  };
}

function radialGradient(
  cx: number,
  cy: number,
  radius: number,
  stops: Array<[string, number]>
): Gradient {
  return {
    type: "radial",

    start: {
      x: cx,
      y: cy
    },

    end: {
      x: cx + radius,
      y: cy
    },

    stops: stops.map(
      ([color, position]) => ({
        color,
        position
      })
    )
  };
}

// ============================================================
// Timing helpers
// ============================================================

function cubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const u = clamp(t, 0, 1);

  if (u === 0 || u === 1) {
    return u;
  }

  const evaluate = (
    s: number,
    a: number,
    b: number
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

  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;

    if (evaluate(mid, x1, x2) < u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return evaluate(
    (lo + hi) * 0.5,
    y1,
    y2
  );
}

function easingValue(
  t: number,
  easing: Easing = SOFT
): number {
  const u = clamp(t, 0, 1);

  if (Array.isArray(easing)) {
    return cubicBezier(
      u,
      easing[0],
      easing[1],
      easing[2],
      easing[3]
    );
  }

  switch (easing) {
    case "linear":
      return u;

    case "hold":
      return u >= 1 ? 1 : 0;

    case "ease-in":
      return u * u;

    case "ease-out":
      return 1 - (1 - u) * (1 - u);

    default:
      return smoothstep(u);
  }
}

// Internal Key convention:
// easing describes the segment leaving that keyframe.
function sampleKeys(
  keys: Key[],
  f: number
): number {
  if (f <= keys[0][0]) {
    return keys[0][1];
  }

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];

    if (f <= b[0]) {
      const t =
        (f - a[0]) /
        (b[0] - a[0]);

      return lerp(
        a[1],
        b[1],
        easingValue(t, a[2] ?? SOFT)
      );
    }
  }

  return keys[keys.length - 1][1];
}

// ============================================================
// Character builder
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  const shapes = (scene.shapes ??= []);
  const groups = (scene.groups ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const localShapes = new Map<string, ShapeSpec>();
  const localGroups = new Map<string, Group>();

  const animatedVertices = new Set<string>();
  const trackRegistry = new Set<string>();

  const existingIds = new Set<string>([
    ...shapes.map(s => s.id),
    ...groups.map(g => g.id)
  ]);

  void pal;

  // ==========================================================
  // 01. Art-directed palette
  // ==========================================================

  const C = {
    ink: theme === "dark"
      ? "#193535"
      : "#263D3B",

    skinLight: "#BCE8A5",
    skin: "#79CA98",
    skinMid: "#65B88B",
    skinShade: "#479B7C",
    skinDeep: "#337963",

    muzzleLight: "#DDF1BE",
    muzzle: "#B7E1A7",
    muzzleShade: "#83BD8B",

    bellyLight: "#FFF5D8",
    belly: "#F4DDA6",
    bellyShade: "#D6B67A",

    jawLight: "#FFF8DF",
    jawMid: "#DCEBB6",
    jawShade: "#91BF89",
    jawDeep: "#6EA680",
    jawBounce: "#E3E9B4",

    plateLight: "#FFD8A3",
    plate: "#F4AE73",
    plateShade: "#D4865B",

    blush: "#F29A8D",
    blushWarm: "#F5B09A",
    blushLight: "#FFD0AC",

    mouthDeep: "#251D2B",
    mouth: "#4B2B3C",
    mouthWall: "#754052",
    mouthBounce: "#A66370",
    mouthRoof: "#372331",
    throat: "#211925",
    throatRim: "#603548",

    tongue: "#E693A1",
    tongueLight: "#FFD0C6",
    tongueMid: "#F0ABB0",
    tongueShade: "#B85C79",
    tongueDeep: "#8B3E5D",

    sclera: "#FFFCEB",
    scleraShade: "#E8E9CC",

    iris: "#50774D",
    irisLight: "#A5CC7F",
    pupil: "#203133",

    ivory: "#FFF5DD",
    ivoryShade: "#D8CBAA",

    light: "#F4FFD2",
    white: "#FFFFFF",

    shadow: theme === "dark"
      ? "#02090E"
      : "#405A48"
  };

  const OUTLINE = 2.8;
  const INNER = 1.9;
  const DETAIL = 1.35;
  const FINE = 1.05;

  const id = (name: string): string =>
    `dino-${name}`;

  let nextZ = shapes.reduce(
    (max, shape, index) =>
      Math.max(max, shape.z ?? index),
    -1
  ) + 1;

  function reserve(name: string): void {
    if (existingIds.has(name)) {
      throw new Error(
        `dino: duplicate node '${name}'`
      );
    }

    existingIds.add(name);
  }

  function registerShape(
    shape: ShapeSpec
  ): void {
    reserve(shape.id);

    if (shape.z === undefined) {
      shape.z = nextZ++;
    }

    shapes.push(shape);
    localShapes.set(shape.id, shape);
  }

  function g(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): void {
    const node: Group = {
      id: id(name),

      parent: parent === "root"
        ? "root"
        : id(parent),

      x,
      y,
      ...extra
    };

    reserve(node.id);

    groups.push(node);
    localGroups.set(node.id, node);
  }

  function stroke(
    thickness = OUTLINE,
    color = C.ink
  ): NonNullable<ShapeSpec["stroke"]> {
    return {
      color,
      thickness,
      cap: "round",
      join: "round"
    };
  }

  function shaded(
    a: string,
    b: string,
    w: number,
    h: number,
    middle?: string
  ): Fill {
    return {
      gradient: gradient(
        a, b, w, h, middle
      )
    };
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name),
      parent: id(parent),
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: { color },
      ...extra
    });
  }

  function path(
    name: string,
    parent: string,
    x: number,
    y: number,
    vertices: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name),
      parent: id(parent),
      type: "polygon",
      x,
      y,
      points: vertices,
      closed: true,
      fill: { color },
      ...extra
    });
  }

  function line(
    name: string,
    parent: string,
    x: number,
    y: number,
    vertices: Point[],
    color = C.ink,
    thickness = DETAIL,
    extra: Partial<ShapeSpec> = {}
  ): void {
    registerShape({
      id: id(name),
      parent: id(parent),
      type: "polygon",
      x,
      y,
      points: vertices,
      closed: false,
      stroke: stroke(thickness, color),
      ...extra
    });
  }

  function mask(
    name: string,
    parent: string,
    vertices: Point[]
  ): void {
    registerShape({
      id: id(name),
      parent: id(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points: vertices,
      closed: true
    });
  }

  // ==========================================================
  // 02. Animation generation
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(END / safeSpeed),
    240,
    300
  );

  function frame(f: number): number {
    return clamp(
      Math.round(f / END * duration),
      0,
      duration
    );
  }

  function addTrack(
    target: string,
    property: TrackSpec["property"],
    keys: Key[]
  ): void {
    const registryKey =
      `${target}/${property}`;

    if (
      keys.length < 2 ||
      keys[0][0] !== 0 ||
      keys[keys.length - 1][0] !== END
    ) {
      throw new Error(
        `dino: invalid timeline '${registryKey}'`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const [f, value] = keys[i];

      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value) ||
        (
          i > 0 &&
          f <= keys[i - 1][0]
        )
      ) {
        throw new Error(
          `dino: invalid key '${registryKey}'`
        );
      }
    }

    const initial = keys[0][1];

    if (
      Math.abs(
        initial - keys[keys.length - 1][1]
      ) > 1e-7
    ) {
      throw new Error(
        `dino: discontinuous loop '${registryKey}'`
      );
    }

    if (
      keys.every(
        k => Math.abs(k[1] - initial) < 1e-9
      )
    ) {
      return;
    }

    if (trackRegistry.has(registryKey)) {
      throw new Error(
        `dino: duplicate track '${registryKey}'`
      );
    }

    trackRegistry.add(registryKey);

    const keyframes: TrackSpec["keyframes"] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value] = keys[i];

      // Preserve the interpolation convention used in v4.
      const entry: TrackSpec["keyframes"][number] = {
        frame: frame(f),
        value,
        ...(i > 0
          ? {
              easing: keys[i - 1][2] ?? SOFT
            }
          : {})
      };

      const previous =
        keyframes[keyframes.length - 1];

      if (
        previous &&
        previous.frame === entry.frame
      ) {
        keyframes[keyframes.length - 1] = {
          ...entry,
          easing: previous.easing
        };
      } else {
        keyframes.push(entry);
      }
    }

    keyframes[0].value = initial;
    keyframes[keyframes.length - 1].value =
      initial;

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  function tr(
    name: string,
    property: NodeProperty,
    keys: Key[]
  ): void {
    const target = id(name);

    const node =
      localGroups.get(target) ??
      localShapes.get(target);

    if (!node) {
      throw new Error(
        `dino: missing target '${target}'`
      );
    }

    // Synchronize the static pose even when no track is needed.
    node[property] = keys[0][1];

    addTrack(target, property, keys);
  }

  function sampleFrames(
    step: number
  ): number[] {
    if (
      !Number.isInteger(step) ||
      step < 1
    ) {
      throw new Error(
        "dino: invalid sampling step"
      );
    }

    const frames: number[] = [];

    for (
      let f = 0;
      f < duration;
      f += step
    ) {
      frames.push(f / duration * END);
    }

    frames.push(END);

    return frames;
  }

  function sampledTrack(
    name: string,
    property: NodeProperty,
    fn: (f: number) => number,
    step = 1
  ): void {
    const keys: Key[] =
      sampleFrames(step).map(f => [
        f,
        fn(f === END ? 0 : f),
        "linear"
      ]);

    tr(name, property, keys);
  }

  function resolveVertex(
    shapeId: string,
    subpathIndex: number,
    pointIndex: number
  ): Point {
    const shape =
      localShapes.get(shapeId);

    if (!shape || shape.type !== "polygon") {
      throw new Error(
        `dino: unknown polygon '${shapeId}'`
      );
    }

    const subpaths = shape.subpaths ?? (
      shape.points
        ? [{
            closed: shape.closed,
            points: shape.points
          }]
        : []
    );

    const p =
      subpaths[subpathIndex]?.points[pointIndex];

    if (!p) {
      throw new Error(
        `dino: unknown vertex ` +
        `'${shapeId}#p${subpathIndex}_${pointIndex}'`
      );
    }

    return p;
  }

  function vertexTrack(
    name: string,
    index: number,
    property: VertexProperty,
    keys: Key[]
  ): void {
    const shapeId = id(name);

    const target =
      `${shapeId}#p0_${index}`;

    const p =
      resolveVertex(shapeId, 0, index);

    if (!isAsymmetric(p)) {
      throw new Error(
        `dino: '${target}' must be CubicAsymmetricVertex`
      );
    }

    if (!VERTEX_PROPS.includes(property)) {
      throw new Error(
        `dino: incompatible property '${property}'`
      );
    }

    animatedVertices.add(target);

    addTrack(
      target,
      property,
      keys
    );
  }

  // Every dynamic path uses exactly the same permitted
  // asymmetric vertex structure, including the clipping paths.
  function animatePath(
    name: string,
    base: Point[],
    transform: (
      p: Point,
      index: number,
      f: number
    ) => Point,
    step = 1
  ): void {
    const frames = sampleFrames(step);
    const original = base.map(clonePoint);

    original.forEach((p, index) => {
      const samples = frames.map(
        (f, sampleIndex) =>
          asymmetric(
            transform(
              clonePoint(p),
              index,
              f === END ? 0 : f
            ),

            sampleIndex === 0 ||
              sampleIndex === frames.length - 1
          )
      );

      const first = samples[0];

      const destination =
        resolveVertex(
          id(name),
          0,
          index
        );

      destination.x = first.x;
      destination.y = first.y;

      delete destination.radius;

      destination.cubic = {
        ...first.cubic!
      };

      if (!isAsymmetric(destination)) {
        throw new Error(
          `dino: failed asymmetric normalization ` +
          `'${id(name)}#p0_${index}'`
        );
      }

      for (const property of VERTEX_PROPS) {
        let previous =
          vertexValue(first, property);

        const keys: Key[] =
          samples.map((q, i) => {
            let value =
              vertexValue(q, property);

            if (
              property === "rotation" &&
              i > 0
            ) {
              value = unwrapAngle(
                value,
                previous
              );
            }

            previous = value;

            return [
              frames[i],
              value,
              "linear"
            ];
          });

        keys[keys.length - 1][1] =
          keys[0][1];

        vertexTrack(
          name,
          index,
          property,
          keys
        );
      }
    });
  }

  // ==========================================================
  // 03. Shared performance timing
  // ==========================================================

  const jawAngle: Key[] = [
    [0, 0],
    [128, 0],
    [140, 1.0, LIFT],
    [147, -3],
    [157, -12],
    [170, -24],
    [183, -32],
    [193, -35],
    [201, -34],
    [209, -28],
    [219, -15],
    [228, -3.5, SETTLE],
    [235, 0],
    [245, 0],
    [END, 0]
  ];

  function jawAt(f: number): number {
    return sampleKeys(jawAngle, f);
  }

  function mouthAmount(f: number): number {
    return clamp(
      -jawAt(f) / 35,
      0,
      1
    );
  }

  function mouthVisibility(f: number): number {
    return smoothstep(
      mouthAmount(f) / 0.10
    );
  }

  const closure: Key[] = [
    [0, 0],

    [20, 0, CLOSE],
    [24, 1, "hold"],
    [26, 1, OPEN],
    [34, 0],

    [58, 0, CLOSE],
    [62, 0.58, OPEN],
    [70, 0],

    [101, 0, CLOSE],
    [105, 0.68, OPEN],
    [114, 0],

    [125, 0, SLEEPY],
    [136, 0.22, SLEEPY],
    [146, 0.46, SLEEPY],
    [155, 0.78, CLOSE],
    [165, 1, "hold"],

    [210, 1, "hold"],
    [220, 1, OPEN],
    [230, 0.72, SLEEPY],
    [240, 0.28, OPEN],
    [250, 0],

    [264, 0, CLOSE],
    [268, 1, "hold"],
    [270, 1, OPEN],
    [278, 0],

    [END, 0]
  ];

  // ==========================================================
  // 04. Hierarchy
  // ==========================================================

  g("shadow", "root", 0, 98);

  g("ground-near", "shadow", -31, 0);
  g("ground-far", "shadow", 15, 0);

  g("actor", "root", -3, 0);

  g("tail", "actor", 33, 48);

  g("foot-far", "actor", 32, 96);
  g("foot-near", "actor", -14, 96);

  g("upper", "actor", 0, 57);

  g("arm-far", "upper", -31, -37);
  g("body", "upper", 12, 10);
  g("back-plates", "body");

  g("head-pivot", "upper", -8, -65);
  g("head", "head-pivot", -15, -10);
  g("crest", "head");

  g("mouth", "head");

  g("mouth-interior", "mouth", 0, 0, {
    clipBy: id("mouth-clip")
  });

  g("mouth-depth", "mouth-interior", 0, 0);

  g("tongue", "mouth-interior", -35, 32, {
    opacity: 0
  });

  g("jaw", "head", 6, 24);

  g("eye-far", "head", -46, -17);
  g("eye-near", "head", 10, -17);

  g("brow-far", "head", -46, -40);
  g("brow-near", "head", 10, -43);

  g("arm-near", "upper", -6, -38);

  // ==========================================================
  // 05. Ground shadows
  // ==========================================================

  const shadowOpacity =
    theme === "dark" ? 1.25 : 1;

  oval(
    "shadow-outer", "shadow",
    2, 0, 194, 26, C.shadow,
    {
      opacity: 0.045 * shadowOpacity
    }
  );

  oval(
    "shadow-middle", "shadow",
    -2, 0, 157, 17, C.shadow,
    {
      opacity: 0.09 * shadowOpacity
    }
  );

  oval(
    "shadow-tail", "shadow",
    61, -3, 65, 9, C.shadow,
    {
      opacity: 0.045 * shadowOpacity
    }
  );

  for (
    const name of ["ground-near", "ground-far"]
  ) {
    oval(
      `${name}-soft`, name,
      0, 0, 60, 11, C.shadow,
      {
        opacity: 0.13 * shadowOpacity
      }
    );

    oval(
      `${name}-contact`, name,
      0, -1, 43, 5, C.shadow,
      {
        opacity: 0.21 * shadowOpacity
      }
    );
  }

  // ==========================================================
  // 06. Continuous tail
  // ==========================================================

  const tailPoints = points(
    [-27, -18, -24, 14],
    [3, -14, 8, 14],
    [29, -11, -5, 12],
    [51, -19, -35, 11],
    [65, -37, -65, 9],
    [69, -53, -88, 6],
    [76, -56, 26, 5],
    [83, -40, 85, 9],
    [77, -15, 121, 11],
    [57, 8, 151, 14],
    [29, 20, 169, 15],
    [-3, 26, 180, 15],
    [-28, 14, -130, 12]
  );

  path(
    "tail-main", "tail",
    0, 0,
    tailPoints,
    C.skin,
    {
      fill: shaded(
        C.skinLight,
        C.skinShade,
        120, 91,
        C.skinMid
      ),
      stroke: stroke()
    }
  );

  const tailShadePoints = points(
    [-13, 13, 5, 9],
    [14, 12, -6, 12],
    [41, 3, -25, 10],
    [59, -13, -49, 9],
    [70, -32, -73, 7],
    [75, -30, 78, 5],
    [67, -8, 127, 10],
    [47, 10, 151, 10],
    [20, 18, 172, 11],
    [-10, 20, -170, 8]
  );

  path(
    "tail-form-shadow", "tail",
    0, 0,
    tailShadePoints,
    C.skinDeep,
    {
      opacity: 0.18,
      clipBy: id("tail-main")
    }
  );

  const tailLightPoints: Point[] = [
    curve(24, -2, -3, 0, 8),
    smooth(41, -8, -27, 8),
    smooth(55, -19, -51, 7),
    curve(65, -35, -73, 6, 0)
  ];

  line(
    "tail-highlight", "tail",
    0, 0,
    tailLightPoints,
    C.light,
    2.6,
    {
      opacity: 0.49,
      clipBy: id("tail-main")
    }
  );

  // ==========================================================
  // 07. Dorsal plates
  // ==========================================================

  function plate(
    name: string,
    parent: string,
    x: number,
    y: number,
    w: number,
    h: number,
    rotation: number
  ): void {
    g(name, parent, x, y, {
      rotation
    });

    path(
      `${name}-outline`,
      name,
      0, 0,
      [
        curve(
          -w * 0.48,
          4,
          -78,
          4,
          h * 0.25
        ),

        smooth(
          -w * 0.25,
          -h * 0.59,
          -54,
          h * 0.17
        ),

        smooth(
          w * 0.04,
          -h,
          0,
          w * 0.14
        ),

        smooth(
          w * 0.32,
          -h * 0.56,
          52,
          h * 0.19
        ),

        curve(
          w * 0.49,
          4,
          111,
          h * 0.22,
          4
        ),

        smooth(
          0,
          10,
          180,
          w * 0.22
        )
      ],
      C.plate,
      {
        fill: shaded(
          C.plateLight,
          C.plateShade,
          w,
          h * 1.5,
          C.plate
        ),
        stroke: stroke()
      }
    );

    path(
      `${name}-light`,
      name,
      0, 0,
      points(
        [-w * 0.25, -h * 0.29, -68, h * 0.10],
        [-w * 0.08, -h * 0.69, -56, h * 0.10],
        [w * 0.04, -h * 0.83, 12, w * 0.08],
        [w * 0.01, -h * 0.48, 113, h * 0.11],
        [-w * 0.17, -h * 0.19, 157, w * 0.08]
      ),
      "#FFF0C9",
      {
        opacity: 0.50
      }
    );
  }

  plate(
    "tail-plate",
    "tail",
    12, -14,
    21, 18, 20
  );

  // ==========================================================
  // 08. Hind feet
  // ==========================================================

  function makeFoot(
    parent: string,
    near: boolean
  ): void {
    const base =
      near ? C.skin : C.skinMid;

    const dark =
      near ? C.skinShade : C.skinDeep;

    path(
      `${parent}-outline`,
      parent,
      0, 0,
      points(
        [-17, -57, -43, 10],
        [7, -63, 9, 13],
        [24, -47, 73, 11],
        [24, -22, 101, 11],
        [12, -3, 156, 9],
        [-10, 0, 180, 9],
        [-27, -1, -174, 7],
        [-36, -10, -103, 6],
        [-32, -22, -44, 6],
        [-22, -34, -65, 8]
      ),
      base,
      {
        fill: shaded(
          near ? C.skinLight : C.skin,
          dark,
          69, 81,
          base
        ),
        stroke: stroke()
      }
    );

    path(
      `${parent}-sole-shade`,
      parent,
      0, 0,
      points(
        [-32, -10, 5, 8],
        [-8, -8, 0, 12],
        [18, -13, -21, 7],
        [15, -5, 154, 5],
        [-8, -3, 180, 10],
        [-29, -5, -145, 5]
      ),
      C.skinDeep,
      {
        opacity: 0.23
      }
    );

    oval(
      `${parent}-haunch-light`,
      parent,
      -1, -43, 25, 13, C.light,
      {
        opacity: near ? 0.31 : 0.15,
        rotation: -24
      }
    );

    oval(
      `${parent}-haunch-pin-light`,
      parent,
      -8, -46, 9, 4, C.white,
      {
        opacity: near ? 0.20 : 0.08,
        rotation: -24
      }
    );

    for (let i = 0; i < 3; i++) {
      path(
        `${parent}-claw-${i}`,
        parent,
        -26 + i * 12,
        -9 - (i === 1 ? 0 : 1),
        points(
          [-5, 1, -80, 3],
          [-1, -8, -8, 3],
          [4, -3, 60, 3],
          [5, 5, 145, 3],
          [-3, 6, -153, 3]
        ),
        C.ivory,
        {
          fill: shaded(
            C.ivory,
            C.ivoryShade,
            12, 16
          ),
          stroke: stroke(DETAIL),
          rotation: -5 + i * 3
        }
      );
    }

    for (let i = 0; i < 2; i++) {
      line(
        `${parent}-toe-fold-${i}`,
        parent,
        -20 + i * 12,
        -23,
        [
          curve(-1, 0, 75, 0, 3),
          curve(1, 7, 90, 3, 0)
        ],
        C.skinDeep,
        DETAIL,
        {
          opacity: 0.63
        }
      );
    }
  }

  makeFoot("foot-far", false);

  // ==========================================================
  // 09. Forearms
  // ==========================================================

  function makeArm(
    parent: string,
    near: boolean
  ): void {
    path(
      `${parent}-outline`,
      parent,
      0, 0,
      points(
        [-8, -13, -36, 6],
        [7, -12, 40, 7],
        [14, 2, 99, 7],
        [6, 16, 143, 7],
        [-9, 23, 170, 7],
        [-18, 17, -100, 5],
        [-16, 7, -64, 5]
      ),
      C.skin,
      {
        fill: shaded(
          near ? C.skinLight : C.skinMid,
          near ? C.skinShade : C.skinDeep,
          37, 41,
          C.skin
        ),
        stroke: stroke(INNER)
      }
    );

    oval(
      `${parent}-light`,
      parent,
      0, -4, 12, 16, C.light,
      {
        opacity: near ? 0.31 : 0.13,
        rotation: 22
      }
    );

    for (let i = 0; i < 2; i++) {
      path(
        `${parent}-claw-${i}`,
        parent,
        -12 + i * 7,
        17 + i,
        points(
          [-3, 0, -83, 2],
          [0, -5, 0, 2],
          [3, 0, 80, 2],
          [3, 5, 170, 2],
          [-3, 5, -100, 2]
        ),
        C.ivory,
        {
          fill: shaded(
            C.ivory,
            C.ivoryShade,
            7, 11
          ),
          stroke: stroke(FINE)
        }
      );
    }
  }

  makeArm("arm-far", false);

  // ==========================================================
  // 10. Body and back plates
  // ==========================================================

  const backPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["back-plate-1", 27, -98, 28, 30, 26],
    ["back-plate-2", 42, -73, 29, 32, 46],
    ["back-plate-3", 49, -46, 25, 27, 65],
    ["back-plate-4", 42, -21, 21, 22, 78]
  ];

  for (
    const [name, x, y, w, h, r] of backPlates
  ) {
    plate(
      name,
      "back-plates",
      x, y, w, h, r
    );
  }

  path(
    "body-outline", "body",
    0, 0,
    points(
      [-30, -97, -42, 14],
      [4, -108, 8, 18],
      [36, -89, 47, 16],
      [51, -54, 86, 17],
      [41, -15, 126, 17],
      [8, 7, 176, 17],
      [-29, 1, -151, 16],
      [-49, -31, -98, 16],
      [-47, -67, -68, 15]
    ),
    C.skin,
    {
      fill: shaded(
        C.skinLight,
        C.skinShade,
        105, 125,
        C.skin
      ),
      stroke: stroke()
    }
  );

  path(
    "body-form-shadow", "body",
    0, 0,
    points(
      [24, -95, 46, 12],
      [43, -64, 82, 13],
      [42, -29, 113, 13],
      [23, -5, 150, 12],
      [-1, -1, 195, 9],
      [16, -25, -67, 12],
      [25, -61, -94, 12]
    ),
    C.skinDeep,
    {
      opacity: 0.16
    }
  );

  path(
    "belly", "body",
    0, 0,
    points(
      [-32, -75, -40, 10],
      [-9, -83, 21, 11],
      [12, -63, 65, 12],
      [21, -34, 99, 13],
      [8, -7, 151, 10],
      [-18, -2, -166, 12],
      [-39, -20, -115, 10],
      [-42, -47, -79, 12]
    ),
    C.belly,
    {
      fill: shaded(
        C.bellyLight,
        C.bellyShade,
        73, 91,
        C.belly
      )
    }
  );

  for (let i = 0; i < 3; i++) {
    line(
      `belly-fold-${i}`,
      "body",
      -11,
      -56 + i * 15,
      [
        curve(-22 + i, -3, 19, 0, 8),
        smooth(-5, 2, 4, 9),
        curve(15 + i, -2, -22, 8, 0)
      ],
      C.bellyShade,
      1.6,
      {
        opacity: 0.62
      }
    );
  }

  path(
    "belly-light", "body",
    0, 0,
    points(
      [-32, -65, -32, 8],
      [-20, -69, 75, 5],
      [-19, -47, 100, 8],
      [-27, -31, 163, 5],
      [-35, -43, -90, 8]
    ),
    C.white,
    {
      opacity: 0.20
    }
  );

  const bodySpots: Array<
    [number, number, number, number, number]
  > = [
    [29, -77, 14, 9, 32],
    [37, -61, 10, 7, 58],
    [29, -48, 8, 6, -18],
    [41, -43, 6, 5, 20],
    [31, -27, 12, 8, -28]
  ];

  bodySpots.forEach(
    ([x, y, w, h, r], i) => {
      oval(
        `body-scale-${i}`,
        "body",
        x, y, w, h,
        C.skinDeep,
        {
          opacity: 0.24,
          rotation: r
        }
      );
    }
  );

  makeFoot("foot-near", true);

  // ==========================================================
  // 11. Head crest
  // ==========================================================

  const crestPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  for (
    const [name, x, y, w, h, r] of crestPlates
  ) {
    plate(
      name,
      "crest",
      x, y, w, h, r
    );
  }

  // ==========================================================
  // 12. Shared anatomical jaw geometry
  // ==========================================================
  //
  // v4:
  //   Almost parallel top and bottom contours.
  //
  // v5:
  //   Thick rounded chin, broad convex underside,
  //   soft front nose and continuous rear cheek.
  //
  // The first five points form the upper jaw boundary.
  // The cavity derives its lower boundary from these same
  // points, reversed and slightly inset under the painted jaw.
  //
  // All handles are explicit. There are no radius-based corners.

  const JAW_X = 6;
  const JAW_Y = 24;

  const jawPoints = curves(
    // Rounded front lip.
    [-71, 0, -38, 4.8, 7.2],

    // Convex upper lip.
    [-53, -5, -3, 8.0, 12.0],
    [-29, -5.5, 3, 12.0, 11.0],

    // Slight upward turn toward the jaw hinge.
    [-7, -7, -8, 8.0, 6.2],

    // Rounded rear cheek and hinge.
    [10, 2, 83, 7.0, 9.0],
    [5, 19, 127, 7.5, 9.5],

    // Full, convex lower cheek.
    [-17, 28, 168, 11.0, 12.0],
    [-42, 29, 186, 13.0, 11.0],

    // Rounded chin, rather than a thin plate.
    [-64, 22, -146, 9.5, 8.0],
    [-76, 10, -91, 6.5, 5.5]
  );

  function jawWorld(
    x: number,
    y: number,
    angle: number
  ): Vec {
    const q = rotate(x, y, angle);

    return {
      x: JAW_X + q.x,
      y: JAW_Y + q.y
    };
  }

  function reversedJawVertex(
    index: number,
    angle: number,
    inset = 2
  ): Point {
    const p = jawPoints[index];
    const d = distances(p);

    const q = jawWorld(
      p.x,
      p.y + inset,
      angle
    );

    return curve(
      q.x,
      q.y,
      (p.cubic?.rotation ?? 0) +
        angle + 180,
      d.outDistance,
      d.inDistance
    );
  }

  // ==========================================================
  // 13. Mouth cavity and depth
  // ==========================================================
  //
  // Mouth painter order:
  //
  //  1. Dark cavity
  //  2. Internal wall
  //  3. Recessed throat
  //  4. Roof shadow
  //  5. Lower reflected light
  //  6. Tongue cast shadow
  //  7. Rounded tongue
  //  8. Lower jaw
  //  9. Upper head
  // 10. Teeth and lip details
  //
  // All interior shapes are clipped by the dynamic cavity.
  // The lower jaw intentionally covers the tongue's bottom.

  function cavityAt(
    angle: number
  ): Point[] {
    const a = clamp(
      -angle / 35,
      0,
      1
    );

    const front = jawWorld(
      jawPoints[0].x,
      jawPoints[0].y + 2,
      angle
    );

    // A convex rear corner preserves the cheek connection.
    // A round concave transition at the front avoids a
    // rigid triangular membrane between the upper/lower lips.
    return [
      curve(
        -73, 21,
        -6,
        4, 10
      ),

      curve(
        -50, 19.5,
        0,
        11, 12
      ),

      curve(
        -24, 20,
        -3,
        12, 11
      ),

      curve(
        -2, 19,
        6,
        8, 6
      ),

      curve(
        13, 27,
        91,
        6 + a * 2,
        7 + a * 3
      ),

      reversedJawVertex(
        3,
        angle,
        3
      ),

      reversedJawVertex(
        2,
        angle,
        3
      ),

      reversedJawVertex(
        1,
        angle,
        3
      ),

      reversedJawVertex(
        0,
        angle,
        2
      ),

      curve(
        lerp(-74, front.x - 4.5, 0.45 + a * 0.20),
        lerp(24, front.y, 0.49),
        -98,
        3 + a * 7,
        3 + a * 7
      )
    ];
  }

  const cavityPoints = cavityAt(0);
  const mouthClipPoints = cavityAt(0);

  path(
    "mouth-cavity",
    "mouth",
    0, 0,
    cavityPoints,
    C.mouthDeep,
    {
      fill: {
        gradient: directedGradient(
          -30, 16,
          -20, 66,
          [
            ["#211925", 0],
            ["#342232", 0.27],
            ["#503044", 0.65],
            ["#794657", 1]
          ]
        )
      },
      stroke: stroke(INNER),
      opacity: 0
    }
  );

  mask(
    "mouth-clip",
    "mouth",
    mouthClipPoints
  );

  // ----------------------------------------------------------
  // 13a. Internal wall
  // ----------------------------------------------------------
  //
  // The cavity must not be uniformly dark.
  // A muted warm wall surrounds the deepest recess.

  path(
    "mouth-inner-wall",
    "mouth-depth",
    0, 0,
    curves(
      [-64, 30, -23, 7, 13],
      [-39, 24, -4, 12, 14],
      [-10, 25, 12, 10, 10],
      [8, 34, 82, 7, 10],
      [-4, 56, 145, 12, 12],
      [-31, 64, 177, 13, 13],
      [-56, 54, -136, 11, 9],
      [-69, 42, -91, 6, 5]
    ),
    C.mouthWall,
    {
      fill: {
        gradient: directedGradient(
          -47, 25,
          -17, 61,
          [
            ["#392435", 0],
            ["#633747", 0.5],
            ["#945363", 1]
          ]
        )
      },
      opacity: 0.82
    }
  );

  // ----------------------------------------------------------
  // 13b. Deep throat recess
  // ----------------------------------------------------------

  oval(
    "throat-rim",
    "mouth-depth",
    -8, 38,
    31, 30,
    C.throatRim,
    {
      rotation: 17,
      fill: {
        gradient: radialGradient(
          1, 0, 18,
          [
            ["#281D2B", 0],
            ["#4A2A3D", 0.65],
            ["#764254", 1]
          ]
        )
      },
      opacity: 0.95
    }
  );

  path(
    "throat-depth",
    "mouth-depth",
    -6, 36,
    curves(
      [-10, -7, -42, 4, 4.5],
      [0, -11, 2, 4.5, 4.5],
      [9, -5, 67, 4.5, 5],
      [10, 6, 110, 4.5, 4.5],
      [2, 12, 174, 4.5, 4.5],
      [-8, 8, -132, 4.5, 4.5],
      [-12, 0, -87, 3, 3]
    ),
    C.throat,
    {
      fill: {
        gradient: radialGradient(
          1, -2, 14,
          [
            ["#17131E", 0],
            ["#241926", 0.65],
            ["#382132", 1]
          ]
        )
      },
      opacity: 0.98
    }
  );

  // ----------------------------------------------------------
  // 13c. Upper jaw occlusion shadow
  // ----------------------------------------------------------

  path(
    "mouth-roof-shadow",
    "mouth-interior",
    0, 0,
    curves(
      [-77, 16, -4, 4, 13],
      [-44, 15, 1, 14, 15],
      [-9, 16, 9, 12, 10],
      [14, 26, 96, 8, 8],
      [-4, 34, 176, 9, 11],
      [-32, 29, -169, 13, 12],
      [-62, 32, 160, 9, 7],
      [-75, 26, -99, 5, 4]
    ),
    C.mouthRoof,
    {
      fill: {
        gradient: directedGradient(
          0, 17,
          0, 35,
          [
            ["#1C1622", 0],
            ["#2B1D2D", 0.45],
            ["#513044", 1]
          ]
        )
      },
      opacity: 0.90
    }
  );

  // ----------------------------------------------------------
  // 13d. Reflected light along the mouth floor
  // ----------------------------------------------------------

  g(
    "mouth-floor",
    "mouth-interior",
    -37, 39
  );

  path(
    "mouth-floor-bounce",
    "mouth-floor",
    0, 0,
    curves(
      [-30, -3, -28, 4, 8],
      [-11, -8, 0, 8, 10],
      [13, -5, 18, 8, 9],
      [29, 4, 84, 5, 5],
      [15, 13, 170, 7, 9],
      [-9, 12, -174, 10, 9],
      [-29, 7, -132, 6, 4]
    ),
    C.mouthBounce,
    {
      fill: {
        gradient: radialGradient(
          -8, -1, 30,
          [
            ["#B97782", 0],
            ["#9D5B6C", 0.48],
            ["#704052", 1]
          ]
        )
      },
      opacity: 0.46
    }
  );

  // ==========================================================
  // 14. Rounded tongue volume
  // ==========================================================
  //
  // The tongue is a raised organic volume, not a pink band.
  //
  // Geometry:
  //   - Full rounded tip.
  //   - Slight central groove.
  //   - Broad lobes.
  //   - Darker root toward the back of the mouth.
  //
  // Its coordinate system is independent of the jaw, but its
  // position follows the same jaw-angle function.

  oval(
    "tongue-contact-shadow",
    "tongue",
    2, 5,
    48, 17,
    "#321C2B",
    {
      opacity: 0.65,
      rotation: -3
    }
  );

  const tonguePoints = curves(
    // Left/front rounded tip.
    [-23, 0, -91, 5.2, 5.5],

    // Upper convex surface.
    [-15, -10, -25, 5.5, 7.0],

    // Shallow groove between tongue lobes.
    [-4, -10.5, 16, 4.0, 3.4],
    [1, -8.8, 0, 2.7, 3.0],

    // Rear lobe.
    [11, -10, 5, 4.5, 6.0],
    [22, -4, 67, 5.5, 5.0],

    // Root and underside.
    [20, 7, 133, 4.8, 5.5],
    [8, 13, 174, 5.5, 8.0],
    [-9, 12, 190, 7.5, 7.0],
    [-20, 7, -132, 5.0, 4.5]
  );

  path(
    "tongue-shape",
    "tongue",
    0, 0,
    tonguePoints,
    C.tongue,
    {
      fill: {
        gradient: radialGradient(
          -11, -6, 33,
          [
            ["#FFD1C7", 0],
            ["#F3ABB0", 0.34],
            ["#E28A9C", 0.62],
            ["#B85C79", 0.84],
            ["#913D5D", 1]
          ]
        )
      },
      stroke: stroke(
        1.1,
        "#824057"
      )
    }
  );

  // Root shadow: a curved volumetric band at the back.
  path(
    "tongue-root-shadow",
    "tongue",
    0, 0,
    curves(
      [13, -8, 20, 3.4, 4.2],
      [20, -3, 65, 4.0, 4.2],
      [18, 7, 140, 4.0, 5.0],
      [6, 11, 178, 5.0, 5.0],
      [2, 7, -86, 3.0, 3.5],
      [10, 0, -46, 4.0, 3.2]
    ),
    C.tongueDeep,
    {
      fill: {
        gradient: directedGradient(
          3, -7,
          22, 7,
          [
            ["#C4778A", 0],
            ["#9A4665", 0.65],
            ["#78354F", 1]
          ]
        )
      },
      opacity: 0.48,
      clipBy: id("tongue-shape")
    }
  );

  // Soft lower form shadow.
  path(
    "tongue-underside",
    "tongue",
    0, 0,
    curves(
      [-20, 4, 25, 3.5, 6.0],
      [-8, 8, 3, 6.0, 8.0],
      [9, 6, -12, 7.0, 5.5],
      [19, 3, 88, 3.5, 3.0],
      [14, 10, 154, 4.0, 5.0],
      [2, 12.5, 180, 6.0, 7.0],
      [-13, 10, -157, 6.0, 5.0]
    ),
    C.tongueShade,
    {
      opacity: 0.37,
      clipBy: id("tongue-shape")
    }
  );

  // Broad light on the rounded front lobe.
  path(
    "tongue-form-light",
    "tongue",
    0, 0,
    curves(
      [-19, -2, -77, 2.5, 3.5],
      [-13, -7, -24, 3.5, 4.5],
      [-5, -7.5, 16, 4.0, 4.0],
      [-1, -3, 85, 3.0, 3.0],
      [-7, 2.5, 161, 4.5, 4.5],
      [-15, 3, -142, 3.5, 3.0]
    ),
    C.tongueLight,
    {
      fill: {
        gradient: radialGradient(
          -12, -5, 13,
          [
            ["#FFE1D5", 0],
            ["#FFC9C3", 0.55],
            ["#F0A4AE", 1]
          ]
        )
      },
      opacity: 0.55,
      clipBy: id("tongue-shape")
    }
  );

  // Second lobe light, deliberately weaker than the front.
  oval(
    "tongue-rear-lobe-light",
    "tongue",
    8, -5,
    14, 8,
    "#F4B3B9",
    {
      opacity: 0.34,
      rotation: 12,
      clipBy: id("tongue-shape")
    }
  );

  // The central groove is a tapered filled curve, not a
  // uniform stroke. It ends before the rounded tongue tip.
  path(
    "tongue-fold",
    "tongue",
    0, 0,
    curves(
      [0.2, -8.4, 91, 0, 2.7],
      [0.6, -2.1, 78, 2.4, 2.0],
      [2.7, 3.5, 90, 2.0, 0],
      [-0.3, -1.7, -105, 2.5, 2.5],
      [-1.0, -6.2, -89, 2.0, 1.0]
    ),
    C.tongueDeep,
    {
      opacity: 0.43,
      clipBy: id("tongue-shape")
    }
  );

  // Small soft reflection rather than a white hard stripe.
  oval(
    "tongue-shine",
    "tongue",
    -13, -5.5,
    10.0, 3.4,
    "#FFE8DF",
    {
      opacity: 0.61,
      rotation: -18,
      clipBy: id("tongue-shape")
    }
  );

  oval(
    "tongue-shine-pin",
    "tongue",
    -17, -2.8,
    3.6, 2.0,
    "#FFF2E9",
    {
      opacity: 0.43,
      rotation: -25,
      clipBy: id("tongue-shape")
    }
  );

  // ==========================================================
  // 15. Thick rounded lower jaw
  // ==========================================================
  //
  // The primary gradient is oriented vertically through the
  // jaw's actual local geometry, instead of treating it as a
  // flat rectangle with parallel shaded edges.

  path(
    "jaw-outline",
    "jaw",
    0, 0,
    jawPoints,
    C.jawMid,
    {
      fill: {
        gradient: directedGradient(
          -43, -8,
          -28, 30,
          [
            [C.jawLight, 0],
            ["#F1F1C9", 0.22],
            [C.jawMid, 0.49],
            [C.jawShade, 0.83],
            [C.jawDeep, 1]
          ]
        )
      },
      stroke: stroke()
    }
  );

  // ----------------------------------------------------------
  // 15a. Rounded chin highlight
  // ----------------------------------------------------------

  path(
    "jaw-light",
    "jaw",
    0, 0,
    curves(
      [-69, 5, -68, 3.0, 4.0],
      [-57, 0, -6, 5.5, 9.0],
      [-35, 1, 3, 9.0, 8.0],
      [-14, 0, 10, 6.0, 5.0],
      [-6, 6, 96, 3.5, 4.5],
      [-20, 17, 151, 7.0, 8.0],
      [-42, 20, 182, 10.0, 9.0],
      [-62, 14, -145, 7.0, 5.0]
    ),
    C.jawLight,
    {
      fill: {
        gradient: radialGradient(
          -48, 4, 35,
          [
            ["#FFF9E5", 0],
            ["#F6F4D1", 0.48],
            ["#DDE9B4", 1]
          ]
        )
      },
      opacity: 0.56,
      clipBy: id("jaw-outline")
    }
  );

  // ----------------------------------------------------------
  // 15b. Rear cheek turns into shadow
  // ----------------------------------------------------------

  path(
    "jaw-cheek-form",
    "jaw",
    0, 0,
    curves(
      [-3, -2, 7, 3.5, 4.0],
      [7, 3, 75, 4.5, 5.0],
      [2, 17, 126, 6.0, 6.5],
      [-15, 24, 163, 7.5, 7.5],
      [-29, 25, -171, 5.5, 4.5],
      [-20, 17, -37, 5.0, 5.5],
      [-10, 6, -57, 4.5, 4.0]
    ),
    C.jawDeep,
    {
      fill: {
        gradient: directedGradient(
          -23, 4,
          8, 18,
          [
            ["#C4D9A1", 0],
            ["#8CB987", 0.55],
            ["#5C9779", 1]
          ]
        )
      },
      opacity: 0.39,
      clipBy: id("jaw-outline")
    }
  );

  // ----------------------------------------------------------
  // 15c. Soft underside form shadow
  // ----------------------------------------------------------

  path(
    "jaw-lower-shade",
    "jaw",
    0, 0,
    curves(
      [-69, 13, 49, 3.5, 5.5],
      [-55, 21, 17, 6.0, 8.0],
      [-32, 24, -2, 9.0, 9.0],
      [-11, 19, -26, 7.0, 5.0],
      [1, 13, 103, 3.5, 4.0],
      [-8, 23, 145, 6.0, 8.0],
      [-27, 28, 177, 8.5, 10.0],
      [-48, 27, -164, 9.0, 7.0],
      [-65, 22, -132, 5.5, 5.0]
    ),
    C.jawDeep,
    {
      fill: {
        gradient: directedGradient(
          -40, 16,
          -37, 30,
          [
            ["#B8D3A0", 0],
            ["#8BB78A", 0.55],
            ["#659A78", 1]
          ]
        )
      },
      opacity: 0.54,
      clipBy: id("jaw-outline")
    }
  );

  // Reflected light at the underside of the rounded chin.
  path(
    "jaw-bounce",
    "jaw",
    0, 0,
    curves(
      [-59, 20, 24, 4.0, 6.0],
      [-42, 24, 2, 7.0, 7.0],
      [-25, 23, -13, 6.0, 4.0],
      [-18, 24, 159, 2.0, 3.0],
      [-37, 26, 181, 7.0, 7.0],
      [-55, 24, -151, 5.0, 3.0]
    ),
    C.jawBounce,
    {
      opacity: 0.28,
      clipBy: id("jaw-outline")
    }
  );

  // Small highlight on the convex front of the chin.
  oval(
    "jaw-chin-glow",
    "jaw",
    -60, 5.5,
    16, 7,
    "#FFF9E5",
    {
      opacity: 0.44,
      rotation: 16,
      clipBy: id("jaw-outline")
    }
  );

  // ----------------------------------------------------------
  // 15d. Inner lip transition
  // ----------------------------------------------------------
  //
  // A tapered shape adds thickness to the inner lip.
  // It appears only when the jaw opens.

  path(
    "jaw-inner-rim",
    "jaw",
    0, 0,
    curves(
      [-68, 0.5, -17, 0, 7.0],
      [-47, -2.5, 0, 9.0, 10.0],
      [-24, -3.2, -5, 10.0, 8.0],
      [-6, -5.1, 0, 6.0, 0],

      [-23, 0.6, 174, 7.0, 9.0],
      [-47, 1.2, 180, 10.0, 8.0],
      [-65, 2.6, -166, 4.5, 2.0]
    ),
    "#90AA7A",
    {
      fill: {
        gradient: directedGradient(
          -40, -4,
          -40, 4,
          [
            ["#738B66", 0],
            ["#B5C691", 0.60],
            ["#DFE6B4", 1]
          ]
        )
      },
      opacity: 0,
      clipBy: id("jaw-outline")
    }
  );

  // ==========================================================
  // 16. Main upper head
  // ==========================================================

  path(
    "head-outline",
    "head",
    0, 0,
    [
      smooth(-49, -49, -38, 16),
      smooth(-13, -66, -3, 19),
      smooth(25, -59, 29, 18),
      smooth(49, -32, 67, 17),
      smooth(54, 1, 98, 15),
      smooth(40, 25, 143, 14),
      smooth(15, 31, 179, 10),
      smooth(-1, 22, -166, 8),
      smooth(-27, 24, 179, 13),
      smooth(-54, 24, -177, 13),
      curve(-73, 22, -134, 6, 9),
      smooth(-82, 1, -94, 11),
      smooth(-70, -23, -42, 13)
    ],
    C.skin,
    {
      fill: shaded(
        C.skinLight,
        C.skinShade,
        140, 115,
        C.skin
      ),
      stroke: stroke()
    }
  );

  path(
    "head-rim-shadow",
    "head",
    0, 0,
    points(
      [30, -49, 40, 10],
      [47, -21, 79, 13],
      [45, 10, 112, 12],
      [24, 25, 154, 11],
      [13, 25, 196, 5],
      [23, 13, -58, 10],
      [29, -17, -96, 12]
    ),
    C.skinDeep,
    {
      opacity: 0.17
    }
  );

  path(
    "forehead-light",
    "head",
    0, 0,
    points(
      [-43, -45, -35, 10],
      [-19, -56, -5, 10],
      [5, -52, 24, 8],
      [10, -44, 131, 5],
      [-15, -43, 169, 10],
      [-36, -35, 162, 8],
      [-47, -37, -90, 4]
    ),
    C.light,
    {
      opacity: 0.40
    }
  );

  oval(
    "forehead-pin-light",
    "head",
    -34, -45,
    12, 5,
    C.white,
    {
      opacity: 0.46,
      rotation: -24
    }
  );

  path(
    "muzzle",
    "head",
    0, 0,
    points(
      [-67, -12, -29, 12],
      [-42, -17, 3, 13],
      [-15, -10, 26, 12],
      [2, 8, 72, 9],
      [-5, 18, 154, 8],
      [-29, 20, 178, 13],
      [-60, 20, -167, 12],
      [-76, 11, -106, 8],
      [-75, -3, -64, 7]
    ),
    C.muzzle,
    {
      fill: shaded(
        C.muzzleLight,
        C.muzzleShade,
        95, 49,
        C.muzzle
      )
    }
  );

  oval(
    "muzzle-highlight",
    "head",
    -56, -5,
    34, 11,
    C.light,
    {
      opacity: 0.38,
      rotation: -8
    }
  );

  oval(
    "nostril-far",
    "head",
    -67, 4,
    6, 8,
    C.skinDeep,
    {
      rotation: -27
    }
  );

  oval(
    "nostril-near",
    "head",
    -49, 3,
    8, 10,
    C.ink,
    {
      rotation: -23
    }
  );

  oval(
    "nostril-light",
    "head",
    -50, 0,
    2.7, 2.2,
    C.muzzleLight,
    {
      opacity: 0.52
    }
  );

  const headSpots: Array<
    [number, number, number, number, number]
  > = [
    [26, -42, 13, 8, 27],
    [37, -28, 10, 7, 48],
    [18, -51, 7, 5, -5],
    [39, -13, 6, 5, 18]
  ];

  headSpots.forEach(
    ([x, y, w, h, r], i) => {
      oval(
        `head-scale-${i}`,
        "head",
        x, y, w, h,
        C.skinDeep,
        {
          opacity: 0.24,
          rotation: r
        }
      );
    }
  );

  // ==========================================================
  // 17. Teeth and upper lip
  // ==========================================================

  function tooth(
    name: string,
    parent: string,
    x: number,
    y: number,
    size = 1,
    rotation = 0,
    opacity = 1
  ): void {
    path(
      name,
      parent,
      x, y,
      curves(
        [
          -5 * size, -2 * size,
          -18, 2.5 * size, 3.0 * size
        ],

        [
          5 * size, -2 * size,
          18, 3.0 * size, 2.4 * size
        ],

        [
          5 * size, 3 * size,
          110, 2.5 * size, 2.3 * size
        ],

        [
          0, 9 * size,
          180, 2.3 * size, 2.3 * size
        ],

        [
          -5 * size, 3 * size,
          -105, 2.5 * size, 2.5 * size
        ]
      ),
      C.ivory,
      {
        fill: shaded(
          C.ivory,
          C.ivoryShade,
          12 * size,
          14 * size
        ),
        stroke: stroke(FINE),
        rotation,
        opacity
      }
    );

    oval(
      `${name}-light`,
      parent,
      x - 1.5 * size,
      y + 0.8 * size,
      2.5 * size,
      3.3 * size,
      C.white,
      {
        opacity: opacity * 0.38,
        rotation
      }
    );
  }

  tooth(
    "upper-tooth-main",
    "head",
    -46, 23,
    0.96, -6
  );

  tooth(
    "upper-tooth-secondary",
    "head",
    -17, 23,
    0.66, 5, 0
  );

  // Thin soft lip highlight above the mouth cavity.
  path(
    "upper-lip-light",
    "head",
    0, 0,
    curves(
      [-69, 19, -9, 0, 6],
      [-49, 18.2, 2, 8, 9],
      [-25, 18.7, -5, 9, 7],
      [-8, 17.5, -14, 5, 0],
      [-25, 21.3, 177, 7, 9],
      [-49, 21, 183, 9, 8]
    ),
    C.muzzleLight,
    {
      opacity: 0.24
    }
  );

  line(
    "smile-dimple",
    "head",
    -1, 21,
    [
      curve(-5, -5, 12, 0, 3),
      smooth(0, -2, 48, 3),
      curve(2, 3, 91, 3, 0)
    ],
    C.skinDeep,
    INNER
  );

  path(
    "satisfied-smile",
    "head",
    -29, 23,
    curves(
      [-23, 0, 7, 0, 7],
      [0, 2, 0, 9, 9],
      [22, -3, -25, 7, 0],
      [0, 3.5, 179, 9, 9]
    ),
    C.ink,
    {
      opacity: 0
    }
  );

  // ==========================================================
  // 18. Anatomical eye aperture
  // ==========================================================
  //
  // The pupil and iris retain their dimensions.
  // Only the visible aperture and eyelid geometry change.
  //
  // The upper and lower boundaries converge toward the
  // same curved seam before the filled closed lid takes over.

  function aperture(
    w: number,
    h: number,
    closureAmount: number
  ): Point[] {
    const c = clamp(
      closureAmount,
      0,
      1
    );

    const rx = w / 2;
    const ry = h / 2;

    const late =
      smoothstep((c - 0.40) / 0.60);

    const sideX =
      rx * (1 - 0.10 * c);

    const sideY =
      1.3 * c;

    const upperY =
      lerp(-ry, 3.2, c);

    const lowerY =
      lerp(ry, 3.9, late);

    const upperDistance =
      Math.max(
        0.12,
        Math.abs(sideY - upperY) * 0.5523
      );

    const lowerDistance =
      Math.max(
        0.12,
        Math.abs(lowerY - sideY) * 0.5523
      );

    const sideRotation =
      90 - 48 * late;

    return curves(
      [
        0,
        upperY,
        0,
        sideX * 0.5523,
        sideX * 0.5523
      ],

      [
        sideX,
        sideY,
        sideRotation,
        upperDistance,
        lowerDistance
      ],

      [
        0,
        lowerY,
        180,
        sideX * 0.5523,
        sideX * 0.5523
      ],

      [
        -sideX,
        sideY,
        -sideRotation,
        lowerDistance,
        upperDistance
      ]
    );
  }

  // ==========================================================
  // 19. Tapered closed eyelid
  // ==========================================================
  //
  // A stroke with round caps cannot express natural taper.
  // Construct the entire eyelid as a narrow filled cubic ribbon.
  //
  // The upper and lower ribbon contours share their endpoints.
  // Thickness grows toward the middle of the eye and becomes
  // almost zero at both ends.
  //
  // Endpoint handles have zero length on the cusp side.
  // Adjacent handles produce a smooth, pointed termination.

  function closedLidAt(
    w: number,
    amount: number,
    near: boolean
  ): Point[] {
    const a = smoothstep(amount);

    const rx =
      w * lerp(0.455, 0.425, a);

    const edgeY = 1.3;

    const bend =
      lerp(
        near ? 3.4 : 2.9,
        near ? 5.7 : 4.8,
        a
      );

    const thickness =
      lerp(
        near ? 2.1 : 1.8,
        near ? 3.25 : 2.65,
        a
      );

    const cy = edgeY + bend;

    return curves(
      // Left tapered endpoint.
      [
        -rx,
        edgeY,
        25,
        0,
        rx * 0.20
      ],

      // Upper edge, left half.
      [
        -rx * 0.48,
        edgeY + bend * 0.68 - thickness * 0.36,
        18,
        rx * 0.18,
        rx * 0.22
      ],

      // Upper edge at the center.
      [
        0,
        cy - thickness * 0.50,
        0,
        rx * 0.26,
        rx * 0.26
      ],

      // Upper edge, right half.
      [
        rx * 0.48,
        edgeY + bend * 0.68 - thickness * 0.36,
        -18,
        rx * 0.22,
        rx * 0.18
      ],

      // Right tapered endpoint.
      [
        rx,
        edgeY,
        -25,
        rx * 0.20,
        0
      ],

      // Lower edge, right half.
      [
        rx * 0.48,
        edgeY + bend * 0.78 + thickness * 0.38,
        160,
        rx * 0.18,
        rx * 0.22
      ],

      // Lower edge at the center.
      [
        0,
        cy + thickness * 0.50,
        180,
        rx * 0.26,
        rx * 0.26
      ],

      // Lower edge, left half.
      [
        -rx * 0.48,
        edgeY + bend * 0.78 + thickness * 0.38,
        -160,
        rx * 0.22,
        rx * 0.18
      ]
    );
  }

  // A soft eyelid volume above the closed seam.
  // This is not an eye-shaped oval or a painted eye cover.
  function closedLidVolumeAt(
    w: number,
    amount: number
  ): Point[] {
    const a = smoothstep(amount);

    const rx =
      w * lerp(0.41, 0.39, a);

    const h =
      lerp(3.4, 5.2, a);

    return curves(
      [
        -rx, 0.2,
        -18, 0, rx * 0.26
      ],

      [
        0, -h,
        0, rx * 0.46, rx * 0.46
      ],

      [
        rx, 0.2,
        18, rx * 0.26, 0
      ],

      [
        0, h * 0.67,
        180, rx * 0.42, rx * 0.42
      ]
    );
  }

  function makeEye(
    parent: string,
    near: boolean
  ): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;

    const delay = near ? 0 : 1;

    function closedAt(f: number): number {
      return sampleKeys(
        closure,
        Math.max(0, f - delay)
      );
    }

    function eyeVisible(f: number): number {
      return 1 - smoothstep(
        (closedAt(f) - 0.84) / 0.13
      );
    }

    function lidVisible(f: number): number {
      return 1 - eyeVisible(f);
    }

    g(`${parent}-open`, parent);

    oval(
      `${parent}-socket`,
      `${parent}-open`,
      0, 0,
      w + 6,
      h + 5,
      C.skinDeep,
      {
        opacity: 0.12
      }
    );

    const clipPoints =
      aperture(w, h, 0);

    mask(
      `${parent}-clip`,
      `${parent}-open`,
      clipPoints
    );

    g(
      `${parent}-visible`,
      `${parent}-open`,
      0, 0,
      {
        clipBy: id(`${parent}-clip`)
      }
    );

    oval(
      `${parent}-sclera`,
      `${parent}-visible`,
      0, 0,
      w + 1,
      h + 1,
      C.sclera,
      {
        fill: shaded(
          C.white,
          C.scleraShade,
          w, h
        )
      }
    );

    const gazeX =
      near ? -3 : -2.5;

    g(
      `${parent}-gaze`,
      `${parent}-visible`,
      gazeX,
      1.5
    );

    oval(
      `${parent}-iris`,
      `${parent}-gaze`,
      0, 0,
      near ? 18 : 14.5,
      near ? 25 : 20.5,
      C.iris,
      {
        fill: shaded(
          C.iris,
          C.irisLight,
          18, 25
        )
      }
    );

    oval(
      `${parent}-iris-rim`,
      `${parent}-gaze`,
      0, 1,
      near ? 14 : 11,
      near ? 21 : 17,
      C.irisLight,
      {
        opacity: 0.20
      }
    );

    oval(
      `${parent}-pupil`,
      `${parent}-gaze`,
      -0.8, -0.7,
      near ? 12.5 : 10,
      near ? 20 : 16.5,
      C.pupil
    );

    oval(
      `${parent}-shine-large`,
      `${parent}-gaze`,
      -3.6, -6.5,
      near ? 6.4 : 5.2,
      near ? 7.4 : 6,
      C.white
    );

    oval(
      `${parent}-shine-small`,
      `${parent}-gaze`,
      3.1, 5.4,
      2.6, 2.6,
      C.white,
      {
        opacity: 0.86
      }
    );

    line(
      `${parent}-reflection`,
      `${parent}-gaze`,
      0, 0,
      [
        curve(-4.5, 7.2, 32, 0, 2.8),
        smooth(0, 9.1, 0, 2.1),
        curve(4.5, 7, -35, 2.8, 0)
      ],
      C.irisLight,
      FINE,
      {
        opacity: 0.79
      }
    );

    const outlinePoints =
      aperture(w, h, 0);

    registerShape({
      id: id(`${parent}-outline`),
      parent: id(`${parent}-open`),
      type: "polygon",
      x: 0,
      y: 0,
      points: outlinePoints,
      closed: true,
      stroke: stroke(INNER)
    });

    // Upper eyelid crease during partial closure.
    g(
      `${parent}-lid-fold`,
      parent,
      0,
      -h / 2 - 3,
      {
        opacity: 0
      }
    );

    path(
      `${parent}-lid-fold-line`,
      `${parent}-lid-fold`,
      0, 0,
      curves(
        [
          -w * 0.37,
          1.5,
          -17,
          0,
          w * 0.15
        ],

        [
          0,
          -0.9,
          0,
          w * 0.22,
          w * 0.22
        ],

        [
          w * 0.37,
          1.0,
          17,
          w * 0.15,
          0
        ],

        [
          0,
          0.25,
          180,
          w * 0.22,
          w * 0.22
        ]
      ),
      C.skinDeep,
      {
        opacity: 0.58
      }
    );

    // --------------------------------------------------------
    // Closed-eye group
    // --------------------------------------------------------

    g(
      `${parent}-closed`,
      parent,
      0, 0,
      {
        opacity: 0
      }
    );

    const lidVolumePoints =
      closedLidVolumeAt(w, 0);

    path(
      `${parent}-closed-volume`,
      `${parent}-closed`,
      0, 0,
      lidVolumePoints,
      C.skinMid,
      {
        fill: {
          gradient: directedGradient(
            0, -5,
            0, 4,
            [
              [C.skinLight, 0],
              [C.skin, 0.52],
              [C.skinShade, 1]
            ]
          )
        },
        opacity: 0.34
      }
    );

    // Reflected eyelid light, positioned above the seam.
    path(
      `${parent}-closed-light`,
      `${parent}-closed`,
      0, 0,
      curves(
        [-w * 0.30, -1.1, -20, 0, w * 0.12],
        [0, -3.0, 0, w * 0.16, w * 0.16],
        [w * 0.30, -1.2, 20, w * 0.12, 0],
        [0, -1.6, 180, w * 0.16, w * 0.16]
      ),
      C.skinLight,
      {
        opacity: 0.42
      }
    );

    const closedPoints =
      closedLidAt(w, 0, near);

    // Actual tapered eyelid ribbon: no stroke.
    path(
      `${parent}-closed-line`,
      `${parent}-closed`,
      0, 0,
      closedPoints,
      C.ink
    );

    // Delicate fold below the seam.
    // Both ends taper to zero rather than using a round cap.
    path(
      `${parent}-closed-fold`,
      `${parent}-closed`,
      0, 0,
      curves(
        [-w * 0.24, 6.3, 15, 0, w * 0.10],
        [0, 7.5, 0, w * 0.15, w * 0.15],
        [w * 0.24, 6.3, -15, w * 0.10, 0],
        [0, 8.25, 180, w * 0.15, w * 0.15]
      ),
      C.skinDeep,
      {
        opacity: 0.24
      }
    );

    // The aperture mask and painted outline must always
    // use identical geometry and animation sampling.

    animatePath(
      `${parent}-clip`,
      clipPoints,
      (_p, index, f) =>
        aperture(
          w,
          h,
          closedAt(f)
        )[index],
      1
    );

    animatePath(
      `${parent}-outline`,
      outlinePoints,
      (_p, index, f) =>
        aperture(
          w,
          h,
          closedAt(f)
        )[index],
      1
    );

    // Closed eyelid curvature and thickness follow the yawn.
    // Both paths use only asymmetric cubic vertex properties.

    animatePath(
      `${parent}-closed-line`,
      closedPoints,
      (_p, index, f) =>
        closedLidAt(
          w,
          mouthAmount(f),
          near
        )[index],
      1
    );

    animatePath(
      `${parent}-closed-volume`,
      lidVolumePoints,
      (_p, index, f) =>
        closedLidVolumeAt(
          w,
          mouthAmount(f)
        )[index],
      1
    );

    sampledTrack(
      `${parent}-open`,
      "opacity",
      eyeVisible
    );

    sampledTrack(
      `${parent}-closed`,
      "opacity",
      lidVisible
    );

    sampledTrack(
      `${parent}-socket`,
      "opacity",
      f =>
        0.12 *
        Math.pow(
          1 - closedAt(f),
          1.8
        ),
      2
    );

    sampledTrack(
      `${parent}-lid-fold`,
      "y",
      f =>
        lerp(
          -h / 2 - 3,
          -1.8,
          closedAt(f)
        )
    );

    sampledTrack(
      `${parent}-lid-fold`,
      "opacity",
      f => {
        const c = closedAt(f);

        return (
          smoothstep(c / 0.20) *
          (
            1 -
            smoothstep(
              (c - 0.70) / 0.30
            )
          )
        );
      }
    );

    sampledTrack(
      `${parent}-closed`,
      "scaleX",
      f =>
        1 -
        0.035 *
        mouthAmount(f),
      2
    );

    sampledTrack(
      `${parent}-closed`,
      "rotation",
      f =>
        (near ? -1 : 1) *
        2.0 *
        mouthAmount(f),
      2
    );

    sampledTrack(
      `${parent}-closed-fold`,
      "y",
      f =>
        mouthAmount(f) *
        (near ? 1.9 : 1.6)
    );

    sampledTrack(
      `${parent}-closed-fold`,
      "opacity",
      f =>
        0.24 +
        0.08 *
        smoothstep(
          mouthAmount(f)
        )
    );

    sampledTrack(
      `${parent}-closed-volume`,
      "opacity",
      f =>
        0.28 +
        0.12 *
        smoothstep(
          mouthAmount(f)
        )
    );

    const gazeXKeys: Key[] = [
      [0, gazeX],
      [16, gazeX - 1],
      [35, gazeX],
      [47, gazeX + 1.9],
      [64, gazeX + 1.1],
      [80, gazeX],
      [93, gazeX + 2],
      [111, gazeX + 0.8],
      [128, gazeX],
      [145, gazeX - 0.5],
      [165, gazeX],
      [220, gazeX],
      [234, gazeX + 0.5],
      [250, gazeX - 0.6],
      [264, gazeX],
      [END, gazeX]
    ];

    tr(
      `${parent}-gaze`,
      "x",
      gazeXKeys
    );

    const gazeYKeys: Key[] = [
      [0, 1.5],
      [35, 1.5],
      [48, 3.7],
      [62, 3.5],
      [80, 1.5],
      [93, 3.8],
      [108, 3.2],
      [125, 1.5],
      [145, 2.3],
      [165, 2.8],
      [220, 2.8],
      [234, 2.4],
      [250, 1.5],
      [END, 1.5]
    ];

    // The eye remains a rigid eyeball.
    // Only gaze position and the eyelid aperture change.

    sampledTrack(
      `${parent}-gaze`,
      "y",
      f =>
        sampleKeys(
          gazeYKeys,
          f
        ) +
        2.4 *
        Math.sin(
          Math.PI *
          closedAt(f)
        )
    );
  }

  makeEye(
    "eye-far",
    false
  );

  makeEye(
    "eye-near",
    true
  );

  // ==========================================================
  // 20. Eyebrows
  // ==========================================================

  line(
    "brow-far-shape",
    "brow-far",
    0, 0,
    [
      curve(-8, 2, -33, 0, 4),
      smooth(0, -2, 0, 4),
      curve(8, 1, 29, 4, 0)
    ],
    C.skinDeep,
    3.0
  );

  line(
    "brow-near-shape",
    "brow-near",
    0, 0,
    [
      curve(-11, 2, -28, 0, 5),
      smooth(0, -3, 0, 5),
      curve(11, 0, 29, 5, 0)
    ],
    C.skinDeep,
    3.2
  );

  // ==========================================================
  // 21. Cheeks and freckles
  // ==========================================================

  oval(
    "cheek-near-soft",
    "head",
    29, 13,
    27, 17,
    C.blushWarm,
    {
      opacity: 0.27,
      rotation: -15
    }
  );

  oval(
    "cheek-near-core",
    "head",
    28, 13,
    19, 10,
    C.blush,
    {
      opacity: 0.44,
      rotation: -15
    }
  );

  oval(
    "cheek-near-light",
    "head",
    25, 10,
    10, 4,
    C.blushLight,
    {
      opacity: 0.54,
      rotation: -15
    }
  );

  oval(
    "cheek-far",
    "head",
    -66, 16,
    14, 7,
    C.blushWarm,
    {
      opacity: 0.45,
      rotation: 13
    }
  );

  const freckles: Array<
    [number, number, number]
  > = [
    [20, 10, 2.5],
    [26, 15, 2.1],
    [32, 10, 2.7],
    [-63, 13, 2.0],
    [-57, 16, 1.8]
  ];

  freckles.forEach(
    ([x, y, size], i) => {
      oval(
        `freckle-${i}`,
        "head",
        x, y,
        size, size,
        mix(
          C.skinDeep,
          C.blush,
          0.18
        ),
        {
          opacity: 0.54
        }
      );
    }
  );

  makeArm(
    "arm-near",
    true
  );

  // ==========================================================
  // 22. Continuous tail deformation
  // ==========================================================
  //
  // Apply the same deformation field to the silhouette,
  // form shadow, highlight and small dorsal plate.
  //
  // All animated cubic vertices are normalized by animatePath.
  // No mirrored distance tracks are emitted.

  function tailField(
    x: number,
    y: number,
    f: number
  ): Vec {
    const u = clamp(
      (x + 12) / 94,
      0,
      1
    );

    const phase =
      TAU * 3 * f / END -
      u * 1.08;

    const bend = u * u;

    const amplitude =
      11.4 -
      2.2 *
      mouthAmount(f);

    const dy =
      Math.sin(phase) *
        amplitude *
        bend +
      Math.sin(
        phase * 2 + 0.3
      ) *
        bend;

    const dx =
      -Math.cos(phase) *
        2.8 *
        bend +
      dy * 0.08 +
      (y + 12) *
        Math.sin(phase) *
        0.020 *
        u;

    return {
      x: x + dx,
      y: y + dy
    };
  }

  function deformTailVertex(
    p: Point,
    f: number
  ): Point {
    const q = tailField(
      p.x,
      p.y,
      f
    );

    if (!p.cubic) {
      throw new Error(
        "dino: tail requires cubic vertices"
      );
    }

    const angle =
      p.cubic.rotation * DEG;

    const tx = Math.cos(angle);
    const ty = Math.sin(angle);

    const epsilon = 0.25;

    const a = tailField(
      p.x - tx * epsilon,
      p.y - ty * epsilon,
      f
    );

    const b = tailField(
      p.x + tx * epsilon,
      p.y + ty * epsilon,
      f
    );

    const vx =
      (b.x - a.x) /
      (2 * epsilon);

    const vy =
      (b.y - a.y) /
      (2 * epsilon);

    const rotation = unwrapAngle(
      Math.atan2(vy, vx) / DEG,
      p.cubic.rotation
    );

    const scale = clamp(
      Math.hypot(vx, vy),
      0.70,
      1.35
    );

    const d = distances(p);

    return curve(
      q.x,
      q.y,
      rotation,
      d.inDistance * scale,
      d.outDistance * scale
    );
  }

  const animatedTailPaths: Array<
    [string, Point[]]
  > = [
    [
      "tail-main",
      tailPoints
    ],
    [
      "tail-form-shadow",
      tailShadePoints
    ],
    [
      "tail-highlight",
      tailLightPoints
    ]
  ];

  for (
    const [name, vertices]
    of animatedTailPaths
  ) {
    animatePath(
      name,
      vertices,
      (p, _index, f) =>
        deformTailVertex(p, f),
      3
    );
  }

  sampledTrack(
    "tail-plate",
    "x",
    f =>
      tailField(
        12, -14, f
      ).x,
    3
  );

  sampledTrack(
    "tail-plate",
    "y",
    f =>
      tailField(
        12, -14, f
      ).y,
    3
  );

  tr(
    "tail",
    "rotation",
    [
      [0, 0],
      [27, -3],
      [48, 2],
      [62, 5, SETTLE],
      [73, -2],
      [84, -3],
      [100, 2],
      [106, 5, SETTLE],
      [118, -2],
      [140, 0],
      [163, -3],
      [188, 2],
      [203, 3],
      [224, -2],
      [248, 1],
      [270, -2],
      [END, 0]
    ]
  );

  tr(
    "tail",
    "y",
    [
      [0, 48],
      [41, 48],
      [55, 46],
      [64, 50, SETTLE],
      [79, 48],
      [98, 46],
      [108, 50, SETTLE],
      [124, 48],
      [165, 46],
      [190, 45],
      [220, 49],
      [241, 48],
      [END, 48]
    ]
  );

  // ==========================================================
  // 23. Grounded foot stomps
  // ==========================================================
  //
  // Anticipation:
  //   body weight shifts onto the supporting foot.
  //
  // Lift:
  //   the active foot leaves the floor.
  //
  // Impact:
  //   fast descent, compression, rebound.
  //
  // The supporting foot remains independently grounded.

  function stomp(
    name: string,
    shadowName: string,
    start: number,
    liftHeight: number
  ): void {
    const floor = 96;

    tr(
      name,
      "y",
      [
        [0, floor],
        [start, floor],
        [start + 8, floor, LIFT],
        [start + 18, floor - liftHeight],
        [
          start + 22,
          floor - liftHeight * 1.035,
          FALL
        ],
        [
          start + 29,
          floor,
          "hold"
        ],
        [start + 42, floor],
        [END, floor]
      ]
    );

    tr(
      name,
      "rotation",
      [
        [0, 0],
        [start + 8, 0, LIFT],
        [start + 16, -7],
        [start + 22, -9, FALL],
        [start + 29, 0],
        [END, 0]
      ]
    );

    tr(
      name,
      "scaleY",
      [
        [0, 1],
        [start, 1],
        [start + 6, 0.975, LIFT],
        [start + 18, 1.025],
        [start + 22, 1.055, FALL],
        [start + 29, 0.87, SETTLE],
        [start + 35, 1.025],
        [start + 43, 1],
        [END, 1]
      ]
    );

    tr(
      name,
      "scaleX",
      [
        [0, 1],
        [start, 1],
        [start + 6, 1.025, LIFT],
        [start + 18, 0.985],
        [start + 22, 0.96, FALL],
        [start + 29, 1.105, SETTLE],
        [start + 35, 0.985],
        [start + 43, 1],
        [END, 1]
      ]
    );

    tr(
      shadowName,
      "opacity",
      [
        [0, 1],
        [start + 8, 1],
        [start + 18, 0.32],
        [start + 22, 0.27, FALL],
        [start + 29, 1, SETTLE],
        [start + 42, 1],
        [END, 1]
      ]
    );

    tr(
      shadowName,
      "scaleX",
      [
        [0, 1],
        [start + 8, 1],
        [start + 18, 0.87],
        [start + 22, 0.82, FALL],
        [start + 29, 1.12, SETTLE],
        [start + 42, 1],
        [END, 1]
      ]
    );

    tr(
      `${shadowName}-contact`,
      "opacity",
      [
        [
          0,
          0.21 * shadowOpacity
        ],
        [
          start + 8,
          0.21 * shadowOpacity
        ],
        [
          start + 18,
          0.02 * shadowOpacity
        ],
        [
          start + 22,
          0.01 * shadowOpacity,
          FALL
        ],
        [
          start + 29,
          0.29 * shadowOpacity,
          SETTLE
        ],
        [
          start + 42,
          0.21 * shadowOpacity
        ],
        [
          END,
          0.21 * shadowOpacity
        ]
      ]
    );
  }

  stomp(
    "foot-near",
    "ground-near",
    33,
    21
  );

  stomp(
    "foot-far",
    "ground-far",
    76,
    18
  );

  // ==========================================================
  // 24. Body weight transfer
  // ==========================================================

  tr(
    "upper",
    "x",
    [
      [0, 0],
      [27, 0],
      [36, 3.5, LIFT],
      [43, 7.5],
      [53, 8, FALL],
      [62, 2.0, SETTLE],
      [70, -1.0],
      [76, 0],
      [83, -3.5, LIFT],
      [91, -7.5],
      [98, -8, FALL],
      [105, -2.0, SETTLE],
      [114, 1.0],
      [125, 0],
      [144, -0.5],
      [181, 1.5],
      [199, 1.8],
      [228, -0.8],
      [250, 0],
      [END, 0]
    ]
  );

  tr(
    "upper",
    "y",
    [
      [0, 57],
      [24, 56],
      [33, 57],
      [41, 60, LIFT],
      [51, 53],
      [55, 52.5, FALL],
      [62, 62, SETTLE],
      [70, 55.2],
      [80, 57],
      [84, 60, LIFT],
      [94, 53],
      [98, 52.5, FALL],
      [105, 62, SETTLE],
      [113, 55.2],
      [124, 57],
      [144, 59],
      [166, 55],
      [190, 53.5],
      [201, 54],
      [218, 57],
      [233, 59, SETTLE],
      [250, 57],
      [267, 56],
      [END, 57]
    ]
  );

  tr(
    "upper",
    "rotation",
    [
      [0, 0],
      [30, 0],
      [44, 3.6],
      [53, 4.0, FALL],
      [63, -1.6, SETTLE],
      [73, 0.7],
      [80, 0],
      [93, -3.6],
      [98, -4.0, FALL],
      [106, 1.6, SETTLE],
      [116, -0.6],
      [127, 0],
      [145, -1.4],
      [171, 2.0],
      [193, 2.4],
      [208, 1.4],
      [233, -1.2],
      [250, 0],
      [END, 0]
    ]
  );

  // ==========================================================
  // 25. Torso squash and stretch
  // ==========================================================

  const bodyScaleY: Key[] = [
    [0, 1],
    [24, 1.025],
    [33, 1],
    [41, 0.96, LIFT],
    [53, 1.05, FALL],
    [62, 0.91, SETTLE],
    [70, 1.035],
    [80, 1],
    [84, 0.96, LIFT],
    [97, 1.05, FALL],
    [105, 0.91, SETTLE],
    [113, 1.035],
    [126, 1],
    [145, 0.973, LIFT],
    [170, 1.045],
    [193, 1.07],
    [202, 1.06],
    [218, 1.025],
    [233, 0.955, SETTLE],
    [250, 1],
    [267, 1.022],
    [END, 1]
  ];

  tr(
    "body",
    "scaleY",
    bodyScaleY
  );

  tr(
    "body",
    "scaleX",
    [
      [0, 1],
      [24, 1.012],
      [33, 1],
      [41, 1.032, LIFT],
      [53, 0.975, FALL],
      [62, 1.085, SETTLE],
      [70, 0.982],
      [80, 1],
      [84, 1.032, LIFT],
      [97, 0.975, FALL],
      [105, 1.085, SETTLE],
      [113, 0.982],
      [126, 1],
      [145, 1.016],
      [170, 1.018],
      [193, 1.044],
      [202, 1.04],
      [218, 1.025],
      [233, 1.05, SETTLE],
      [250, 1],
      [267, 1.012],
      [END, 1]
    ]
  );

  // ==========================================================
  // 26. Head overlap and yawn posture
  // ==========================================================

  tr(
    "head-pivot",
    "y",
    [
      [0, -65],
      [25, -66.2],
      [36, -65],
      [54, -67, FALL],
      [66, -60.8, SETTLE],
      [75, -66.2],
      [83, -65],
      [98, -67, FALL],
      [109, -60.8, SETTLE],
      [118, -66.2],
      [130, -65],
      [145, -62, LIFT],
      [164, -67],
      [185, -71],
      [198, -72],
      [210, -69],
      [234, -62, SETTLE],
      [251, -65],
      [267, -66.1],
      [END, -65]
    ]
  );

  tr(
    "head-pivot",
    "rotation",
    [
      [0, 0],
      [27, -1.3],
      [38, 0],
      [53, -3.4, FALL],
      [67, 4.6, SETTLE],
      [76, -1.1],
      [84, 0],
      [97, -3.2, FALL],
      [110, 4.5, SETTLE],
      [119, -1.0],
      [132, 0],
      [145, -4.0, LIFT],
      [160, 1.8],
      [177, 9.8],
      [193, 13.2],
      [201, 13.0],
      [211, 8.5],
      [234, -3.0, SETTLE],
      [247, 0.8],
      [258, -0.7],
      [END, 0]
    ]
  );

  tr(
    "head",
    "scaleX",
    [
      [0, 1],
      [55, 0.985, FALL],
      [67, 1.035, SETTLE],
      [79, 1],
      [98, 0.985, FALL],
      [110, 1.035, SETTLE],
      [124, 1],
      [145, 1.018],
      [180, 0.984],
      [199, 0.98],
      [214, 0.99],
      [234, 1.025, SETTLE],
      [250, 1],
      [END, 1]
    ]
  );

  tr(
    "head",
    "scaleY",
    [
      [0, 1],
      [55, 1.018, FALL],
      [67, 0.964, SETTLE],
      [79, 1],
      [98, 1.018, FALL],
      [110, 0.964, SETTLE],
      [124, 1],
      [145, 0.982],
      [180, 1.028],
      [199, 1.032],
      [214, 1.012],
      [234, 0.976, SETTLE],
      [250, 1],
      [END, 1]
    ]
  );

  // ==========================================================
  // 27. Dorsal plate follow-through
  // ==========================================================

  backPlates.forEach(
    (
      [
        name,
        ,
        ,
        ,
        ,
        baseRotation
      ],
      index
    ) => {
      const lag = index * 2;

      const amplitude =
        3 + index * 0.45;

      tr(
        name,
        "rotation",
        [
          [0, baseRotation],
          [
            26 + lag,
            baseRotation - 1.4
          ],
          [43 + lag, baseRotation],
          [
            59 + lag,
            baseRotation - amplitude
          ],
          [
            68 + lag,
            baseRotation + amplitude,
            SETTLE
          ],
          [79 + lag, baseRotation],
          [
            102 + lag,
            baseRotation - amplitude
          ],
          [
            111 + lag,
            baseRotation + amplitude,
            SETTLE
          ],
          [126 + lag, baseRotation],
          [
            149 + lag,
            baseRotation - 1.8
          ],
          [
            184 + lag,
            baseRotation + 2.4
          ],
          [
            204 + lag,
            baseRotation + 1.8
          ],
          [
            235 + lag,
            baseRotation - 2.2
          ],
          [254 + lag, baseRotation],
          [END, baseRotation]
        ]
      );
    }
  );

  crestPlates.forEach(
    (
      [
        name,
        ,
        ,
        ,
        ,
        baseRotation
      ],
      index
    ) => {
      const lag = index * 2;

      tr(
        name,
        "rotation",
        [
          [0, baseRotation],
          [
            27 + lag,
            baseRotation + 1.1
          ],
          [43 + lag, baseRotation],
          [
            63 + lag,
            baseRotation - 3.0
          ],
          [
            72 + lag,
            baseRotation + 2.6,
            SETTLE
          ],
          [85 + lag, baseRotation],
          [
            106 + lag,
            baseRotation - 3.0
          ],
          [
            115 + lag,
            baseRotation + 2.6,
            SETTLE
          ],
          [132 + lag, baseRotation],
          [
            150 + lag,
            baseRotation - 1.4
          ],
          [
            187 + lag,
            baseRotation + 2.4
          ],
          [
            204 + lag,
            baseRotation + 1.6
          ],
          [
            236 + lag,
            baseRotation - 2.1
          ],
          [254 + lag, baseRotation],
          [END, baseRotation]
        ]
      );
    }
  );

  // ==========================================================
  // 28. Forearm overlap
  // ==========================================================

  tr(
    "arm-near",
    "rotation",
    [
      [0, 0],
      [25, 2],
      [40, -4],
      [54, -10],
      [66, 10, SETTLE],
      [77, -2],
      [89, 5],
      [99, 9],
      [110, -8, SETTLE],
      [126, 0],
      [140, 5],
      [154, -4],
      [174, -17],
      [193, -24],
      [202, -25],
      [215, -15],
      [236, 7, SETTLE],
      [250, -2],
      [267, 2],
      [END, 0]
    ]
  );

  tr(
    "arm-far",
    "rotation",
    [
      [0, 0],
      [29, -2],
      [49, 5],
      [64, -6],
      [80, 0],
      [94, -9],
      [108, 8, SETTLE],
      [125, 0],
      [145, 4],
      [174, 11],
      [193, 18],
      [202, 19],
      [215, 12],
      [236, -5, SETTLE],
      [254, 0],
      [END, 0]
    ]
  );

  tr(
    "arm-near",
    "y",
    [
      [0, -38],
      [54, -40],
      [67, -36],
      [80, -38],
      [98, -40],
      [111, -36],
      [128, -38],
      [145, -37],
      [175, -42],
      [195, -44],
      [205, -43],
      [220, -39],
      [236, -36],
      [251, -38],
      [END, -38]
    ]
  );

  // ==========================================================
  // 29. Eyebrow performance
  // ==========================================================
  //
  // During the yawn, the brows soften and move slightly
  // toward the closed lids rather than lifting excessively.

  for (
    const near of [false, true]
  ) {
    const name =
      near
        ? "brow-near"
        : "brow-far";

    const baseY =
      near ? -43 : -40;

    const side =
      near ? 1 : -1;

    tr(
      name,
      "y",
      [
        [0, baseY],
        [35, baseY],
        [49, baseY - 2.7],
        [67, baseY + 1.8],
        [80, baseY],
        [94, baseY - 2.5],
        [110, baseY + 1.8],
        [125, baseY],
        [140, baseY + 2.7],
        [155, baseY + 1.8],
        [174, baseY + 1.2],
        [193, baseY + 0.8],
        [202, baseY + 1.0],
        [220, baseY + 1.7],
        [234, baseY + 2.0],
        [247, baseY - 1.0],
        [260, baseY],
        [END, baseY]
      ]
    );

    tr(
      name,
      "rotation",
      [
        [0, 0],
        [35, 0],
        [48, -5 * side],
        [67, 3 * side],
        [81, 0],
        [94, -4 * side],
        [111, 3 * side],
        [128, 0],
        [143, 7 * side],
        [158, 5 * side],
        [176, 1 * side],
        [193, -2 * side],
        [202, -1 * side],
        [220, 3 * side],
        [234, 4 * side],
        [250, -2 * side],
        [260, 0],
        [END, 0]
      ]
    );
  }

  // ==========================================================
  // 30. Synchronized jaw and mouth animation
  // ==========================================================
  //
  // The jaw, visible cavity and clipping cavity share the
  // same sampled angle.
  //
  // The lower boundary of the cavity derives directly from
  // the jaw's actual upper contour, including reversed
  // Bézier handle directions and lengths.
  //
  // This avoids independently animated geometry drifting
  // away from the jaw.

  sampledTrack(
    "jaw",
    "rotation",
    jawAt
  );

  animatePath(
    "mouth-cavity",
    cavityPoints,
    (_p, index, f) =>
      cavityAt(
        jawAt(f)
      )[index],
    1
  );

  animatePath(
    "mouth-clip",
    mouthClipPoints,
    (_p, index, f) =>
      cavityAt(
        jawAt(f)
      )[index],
    1
  );

  sampledTrack(
    "mouth-cavity",
    "opacity",
    mouthVisibility
  );

  sampledTrack(
    "mouth-interior",
    "opacity",
    mouthVisibility
  );

  // ==========================================================
  // 31. Internal mouth depth animation
  // ==========================================================
  //
  // The throat remains connected to the rear cheek.
  // The illuminated floor follows the lower jaw.
  // This creates depth through differential movement instead
  // of treating the entire mouth interior as one flat patch.

  sampledTrack(
    "mouth-depth",
    "y",
    f =>
      2.8 *
      smoothstep(
        mouthAmount(f)
      )
  );

  sampledTrack(
    "mouth-depth",
    "scaleY",
    f =>
      lerp(
        0.82,
        1.0,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "throat-rim",
    "opacity",
    f =>
      0.95 *
      smoothstep(
        (mouthAmount(f) - 0.10) /
        0.30
      )
  );

  sampledTrack(
    "throat-depth",
    "opacity",
    f =>
      0.98 *
      smoothstep(
        (mouthAmount(f) - 0.08) /
        0.28
      )
  );

  sampledTrack(
    "mouth-inner-wall",
    "opacity",
    f =>
      lerp(
        0.50,
        0.86,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "mouth-roof-shadow",
    "opacity",
    f =>
      lerp(
        0.76,
        0.94,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  function mouthFloorPosition(
    f: number
  ): Vec {
    const q = jawWorld(
      -43,
      -3,
      jawAt(f)
    );

    const a =
      mouthAmount(f);

    return {
      x: q.x,
      y: q.y -
        lerp(
          2,
          6,
          a
        )
    };
  }

  sampledTrack(
    "mouth-floor",
    "x",
    f =>
      mouthFloorPosition(f).x
  );

  sampledTrack(
    "mouth-floor",
    "y",
    f =>
      mouthFloorPosition(f).y
  );

  sampledTrack(
    "mouth-floor",
    "rotation",
    f =>
      jawAt(f) * 0.72
  );

  sampledTrack(
    "mouth-floor",
    "scaleY",
    f =>
      lerp(
        0.12,
        0.90,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "mouth-floor-bounce",
    "opacity",
    f =>
      0.46 *
      smoothstep(
        (mouthAmount(f) - 0.14) /
        0.34
      )
  );

  // ==========================================================
  // 32. Volumetric tongue performance
  // ==========================================================
  //
  // The tongue is attached to the oral floor and follows
  // the lower jaw.
  //
  // Its entire local shape, shading and highlights share
  // the same transform. No individual shading layer moves
  // independently across the tongue surface.
  //
  // The tongue's lower portion is intentionally occluded by
  // the rounded lower jaw, so it sits inside the mouth.

  function tonguePosition(
    f: number
  ): Vec {
    const a =
      mouthAmount(f);

    const center =
      jawWorld(
        -44,
        -4,
        jawAt(f)
      );

    // Offset toward the interior of the mouth.
    // Apply the offset in jaw-local coordinates so the
    // tongue remains attached while the jaw rotates.

    const offset = rotate(
      lerp(0, 1.8, a),
      -lerp(1.8, 10.2, a),
      jawAt(f)
    );

    return {
      x: center.x + offset.x,
      y: center.y + offset.y
    };
  }

  sampledTrack(
    "tongue",
    "x",
    f =>
      tonguePosition(f).x
  );

  sampledTrack(
    "tongue",
    "y",
    f =>
      tonguePosition(f).y
  );

  sampledTrack(
    "tongue",
    "rotation",
    f =>
      jawAt(f) * 0.70
  );

  sampledTrack(
    "tongue",
    "scaleX",
    f =>
      lerp(
        0.76,
        0.95,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue",
    "scaleY",
    f =>
      lerp(
        0.18,
        0.91,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue",
    "opacity",
    f =>
      smoothstep(
        (mouthAmount(f) - 0.12) /
        0.25
      )
  );

  // The contact shadow increases as the tongue rises
  // into its rounded, fully visible yawn pose.

  sampledTrack(
    "tongue-contact-shadow",
    "opacity",
    f =>
      lerp(
        0.32,
        0.66,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue-root-shadow",
    "opacity",
    f =>
      lerp(
        0.40,
        0.53,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue-underside",
    "opacity",
    f =>
      lerp(
        0.30,
        0.43,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue-form-light",
    "opacity",
    f =>
      lerp(
        0.40,
        0.59,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "tongue-shine",
    "opacity",
    f =>
      lerp(
        0.42,
        0.65,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  // ==========================================================
  // 33. Lower-jaw shading performance
  // ==========================================================
  //
  // No independent scaling is applied to the jaw itself.
  // Doing so would break the shared cavity boundary.
  //
  // The rounded form is defined by its cubic geometry,
  // and the change in reflected light is expressed through
  // the shading layers only.

  sampledTrack(
    "jaw-inner-rim",
    "opacity",
    f =>
      0.86 *
      smoothstep(
        (mouthAmount(f) - 0.10) /
        0.36
      )
  );

  sampledTrack(
    "jaw-light",
    "opacity",
    f =>
      lerp(
        0.56,
        0.64,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "jaw-cheek-form",
    "opacity",
    f =>
      lerp(
        0.39,
        0.49,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "jaw-lower-shade",
    "opacity",
    f =>
      lerp(
        0.54,
        0.62,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "jaw-bounce",
    "opacity",
    f =>
      lerp(
        0.28,
        0.37,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "jaw-chin-glow",
    "opacity",
    f =>
      lerp(
        0.44,
        0.51,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  // ==========================================================
  // 34. Teeth and recovery expression
  // ==========================================================

  function secondToothVisibility(
    f: number
  ): number {
    return (
      0.95 *
      smoothstep(
        (mouthAmount(f) - 0.08) /
        0.28
      )
    );
  }

  sampledTrack(
    "upper-tooth-secondary",
    "opacity",
    secondToothVisibility
  );

  sampledTrack(
    "upper-tooth-secondary-light",
    "opacity",
    f =>
      0.38 *
      secondToothVisibility(f)
  );

  sampledTrack(
    "upper-lip-light",
    "opacity",
    f =>
      lerp(
        0.24,
        0.36,
        smoothstep(
          mouthAmount(f)
        )
      )
  );

  sampledTrack(
    "smile-dimple",
    "opacity",
    f =>
      1 -
      0.72 *
      mouthAmount(f),
    2
  );

  tr(
    "satisfied-smile",
    "opacity",
    [
      [0, 0],
      [235, 0],
      [245, 0.65],
      [254, 0.55],
      [265, 0],
      [END, 0]
    ]
  );

  // ==========================================================
  // 35. Warmth and breathing in the cheeks
  // ==========================================================

  sampledTrack(
    "cheek-near-core",
    "opacity",
    f =>
      0.44 +
      0.17 *
      smoothstep(
        mouthAmount(f)
      ),
    2
  );

  sampledTrack(
    "cheek-far",
    "opacity",
    f =>
      0.45 +
      0.13 *
      smoothstep(
        mouthAmount(f)
      ),
    2
  );

  sampledTrack(
    "cheek-near-soft",
    "scaleX",
    f =>
      1 +
      0.07 *
      smoothstep(
        mouthAmount(f)
      ),
    2
  );

  sampledTrack(
    "cheek-near-soft",
    "scaleY",
    f =>
      1 +
      0.055 *
      smoothstep(
        mouthAmount(f)
      ),
    2
  );

  // ==========================================================
  // 36. Ground-shadow response
  // ==========================================================

  tr(
    "shadow-middle",
    "scaleX",
    [
      [0, 1],
      [30, 1],
      [49, 0.98],
      [55, 0.965, FALL],
      [62, 1.065, SETTLE],
      [79, 1],
      [93, 0.98],
      [98, 0.965, FALL],
      [105, 1.065, SETTLE],
      [124, 1],
      [145, 1.018],
      [193, 0.97],
      [202, 0.975],
      [233, 1.035],
      [250, 1],
      [END, 1]
    ]
  );

  tr(
    "shadow-middle",
    "opacity",
    [
      [0, 0.09 * shadowOpacity],
      [41, 0.09 * shadowOpacity],
      [
        55,
        0.075 * shadowOpacity,
        FALL
      ],
      [
        62,
        0.135 * shadowOpacity,
        SETTLE
      ],
      [78, 0.09 * shadowOpacity],
      [
        98,
        0.075 * shadowOpacity,
        FALL
      ],
      [
        105,
        0.135 * shadowOpacity,
        SETTLE
      ],
      [124, 0.09 * shadowOpacity],
      [
        193,
        0.08 * shadowOpacity
      ],
      [
        233,
        0.105 * shadowOpacity
      ],
      [250, 0.09 * shadowOpacity],
      [END, 0.09 * shadowOpacity]
    ]
  );

  sampledTrack(
    "shadow-tail",
    "x",
    f => {
      const phase =
        TAU * 3 * f / END -
        1.08;

      return (
        61 +
        Math.sin(phase) * 4.5
      );
    },
    3
  );

  // ==========================================================
  // 37. Hierarchy validation
  // ==========================================================

  for (
    const node
    of localGroups.values()
  ) {
    if (
      node.parent &&
      node.parent !== "root" &&
      !localGroups.has(
        node.parent
      )
    ) {
      throw new Error(
        `dino: missing group parent ` +
        `'${node.parent}'`
      );
    }

    if (
      node.clipBy &&
      !localShapes.has(
        node.clipBy
      )
    ) {
      throw new Error(
        `dino: missing group clipping source ` +
        `'${node.clipBy}'`
      );
    }

    if (
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    ) {
      throw new Error(
        `dino: invalid group transform '${node.id}'`
      );
    }

    // Detect accidental hierarchy cycles.
    const visited =
      new Set<string>();

    let current:
      Group | undefined = node;

    while (current) {
      if (
        visited.has(current.id)
      ) {
        throw new Error(
          `dino: group hierarchy cycle ` +
          `'${current.id}'`
        );
      }

      visited.add(current.id);

      if (
        !current.parent ||
        current.parent === "root"
      ) {
        break;
      }

      current =
        localGroups.get(
          current.parent
        );
    }
  }

  for (
    const shape
    of localShapes.values()
  ) {
    if (
      shape.parent &&
      !localGroups.has(
        shape.parent
      )
    ) {
      throw new Error(
        `dino: missing shape parent ` +
        `'${shape.parent}'`
      );
    }

    if (
      shape.clipBy &&
      !localShapes.has(
        shape.clipBy
      )
    ) {
      throw new Error(
        `dino: missing shape clipping source ` +
        `'${shape.clipBy}'`
      );
    }

    if (
      shape.clipBy === shape.id
    ) {
      throw new Error(
        `dino: shape clips itself '${shape.id}'`
      );
    }

    if (
      !Number.isFinite(shape.x) ||
      !Number.isFinite(shape.y)
    ) {
      throw new Error(
        `dino: invalid shape transform ` +
        `'${shape.id}'`
      );
    }

    if (
      shape.type === "ellipse"
    ) {
      if (
        typeof shape.width !== "number" ||
        typeof shape.height !== "number" ||
        !Number.isFinite(shape.width) ||
        !Number.isFinite(shape.height) ||
        shape.width <= 0 ||
        shape.height <= 0
      ) {
        throw new Error(
          `dino: invalid ellipse '${shape.id}'`
        );
      }
    }

    const fillGradient =
      shape.fill?.gradient;

    if (fillGradient) {
      let lastPosition = -1;

      for (
        const stop
        of fillGradient.stops
      ) {
        if (
          typeof stop.position !== "number" ||
          !Number.isFinite(
            stop.position
          ) ||
          stop.position < 0 ||
          stop.position > 1 ||
          stop.position < lastPosition
        ) {
          throw new Error(
            `dino: invalid gradient stop ` +
            `'${shape.id}'`
          );
        }

        lastPosition =
          stop.position;
      }
    }
  }

  // ==========================================================
  // 38. Final path vertex registry
  // ==========================================================
  //
  // Register the exact same target addressing convention
  // used by rivWriter.ts.
  //
  // Static vertices may be mirrored cubic vertices.
  // Animated vertices MUST be asymmetric cubic vertices.
  //
  // Equal initial inDistance/outDistance would cause the
  // writer to select CubicMirroredVertex, so it is rejected.

  const finalVertices =
    new Map<string, Point>();

  for (
    const shape
    of localShapes.values()
  ) {
    if (
      shape.type !== "polygon"
    ) {
      continue;
    }

    const subpaths =
      shape.subpaths ??
      (
        shape.points
          ? [{
              closed:
                shape.closed,
              points:
                shape.points
            }]
          : []
      );

    if (
      subpaths.length === 0
    ) {
      throw new Error(
        `dino: empty polygon '${shape.id}'`
      );
    }

    subpaths.forEach(
      (
        subpath,
        subpathIndex
      ) => {
        const minimumPoints =
          subpath.closed === false
            ? 2
            : 3;

        if (
          subpath.points.length <
          minimumPoints
        ) {
          throw new Error(
            `dino: insufficient polygon vertices ` +
            `'${shape.id}'`
          );
        }

        subpath.points.forEach(
          (
            p,
            pointIndex
          ) => {
            const target =
              `${shape.id}#p` +
              `${subpathIndex}_${pointIndex}`;

            if (
              finalVertices.has(
                target
              )
            ) {
              throw new Error(
                `dino: duplicate vertex ` +
                `'${target}'`
              );
            }

            if (
              !Number.isFinite(p.x) ||
              !Number.isFinite(p.y)
            ) {
              throw new Error(
                `dino: invalid vertex coordinate ` +
                `'${target}'`
              );
            }

            if (p.cubic) {
              const d =
                distances(p);

              if (
                !Number.isFinite(
                  p.cubic.rotation
                ) ||
                !Number.isFinite(
                  d.inDistance
                ) ||
                !Number.isFinite(
                  d.outDistance
                ) ||
                d.inDistance < 0 ||
                d.outDistance < 0
              ) {
                throw new Error(
                  `dino: invalid cubic handles ` +
                  `'${target}'`
                );
              }

              if (
                p.radius !== undefined
              ) {
                throw new Error(
                  `dino: radius and cubic cannot coexist ` +
                  `'${target}'`
                );
              }
            }

            if (
              animatedVertices.has(
                target
              ) &&
              !isAsymmetric(p)
            ) {
              throw new Error(
                `dino: animated vertex is not ` +
                `CubicAsymmetricVertex '${target}'`
              );
            }

            finalVertices.set(
              target,
              p
            );
          }
        );
      }
    );
  }

  // Every vertex declared as animated must exist in the
  // finalized shape geometry.

  for (
    const target
    of animatedVertices
  ) {
    const p =
      finalVertices.get(
        target
      );

    if (!p) {
      throw new Error(
        `dino: animated path vertex not found ` +
        `'${target}'`
      );
    }

    if (!isAsymmetric(p)) {
      throw new Error(
        `dino: animated vertex classification changed ` +
        `'${target}'`
      );
    }
  }

  // ==========================================================
  // 39. Final animation validation
  // ==========================================================
  //
  // Enforce:
  //
  //   1. All targets exist.
  //   2. All frames are finite and strictly increasing.
  //   3. First frame is zero.
  //   4. Final frame equals the animation duration.
  //   5. First and last values are identical.
  //   6. Static geometry matches the first keyframe.
  //   7. Animated vertex type is CubicAsymmetricVertex.
  //   8. Vertex property belongs to the permitted five.
  //
  // This validates SceneSpec consistency before createRiv.
  // It does not replace an actual writer/runtime test.

  const finalTrackMap =
    new Map<string, TrackSpec>();

  const allowedNodeProperties:
    readonly string[] = [
      "x",
      "y",
      "rotation",
      "scaleX",
      "scaleY",
      "opacity"
    ];

  const allowedVertexProperties:
    readonly string[] =
      VERTEX_PROPS;

  const vertexPattern =
    /^(.+)#p(\d+)_(\d+)$/;

  function staticNodeValue(
    node: Group | ShapeSpec,
    property: TrackSpec["property"]
  ): number {
    switch (property) {
      case "x":
        return node.x;

      case "y":
        return node.y;

      case "rotation":
        return node.rotation ?? 0;

      case "scaleX":
        return node.scaleX ?? 1;

      case "scaleY":
        return node.scaleY ?? 1;

      case "opacity":
        return node.opacity ?? 1;

      default:
        throw new Error(
          `dino: unsupported node property ` +
          `'${property}'`
        );
    }
  }

  for (
    const track of tracks
  ) {
    const registryKey =
      `${track.target}/${track.property}`;

    if (
      finalTrackMap.has(
        registryKey
      )
    ) {
      throw new Error(
        `dino: duplicate final track ` +
        `'${registryKey}'`
      );
    }

    finalTrackMap.set(
      registryKey,
      track
    );

    const keys =
      track.keyframes;

    if (
      keys.length < 2
    ) {
      throw new Error(
        `dino: insufficient keyframes ` +
        `'${registryKey}'`
      );
    }

    const first =
      keys[0];

    const last =
      keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration ||
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(
        first.value -
        last.value
      ) > 1e-7
    ) {
      throw new Error(
        `dino: invalid animation loop ` +
        `'${registryKey}'`
      );
    }

    for (
      let i = 0;
      i < keys.length;
      i++
    ) {
      const key =
        keys[i];

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value) ||
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration ||
        (
          i > 0 &&
          key.frame <=
            keys[i - 1].frame
        )
      ) {
        throw new Error(
          `dino: invalid keyframe ` +
          `'${registryKey}' ` +
          `at index ${i}`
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
          `dino: invalid opacity ` +
          `'${registryKey}'`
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
          `dino: negative cubic handle distance ` +
          `'${registryKey}'`
        );
      }

      if (
        Array.isArray(
          key.easing
        )
      ) {
        if (
          key.easing.length !== 4 ||
          key.easing.some(
            v => !Number.isFinite(v)
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `dino: invalid cubic easing ` +
            `'${registryKey}'`
          );
        }
      }
    }

    if (
      track.target.includes(
        "#p"
      )
    ) {
      if (
        !vertexPattern.test(
          track.target
        )
      ) {
        throw new Error(
          `dino: malformed vertex target ` +
          `'${track.target}'`
        );
      }

      const p =
        finalVertices.get(
          track.target
        );

      if (!p) {
        throw new Error(
          `dino: Path vertex ` +
          `'${track.target}' not found ` +
          `(format: ` +
          `<shapeId>#p<subpathIndex>_<pointIndex>)`
        );
      }

      if (
        !isAsymmetric(p)
      ) {
        throw new Error(
          `dino: Path vertex ` +
          `'${track.target}' is not ` +
          `CubicAsymmetricVertex`
        );
      }

      if (
        !allowedVertexProperties.includes(
          track.property
        )
      ) {
        throw new Error(
          `dino: Path vertex '${track.target}' ` +
          `(CubicAsymmetricVertex) does not ` +
          `support property '${track.property}'. ` +
          `Allowed: ` +
          allowedVertexProperties.join(", ")
        );
      }

      const initial =
        vertexValue(
          p,
          track.property as VertexProperty
        );

      if (
        Math.abs(
          initial -
          first.value
        ) > 1e-7
      ) {
        throw new Error(
          `dino: static vertex does not match ` +
          `frame zero '${registryKey}'`
        );
      }
    } else {
      const node =
        localGroups.get(
          track.target
        ) ??
        localShapes.get(
          track.target
        );

      if (!node) {
        throw new Error(
          `dino: missing animation target ` +
          `'${track.target}'`
        );
      }

      if (
        !allowedNodeProperties.includes(
          track.property
        )
      ) {
        throw new Error(
          `dino: unsupported node track ` +
          `'${registryKey}'`
        );
      }

      const initial =
        staticNodeValue(
          node,
          track.property
        );

      if (
        Math.abs(
          initial -
          first.value
        ) > 1e-7
      ) {
        throw new Error(
          `dino: static node does not match ` +
          `frame zero '${registryKey}'`
        );
      }
    }
  }

  // ==========================================================
  // 40. Paired dynamic path validation
  // ==========================================================
  //
  // The visible mouth cavity and its clipping path must
  // have identical geometry and identical animation.
  //
  // The same requirement applies to both eye apertures.
  //
  // A constant property does not need a track, but its
  // static value must match between both paths.

  function assertMatchingPaths(
    aName: string,
    bName: string
  ): void {
    const a =
      localShapes.get(
        id(aName)
      );

    const b =
      localShapes.get(
        id(bName)
      );

    if (
      !a?.points ||
      !b?.points ||
      a.points.length !==
        b.points.length
    ) {
      throw new Error(
        `dino: paired path mismatch ` +
        `'${aName}/${bName}'`
      );
    }

    const bPoints =
      b.points;

    a.points.forEach(
      (p, index) => {
        const q =
          bPoints[index];

        if (
          !isAsymmetric(p) ||
          !isAsymmetric(q)
        ) {
          throw new Error(
            `dino: incompatible paired vertex types ` +
            `'${aName}/${bName}#p0_${index}'`
          );
        }

        const aTarget =
          `${id(aName)}#p0_${index}`;

        const bTarget =
          `${id(bName)}#p0_${index}`;

        for (
          const property
          of VERTEX_PROPS
        ) {
          const av =
            vertexValue(
              p,
              property
            );

          const bv =
            vertexValue(
              q,
              property
            );

          if (
            Math.abs(
              av - bv
            ) > 1e-7
          ) {
            throw new Error(
              `dino: paired static geometry mismatch ` +
              `'${aTarget}/${property}'`
            );
          }

          const at =
            finalTrackMap.get(
              `${aTarget}/${property}`
            );

          const bt =
            finalTrackMap.get(
              `${bTarget}/${property}`
            );

          if (
            Boolean(at) !==
            Boolean(bt)
          ) {
            throw new Error(
              `dino: paired track presence mismatch ` +
              `'${aTarget}/${property}'`
            );
          }

          if (!at || !bt) {
            continue;
          }

          if (
            at.keyframes.length !==
            bt.keyframes.length
          ) {
            throw new Error(
              `dino: paired track length mismatch ` +
              `'${aTarget}/${property}'`
            );
          }

          at.keyframes.forEach(
            (key, keyIndex) => {
              const other =
                bt.keyframes[keyIndex];

              if (
                key.frame !==
                  other.frame ||
                typeof key.value !== "number" ||
                typeof other.value !== "number" ||
                Math.abs(
                  key.value -
                  other.value
                ) > 1e-7
              ) {
                throw new Error(
                  `dino: paired keyframe mismatch ` +
                  `'${aTarget}/${property}'`
                );
              }

              if (
                JSON.stringify(
                  key.easing
                ) !==
                JSON.stringify(
                  other.easing
                )
              ) {
                throw new Error(
                  `dino: paired easing mismatch ` +
                  `'${aTarget}/${property}'`
                );
              }
            }
          );
        }
      }
    );
  }

  assertMatchingPaths(
    "eye-far-clip",
    "eye-far-outline"
  );

  assertMatchingPaths(
    "eye-near-clip",
    "eye-near-outline"
  );

  assertMatchingPaths(
    "mouth-cavity",
    "mouth-clip"
  );

  // ==========================================================
  // 41. Mouth painter-order validation
  // ==========================================================
  //
  // The order below preserves the v4 z-order convention:
  // a higher z value represents a shape intended to be
  // painted in front of a lower z value.
  //
  // The tongue must be behind the jaw and the upper head.
  // All oral layers must precede both external lip surfaces.

  function shapeZ(
    name: string
  ): number {
    const shape =
      localShapes.get(
        id(name)
      );

    if (
      !shape ||
      typeof shape.z !== "number" ||
      !Number.isFinite(shape.z)
    ) {
      throw new Error(
        `dino: missing painter-order shape ` +
        `'${name}'`
      );
    }

    return shape.z;
  }

  function assertBefore(
    back: string,
    front: string
  ): void {
    if (
      shapeZ(back) >=
      shapeZ(front)
    ) {
      throw new Error(
        `dino: invalid mouth painter order ` +
        `'${back}' must precede '${front}'`
      );
    }
  }

  assertBefore(
    "mouth-cavity",
    "mouth-inner-wall"
  );

  assertBefore(
    "mouth-inner-wall",
    "throat-depth"
  );

  assertBefore(
    "throat-depth",
    "tongue-shape"
  );

  assertBefore(
    "tongue-contact-shadow",
    "tongue-shape"
  );

  assertBefore(
    "tongue-shape",
    "tongue-form-light"
  );

  assertBefore(
    "tongue-shine-pin",
    "jaw-outline"
  );

  assertBefore(
    "jaw-outline",
    "head-outline"
  );

  assertBefore(
    "head-outline",
    "upper-tooth-main"
  );

  // ==========================================================
  // 42. Closed eyelid structure validation
  // ==========================================================
  //
  // The closed eyelid is a filled variable-width path.
  // It must not regress to a constant-width stroked line.
  //
  // All its dynamic points must remain asymmetric cubic.

  for (
    const eye
    of [
      "eye-far",
      "eye-near"
    ]
  ) {
    const lid =
      localShapes.get(
        id(`${eye}-closed-line`)
      );

    if (
      !lid ||
      lid.type !== "polygon" ||
      lid.closed !== true ||
      !lid.fill ||
      lid.stroke !== undefined ||
      !lid.points ||
      lid.points.length !== 8
    ) {
      throw new Error(
        `dino: invalid tapered eyelid ` +
        `'${eye}'`
      );
    }

    lid.points.forEach(
      (p, index) => {
        if (
          !isAsymmetric(p)
        ) {
          throw new Error(
            `dino: incompatible eyelid vertex ` +
            `'${lid.id}#p0_${index}'`
          );
        }
      }
    );

    const volume =
      localShapes.get(
        id(`${eye}-closed-volume`)
      );

    if (
      !volume?.points ||
      volume.points.length !== 4 ||
      volume.stroke !== undefined
    ) {
      throw new Error(
        `dino: invalid closed eyelid volume ` +
        `'${eye}'`
      );
    }
  }

  // ==========================================================
  // 43. Yawn timing validation
  // ==========================================================
  //
  // At peak opening the eyes must be fully closed.
  // This specifically prevents a recurrence of the
  // partially open eye expression during the maximum yawn.
  //
  // These are timing checks, not visual quality scores.

  for (
    const f of [
      183,
      193,
      201
    ]
  ) {
    if (
      sampleKeys(
        closure,
        f
      ) < 0.999 ||
      sampleKeys(
        closure,
        f - 1
      ) < 0.999
    ) {
      throw new Error(
        `dino: eyes reopen during peak yawn ` +
        `at frame ${f}`
      );
    }
  }

  if (
    mouthAmount(193) < 0.99
  ) {
    throw new Error(
      "dino: maximum yawn was not reached"
    );
  }

  if (
    mouthAmount(0) !== 0 ||
    mouthAmount(END) !== 0
  ) {
    throw new Error(
      "dino: mouth does not return to idle"
    );
  }

  if (
    sampleKeys(closure, 0) !== 0 ||
    sampleKeys(closure, END) !== 0
  ) {
    throw new Error(
      "dino: eyes do not return to idle"
    );
  }

  // ==========================================================
  // 44. Register final animation
  // ==========================================================
  //
  // Nominal timing, speed = 1:
  //
  //   0.00–0.45s: relaxed breathing and tail wag
  //   0.45–1.25s: first foot stomp
  //   1.26–2.10s: second foot stomp
  //   2.10–2.75s: sleepy anticipation
  //   2.45–3.22s: gradual mouth opening
  //   3.22–3.50s: full yawn with tapered closed eyelids
  //   3.50–3.92s: jaw closes and tongue retracts
  //   3.92–4.25s: satisfied recovery
  //   4.25–4.80s: relaxed idle and final blink
  //
  // Default duration: 288 frames
  // Output duration: 240–300 frames
  // FPS: 60
  // Loop: loop
  //
  // Animated path target format:
  //
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // Animated vertex type:
  //
  //   CubicAsymmetricVertex
  //
  // Permitted vertex properties:
  //
  //   x
  //   y
  //   rotation
  //   inDistance
  //   outDistance
  //
  // No animated distance, radius, inRotation or
  // outRotation properties are generated.

  if (
    !Number.isInteger(duration) ||
    duration < 240 ||
    duration > 300
  ) {
    throw new Error(
      `dino: invalid animation duration ${duration}`
    );
  }

  if (
    tracks.length === 0
  ) {
    throw new Error(
      "dino: animation contains no tracks"
    );
  }

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}

// ============================================================
// 第5周 完了報告
// ============================================================
//
// 修正対象:
//   ODU33104/rive-mcp
//   chars-wip / 2aa6f7b
//   src/chars/dino.ts
//
// 実装した変更:
//
//   [1] 口腔と舌の立体感
//       ・暗い口腔基底色
//       ・内壁の段階的な陰影
//       ・奥に位置する咽頭の暗部
//       ・上顎による落ち影
//       ・口腔底面の反射光
//       ・舌の丸いcubic輪郭
//       ・舌の根元と下面の陰影
//       ・舌表面のradial gradient
//       ・中央の溝と控えめな光沢
//       ・下顎による舌の自然な遮蔽
//
//   [2] 閉眼の表情
//       ・固定幅strokeを使用しない閉眼線
//       ・中央が太く両端が細いcubic ribbon
//       ・あくびに連動する弧と線の太さ
//       ・まぶたの立体感を補う陰影
//       ・独立した眼球と眼裂マスク
//       ・最大開口時の完全閉眼
//
//   [3] 下顎の板状の形
//       ・前端を丸くした輪郭
//       ・凸状に膨らませた下面
//       ・非対称ベジェハンドル
//       ・顎の前面、下面、奥側の陰影
//       ・丸い顎先のハイライト
//       ・内側の唇に厚みを持たせる形状
//       ・口腔境界と下顎輪郭の共有
//
// 維持した契約:
//
//   export function buildChar(
//     scene: SceneSpec,
//     pal: Record<string, string>,
//     speed: number,
//     theme: "light" | "dark"
//   ): void
//
//   importはrivWriter.jsからの型importのみ。
//   補助関数はファイル内で完結。
//   尻尾ふり・足踏み・あくびを維持。
//   60fps、240〜300フレーム、ループ再生。
//
// 頂点アニメーション:
//
//   CubicAsymmetricVertexに統一。
//   x / y / rotation / inDistance / outDistanceのみ。
//   #p0_<pointIndex>形式を維持。
//   初期ハンドル長が等しい場合は微小差を付与。
//
// 検証状況:
//
//   ・第4周の指定コミットとブランチの取得・照合済み。
//   ・第5周のコード作成は完了。
//   ・前回の出力が途中で切れたため、今回はその続き。
//   ・前回末尾の「[-w * 0.24, 6.3, 15, 0」という
//     未完の行は、今回冒頭の完成した行で置き換える。
//   ・前回のコードと今回の続きを結合して使用する。
//   ・今回追加した事前検証処理自体も未実行。
//   ・tsc、createRiv、実ランタイム描画は未実施。
//   ・実際のクリッピング、レイヤー順、radial gradient
//     の描画結果はランタイムで確認する必要がある。
//   ・画像未確認のため、採点および見た目の改善保証なし。
//   ・GitHubへのコミット、pushは実施していない。
//
// END OF FILE
