// rive-mcp — dino v3.1
// Original vector character: a sleepy baby dinosaur.
//
// ============================================================
// 頂点プロパティの互換性修正
// ============================================================
//
// GitHub 接続で以下のファイルを再取得して確認した。
//
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
//
// src/rivWriter.ts
// Blob: d5d4a170bb6f933c20010962b96a788f613e0d70
//
// src/chars/dino.ts
// Blob: 0a134466c80c8a004c5d278f1721779d8458c93c
//
// GitHub 上の dino.ts はまだ v2.1 だったため、
// 今回は会話中で提示した v3 を修正対象とする。
//
// ============================================================
// エラーの原因
// ============================================================
//
// rivWriter.ts の VERTEX_TYPE_PROPS は以下の定義。
//
// StraightVertex:
//   x, y, radius
//
// CubicMirroredVertex:
//   x, y, rotation, distance
//
// CubicAsymmetricVertex:
//   x, y, rotation, inDistance, outDistance
//
// CubicDetachedVertex:
//   x, y, inRotation, inDistance, outRotation, outDistance
//
// 問題は、writer が cubic.distance の有無だけで
// Mirrored / Asymmetric を判定していないことにある。
//
// writer の実際の判定:
//
//   const inDistance =
//     p.cubic.inDistance ?? p.cubic.distance ?? 0;
//
//   const outDistance =
//     p.cubic.outDistance ?? p.cubic.distance ?? 0;
//
//   if (p.cubic.inRotation !== undefined) {
//     // CubicDetachedVertex
//   } else if (inDistance === outDistance) {
//     // CubicMirroredVertex
//   } else {
//     // CubicAsymmetricVertex
//   }
//
// つまり、inDistance と outDistance を明示していても、
// 両者の値が等しければ CubicMirroredVertex になる。
//
// v3 の eye aperture では開眼時に左右の頂点の
// inDistance と outDistance が等しくなる。
//
// このため writer は該当頂点を Mirrored として生成するが、
// v3 は inDistance / outDistance トラックを生成していた。
//
// 該当する可能性が高い頂点:
//
//   dino-eye-far-clip#p0_1
//   dino-eye-far-clip#p0_3
//   dino-eye-far-outline#p0_1
//   dino-eye-far-outline#p0_3
//   dino-eye-near-clip#p0_1
//   dino-eye-near-clip#p0_3
//   dino-eye-near-outline#p0_1
//   dino-eye-near-outline#p0_3
//
// 実際のエラーに含まれる target が省略されているため、
// 最初に失敗した頂点の特定まではできない。
// ただし、上記の型不一致はコード上で確認できる。
//
// ============================================================
// v3.1 の修正方針
// ============================================================
//
// 1. writer と同じ classifyVertex() を実装する。
//
// 2. 全アニメーションサンプルを先に生成し、
//    その頂点に必要なハンドル構造を判定する。
//
// 3. 全フレームで左右のハンドル長が同じ場合は
//    MirroredVertex として distance をアニメーションする。
//
// 4. 途中で左右のハンドル長が異なる場合は
//    AsymmetricVertex として扱う。
//
//    初期フレームで左右のハンドル長が一致する場合のみ、
//    片方に 0.0001 の微小差を与える。
//
//    これにより writer が初期頂点を Mirrored として
//    誤分類することを防ぐ。
//
//    微小差は初期フレームと最終フレームの両方に適用。
//    視覚上の影響を最小限にするための実装上の判断。
//
// 5. 最初に確定した頂点型を全フレームで維持する。
//    頂点型自体をアニメーション途中で変更しない。
//
// 6. 静止時の頂点データとフレーム0の値を同期する。
//
// 7. 全トラックの生成後、最終的な ShapeSpec を使って
//    writer と同一の許可リストで再検証する。
//
// 8. 頂点IDは前回修正した形式を維持する。
//
//      <shapeId>#p<subpathIndex>_<pointIndex>
//
// 9. v3 のキャラクター形状、配色、まぶた、口腔、舌、
//    尻尾の変形、足踏みの演出を維持する。
//
// ============================================================
// 検証上の注意
// ============================================================
//
// ・writer の実際の頂点分類と許可リストは確認済み。
// ・以下は v3 の完全置換用コード。
// ・重複コードと長いコメントを整理している。
// ・今回の修正後の tsc、createRiv、ランタイム描画は未実施。
// ・コード内の事前検証は writer の頂点型判定を再現するが、
//   実際の .riv 生成試験を代替するものではない。
// ・GitHub への書き込みは実施していない。
//
// ============================================================

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];

type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;

type Group = NonNullable<SceneSpec["groups"]>[number];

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

type VertexType =
  | "StraightVertex"
  | "CubicMirroredVertex"
  | "CubicAsymmetricVertex"
  | "CubicDetachedVertex";

type VertexProperty =
  | "x"
  | "y"
  | "radius"
  | "rotation"
  | "distance"
  | "inRotation"
  | "outRotation"
  | "inDistance"
  | "outDistance";

const END = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// Ensure an asymmetric vertex remains asymmetric when serialized.
const ASYMMETRY_EPSILON = 0.0001;

const SOFT: Easing = [0.42, 0, 0.58, 1];
const LIFT: Easing = [0.18, 0.72, 0.32, 1];
const FALL: Easing = [0.58, 0.02, 0.92, 0.72];
const SETTLE: Easing = [0.18, 0.72, 0.32, 1];
const CLOSE: Easing = [0.55, 0, 0.82, 0.45];
const OPEN: Easing = [0.16, 0.72, 0.34, 1];
const SLEEPY: Easing = [0.45, 0.02, 0.62, 1];

// Identical to rivWriter.ts, with x/y included explicitly.
const VERTEX_TYPE_PROPS: Record<
  VertexType,
  readonly VertexProperty[]
> = {
  StraightVertex: [
    "x",
    "y",
    "radius"
  ],

  CubicMirroredVertex: [
    "x",
    "y",
    "rotation",
    "distance"
  ],

  CubicAsymmetricVertex: [
    "x",
    "y",
    "rotation",
    "inDistance",
    "outDistance"
  ],

  CubicDetachedVertex: [
    "x",
    "y",
    "inRotation",
    "inDistance",
    "outRotation",
    "outDistance"
  ]
};

function clamp(
  value: number,
  min: number,
  max: number
): number {
  return Math.max(min, Math.min(max, value));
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

  const parse = (c: string): number[] =>
    [1, 3, 5].map(i =>
      parseInt(c.slice(i, i + 2), 16)
    );

  const aa = parse(a);
  const bb = parse(b);

  return "#" + aa.map((v, i) =>
    Math.round(lerp(v, bb[i], t))
      .toString(16)
      .padStart(2, "0")
  ).join("");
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
    ([x, y, r, d]) => smooth(x, y, r, d)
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

function gradient(
  light: string,
  dark: string,
  width: number,
  height: number,
  middle?: string
): Gradient {
  return {
    type: "linear",
    start: {
      x: -width * 0.34,
      y: -height * 0.48
    },
    end: {
      x: width * 0.35,
      y: height * 0.48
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

// ============================================================
// Vertex classification: must match rivWriter.ts exactly.
// ============================================================

function getDistances(p: Point): {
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

function classifyVertex(p: Point): VertexType {
  if (!p.cubic) {
    return "StraightVertex";
  }

  if (p.cubic.inRotation !== undefined) {
    return "CubicDetachedVertex";
  }

  const {
    inDistance,
    outDistance
  } = getDistances(p);

  // IMPORTANT:
  // Do not classify using cubic.distance !== undefined.
  // The writer compares the resolved handle lengths.
  return inDistance === outDistance
    ? "CubicMirroredVertex"
    : "CubicAsymmetricVertex";
}

function supportsVertexProperty(
  p: Point,
  property: TrackSpec["property"]
): boolean {
  const allowed: readonly string[] =
    VERTEX_TYPE_PROPS[classifyVertex(p)];

  return allowed.includes(property);
}

// Determine the vertex structure required by the entire
// animation, rather than only by frame zero.
function requiredVertexType(
  samples: Point[]
): VertexType {
  if (samples.length === 0) {
    throw new Error("dino: empty vertex samples");
  }

  const hasCubic = samples.some(
    p => p.cubic !== undefined
  );

  if (!hasCubic) {
    return "StraightVertex";
  }

  if (samples.some(p => !p.cubic)) {
    throw new Error(
      "dino: cannot animate straight/cubic vertex type changes"
    );
  }

  if (
    samples.some(
      p => p.cubic?.inRotation !== undefined
    )
  ) {
    return "CubicDetachedVertex";
  }

  const asymmetric = samples.some(p => {
    const d = getDistances(p);

    return d.inDistance !== d.outDistance;
  });

  return asymmetric
    ? "CubicAsymmetricVertex"
    : "CubicMirroredVertex";
}

// Normalize a vertex into a representation which is guaranteed
// to use the requested writer type at serialization time.
//
// For asymmetric vertices, the initial distances MUST differ.
// Later keyframes may legally contain equal distances because
// the serialized Rive vertex type has already been established.
function normalizeVertex(
  source: Point,
  type: VertexType,
  forceInitialType: boolean
): Point {
  const p = clonePoint(source);

  if (type === "StraightVertex") {
    return {
      x: p.x,
      y: p.y,
      ...(p.radius !== undefined
        ? { radius: p.radius }
        : {})
    };
  }

  if (!p.cubic) {
    throw new Error(
      `dino: missing cubic data for '${type}'`
    );
  }

  const rotation = p.cubic.rotation;

  let {
    inDistance,
    outDistance
  } = getDistances(p);

  if (
    !Number.isFinite(rotation) ||
    !Number.isFinite(inDistance) ||
    !Number.isFinite(outDistance) ||
    inDistance < 0 ||
    outDistance < 0
  ) {
    throw new Error(
      "dino: invalid cubic handle values"
    );
  }

  switch (type) {
    case "CubicMirroredVertex": {
      if (inDistance !== outDistance) {
        throw new Error(
          "dino: asymmetric sample cannot use mirrored vertex"
        );
      }

      return {
        x: p.x,
        y: p.y,
        cubic: {
          rotation,
          distance: inDistance
        }
      };
    }

    case "CubicAsymmetricVertex": {
      // This is the main v3.1 fix.
      //
      // At frame zero, equal in/out distances would make
      // rivWriter.ts emit CubicMirroredVertex.
      //
      // A negligible difference keeps the actual vertex type
      // compatible with the inDistance/outDistance tracks.
      if (
        forceInitialType &&
        inDistance === outDistance
      ) {
        outDistance += ASYMMETRY_EPSILON;
      }

      return {
        x: p.x,
        y: p.y,
        cubic: {
          rotation,
          inDistance,
          outDistance
        }
      };
    }

    case "CubicDetachedVertex": {
      return {
        x: p.x,
        y: p.y,
        cubic: {
          rotation,

          // Detached handles use independent angles.
          inRotation:
            p.cubic.inRotation ??
            rotation + 180,

          inDistance,
          outDistance
        }
      };
    }
  }
}

function getVertexValue(
  p: Point,
  property: VertexProperty
): number {
  const distances = getDistances(p);

  switch (property) {
    case "x":
      return p.x;

    case "y":
      return p.y;

    case "radius":
      return p.radius ?? 0;

    case "rotation":
    case "outRotation":
      return p.cubic?.rotation ?? 0;

    case "inRotation":
      return (
        p.cubic?.inRotation ??
        (p.cubic?.rotation ?? 0) + 180
      );

    case "distance":
      return distances.inDistance;

    case "inDistance":
      return distances.inDistance;

    case "outDistance":
      return distances.outDistance;
  }
}

function setVertexValue(
  p: Point,
  property: VertexProperty,
  value: number
): void {
  switch (property) {
    case "x":
      p.x = value;
      return;

    case "y":
      p.y = value;
      return;

    case "radius":
      p.radius = value;
      return;
  }

  if (!p.cubic) {
    throw new Error(
      `dino: '${property}' requires a cubic vertex`
    );
  }

  switch (property) {
    case "rotation":
    case "outRotation":
      p.cubic.rotation = value;
      return;

    case "inRotation":
      p.cubic.inRotation = value;
      return;

    case "distance":
      p.cubic.distance = value;
      return;

    case "inDistance":
      p.cubic.inDistance = value;
      return;

    case "outDistance":
      p.cubic.outDistance = value;
      return;
  }
}

function unwrapAngle(
  angle: number,
  previous: number
): number {
  let result = angle;

  while (result - previous > 180) {
    result -= 360;
  }

  while (result - previous < -180) {
    result += 360;
  }

  return result;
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

  const bezier = (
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

  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;

    if (bezier(mid, x1, x2) < u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bezier(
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
      const t = (f - a[0]) / (b[0] - a[0]);

      return lerp(
        a[1],
        b[1],
        easingValue(t, a[2] ?? SOFT)
      );
    }
  }

  return keys[keys.length - 1][1];
}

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

  const trackRegistry = new Set<string>();

  // Record the intended serialized vertex type for every
  // animated vertex. Validate again after static normalization.
  const animatedVertexTypes =
    new Map<string, VertexType>();

  void pal;

  // ==========================================================
  // 01. Art-directed palette
  // ==========================================================

  const C = {
    ink: theme === "dark" ? "#193535" : "#263D3B",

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

    plateLight: "#FFD8A3",
    plate: "#F4AE73",
    plateShade: "#D4865B",

    blush: "#F29A8D",
    blushLight: "#FFD0AC",
    blushWarm: "#F5B09A",

    mouthDeep: "#392B38",
    mouth: "#653D49",
    throat: "#975B69",

    tongue: "#E9939E",
    tongueLight: "#FFD0C5",
    tongueShade: "#C96D83",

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

  let nextZ = shapes.length;

  function registerShape(
    shape: ShapeSpec
  ): void {
    if (
      localShapes.has(shape.id) ||
      localGroups.has(shape.id)
    ) {
      throw new Error(
        `dino: duplicate node '${shape.id}'`
      );
    }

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

    if (
      localGroups.has(node.id) ||
      localShapes.has(node.id)
    ) {
      throw new Error(
        `dino: duplicate group '${node.id}'`
      );
    }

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
  ): NonNullable<ShapeSpec["fill"]> {
    return {
      gradient: gradient(a, b, w, h, middle)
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
  // 02. Animation helpers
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
    const registryKey = `${target}/${property}`;

    if (trackRegistry.has(registryKey)) {
      throw new Error(
        `dino: duplicate track '${registryKey}'`
      );
    }

    if (keys.length < 2) {
      throw new Error(
        `dino: insufficient keys '${registryKey}'`
      );
    }

    trackRegistry.add(registryKey);

    const keyframes: TrackSpec["keyframes"] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value, easing] = keys[i];

      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `dino: invalid key in '${registryKey}'`
        );
      }

      const entry = {
        frame: frame(f),
        value,
        ...(i < keys.length - 1
          ? { easing: easing ?? SOFT }
          : {})
      };

      const previous =
        keyframes[keyframes.length - 1];

      if (previous && previous.frame === entry.frame) {
        keyframes[keyframes.length - 1] = entry;
      } else {
        keyframes.push(entry);
      }
    }

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  function tr(
    name: string,
    property: TrackSpec["property"],
    keys: Key[]
  ): void {
    const target = id(name);

    if (
      !localGroups.has(target) &&
      !localShapes.has(target)
    ) {
      throw new Error(
        `dino: missing target '${target}'`
      );
    }

    addTrack(target, property, keys);
  }

  function resolveVertex(
    shapeId: string,
    subpathIndex: number,
    pointIndex: number
  ): Point {
    const shape = localShapes.get(shapeId);

    if (!shape || shape.type !== "polygon") {
      throw new Error(
        `dino: missing polygon '${shapeId}'`
      );
    }

    // Identical normalization to rivWriter.ts.
    const subpaths = shape.subpaths ?? (
      shape.points
        ? [{
            closed: shape.closed,
            points: shape.points
          }]
        : []
    );

    const vertex =
      subpaths[subpathIndex]?.points[pointIndex];

    if (!vertex) {
      throw new Error(
        `dino: missing vertex ` +
        `'${shapeId}#p${subpathIndex}_${pointIndex}'`
      );
    }

    return vertex;
  }

  // Correct vertex addressing and actual writer type validation.
  function vertexTrack(
    name: string,
    pointIndex: number,
    property: VertexProperty,
    keys: Key[],
    subpathIndex = 0
  ): void {
    const shapeId = id(name);

    const target =
      `${shapeId}#p${subpathIndex}_${pointIndex}`;

    const p = resolveVertex(
      shapeId,
      subpathIndex,
      pointIndex
    );

    const actualType = classifyVertex(p);

    if (!supportsVertexProperty(p, property)) {
      const allowed =
        VERTEX_TYPE_PROPS[actualType];

      throw new Error(
        `dino: vertex '${target}' (${actualType}) ` +
        `does not support '${property}'. ` +
        `Allowed: ${allowed.join(", ")}`
      );
    }

    const expectedType =
      animatedVertexTypes.get(target);

    if (
      expectedType &&
      expectedType !== actualType
    ) {
      throw new Error(
        `dino: vertex type mismatch '${target}': ` +
        `expected ${expectedType}, got ${actualType}`
      );
    }

    animatedVertexTypes.set(
      target,
      actualType
    );

    // TrackSpec supports these vertex properties in the
    // current writer. Keep the property type checked.
    addTrack(target, property, keys);
  }

  function sampledTrack(
    name: string,
    property: TrackSpec["property"],
    fn: (f: number) => number,
    step = 2
  ): void {
    const keys: Key[] = [];

    for (let f = 0; f < END; f += step) {
      keys.push([f, fn(f), "linear"]);
    }

    keys.push([
      END,
      keys[0][1],
      "linear"
    ]);

    tr(name, property, keys);
  }

  // ==========================================================
  // 03. Corrected path animation generator
  // ==========================================================
  //
  // Unlike v3, this implementation does not decide which
  // distance tracks to emit by looking at q.cubic.distance.
  //
  // It first samples the entire path motion, establishes the
  // required serialized vertex type, writes that type into
  // the initial geometry, and only then creates tracks.
  //
  // All generated tracks are permitted by that actual type.

  function animatePath(
    name: string,
    base: Point[],
    transform: (
      p: Point,
      index: number,
      f: number
    ) => Point,
    step = 2,
    animateHandles = false
  ): void {
    const shapeId = id(name);

    if (
      !Number.isInteger(step) ||
      step <= 0
    ) {
      throw new Error(
        `dino: invalid path sampling step '${shapeId}'`
      );
    }

    base.forEach((p, index) => {
      const original = clonePoint(p);

      const frames: number[] = [];
      const rawSamples: Point[] = [];

      for (let f = 0; f < END; f += step) {
        frames.push(f);

        rawSamples.push(
          clonePoint(
            transform(
              clonePoint(original),
              index,
              f
            )
          )
        );
      }

      const type = animateHandles
        ? requiredVertexType(rawSamples)
        : classifyVertex(original);

      const normalizedSamples =
        rawSamples.map((q, sampleIndex) => {
          if (!animateHandles) {
            return {
              ...clonePoint(original),
              x: q.x,
              y: q.y
            };
          }

          return normalizeVertex(
            q,
            type,
            sampleIndex === 0
          );
        });

      const first = normalizeVertex(
        normalizedSamples[0],
        type,
        true
      );

      normalizedSamples[0] = first;

      // Modify the actual ShapeSpec point BEFORE emitting tracks.
      // The writer must see this same vertex representation.
      const destination = resolveVertex(
        shapeId,
        0,
        index
      );

      destination.x = first.x;
      destination.y = first.y;

      delete destination.radius;
      delete destination.cubic;

      if (first.radius !== undefined) {
        destination.radius = first.radius;
      }

      if (first.cubic) {
        destination.cubic = {
          ...first.cubic
        };
      }

      const actualType =
        classifyVertex(destination);

      if (actualType !== type) {
        throw new Error(
          `dino: failed to establish vertex type ` +
          `'${shapeId}#p0_${index}': ` +
          `expected ${type}, got ${actualType}`
        );
      }

      const target =
        `${shapeId}#p0_${index}`;

      animatedVertexTypes.set(
        target,
        type
      );

      // The first and last samples are exactly identical.
      frames.push(END);

      normalizedSamples.push(
        clonePoint(first)
      );

      const properties:
        readonly VertexProperty[] =
        animateHandles
          ? VERTEX_TYPE_PROPS[type]
          : ["x", "y"];

      for (const property of properties) {
        const keys: Key[] = [];

        const isAngle =
          property === "rotation" ||
          property === "inRotation" ||
          property === "outRotation";

        let previous =
          getVertexValue(first, property);

        normalizedSamples.forEach(
          (sample, sampleIndex) => {
            let value =
              getVertexValue(sample, property);

            if (isAngle && sampleIndex > 0) {
              value = unwrapAngle(
                value,
                previous
              );
            }

            if (!Number.isFinite(value)) {
              throw new Error(
                `dino: invalid '${property}' ` +
                `at '${target}'`
              );
            }

            previous = value;

            keys.push([
              frames[sampleIndex],
              value,
              "linear"
            ]);
          }
        );

        // All motions here oscillate rather than performing
        // full revolutions, so the loop can use exact equality.
        keys[keys.length - 1][1] =
          keys[0][1];

        vertexTrack(
          name,
          index,
          property,
          keys,
          0
        );
      }
    });
  }

  // ==========================================================
  // 04. Shared performance timing
  // ==========================================================

  const jawAngle: Key[] = [
    [0, 0],
    [128, 0],
    [140, 1.2, LIFT],
    [147, -3],
    [157, -12],
    [170, -23],
    [182, -30],
    [192, -34],
    [199, -33],
    [207, -28],
    [217, -15],
    [226, -4, SETTLE],
    [233, 0],
    [245, 0],
    [END, 0]
  ];

  function jawAt(f: number): number {
    return sampleKeys(jawAngle, f);
  }

  function mouthAmount(f: number): number {
    return clamp(
      -jawAt(f) / 34,
      0,
      1
    );
  }

  const closure: Key[] = [
    [0, 0],

    [20, 0, CLOSE],
    [24, 1, "hold"],
    [26, 1, OPEN],
    [34, 0],

    [58, 0, CLOSE],
    [62, 0.60, OPEN],
    [69, 0],

    [101, 0, CLOSE],
    [105, 0.70, OPEN],
    [114, 0],

    [125, 0],
    [136, 0.20, SLEEPY],
    [146, 0.43, SLEEPY],
    [155, 0.75, CLOSE],
    [165, 1],

    [180, 1],
    [200, 1],
    [211, 1, OPEN],
    [221, 0.62, SLEEPY],
    [232, 0.20, OPEN],
    [244, 0],

    [260, 0, CLOSE],
    [264, 1, "hold"],
    [266, 1, OPEN],
    [274, 0],

    [END, 0]
  ];

  // ==========================================================
  // 05. Hierarchy
  // ==========================================================

  g("shadow", "root", 0, 98);
  g("ground-near", "shadow", -29, 0);
  g("ground-far", "shadow", 20, 0);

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
  g("jaw", "head", 6, 24);

  g("mouth-interior", "mouth", 0, 0, {
    clipBy: id("mouth-clip")
  });

  g("tongue", "mouth-interior", -35, 32, {
    opacity: 0
  });

  g("eye-far", "head", -46, -17);
  g("eye-near", "head", 10, -17);

  g("brow-far", "head", -46, -40);
  g("brow-near", "head", 10, -43);

  g("arm-near", "upper", -6, -38);

  // ==========================================================
  // 06. Ground shadows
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

  for (const name of [
    "ground-near",
    "ground-far"
  ]) {
    oval(
      `${name}-soft`, name,
      0, 0, 62, 12, C.shadow,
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
  // 07. Continuous tail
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
    0, 0, tailPoints, C.skin,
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
    0, 0, tailShadePoints, C.skinDeep,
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
    0, 0, tailLightPoints,
    C.light, 2.6,
    {
      opacity: 0.49,
      clipBy: id("tail-main")
    }
  );

  // ==========================================================
  // 08. Dorsal plates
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
      `${name}-outline`, name,
      0, 0,
      [
        curve(
          -w * 0.48, 4,
          -78, 4, h * 0.25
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
          w * 0.49, 4,
          111,
          h * 0.22, 4
        ),
        smooth(
          0, 10,
          180,
          w * 0.22
        )
      ],
      C.plate,
      {
        fill: shaded(
          C.plateLight,
          C.plateShade,
          w, h * 1.5,
          C.plate
        ),
        stroke: stroke()
      }
    );

    path(
      `${name}-light`, name,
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
        opacity: 0.5
      }
    );
  }

  plate(
    "tail-plate",
    "tail",
    12, -14,
    21, 18,
    20
  );

  // ==========================================================
  // 09. Feet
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
      `${parent}-outline`, parent,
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
      `${parent}-sole-shade`, parent,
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
      `${parent}-haunch-light`, parent,
      -1, -43, 25, 13, C.light,
      {
        opacity: near ? 0.31 : 0.15,
        rotation: -24
      }
    );

    oval(
      `${parent}-haunch-pin-light`, parent,
      -8, -46, 9, 4, C.white,
      {
        opacity: near ? 0.20 : 0.08,
        rotation: -24
      }
    );

    for (let i = 0; i < 3; i++) {
      const x = -26 + i * 12;
      const y = -9 - (i === 1 ? 0 : 1);

      path(
        `${parent}-claw-${i}`, parent,
        x, y,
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
        `${parent}-toe-fold-${i}`, parent,
        -20 + i * 12, -23,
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
  // 10. Arms
  // ==========================================================

  function makeArm(
    parent: string,
    near: boolean
  ): void {
    path(
      `${parent}-outline`, parent,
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
      `${parent}-light`, parent,
      0, -4, 12, 16, C.light,
      {
        opacity: near ? 0.31 : 0.13,
        rotation: 22
      }
    );

    for (let i = 0; i < 2; i++) {
      path(
        `${parent}-claw-${i}`, parent,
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
  // 11. Body and back plates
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
    const [name, x, y, w, h, rotation]
    of backPlates
  ) {
    plate(
      name,
      "back-plates",
      x, y, w, h, rotation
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
      `belly-fold-${i}`, "body",
      -11, -56 + i * 15,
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
      opacity: 0.2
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
        `body-scale-${i}`, "body",
        x, y, w, h, C.skinDeep,
        {
          opacity: 0.24,
          rotation: r
        }
      );
    }
  );

  makeFoot("foot-near", true);

  // ==========================================================
  // 12. Head crest
  // ==========================================================

  const crestPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  for (
    const [name, x, y, w, h, rotation]
    of crestPlates
  ) {
    plate(
      name,
      "crest",
      x, y, w, h, rotation
    );
  }

  // ==========================================================
  // 13. Mouth geometry
  // ==========================================================

  function jawWorld(
    x: number,
    y: number,
    angle: number
  ): Vec {
    const q = rotate(x, y, angle);

    return {
      x: 6 + q.x,
      y: 24 + q.y
    };
  }

  function cavityAt(
    angle: number
  ): Point[] {
    const amount = clamp(
      -angle / 34,
      0,
      1
    );

    const front = jawWorld(
      -73, 3, angle
    );

    const middle = jawWorld(
      -47, -1, angle
    );

    const rear = jawWorld(
      -19, -3, angle
    );

    return [
      curve(-72, 22, -9, 5, 10),

      smooth(-50, 20, 0, 10),

      smooth(-23, 20, -5, 11),

      smooth(2, 17, 26, 7),

      smooth(
        12, 28, 95,
        5 + 3 * amount
      ),

      smooth(
        rear.x,
        rear.y + 3,
        146 + angle * 0.35,
        6 + 2 * amount
      ),

      smooth(
        middle.x,
        middle.y + 4,
        180 + angle,
        9
      ),

      smooth(
        front.x,
        front.y + 2,
        -157 + angle * 0.4,
        6
      ),

      smooth(
        -73 + 3 * amount,
        lerp(25, 35, amount),
        -100,
        4 + 4 * amount
      )
    ];
  }

  const cavityPoints = cavityAt(0);
  const mouthClipPoints = cavityAt(0);

  path(
    "mouth-cavity", "mouth",
    0, 0, cavityPoints, C.mouthDeep,
    {
      fill: shaded(
        C.mouthDeep,
        C.mouth,
        92, 65,
        "#4B303F"
      ),
      stroke: stroke(INNER),
      opacity: 0
    }
  );

  mask(
    "mouth-clip",
    "mouth",
    mouthClipPoints
  );

  // ==========================================================
  // 14. Lower jaw
  // ==========================================================

  path(
    "jaw-outline", "jaw",
    0, 0,
    [
      smooth(-70, -1, -12, 9),
      smooth(-48, -4, 0, 12),
      smooth(-22, -5, -2, 12),
      smooth(0, -7, 35, 8),
      smooth(10, 3, 92, 7),
      smooth(-2, 17, 145, 9),
      smooth(-27, 24, 177, 12),
      smooth(-52, 22, -166, 11),
      smooth(-70, 14, -142, 7),
      smooth(-76, 6, -90, 4)
    ],
    C.muzzle,
    {
      fill: shaded(
        C.bellyLight,
        C.muzzleShade,
        92, 47,
        C.muzzleLight
      ),
      stroke: stroke()
    }
  );

  path(
    "jaw-light", "jaw",
    0, 0,
    points(
      [-67, 9, 12, 8],
      [-46, 13, 0, 11],
      [-20, 8, -18, 9],
      [-13, 12, 137, 5],
      [-34, 19, 176, 11],
      [-59, 17, -159, 9]
    ),
    C.bellyLight,
    {
      opacity: 0.46
    }
  );

  path(
    "jaw-lower-shade", "jaw",
    0, 0,
    points(
      [-62, 18, 10, 9],
      [-32, 20, -4, 11],
      [-8, 13, -30, 6],
      [-12, 18, 151, 5],
      [-34, 22, 180, 8],
      [-59, 21, -150, 5]
    ),
    C.skinDeep,
    {
      opacity: 0.10
    }
  );

  // ==========================================================
  // 15. Mouth interior
  // ==========================================================

  oval(
    "throat", "mouth-interior",
    -2, 32, 23, 23, C.throat,
    {
      opacity: 0.30,
      rotation: 12
    }
  );

  oval(
    "throat-depth", "mouth-interior",
    2, 29, 14, 18, C.mouthDeep,
    {
      opacity: 0.45,
      rotation: 15
    }
  );

  path(
    "tongue-shape", "tongue",
    0, 0,
    points(
      [-23, 0, -44, 5],
      [-13, -7, -9, 7],
      [-2, -6, 15, 5],
      [9, -7, 0, 6],
      [21, -1, 64, 5],
      [17, 7, 150, 7],
      [-2, 10, 180, 9],
      [-20, 7, -139, 6]
    ),
    C.tongue,
    {
      fill: shaded(
        C.tongueLight,
        C.tongueShade,
        49, 24,
        C.tongue
      )
    }
  );

  oval(
    "tongue-shine", "tongue",
    -11, -1, 13, 4, C.tongueLight,
    {
      opacity: 0.75,
      rotation: -8
    }
  );

  line(
    "tongue-fold", "tongue",
    0, 0,
    [
      curve(-1, -5, 85, 0, 2.7),
      curve(0, 2, 80, 2.7, 0)
    ],
    C.tongueShade,
    FINE,
    {
      opacity: 0.75
    }
  );

  // ==========================================================
  // 16. Main head
  // ==========================================================

  path(
    "head-outline", "head",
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
    "head-rim-shadow", "head",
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
    "forehead-light", "head",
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
    "forehead-pin-light", "head",
    -34, -45, 12, 5, C.white,
    {
      opacity: 0.46,
      rotation: -24
    }
  );

  path(
    "muzzle", "head",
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
    "muzzle-highlight", "head",
    -56, -5, 34, 11, C.light,
    {
      opacity: 0.38,
      rotation: -8
    }
  );

  oval(
    "nostril-far", "head",
    -67, 4, 6, 8, C.skinDeep,
    {
      rotation: -27
    }
  );

  oval(
    "nostril-near", "head",
    -49, 3, 8, 10, C.ink,
    {
      rotation: -23
    }
  );

  oval(
    "nostril-light", "head",
    -50, 0, 2.7, 2.2, C.muzzleLight,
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
        `head-scale-${i}`, "head",
        x, y, w, h, C.skinDeep,
        {
          opacity: 0.24,
          rotation: r
        }
      );
    }
  );

  // ==========================================================
  // 17. Teeth and lip detail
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
      name, parent,
      x, y,
      points(
        [
          -5 * size,
          -2 * size,
          -18,
          3 * size
        ],
        [
          5 * size,
          -2 * size,
          18,
          3 * size
        ],
        [
          5 * size,
          3 * size,
          110,
          2.5 * size
        ],
        [
          0,
          9 * size,
          180,
          2 * size
        ],
        [
          -5 * size,
          3 * size,
          -105,
          2.5 * size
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

  line(
    "smile-dimple", "head",
    -1, 21,
    [
      curve(-5, -5, 12, 0, 3),
      smooth(0, -2, 48, 3),
      curve(2, 3, 91, 3, 0)
    ],
    C.skinDeep,
    INNER
  );

  line(
    "satisfied-smile", "head",
    -29, 23,
    [
      curve(-23, 0, 10, 0, 7),
      smooth(0, 2.5, 0, 9),
      curve(22, -3, -25, 7, 0)
    ],
    C.ink,
    DETAIL,
    {
      opacity: 0
    }
  );

  // ==========================================================
  // 18. Anatomical eye aperture
  // ==========================================================
  //
  // Vertex layout:
  //
  //   0: upper
  //   1: right
  //   2: lower
  //   3: left
  //
  // Vertices 0 and 2 use mirrored handles.
  // Vertices 1 and 3 require asymmetric handles during closure.
  //
  // At full opening, vertices 1 and 3 happen to have equal
  // handle lengths. animatePath() now correctly establishes
  // their serialized type as CubicAsymmetricVertex.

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

    const sideX =
      rx * (1 - c * 0.13);

    const upperY =
      lerp(-ry, 3.1, c);

    const lowerY =
      lerp(ry, 3.8, c);

    const sideY =
      lerp(0, 1.0, c);

    const upperSideDistance =
      Math.max(
        0.12,
        (sideY - upperY) * 0.55
      );

    const lowerSideDistance =
      Math.max(
        0.12,
        (lowerY - sideY) * 0.55
      );

    return [
      smooth(
        0,
        upperY,
        0,
        sideX * 0.5523
      ),

      curve(
        sideX,
        sideY,
        90 - c * 40,
        upperSideDistance,
        lowerSideDistance
      ),

      smooth(
        0,
        lowerY,
        180,
        sideX * 0.5523
      ),

      curve(
        -sideX,
        sideY,
        -90 + c * 40,
        lowerSideDistance,
        upperSideDistance
      )
    ];
  }

  function makeEye(
    parent: string,
    near: boolean
  ): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;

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

    g(
      `${parent}-gaze`,
      `${parent}-visible`,
      near ? -3 : -2.5,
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

    g(
      `${parent}-lid-fold`,
      parent,
      0,
      -h / 2 - 3,
      {
        opacity: 0
      }
    );

    line(
      `${parent}-lid-fold-line`,
      `${parent}-lid-fold`,
      0, 0,
      [
        curve(
          -w * 0.36,
          1.3,
          -17,
          0, 3
        ),

        smooth(
          0,
          -0.7,
          0,
          w * 0.22
        ),

        curve(
          w * 0.36,
          1.0,
          17,
          3, 0
        )
      ],
      C.skinDeep,
      FINE,
      {
        opacity: 0.58
      }
    );

    g(
      `${parent}-closed`,
      parent,
      0, 0,
      {
        opacity: 0
      }
    );

    line(
      `${parent}-closed-line`,
      `${parent}-closed`,
      0, 0,
      [
        curve(
          -w * 0.43,
          0.7,
          23,
          0, 4.5
        ),

        smooth(
          0,
          3.5,
          0,
          w * 0.24
        ),

        curve(
          w * 0.43,
          -0.5,
          -27,
          4.5, 0
        )
      ],
      C.ink,
      2.5
    );

    line(
      `${parent}-closed-fold`,
      `${parent}-closed`,
      0, -4,
      [
        curve(
          -w * 0.30,
          0.7,
          15,
          0, 3
        ),

        smooth(
          0,
          2.1,
          0,
          4
        ),

        curve(
          w * 0.30,
          0,
          -20,
          3, 0
        )
      ],
      C.skinDeep,
      FINE,
      {
        opacity: 0.42
      }
    );

    const delay = near ? 0 : 1;

    function closedAt(f: number): number {
      if (f === END) {
        return 0;
      }

      return sampleKeys(
        closure,
        Math.max(0, f - delay)
      );
    }

    function eyeVisible(f: number): number {
      const c = closedAt(f);

      return 1 - smoothstep(
        (c - 0.82) / 0.16
      );
    }

    function closedVisible(
      f: number
    ): number {
      return 1 - eyeVisible(f);
    }

    // Both paths use the same corrected vertex normalizer.
    //
    // For vertices #p0_1 and #p0_3, the entire closure
    // sequence requires asymmetric handle animation.
    //
    // Their static geometry is therefore normalized to
    // CubicAsymmetricVertex before any track is added.

    animatePath(
      `${parent}-clip`,
      clipPoints,
      (_p, index, f) =>
        aperture(
          w,
          h,
          closedAt(f)
        )[index],
      1,
      true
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
      1,
      true
    );

    sampledTrack(
      `${parent}-open`,
      "opacity",
      eyeVisible,
      1
    );

    sampledTrack(
      `${parent}-closed`,
      "opacity",
      closedVisible,
      1
    );

    sampledTrack(
      `${parent}-socket`,
      "opacity",
      f => 0.12 * Math.pow(
        1 - closedAt(f),
        1.7
      ),
      2
    );

    sampledTrack(
      `${parent}-lid-fold`,
      "y",
      f => lerp(
        -h / 2 - 3,
        -1.5,
        closedAt(f)
      ),
      1
    );

    sampledTrack(
      `${parent}-lid-fold`,
      "opacity",
      f => {
        const c = closedAt(f);

        return (
          smoothstep(c / 0.25) *
          (
            1 - smoothstep(
              (c - 0.7) / 0.3
            )
          )
        );
      },
      1
    );

    sampledTrack(
      `${parent}-closed`,
      "scaleX",
      f => 1 - mouthAmount(f) * 0.08,
      2
    );

    sampledTrack(
      `${parent}-closed`,
      "rotation",
      f =>
        (near ? -1 : 1) *
        mouthAmount(f) *
        4,
      2
    );

    const gazeX =
      near ? -3 : -2.5;

    tr(`${parent}-gaze`, "x", [
      [0, gazeX],
      [16, gazeX - 1],
      [35, gazeX],
      [47, gazeX + 1.9],
      [64, gazeX + 1.1],
      [80, gazeX],
      [93, gazeX + 2],
      [111, gazeX + 0.8],
      [128, gazeX],
      [145, gazeX - 1.2],
      [165, gazeX - 0.4],
      [210, gazeX - 0.4],
      [227, gazeX + 0.6],
      [244, gazeX - 1.0],
      [260, gazeX],
      [END, gazeX]
    ]);

    tr(`${parent}-gaze`, "y", [
      [0, 1.5],
      [35, 1.5],
      [48, 3.7],
      [62, 3.5],
      [80, 1.5],
      [93, 3.8],
      [108, 3.2],
      [125, 1.5],
      [144, 2.2],
      [160, 0.5],
      [210, 0.5],
      [228, 2.5],
      [245, 1.5],
      [END, 1.5]
    ]);
  }

  makeEye("eye-far", false);
  makeEye("eye-near", true);

  // ==========================================================
  // 19. Eyebrows
  // ==========================================================

  line(
    "brow-far-shape", "brow-far",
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
    "brow-near-shape", "brow-near",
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
  // 20. Cheeks and freckles
  // ==========================================================

  oval(
    "cheek-near-soft", "head",
    29, 13, 27, 17, C.blushWarm,
    {
      opacity: 0.27,
      rotation: -15
    }
  );

  oval(
    "cheek-near-core", "head",
    28, 13, 19, 10, C.blush,
    {
      opacity: 0.44,
      rotation: -15
    }
  );

  oval(
    "cheek-near-light", "head",
    25, 10, 10, 4, C.blushLight,
    {
      opacity: 0.54,
      rotation: -15
    }
  );

  oval(
    "cheek-far", "head",
    -66, 16, 14, 7, C.blushWarm,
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
        `freckle-${i}`, "head",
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

  makeArm("arm-near", true);

  // ==========================================================
  // 21. Continuous tail deformation
  // ==========================================================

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
      TAU * 3 * f / END - u * 1.08;

    const bend = u * u;

    const dy =
      Math.sin(phase) * 11.4 * bend +
      Math.sin(phase * 2 + 0.3) *
        1.0 * bend;

    const dx =
      -Math.cos(phase) * 2.8 * bend +
      dy * 0.08 +
      (y + 12) *
        Math.sin(phase) *
        0.020 * u;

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
      return {
        ...p,
        ...q
      };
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
      (b.x - a.x) / (2 * epsilon);

    const vy =
      (b.y - a.y) / (2 * epsilon);

    const length =
      Math.hypot(vx, vy);

    const rotation = unwrapAngle(
      Math.atan2(vy, vx) / DEG,
      p.cubic.rotation
    );

    const scale = clamp(
      length,
      0.70,
      1.35
    );

    const {
      inDistance,
      outDistance
    } = getDistances(p);

    // Preserve the actual writer classification when possible.
    //
    // Equal handle distances are mirrored.
    // Unequal handle distances are asymmetric.

    if (inDistance === outDistance) {
      return {
        x: q.x,
        y: q.y,
        cubic: {
          rotation,
          distance: inDistance * scale
        }
      };
    }

    return {
      x: q.x,
      y: q.y,
      cubic: {
        rotation,
        inDistance:
          inDistance * scale,
        outDistance:
          outDistance * scale
      }
    };
  }

  animatePath(
    "tail-main",
    tailPoints,
    (p, _i, f) =>
      deformTailVertex(p, f),
    4,
    true
  );

  animatePath(
    "tail-form-shadow",
    tailShadePoints,
    (p, _i, f) =>
      deformTailVertex(p, f),
    4,
    true
  );

  animatePath(
    "tail-highlight",
    tailLightPoints,
    (p, _i, f) =>
      deformTailVertex(p, f),
    4,
    true
  );

  sampledTrack(
    "tail-plate",
    "x",
    f => tailField(12, -14, f).x,
    4
  );

  sampledTrack(
    "tail-plate",
    "y",
    f => tailField(12, -14, f).y,
    4
  );

  tr("tail", "rotation", [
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
  ]);

  tr("tail", "y", [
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
  ]);

  // ==========================================================
  // 22. Grounded foot stomps
  // ==========================================================

  function stomp(
    name: string,
    shadowName: string,
    start: number,
    liftHeight: number
  ): void {
    const floor = 96;

    tr(name, "y", [
      [0, floor],
      [start, floor],
      [start + 8, floor, LIFT],
      [start + 18, floor - liftHeight],
      [
        start + 22,
        floor - liftHeight * 1.04,
        FALL
      ],
      [start + 29, floor, "hold"],
      [start + 42, floor],
      [END, floor]
    ]);

    tr(name, "rotation", [
      [0, 0],
      [start + 8, 0, LIFT],
      [start + 16, -8],
      [start + 22, -11, FALL],
      [start + 28, 0],
      [END, 0]
    ]);

    tr(name, "scaleY", [
      [0, 1],
      [start, 1],
      [start + 6, 0.965, LIFT],
      [start + 18, 1.035],
      [start + 23, 1.06, FALL],
      [start + 29, 0.88, SETTLE],
      [start + 35, 1.022],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(name, "scaleX", [
      [0, 1],
      [start, 1],
      [start + 6, 1.035],
      [start + 18, 0.98],
      [start + 23, 0.955, FALL],
      [start + 29, 1.095, SETTLE],
      [start + 35, 0.985],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(shadowName, "opacity", [
      [0, 1],
      [start + 8, 1],
      [start + 18, 0.35],
      [start + 22, 0.30, FALL],
      [start + 29, 1, SETTLE],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(shadowName, "scaleX", [
      [0, 1],
      [start + 8, 1],
      [start + 18, 0.87],
      [start + 22, 0.82, FALL],
      [start + 29, 1.12, SETTLE],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(
      `${shadowName}-contact`,
      "opacity",
      [
        [0, 0.21 * shadowOpacity],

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

        [END, 0.21 * shadowOpacity]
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
  // 23. Upper-body weight transfer
  // ==========================================================

  tr("upper", "x", [
    [0, 0],
    [30, 0],
    [42, 5.5],
    [53, 6.5, FALL],
    [62, 1.7, SETTLE],
    [70, -1.0],
    [80, 0],
    [90, -5.5],
    [99, -6.0, FALL],
    [105, -1.5, SETTLE],
    [113, 1.0],
    [124, 0],
    [144, -0.5],
    [181, 1.5],
    [199, 1.8],
    [225, -0.8],
    [245, 0],
    [END, 0]
  ]);

  tr("upper", "y", [
    [0, 57],
    [24, 56],
    [33, 57],
    [41, 59, LIFT],
    [51, 53.5],
    [56, 53, FALL],
    [62, 60.5, SETTLE],
    [69, 55.5],
    [80, 57],
    [84, 59, LIFT],
    [94, 53.5],
    [99, 53, FALL],
    [105, 60.5, SETTLE],
    [112, 55.5],
    [124, 57],
    [144, 59],
    [166, 55],
    [188, 54],
    [199, 54.5],
    [214, 57],
    [228, 59, SETTLE],
    [244, 57],
    [264, 56],
    [END, 57]
  ]);

  tr("upper", "rotation", [
    [0, 0],
    [30, 0],
    [44, 3.2],
    [55, 3.6, FALL],
    [63, -1.4, SETTLE],
    [73, 0.7],
    [80, 0],
    [93, -3.2],
    [100, -3.5, FALL],
    [106, 1.4, SETTLE],
    [116, -0.6],
    [127, 0],
    [145, -1.4],
    [171, 2.0],
    [192, 2.4],
    [208, 1.4],
    [228, -1.2],
    [246, 0],
    [END, 0]
  ]);

  // ==========================================================
  // 24. Torso squash and stretch
  // ==========================================================

  tr("body", "scaleY", [
    [0, 1],
    [24, 1.025],
    [33, 1],
    [41, 0.965, LIFT],
    [53, 1.045, FALL],
    [62, 0.925, SETTLE],
    [69, 1.025],
    [80, 1],
    [84, 0.967, LIFT],
    [97, 1.045, FALL],
    [105, 0.925, SETTLE],
    [113, 1.025],
    [126, 1],
    [145, 0.974, LIFT],
    [170, 1.045],
    [190, 1.067],
    [200, 1.060],
    [214, 1.025],
    [228, 0.96, SETTLE],
    [244, 1],
    [266, 1.022],
    [END, 1]
  ]);

  tr("body", "scaleX", [
    [0, 1],
    [24, 1.012],
    [33, 1],
    [41, 1.027, LIFT],
    [53, 0.975, FALL],
    [62, 1.075, SETTLE],
    [69, 0.985],
    [80, 1],
    [84, 1.025, LIFT],
    [97, 0.975, FALL],
    [105, 1.075, SETTLE],
    [113, 0.985],
    [126, 1],
    [145, 1.016],
    [170, 1.018],
    [190, 1.044],
    [200, 1.040],
    [214, 1.025],
    [228, 1.045, SETTLE],
    [244, 1],
    [266, 1.012],
    [END, 1]
  ]);

  // ==========================================================
  // 25. Head overlap and yawn posture
  // ==========================================================

  tr("head-pivot", "y", [
    [0, -65],
    [25, -66.2],
    [36, -65],
    [54, -67, FALL],
    [65, -61.5, SETTLE],
    [74, -66.2],
    [83, -65],
    [98, -67, FALL],
    [108, -61.5, SETTLE],
    [117, -66.2],
    [130, -65],
    [145, -62, LIFT],
    [164, -67],
    [184, -71],
    [198, -72],
    [209, -69],
    [229, -62, SETTLE],
    [246, -65],
    [266, -66.1],
    [END, -65]
  ]);

  tr("head-pivot", "rotation", [
    [0, 0],
    [27, -1.3],
    [38, 0],
    [53, -3.2, FALL],
    [66, 4.4, SETTLE],
    [75, -1.1],
    [84, 0],
    [96, -3.0, FALL],
    [109, 4.2, SETTLE],
    [118, -1.0],
    [132, 0],
    [145, -3.8, LIFT],
    [160, 2.5],
    [177, 9.8],
    [190, 12.5],
    [199, 13.0],
    [209, 8.5],
    [228, -3.0, SETTLE],
    [241, 0.8],
    [254, -0.8],
    [END, 0]
  ]);

  tr("head", "scaleX", [
    [0, 1],
    [55, 0.985, FALL],
    [66, 1.035, SETTLE],
    [79, 1],
    [98, 0.985, FALL],
    [109, 1.035, SETTLE],
    [124, 1],
    [145, 1.018],
    [180, 0.984],
    [199, 0.980],
    [210, 0.99],
    [229, 1.025, SETTLE],
    [246, 1],
    [END, 1]
  ]);

  tr("head", "scaleY", [
    [0, 1],
    [55, 1.018, FALL],
    [66, 0.964, SETTLE],
    [79, 1],
    [98, 1.018, FALL],
    [109, 0.964, SETTLE],
    [124, 1],
    [145, 0.982],
    [180, 1.028],
    [199, 1.032],
    [210, 1.012],
    [229, 0.976, SETTLE],
    [246, 1],
    [END, 1]
  ]);

  // ==========================================================
  // 26. Dorsal plate follow-through
  // ==========================================================

  backPlates.forEach(
    ([name, , , , , baseRotation], index) => {
      const lag = index * 2;

      const amplitude =
        3 + index * 0.45;

      tr(name, "rotation", [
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
          181 + lag,
          baseRotation + 2.4
        ],

        [
          201 + lag,
          baseRotation + 1.8
        ],

        [
          230 + lag,
          baseRotation - 2.2
        ],

        [250 + lag, baseRotation],

        [END, baseRotation]
      ]);
    }
  );

  crestPlates.forEach(
    ([name, , , , , baseRotation], index) => {
      const lag = index * 2;

      tr(name, "rotation", [
        [0, baseRotation],

        [
          27 + lag,
          baseRotation + 1.1
        ],

        [43 + lag, baseRotation],

        [
          62 + lag,
          baseRotation - 3.0
        ],

        [
          70 + lag,
          baseRotation + 2.6,
          SETTLE
        ],

        [84 + lag, baseRotation],

        [
          105 + lag,
          baseRotation - 3.0
        ],

        [
          114 + lag,
          baseRotation + 2.6,
          SETTLE
        ],

        [132 + lag, baseRotation],

        [
          150 + lag,
          baseRotation - 1.4
        ],

        [
          185 + lag,
          baseRotation + 2.4
        ],

        [
          201 + lag,
          baseRotation + 1.6
        ],

        [
          232 + lag,
          baseRotation - 2.1
        ],

        [248 + lag, baseRotation],

        [END, baseRotation]
      ]);
    }
  );

  // ==========================================================
  // 27. Arm overlap
  // ==========================================================

  tr("arm-near", "rotation", [
    [0, 0],
    [25, 2],
    [40, -4],
    [54, -10],
    [66, 9, SETTLE],
    [77, -2],
    [89, 5],
    [99, 9],
    [110, -7, SETTLE],
    [126, 0],
    [140, 5],
    [154, -4],
    [173, -17],
    [190, -23],
    [200, -24],
    [211, -15],
    [232, 7, SETTLE],
    [246, -2],
    [264, 2],
    [END, 0]
  ]);

  tr("arm-far", "rotation", [
    [0, 0],
    [29, -2],
    [49, 5],
    [64, -6],
    [80, 0],
    [94, -9],
    [108, 8, SETTLE],
    [125, 0],
    [145, 4],
    [172, 11],
    [190, 18],
    [200, 19],
    [212, 12],
    [232, -5, SETTLE],
    [250, 0],
    [END, 0]
  ]);

  tr("arm-near", "y", [
    [0, -38],
    [54, -40],
    [67, -36],
    [80, -38],
    [98, -40],
    [111, -36],
    [128, -38],
    [145, -37],
    [174, -42],
    [193, -44],
    [204, -43],
    [218, -39],
    [232, -36],
    [247, -38],
    [END, -38]
  ]);

  // ==========================================================
  // 28. Eyebrow performance
  // ==========================================================

  for (const near of [false, true]) {
    const name =
      near ? "brow-near" : "brow-far";

    const baseY =
      near ? -43 : -40;

    const side =
      near ? 1 : -1;

    tr(name, "y", [
      [0, baseY],
      [35, baseY],
      [49, baseY - 2.7],
      [66, baseY + 1.8],
      [80, baseY],
      [94, baseY - 2.5],
      [109, baseY + 1.8],
      [125, baseY],
      [140, baseY + 2.4],
      [155, baseY + 1.2],
      [174, baseY - 2.8],
      [191, baseY - 3.7],
      [200, baseY - 3.3],
      [213, baseY - 1.5],
      [229, baseY + 2.0],
      [245, baseY],
      [END, baseY]
    ]);

    tr(name, "rotation", [
      [0, 0],
      [35, 0],
      [48, -5 * side],
      [66, 3 * side],
      [81, 0],
      [94, -4 * side],
      [111, 3 * side],
      [128, 0],
      [143, 9 * side],
      [158, 4 * side],
      [176, -6 * side],
      [191, -9 * side],
      [201, -7 * side],
      [215, -3 * side],
      [230, 5 * side],
      [246, 0],
      [END, 0]
    ]);
  }

  // ==========================================================
  // 29. Synchronized mouth animation
  // ==========================================================

  sampledTrack(
    "jaw",
    "rotation",
    jawAt,
    1
  );

  // Both paths use the same geometry and the same vertex-type
  // normalization. Their serialized types remain identical.

  animatePath(
    "mouth-cavity",
    cavityPoints,
    (_p, index, f) =>
      cavityAt(
        jawAt(f)
      )[index],
    1,
    true
  );

  animatePath(
    "mouth-clip",
    mouthClipPoints,
    (_p, index, f) =>
      cavityAt(
        jawAt(f)
      )[index],
    1,
    true
  );

  function mouthVisibility(
    f: number
  ): number {
    return smoothstep(
      mouthAmount(f) / 0.12
    );
  }

  sampledTrack(
    "mouth-cavity",
    "opacity",
    mouthVisibility,
    1
  );

  sampledTrack(
    "mouth-interior",
    "opacity",
    mouthVisibility,
    1
  );

  function tonguePosition(
    f: number
  ): Vec {
    const amount =
      mouthAmount(f);

    const angle =
      jawAt(f);

    const center =
      jawWorld(-45, -3, angle);

    return {
      x: center.x + 1.5 * amount,
      y: center.y -
        lerp(1, 7.5, amount)
    };
  }

  sampledTrack(
    "tongue",
    "x",
    f => tonguePosition(f).x,
    1
  );

  sampledTrack(
    "tongue",
    "y",
    f => tonguePosition(f).y,
    1
  );

  sampledTrack(
    "tongue",
    "rotation",
    f => jawAt(f) * 0.40,
    1
  );

  sampledTrack(
    "tongue",
    "scaleY",
    f => lerp(
      0.30,
      1.0,
      smoothstep(mouthAmount(f))
    ),
    1
  );

  sampledTrack(
    "tongue",
    "scaleX",
    f => lerp(
      0.80,
      1.0,
      smoothstep(mouthAmount(f))
    ),
    1
  );

  sampledTrack(
    "tongue",
    "opacity",
    f => smoothstep(
      (mouthAmount(f) - 0.12) /
      0.30
    ),
    1
  );

  sampledTrack(
    "upper-tooth-secondary",
    "opacity",
    f => smoothstep(
      (mouthAmount(f) - 0.08) /
      0.30
    ) * 0.95,
    1
  );

  sampledTrack(
    "smile-dimple",
    "opacity",
    f => 1 - 0.75 * mouthAmount(f),
    2
  );

  tr("satisfied-smile", "opacity", [
    [0, 0],
    [221, 0],
    [235, 0.85],
    [247, 0.65],
    [261, 0],
    [END, 0]
  ]);

  // ==========================================================
  // 30. Cheek expression
  // ==========================================================

  tr("cheek-near-core", "opacity", [
    [0, 0.44],
    [135, 0.44],
    [151, 0.48],
    [174, 0.56],
    [193, 0.64],
    [201, 0.63],
    [220, 0.53],
    [239, 0.48],
    [253, 0.44],
    [END, 0.44]
  ]);

  tr("cheek-far", "opacity", [
    [0, 0.45],
    [135, 0.45],
    [153, 0.48],
    [175, 0.52],
    [194, 0.58],
    [202, 0.56],
    [221, 0.50],
    [240, 0.47],
    [254, 0.45],
    [END, 0.45]
  ]);

  tr("cheek-near-soft", "scaleX", [
    [0, 1],
    [144, 1],
    [174, 1.035],
    [193, 1.08],
    [201, 1.07],
    [224, 1.02],
    [244, 1],
    [END, 1]
  ]);

  tr("cheek-near-soft", "scaleY", [
    [0, 1],
    [144, 1],
    [174, 1.025],
    [193, 1.06],
    [201, 1.05],
    [224, 1.015],
    [244, 1],
    [END, 1]
  ]);

  // ==========================================================
  // 31. Ground shadow response
  // ==========================================================

  tr("shadow-middle", "scaleX", [
    [0, 1],
    [30, 1],
    [49, 0.98],
    [56, 0.965, FALL],
    [62, 1.055, SETTLE],
    [79, 1],
    [93, 0.98],
    [99, 0.965, FALL],
    [105, 1.055, SETTLE],
    [124, 1],
    [145, 1.018],
    [190, 0.97],
    [200, 0.975],
    [228, 1.035],
    [245, 1],
    [END, 1]
  ]);

  tr("shadow-middle", "opacity", [
    [0, 0.09 * shadowOpacity],
    [41, 0.09 * shadowOpacity],
    [
      55,
      0.075 * shadowOpacity,
      FALL
    ],
    [
      62,
      0.13 * shadowOpacity,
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
      0.13 * shadowOpacity,
      SETTLE
    ],
    [124, 0.09 * shadowOpacity],
    [190, 0.08 * shadowOpacity],
    [228, 0.105 * shadowOpacity],
    [245, 0.09 * shadowOpacity],
    [END, 0.09 * shadowOpacity]
  ]);

  sampledTrack(
    "shadow-tail",
    "x",
    f => {
      const phase =
        TAU * 3 * f / END - 1.08;

      return (
        61 +
        Math.sin(phase) * 4.5
      );
    },
    4
  );

  // ==========================================================
  // 32. Validate hierarchy and clipping sources
  // ==========================================================

  for (const node of localGroups.values()) {
    if (
      node.parent &&
      node.parent !== "root" &&
      !localGroups.has(node.parent)
    ) {
      throw new Error(
        `dino: missing parent '${node.parent}'`
      );
    }

    if (
      node.clipBy &&
      !localShapes.has(node.clipBy)
    ) {
      throw new Error(
        `dino: missing clip '${node.clipBy}'`
      );
    }
  }

  for (const shape of localShapes.values()) {
    if (
      shape.parent &&
      !localGroups.has(shape.parent)
    ) {
      throw new Error(
        `dino: missing shape parent '${shape.parent}'`
      );
    }

    if (
      shape.clipBy &&
      !localShapes.has(shape.clipBy)
    ) {
      throw new Error(
        `dino: missing clip '${shape.clipBy}'`
      );
    }
  }

  // ==========================================================
  // 33. Validate timeline and synchronize static pose
  // ==========================================================
  //
  // Complete all static updates before the final classification.
  //
  // Do not validate the final vertex type between individual
  // inDistance/outDistance assignments. During those assignments
  // the handle lengths might temporarily become equal.
  //
  // Only the completed ShapeSpec is passed to the writer.

  const vertexPattern =
    /^(.+)#p(\d+)_(\d+)$/;

  for (const track of tracks) {
    const keys = track.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `dino: insufficient keys '${track.target}'`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `dino: invalid frame range ` +
        `'${track.target}/${track.property}'`
      );
    }

    if (
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(
        first.value - last.value
      ) > 1e-6
    ) {
      throw new Error(
        `dino: discontinuous loop ` +
        `'${track.target}/${track.property}'`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `dino: non-finite value '${track.target}'`
        );
      }

      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `dino: invalid frame '${track.target}'`
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1].frame
      ) {
        throw new Error(
          `dino: unordered keys '${track.target}'`
        );
      }
    }

    const value = first.value;

    if (track.target.includes("#p")) {
      const match =
        vertexPattern.exec(track.target);

      if (!match) {
        throw new Error(
          `dino: invalid vertex ID '${track.target}'`
        );
      }

      const p = resolveVertex(
        match[1],
        Number(match[2]),
        Number(match[3])
      );

      const expectedType =
        animatedVertexTypes.get(track.target);

      if (!expectedType) {
        throw new Error(
          `dino: missing expected vertex type ` +
          `'${track.target}'`
        );
      }

      const allowed: readonly string[] =
        VERTEX_TYPE_PROPS[expectedType];

      if (!allowed.includes(track.property)) {
        throw new Error(
          `dino: invalid vertex property ` +
          `'${track.property}' for '${expectedType}'`
        );
      }

      setVertexValue(
        p,
        track.property as VertexProperty,
        value
      );

      continue;
    }

    const node =
      localGroups.get(track.target) ??
      localShapes.get(track.target);

    if (!node) {
      throw new Error(
        `dino: missing node '${track.target}'`
      );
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

      default:
        throw new Error(
          `dino: unexpected transform property ` +
          `'${track.property}'`
        );
    }
  }

  // ==========================================================
  // 34. Reproduce the writer's actual vertex registration
  // ==========================================================
  //
  // This validation runs AFTER all initial keyframe values
  // have been written back into the shape definitions.
  //
  // The resulting map uses exactly the same target convention
  // and vertex classification as rivWriter.ts.

  const actualVertexTypes =
    new Map<string, VertexType>();

  for (const shape of localShapes.values()) {
    if (shape.type !== "polygon") {
      continue;
    }

    const subpaths = shape.subpaths ?? (
      shape.points
        ? [{
            closed: shape.closed,
            points: shape.points
          }]
        : []
    );

    if (
      subpaths.length === 0 ||
      subpaths.some(
        sp => sp.points.length < 2
      )
    ) {
      throw new Error(
        `dino: invalid polygon '${shape.id}'`
      );
    }

    subpaths.forEach(
      (subpath, subpathIndex) => {
        subpath.points.forEach(
          (p, pointIndex) => {
            const target =
              `${shape.id}#p` +
              `${subpathIndex}_${pointIndex}`;

            if (
              !Number.isFinite(p.x) ||
              !Number.isFinite(p.y)
            ) {
              throw new Error(
                `dino: invalid point '${target}'`
              );
            }

            if (p.cubic) {
              const d =
                getDistances(p);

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
                d.outDistance < 0 ||
                (
                  p.cubic.inRotation !== undefined &&
                  !Number.isFinite(
                    p.cubic.inRotation
                  )
                )
              ) {
                throw new Error(
                  `dino: invalid handles '${target}'`
                );
              }
            }

            const actual =
              classifyVertex(p);

            actualVertexTypes.set(
              target,
              actual
            );

            const expected =
              animatedVertexTypes.get(target);

            if (
              expected &&
              actual !== expected
            ) {
              throw new Error(
                `dino: final vertex type changed ` +
                `'${target}': expected ${expected}, ` +
                `actual ${actual}`
              );
            }
          }
        );
      }
    );
  }

  // ==========================================================
  // 35. Final writer-compatible property validation
  // ==========================================================
  //
  // Every vertex track is checked against the actual vertex
  // type which will be emitted by the current rivWriter.ts.
  //
  // This is the critical preflight missing from v3.

  const finalTrackRegistry =
    new Set<string>();

  for (const track of tracks) {
    const registryKey =
      `${track.target}/${track.property}`;

    if (
      finalTrackRegistry.has(registryKey)
    ) {
      throw new Error(
        `dino: duplicate final track '${registryKey}'`
      );
    }

    finalTrackRegistry.add(registryKey);

    if (!track.target.includes("#p")) {
      if (
        !localGroups.has(track.target) &&
        !localShapes.has(track.target)
      ) {
        throw new Error(
          `dino: missing target '${track.target}'`
        );
      }

      continue;
    }

    if (!vertexPattern.test(track.target)) {
      throw new Error(
        `dino: malformed path target '${track.target}'`
      );
    }

    const vType =
      actualVertexTypes.get(track.target);

    if (!vType) {
      throw new Error(
        `dino: path vertex '${track.target}' not found ` +
        `(format: <shapeId>#p<subpathIndex>_<pointIndex>)`
      );
    }

    const allowed: readonly string[] =
      VERTEX_TYPE_PROPS[vType];

    if (!allowed.includes(track.property)) {
      throw new Error(
        `dino: Path vertex '${track.target}' ` +
        `(${vType}) does not support property ` +
        `'${track.property}'. ` +
        `Allowed: ${allowed.join(", ")}`
      );
    }

    const match =
      vertexPattern.exec(track.target);

    if (!match) {
      throw new Error(
        `dino: invalid target '${track.target}'`
      );
    }

    const p = resolveVertex(
      match[1],
      Number(match[2]),
      Number(match[3])
    );

    const actualValue =
      getVertexValue(
        p,
        track.property as VertexProperty
      );

    const initialValue =
      track.keyframes[0].value;

    if (
      typeof initialValue !== "number" ||
      Math.abs(
        actualValue - initialValue
      ) > 1e-6
    ) {
      throw new Error(
        `dino: static pose differs from frame zero ` +
        `'${registryKey}'`
      );
    }
  }

  // ==========================================================
  // 36. Explicit aperture regression checks
  // ==========================================================
  //
  // All four dynamic eye paths must have this vertex layout:
  //
  //   #p0_0: CubicMirroredVertex
  //   #p0_1: CubicAsymmetricVertex
  //   #p0_2: CubicMirroredVertex
  //   #p0_3: CubicAsymmetricVertex
  //
  // This directly guards against the reported v3 regression.

  const expectedEyeTypes: VertexType[] = [
    "CubicMirroredVertex",
    "CubicAsymmetricVertex",
    "CubicMirroredVertex",
    "CubicAsymmetricVertex"
  ];

  for (const eye of [
    "eye-far",
    "eye-near"
  ]) {
    for (const kind of [
      "clip",
      "outline"
    ]) {
      const shapeId =
        id(`${eye}-${kind}`);

      expectedEyeTypes.forEach(
        (expected, pointIndex) => {
          const target =
            `${shapeId}#p0_${pointIndex}`;

          const actual =
            actualVertexTypes.get(target);

          if (actual !== expected) {
            throw new Error(
              `dino: eye aperture regression ` +
              `'${target}': expected ${expected}, ` +
              `got ${actual ?? "missing"}`
            );
          }

          const requiredProperties =
            VERTEX_TYPE_PROPS[expected];

          for (
            const property of requiredProperties
          ) {
            const key =
              `${target}/${property}`;

            if (
              !finalTrackRegistry.has(key)
            ) {
              throw new Error(
                `dino: missing eye vertex track '${key}'`
              );
            }
          }

          // Explicitly reject the incompatible distance
          // properties which caused the v3 runtime error.
          if (
            expected === "CubicMirroredVertex"
          ) {
            for (const property of [
              "inDistance",
              "outDistance"
            ]) {
              if (
                finalTrackRegistry.has(
                  `${target}/${property}`
                )
              ) {
                throw new Error(
                  `dino: mirrored vertex '${target}' ` +
                  `has incompatible '${property}' track`
                );
              }
            }
          }

          if (
            expected === "CubicAsymmetricVertex" &&
            finalTrackRegistry.has(
              `${target}/distance`
            )
          ) {
            throw new Error(
              `dino: asymmetric vertex '${target}' ` +
              `has incompatible distance track`
            );
          }
        }
      );
    }
  }

  // ==========================================================
  // 37. Verify synchronized clip/outline vertex types
  // ==========================================================

  function assertMatchingPathTypes(
    firstName: string,
    secondName: string
  ): void {
    const first =
      localShapes.get(id(firstName));

    const second =
      localShapes.get(id(secondName));

    if (
      !first?.points ||
      !second?.points ||
      first.points.length !== second.points.length
    ) {
      throw new Error(
        `dino: paired path mismatch ` +
        `'${firstName}' / '${secondName}'`
      );
    }

    first.points.forEach(
      (p, i) => {
        const q = second.points![i];

        const firstType =
          classifyVertex(p);

        const secondType =
          classifyVertex(q);

        if (firstType !== secondType) {
          throw new Error(
            `dino: paired vertex type mismatch ` +
            `'${firstName}#p0_${i}' / ` +
            `'${secondName}#p0_${i}'`
          );
        }

        for (
          const property of
          VERTEX_TYPE_PROPS[firstType]
        ) {
          const a =
            getVertexValue(p, property);

          const b =
            getVertexValue(q, property);

          if (Math.abs(a - b) > 1e-6) {
            throw new Error(
              `dino: paired path geometry mismatch ` +
              `'${firstName}#p0_${i}/${property}'`
            );
          }
        }
      }
    );
  }

  assertMatchingPathTypes(
    "eye-far-clip",
    "eye-far-outline"
  );

  assertMatchingPathTypes(
    "eye-near-clip",
    "eye-near-outline"
  );

  assertMatchingPathTypes(
    "mouth-cavity",
    "mouth-clip"
  );

  // ==========================================================
  // 38. Final animation registration
  // ==========================================================
  //
  // All path vertices:
  //
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // All vertex properties:
  //
  //   Straight:
  //     x / y / radius
  //
  //   Mirrored:
  //     x / y / rotation / distance
  //
  //   Asymmetric:
  //     x / y / rotation / inDistance / outDistance
  //
  //   Detached:
  //     x / y / inRotation / inDistance /
  //     outRotation / outDistance
  //
  // No distance track is emitted for asymmetric vertices.
  // No inDistance/outDistance track is emitted for mirrored
  // vertices.
  //
  // Vertex type is determined from the final geometry, using
  // the same equality test as rivWriter.ts.
  //
  // The original v3 character design and performance are kept.

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}
