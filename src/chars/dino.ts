// rive-mcp — dino v2.1
// Original vector character: a sleepy baby dinosaur.
//
// ============================================================
// 修正内容
// ============================================================
//
// GitHub 接続で以下のファイルを取得・確認した。
//
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
//
// src/chars/dino.ts
// SHA: ce7ccc8f1a91099947c3b1f6cca1c0230c9e896a
//
// src/rivWriter.ts
// SHA: d5d4a170bb6f933c20010962b96a788f613e0d70
//
// 【原因】
//
// 前回の vertexTrack() が生成していた頂点ID:
//
//   dino-tail-main#p0
//
// rivWriter.ts の1348〜1351行付近では、
// polygon の頂点IDを以下の形式で登録している。
//
//   const subpaths = s.subpaths ??
//     (s.points ? [{ closed: s.closed, points: s.points }] : []);
//
//   const vertexKey =
//     `${s.id}#p${subpathIndex}_${pointIndex}`;
//
// したがって、ShapeSpec.points を直接指定した単一パスでは、
// subpathIndex は必ず 0 になる。
//
// 正しい頂点ID:
//
//   dino-tail-main#p0_0
//   dino-tail-main#p0_1
//   dino-tail-main#p0_2
//
// 【修正】
//
// 1. vertexTrack() のターゲット生成を
//    `${id(name)}#p${subpathIndex}_${pointIndex}`
//    に変更。
//
// 2. subpathIndex のデフォルト値を 0 に設定。
//
// 3. 頂点トラック生成時に対象シェイプの存在、
//    polygon 型、サブパス番号、頂点番号を検証。
//
// 4. 全トラックの最終検証にも頂点IDの照合を追加。
//    不正な参照を .riv 生成前に検出する。
//
// 5. 尻尾本体、尻尾の影、尻尾のハイライト、口腔の
//    全頂点トラックに共通の修正を適用。
//
// 【確認事項】
//
// GitHub上の dino.ts は前回提示した v2 より古く、
// 頂点アニメーションを含まない初版だった。
// このため、今回の置換コードは会話中の v2 を基に、
// rivWriter.ts の実際の頂点登録仕様に合わせて修正した。
//
// キャラクターの基本形状、配色、アニメーション構造は維持。
// コードは読みやすさと重複削減のため整理している。
//
// 修正後の tsc および .riv 生成・ランタイム描画は未実施。
// GitHubへの書き込みも実施していない。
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

type CubicPoint = [
  x: number,
  y: number,
  rotation: number,
  distance: number
];

const END = 288;
const TAU = Math.PI * 2;

const SOFT: Easing = [0.42, 0, 0.58, 1];
const LIFT: Easing = [0.18, 0.72, 0.32, 1];
const FALL: Easing = [0.58, 0.02, 0.92, 0.72];
const SETTLE: Easing = [0.18, 0.72, 0.32, 1];
const CLOSE: Easing = [0.55, 0, 0.82, 0.45];
const OPEN: Easing = [0.16, 0.72, 0.34, 1];
const SLEEPY: Easing = [0.45, 0.02, 0.62, 1];

function clamp(
  value: number,
  min: number,
  max: number
): number {
  return Math.max(min, Math.min(max, value));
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
    Math.round(v + (bb[i] - v) * t)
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
    cubic: { rotation, distance }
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

function points(
  ...vertices: CubicPoint[]
): Point[] {
  return vertices.map(
    ([x, y, r, d]) => smooth(x, y, r, d)
  );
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

  void pal;

  // ==========================================================
  // 01. Art direction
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
    blushLight: "#FFC0A9",

    mouthDeep: "#392B38",
    mouth: "#603D49",
    throat: "#83515E",

    tongue: "#E9939E",
    tongueLight: "#FFC0C0",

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

  function registerShape(shape: ShapeSpec): void {
    if (
      localShapes.has(shape.id) ||
      localGroups.has(shape.id)
    ) {
      throw new Error(
        `dino: duplicate node ID '${shape.id}'`
      );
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
    const group: Group = {
      id: id(name),
      parent: parent === "root" ? "root" : id(parent),
      x,
      y,
      ...extra
    };

    if (
      localGroups.has(group.id) ||
      localShapes.has(group.id)
    ) {
      throw new Error(
        `dino: duplicate node ID '${group.id}'`
      );
    }

    groups.push(group);
    localGroups.set(group.id, group);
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
    const keyframes: TrackSpec["keyframes"] = [];

    keys.forEach(([f, value, easing], index) => {
      const entry = {
        frame: frame(f),
        value,
        ...(index < keys.length - 1
          ? { easing: easing ?? SOFT }
          : {})
      };

      const previous = keyframes[keyframes.length - 1];

      if (previous && previous.frame === entry.frame) {
        keyframes[keyframes.length - 1] = entry;
      } else {
        keyframes.push(entry);
      }
    });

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
    addTrack(id(name), property, keys);
  }

  // ==========================================================
  // FIX: Path vertex ID generation
  // ==========================================================
  //
  // Must match rivWriter.ts exactly:
  //
  //   `${s.id}#p${subpathIndex}_${pointIndex}`
  //
  // ShapeSpec.points is treated as subpath zero.
  // Explicit ShapeSpec.subpaths takes precedence over points.

  function resolvePathVertex(
    shapeId: string,
    subpathIndex: number,
    pointIndex: number
  ): Point {
    const shape = localShapes.get(shapeId);

    if (!shape) {
      throw new Error(
        `dino: path shape '${shapeId}' not found`
      );
    }

    if (shape.type !== "polygon") {
      throw new Error(
        `dino: '${shapeId}' is not a polygon`
      );
    }

    if (
      !Number.isInteger(subpathIndex) ||
      subpathIndex < 0 ||
      !Number.isInteger(pointIndex) ||
      pointIndex < 0
    ) {
      throw new Error(
        `dino: invalid vertex indices for '${shapeId}'`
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

    const subpath = subpaths[subpathIndex];

    if (!subpath) {
      throw new Error(
        `dino: subpath ${subpathIndex} ` +
        `not found in '${shapeId}'`
      );
    }

    const point = subpath.points[pointIndex];

    if (!point) {
      throw new Error(
        `dino: vertex '${shapeId}` +
        `#p${subpathIndex}_${pointIndex}' not found`
      );
    }

    return point;
  }

  function vertexTrack(
    name: string,
    pointIndex: number,
    property: "x" | "y",
    keys: Key[],
    subpathIndex = 0
  ): void {
    const shapeId = id(name);

    // Validate that the referenced vertex actually exists.
    resolvePathVertex(
      shapeId,
      subpathIndex,
      pointIndex
    );

    // Correct format: shapeId#p<subpathIndex>_<pointIndex>
    const target =
      `${shapeId}#p${subpathIndex}_${pointIndex}`;

    addTrack(target, property, keys);
  }

  // ==========================================================
  // 03. Ground and hierarchy
  // ==========================================================

  g("shadow", "root", 0, 98);
  g("actor", "root", -3, 0);

  g("tail", "actor", 33, 48);
  g("foot-far", "actor", 32, 96);

  g("upper", "actor", 0, 57);
  g("arm-far", "upper", -31, -37);

  g("body", "upper", 12, 10);
  g("back-plates", "body");

  g("foot-near", "actor", -14, 96);

  g("head-pivot", "upper", -8, -65);
  g("head", "head-pivot", -15, -10);
  g("crest", "head");

  g("jaw", "head", 6, 24);
  g("mouth", "head");

  g("eye-far", "head", -46, -17);
  g("eye-near", "head", 10, -17);

  g("brow-far", "head", -46, -40);
  g("brow-near", "head", 10, -43);

  g("arm-near", "upper", -6, -38);

  g("ground-near", "shadow", -29, 0);
  g("ground-far", "shadow", 20, 0);

  // ==========================================================
  // 04. Ground shadow
  // ==========================================================

  const shadowOpacity =
    theme === "dark" ? 1.25 : 1;

  oval(
    "shadow-outer", "shadow",
    2, 0, 194, 26, C.shadow,
    { opacity: 0.045 * shadowOpacity }
  );

  oval(
    "shadow-middle", "shadow",
    -2, 0, 157, 17, C.shadow,
    { opacity: 0.09 * shadowOpacity }
  );

  oval(
    "shadow-tail", "shadow",
    61, -3, 65, 9, C.shadow,
    { opacity: 0.045 * shadowOpacity }
  );

  for (const name of [
    "ground-near",
    "ground-far"
  ]) {
    oval(
      `${name}-soft`, name,
      0, 0, 62, 12, C.shadow,
      { opacity: 0.13 * shadowOpacity }
    );

    oval(
      `${name}-contact`, name,
      0, -1, 43, 5, C.shadow,
      { opacity: 0.21 * shadowOpacity }
    );
  }

  // ==========================================================
  // 05. Continuous tail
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
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          120, 91,
          C.skinMid
        )
      },
      stroke: stroke()
    }
  );

  const tailShadePoints = points(
    [-13, 14, 5, 9],
    [14, 12, -6, 12],
    [41, 3, -25, 10],
    [60, -14, -49, 9],
    [73, -36, -73, 7],
    [78, -33, 78, 5],
    [70, -9, 127, 10],
    [48, 12, 151, 10],
    [20, 20, 172, 11],
    [-10, 22, -170, 8]
  );

  path(
    "tail-form-shadow", "tail",
    0, 0, tailShadePoints, C.skinDeep,
    { opacity: 0.19 }
  );

  const tailLightPoints: Point[] = [
    curve(20, -4, -3, 0, 10),
    smooth(40, -10, -27, 9),
    smooth(57, -24, -51, 8),
    curve(67, -42, -73, 8, 0)
  ];

  line(
    "tail-highlight", "tail",
    0, 0, tailLightPoints,
    C.light, 3.3,
    { opacity: 0.43 }
  );

  // ==========================================================
  // 06. Dorsal plates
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
    g(name, parent, x, y, { rotation });

    path(
      `${name}-outline`, name,
      0, 0,
      [
        curve(-w * 0.48, 3, -78, 4, h * 0.25),
        smooth(-w * 0.25, -h * 0.59, -54, h * 0.17),
        smooth(w * 0.04, -h, 0, w * 0.14),
        smooth(w * 0.32, -h * 0.56, 52, h * 0.19),
        curve(w * 0.49, 3, 111, h * 0.22, 4),
        smooth(0, 9, 180, w * 0.22)
      ],
      C.plate,
      {
        fill: {
          gradient: gradient(
            C.plateLight,
            C.plateShade,
            w, h * 1.5,
            C.plate
          )
        },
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
      { opacity: 0.5 }
    );
  }

  plate("tail-plate", "tail", 12, -14, 21, 18, 20);

  // ==========================================================
  // 07. Feet
  // ==========================================================

  function makeFoot(
    parent: string,
    near: boolean
  ): void {
    const base = near ? C.skin : C.skinMid;
    const dark = near ? C.skinShade : C.skinDeep;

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
        fill: {
          gradient: gradient(
            near ? C.skinLight : C.skin,
            dark,
            69, 81,
            base
          )
        },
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
      { opacity: 0.23 }
    );

    oval(
      `${parent}-haunch-light`, parent,
      -1, -43, 25, 13, C.light,
      {
        opacity: near ? 0.31 : 0.15,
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
          fill: {
            gradient: gradient(
              C.ivory,
              C.ivoryShade,
              12, 16
            )
          },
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
        C.skinDeep, DETAIL,
        { opacity: 0.63 }
      );
    }
  }

  makeFoot("foot-far", false);

  // ==========================================================
  // 08. Arms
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
        fill: {
          gradient: gradient(
            near ? C.skinLight : C.skinMid,
            near ? C.skinShade : C.skinDeep,
            37, 41,
            C.skin
          )
        },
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
        -12 + i * 7, 17 + i,
        points(
          [-3, 0, -83, 2],
          [0, -5, 0, 2],
          [3, 0, 80, 2],
          [3, 5, 170, 2],
          [-3, 5, -100, 2]
        ),
        C.ivory,
        { stroke: stroke(FINE) }
      );
    }
  }

  makeArm("arm-far", false);

  // ==========================================================
  // 09. Body plates and torso
  // ==========================================================

  const backPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["back-plate-1", 27, -98, 28, 30, 26],
    ["back-plate-2", 42, -73, 29, 32, 46],
    ["back-plate-3", 49, -46, 25, 27, 65],
    ["back-plate-4", 42, -21, 21, 22, 78]
  ];

  backPlates.forEach(
    ([name, x, y, w, h, rotation]) => {
      plate(name, "back-plates", x, y, w, h, rotation);
    }
  );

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
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          105, 125,
          C.skin
        )
      },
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
    { opacity: 0.16 }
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
      fill: {
        gradient: gradient(
          C.bellyLight,
          C.bellyShade,
          73, 91,
          C.belly
        )
      }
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
      C.bellyShade, 1.6,
      { opacity: 0.62 }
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
    { opacity: 0.2 }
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

  bodySpots.forEach(([x, y, w, h, r], i) => {
    oval(
      `body-scale-${i}`, "body",
      x, y, w, h, C.skinDeep,
      { opacity: 0.24, rotation: r }
    );
  });

  makeFoot("foot-near", true);

  // ==========================================================
  // 10. Head crest
  // ==========================================================

  const crestPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  crestPlates.forEach(
    ([name, x, y, w, h, rotation]) => {
      plate(name, "crest", x, y, w, h, rotation);
    }
  );

  // ==========================================================
  // 11. Mouth cavity and lower jaw
  // ==========================================================

  const cavityPoints = points(
    [-70, 22, -12, 11],
    [-43, 19, 0, 14],
    [-15, 18, -5, 13],
    [6, 15, 26, 9],
    [17, 29, 91, 9],
    [5, 49, 143, 11],
    [-26, 57, 178, 14],
    [-54, 48, -150, 11],
    [-72, 34, -109, 7]
  );

  path(
    "mouth-cavity", "mouth",
    0, 0, cavityPoints, C.mouthDeep,
    {
      fill: {
        gradient: gradient(
          C.mouthDeep,
          C.mouth,
          92, 65
        )
      },
      stroke: stroke(INNER),
      opacity: 0
    }
  );

  g("mouth-interior", "mouth", 0, 0, {
    clipBy: id("mouth-cavity"),
    opacity: 0
  });

  oval(
    "throat", "mouth-interior",
    -7, 33, 29, 25, C.throat,
    { opacity: 0.27, rotation: 12 }
  );

  g("tongue", "mouth-interior", -29, 39);

  path(
    "tongue-shape", "tongue",
    0, 0,
    points(
      [-27, 0, -38, 6],
      [-12, -9, -4, 8],
      [4, -7, 24, 8],
      [21, 0, 65, 6],
      [14, 10, 159, 8],
      [-5, 13, 180, 10],
      [-24, 9, -141, 7]
    ),
    C.tongue,
    {
      fill: {
        gradient: gradient(
          C.tongueLight,
          C.tongue,
          49, 24
        )
      }
    }
  );

  oval(
    "tongue-shine", "tongue",
    -13, -2, 15, 4, C.tongueLight,
    { opacity: 0.61, rotation: -8 }
  );

  line(
    "tongue-fold", "tongue",
    0, 0,
    [
      curve(0, -6, 85, 0, 3),
      curve(1, 2, 80, 3, 0)
    ],
    "#B96778", FINE,
    { opacity: 0.7 }
  );

  path(
    "jaw-outline", "jaw",
    0, 0,
    points(
      [-77, 1, -12, 12],
      [-49, -4, -2, 14],
      [-21, -5, -3, 13],
      [0, -7, 38, 8],
      [10, 3, 92, 7],
      [-2, 16, 149, 9],
      [-27, 23, 176, 13],
      [-55, 21, -163, 12],
      [-75, 11, -115, 7]
    ),
    C.muzzle,
    {
      fill: {
        gradient: gradient(
          C.bellyLight,
          C.muzzleShade,
          92, 47,
          C.muzzleLight
        )
      },
      stroke: stroke()
    }
  );

  path(
    "jaw-light", "jaw",
    0, 0,
    points(
      [-68, 9, 12, 8],
      [-46, 13, 0, 11],
      [-20, 8, -18, 9],
      [-13, 12, 137, 5],
      [-34, 19, 176, 11],
      [-60, 17, -159, 9]
    ),
    C.bellyLight,
    { opacity: 0.43 }
  );

  // ==========================================================
  // 12. Main upper head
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
      curve(-75, 22, -134, 6, 9),
      smooth(-82, 1, -94, 11),
      smooth(-70, -23, -42, 13)
    ],
    C.skin,
    {
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          140, 115,
          C.skin
        )
      },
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
    { opacity: 0.17 }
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
    { opacity: 0.40 }
  );

  oval(
    "forehead-pin-light", "head",
    -34, -45, 12, 5, C.white,
    { opacity: 0.46, rotation: -24 }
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
      fill: {
        gradient: gradient(
          C.muzzleLight,
          C.muzzleShade,
          95, 49,
          C.muzzle
        )
      }
    }
  );

  oval(
    "muzzle-highlight", "head",
    -56, -5, 34, 11, C.light,
    { opacity: 0.38, rotation: -8 }
  );

  oval(
    "nostril-far", "head",
    -67, 4, 6, 8, C.skinDeep,
    { rotation: -27 }
  );

  oval(
    "nostril-near", "head",
    -49, 3, 8, 10, C.ink,
    { rotation: -23 }
  );

  oval(
    "nostril-light", "head",
    -50, 0, 2.7, 2.2, C.muzzleLight,
    { opacity: 0.52 }
  );

  const headSpots: Array<
    [number, number, number, number, number]
  > = [
    [26, -42, 13, 8, 27],
    [37, -28, 10, 7, 48],
    [18, -51, 7, 5, -5],
    [39, -13, 6, 5, 18]
  ];

  headSpots.forEach(([x, y, w, h, r], i) => {
    oval(
      `head-scale-${i}`, "head",
      x, y, w, h, C.skinDeep,
      { opacity: 0.24, rotation: r }
    );
  });

  // ==========================================================
  // 13. Upper teeth and lip detail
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
        [-5 * size, -2 * size, -18, 3 * size],
        [5 * size, -2 * size, 18, 3 * size],
        [5 * size, 3 * size, 110, 2.5 * size],
        [0, 9 * size, 180, 2 * size],
        [-5 * size, 3 * size, -105, 2.5 * size]
      ),
      C.ivory,
      {
        fill: {
          gradient: gradient(
            C.ivory,
            C.ivoryShade,
            12 * size,
            14 * size
          )
        },
        stroke: stroke(FINE),
        rotation,
        opacity
      }
    );
  }

  tooth(
    "upper-tooth-main",
    "head",
    -46, 24, 0.96, -6
  );

  tooth(
    "upper-tooth-secondary",
    "head",
    -17, 23, 0.72, 5, 0
  );

  line(
    "smile-dimple", "head",
    -1, 21,
    [
      curve(-5, -5, 12, 0, 3),
      smooth(0, -2, 48, 3),
      curve(2, 3, 91, 3, 0)
    ],
    C.skinDeep, INNER
  );

  // ==========================================================
  // 14. Eyes
  // ==========================================================

  function eyeContour(
    width: number,
    height: number
  ): Point[] {
    const rx = width / 2;
    const ry = height / 2;

    return points(
      [0, -ry, 0, rx * 0.5523],
      [rx, 0, 90, ry * 0.5523],
      [0, ry, 180, rx * 0.5523],
      [-rx, 0, -90, ry * 0.5523]
    );
  }

  function makeEye(
    parent: string,
    near: boolean
  ): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;

    oval(
      `${parent}-socket`, parent,
      0, 0, w + 7, h + 6, C.skinDeep,
      { opacity: 0.17 }
    );

    mask(
      `${parent}-clip`,
      parent,
      eyeContour(w, h)
    );

    g(`${parent}-visible`, parent, 0, 0, {
      clipBy: id(`${parent}-clip`)
    });

    oval(
      `${parent}-sclera`, `${parent}-visible`,
      0, 0, w, h, C.sclera,
      {
        fill: {
          gradient: gradient(
            C.white,
            C.scleraShade,
            w, h
          )
        }
      }
    );

    g(
      `${parent}-gaze`,
      `${parent}-visible`,
      near ? -3 : -2.5,
      1.5
    );

    oval(
      `${parent}-iris`, `${parent}-gaze`,
      0, 0,
      near ? 18 : 14.5,
      near ? 25 : 20.5,
      C.iris,
      {
        fill: {
          gradient: gradient(
            C.iris,
            C.irisLight,
            18, 25
          )
        }
      }
    );

    oval(
      `${parent}-iris-rim`, `${parent}-gaze`,
      0, 1,
      near ? 14 : 11,
      near ? 21 : 17,
      C.irisLight,
      { opacity: 0.2 }
    );

    oval(
      `${parent}-pupil`, `${parent}-gaze`,
      -0.8, -0.7,
      near ? 12.5 : 10,
      near ? 20 : 16.5,
      C.pupil
    );

    oval(
      `${parent}-shine-large`, `${parent}-gaze`,
      -3.6, -6.5,
      near ? 6.4 : 5.2,
      near ? 7.4 : 6,
      C.white
    );

    oval(
      `${parent}-shine-small`, `${parent}-gaze`,
      3.1, 5.4, 2.6, 2.6, C.white,
      { opacity: 0.86 }
    );

    line(
      `${parent}-reflection`, `${parent}-gaze`,
      0, 0,
      [
        curve(-4.5, 7.2, 32, 0, 2.8),
        smooth(0, 9.1, 0, 2.1),
        curve(4.5, 7, -35, 2.8, 0)
      ],
      C.irisLight, FINE,
      { opacity: 0.79 }
    );

    const lidY = -h / 2 - 5;

    const lidColor = mix(
      C.skin,
      C.skinLight,
      near ? 0.22 : 0.34
    );

    g(
      `${parent}-lid`,
      `${parent}-visible`,
      0, lidY
    );

    path(
      `${parent}-lid-skin`, `${parent}-lid`,
      0, 0,
      points(
        [-w * 0.9, -h * 1.5, 0, 7],
        [w * 0.9, -h * 1.5, 90, 7],
        [w * 0.9, 0, 135, 5],
        [0, 5, 180, w * 0.33],
        [-w * 0.9, 0, -90, 5]
      ),
      lidColor,
      {
        fill: {
          gradient: gradient(
            mix(lidColor, C.skinLight, 0.25),
            lidColor,
            w, h
          )
        }
      }
    );

    line(
      `${parent}-lid-edge`, `${parent}-lid`,
      0, 0,
      [
        curve(-w * 0.7, -1, 20, 0, 6),
        smooth(0, 5, 0, w * 0.30),
        curve(w * 0.7, -1, -20, 6, 0)
      ],
      C.ink, INNER
    );

    registerShape({
      id: id(`${parent}-outline`),
      parent: id(parent),
      type: "ellipse",
      x: 0,
      y: 0,
      width: w,
      height: h,
      stroke: stroke(INNER)
    });

    g(`${parent}-closed`, parent, 0, 0, {
      opacity: 0
    });

    oval(
      `${parent}-closed-skin`, `${parent}-closed`,
      0, 0,
      w + 3.8, h + 3.8,
      lidColor
    );

    line(
      `${parent}-closed-line`, `${parent}-closed`,
      0, 1,
      [
        curve(-w * 0.43, 0, 23, 0, 4.5),
        smooth(0, 4, 0, w * 0.24),
        curve(w * 0.43, -1, -27, 4.5, 0)
      ],
      C.ink, 2.7
    );

    line(
      `${parent}-closed-fold`, `${parent}-closed`,
      0, -4,
      [
        curve(-w * 0.3, 0, 15, 0, 3),
        smooth(0, 2, 0, 4),
        curve(w * 0.3, -0.5, -20, 3, 0)
      ],
      C.skinDeep, FINE,
      { opacity: 0.38 }
    );
  }

  makeEye("eye-far", false);
  makeEye("eye-near", true);

  line(
    "brow-far-shape", "brow-far",
    0, 0,
    [
      curve(-8, 2, -33, 0, 4),
      smooth(0, -2, 0, 4),
      curve(8, 1, 29, 4, 0)
    ],
    C.skinDeep, 3.0
  );

  line(
    "brow-near-shape", "brow-near",
    0, 0,
    [
      curve(-11, 2, -28, 0, 5),
      smooth(0, -3, 0, 5),
      curve(11, 0, 29, 5, 0)
    ],
    C.skinDeep, 3.2
  );

  // ==========================================================
  // 15. Cheeks and freckles
  // ==========================================================

  oval(
    "cheek-near-soft", "head",
    29, 13, 27, 17, C.blush,
    { opacity: 0.25, rotation: -15 }
  );

  oval(
    "cheek-near-core", "head",
    28, 13, 19, 10, C.blush,
    { opacity: 0.43, rotation: -15 }
  );

  oval(
    "cheek-near-light", "head",
    25, 10, 10, 4, C.blushLight,
    { opacity: 0.49, rotation: -15 }
  );

  oval(
    "cheek-far", "head",
    -66, 16, 14, 7, C.blush,
    { opacity: 0.42, rotation: 13 }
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

  freckles.forEach(([x, y, size], i) => {
    oval(
      `freckle-${i}`, "head",
      x, y, size, size,
      mix(C.skinDeep, C.blush, 0.25),
      { opacity: 0.55 }
    );
  });

  makeArm("arm-near", true);

  // ==========================================================
  // 16. Main animation timeline
  // ==========================================================
  //
  //   0–30     alert idle
  //  30–42     weight shift
  //  42–56     first foot lift
  //  56–62     first stomp
  //  62–80     impact recovery
  //  80–94     second anticipation / lift
  //  94–105    second stomp
  // 105–124    recovery
  // 124–145    sleepy anticipation
  // 145–182    yawn opening
  // 182–200    full stretch
  // 200–228    yawn closing
  // 228–250    satisfied recovery
  // 250–288    relaxed idle

  // ==========================================================
  // 17. Continuous tail deformation
  // ==========================================================

  function tailOffset(
    x: number,
    y: number,
    f: number
  ): [number, number] {
    const u = clamp((x + 12) / 94, 0, 1);
    const phase = TAU * 3 * f / END - u * 1.08;
    const bend = u * u;

    const dy =
      Math.sin(phase) * 12.0 * bend +
      Math.sin(phase * 2 + 0.3) * 1.2 * bend;

    const dx =
      -Math.cos(phase) * 3.2 * bend +
      dy * 0.09 +
      (y + 12) * Math.sin(phase) * 0.025 * u;

    return [dx, dy];
  }

  function deformTail(
    name: string,
    vertices: Point[]
  ): void {
    vertices.forEach((p, index) => {
      const baseX = p.x;
      const baseY = p.y;

      const xKeys: Key[] = [];
      const yKeys: Key[] = [];

      for (let f = 0; f <= END; f += 4) {
        const phaseFrame = f === END ? 0 : f;

        const [dx, dy] = tailOffset(
          baseX,
          baseY,
          phaseFrame
        );

        xKeys.push([
          f,
          baseX + dx,
          "linear"
        ]);

        yKeys.push([
          f,
          baseY + dy,
          "linear"
        ]);
      }

      // FIX:
      // dino-tail-main#p0_0, #p0_1, #p0_2 ...
      vertexTrack(name, index, "x", xKeys, 0);
      vertexTrack(name, index, "y", yKeys, 0);

      p.x = xKeys[0][1];
      p.y = yKeys[0][1];
    });
  }

  deformTail("tail-main", tailPoints);
  deformTail("tail-form-shadow", tailShadePoints);
  deformTail("tail-highlight", tailLightPoints);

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
    [288, 0]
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
    [288, 48]
  ]);

  const tailPlateX: Key[] = [];
  const tailPlateY: Key[] = [];

  for (let f = 0; f <= END; f += 4) {
    const [dx, dy] = tailOffset(
      12,
      -14,
      f === END ? 0 : f
    );

    tailPlateX.push([f, 12 + dx, "linear"]);
    tailPlateY.push([f, -14 + dy, "linear"]);
  }

  tr("tail-plate", "x", tailPlateX);
  tr("tail-plate", "y", tailPlateY);

  const tailPlateGroup =
    localGroups.get(id("tail-plate"));

  if (tailPlateGroup) {
    tailPlateGroup.x = tailPlateX[0][1];
    tailPlateGroup.y = tailPlateY[0][1];
  }

  // ==========================================================
  // 18. Grounded foot stomps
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
      [start + 23, floor - liftHeight * 1.06, FALL],
      [start + 29, floor, "hold"],
      [start + 42, floor],
      [END, floor]
    ]);

    tr(name, "rotation", [
      [0, 0],
      [start + 8, 0],
      [start + 16, -9],
      [start + 22, -12, FALL],
      [start + 28, 0],
      [END, 0]
    ]);

    tr(name, "scaleY", [
      [0, 1],
      [start, 1],
      [start + 6, 0.965, LIFT],
      [start + 18, 1.035],
      [start + 23, 1.06, FALL],
      [start + 29, 0.87, SETTLE],
      [start + 35, 1.025],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(name, "scaleX", [
      [0, 1],
      [start, 1],
      [start + 6, 1.035],
      [start + 18, 0.98],
      [start + 23, 0.955, FALL],
      [start + 29, 1.105, SETTLE],
      [start + 35, 0.985],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(shadowName, "opacity", [
      [0, 1],
      [start + 8, 1],
      [start + 18, 0.35],
      [start + 23, 0.30, FALL],
      [start + 29, 1, SETTLE],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(shadowName, "scaleX", [
      [0, 1],
      [start + 8, 1],
      [start + 18, 0.87],
      [start + 23, 0.82, FALL],
      [start + 29, 1.12, SETTLE],
      [start + 42, 1],
      [END, 1]
    ]);

    tr(`${shadowName}-contact`, "opacity", [
      [0, 0.21 * shadowOpacity],
      [start + 8, 0.21 * shadowOpacity],
      [start + 18, 0.02 * shadowOpacity],
      [start + 23, 0.01 * shadowOpacity, FALL],
      [start + 29, 0.29 * shadowOpacity, SETTLE],
      [start + 42, 0.21 * shadowOpacity],
      [END, 0.21 * shadowOpacity]
    ]);
  }

  stomp("foot-near", "ground-near", 33, 19);
  stomp("foot-far", "ground-far", 76, 17);

  // ==========================================================
  // 19. Weight transfer and upper-body recoil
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
    [288, 0]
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
    [288, 57]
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
    [288, 0]
  ]);

  // ==========================================================
  // 20. Torso breathing / squash and stretch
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
    [288, 1]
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
    [288, 1]
  ]);

  // ==========================================================
  // 21. Head overlap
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
    [288, -65]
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
    [190, 12.0],
    [199, 12.4],
    [209, 8.5],
    [228, -3.0, SETTLE],
    [241, 0.8],
    [254, -0.8],
    [288, 0]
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
    [288, 1]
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
    [288, 1]
  ]);

  // ==========================================================
  // 22. Dorsal plate overlap
  // ==========================================================

  backPlates.forEach(
    ([name, , , , , baseRotation], index) => {
      const lag = index * 2;
      const amplitude = 3 + index * 0.45;

      tr(name, "rotation", [
        [0, baseRotation],
        [26 + lag, baseRotation - 1.4],
        [43 + lag, baseRotation],
        [59 + lag, baseRotation - amplitude],
        [68 + lag, baseRotation + amplitude, SETTLE],
        [79 + lag, baseRotation],
        [102 + lag, baseRotation - amplitude],
        [111 + lag, baseRotation + amplitude, SETTLE],
        [126 + lag, baseRotation],
        [149 + lag, baseRotation - 1.8],
        [181 + lag, baseRotation + 2.4],
        [201 + lag, baseRotation + 1.8],
        [230 + lag, baseRotation - 2.2],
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
        [27 + lag, baseRotation + 1.1],
        [43 + lag, baseRotation],
        [62 + lag, baseRotation - 3.0],
        [70 + lag, baseRotation + 2.6, SETTLE],
        [84 + lag, baseRotation],
        [105 + lag, baseRotation - 3.0],
        [114 + lag, baseRotation + 2.6, SETTLE],
        [132 + lag, baseRotation],
        [150 + lag, baseRotation - 1.4],
        [185 + lag, baseRotation + 2.4],
        [201 + lag, baseRotation + 1.6],
        [232 + lag, baseRotation - 2.1],
        [248 + lag, baseRotation],
        [END, baseRotation]
      ]);
    }
  );

  // ==========================================================
  // 23. Arm motion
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
    [190, -25],
    [200, -26],
    [211, -15],
    [232, 7, SETTLE],
    [246, -2],
    [264, 2],
    [288, 0]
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
    [288, 0]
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
    [174, -43],
    [193, -45],
    [204, -44],
    [218, -39],
    [232, -36],
    [247, -38],
    [288, -38]
  ]);

  // ==========================================================
  // 24. Anatomical blinking
  // ==========================================================

  const closure: Key[] = [
    [0, 0],

    [20, 0, CLOSE],
    [24, 1, "hold"],
    [26, 1, OPEN],
    [34, 0],

    [58, 0, CLOSE],
    [62, 0.68, OPEN],
    [69, 0],

    [101, 0, CLOSE],
    [105, 0.72, OPEN],
    [114, 0],

    [125, 0],
    [136, 0.18, SLEEPY],
    [146, 0.42, SLEEPY],
    [155, 0.71, CLOSE],
    [165, 1],

    [180, 1],
    [199, 1],
    [207, 1, OPEN],
    [216, 0.70, SLEEPY],
    [228, 0.35, OPEN],
    [242, 0],

    [260, 0, CLOSE],
    [264, 1, "hold"],
    [266, 1, OPEN],
    [274, 0],

    [288, 0]
  ];

  function animateEye(
    name: string,
    near: boolean
  ): void {
    const h = near ? 36 : 30;
    const baseY = -h / 2 - 5;
    const delay = near ? 0 : 1;

    const delayFrame = (f: number): number =>
      f === 0 || f === END
        ? f
        : Math.min(END - 1, f + delay);

    const lidKeys: Key[] = closure.map(
      ([f, amount, easing]): Key => [
        delayFrame(f),
        baseY + amount * (h + 5),
        easing
      ]
    );

    tr(`${name}-lid`, "y", lidKeys);

    const closedKeys: Key[] = [
      [0, 0],

      [23, 0],
      [24, 1, "hold"],
      [26, 1],
      [29, 0],

      [160, 0],
      [165, 1],

      [207, 1],
      [213, 0],

      [263, 0],
      [264, 1, "hold"],
      [266, 1],
      [270, 0],

      [288, 0]
    ];

    tr(
      `${name}-closed`,
      "opacity",
      closedKeys.map(
        ([f, value, easing]): Key => [
          delayFrame(f),
          value,
          easing
        ]
      )
    );

    tr(
      `${name}-outline`,
      "opacity",
      closedKeys.map(
        ([f, value, easing]): Key => [
          delayFrame(f),
          1 - value,
          easing
        ]
      )
    );

    const gazeX = near ? -3 : -2.5;

    tr(`${name}-gaze`, "x", [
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
      [288, gazeX]
    ]);

    tr(`${name}-gaze`, "y", [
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
      [288, 1.5]
    ]);
  }

  animateEye("eye-near", true);
  animateEye("eye-far", false);

  // ==========================================================
  // 25. Eyebrow performance
  // ==========================================================

  for (const near of [false, true]) {
    const name = near ? "brow-near" : "brow-far";
    const baseY = near ? -43 : -40;
    const side = near ? 1 : -1;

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
      [174, baseY - 4.2],
      [191, baseY - 5.5],
      [200, baseY - 4.6],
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
      [176, -9 * side],
      [191, -12 * side],
      [201, -10 * side],
      [215, -3 * side],
      [230, 5 * side],
      [246, 0],
      [END, 0]
    ]);
  }

  // ==========================================================
  // 26. Full yawn
  // ==========================================================

  const jawAngle: Key[] = [
    [0, 0],
    [133, 0],
    [143, 1.6, LIFT],
    [150, -4],
    [160, -13],
    [173, -23],
    [185, -30],
    [193, -32],
    [200, -31],
    [209, -25],
    [218, -13],
    [227, -2, SETTLE],
    [233, 1.2],
    [243, 0],
    [288, 0]
  ];

  tr("jaw", "rotation", jawAngle);

  tr("jaw", "scaleX", [
    [0, 1],
    [143, 1],
    [166, 0.995],
    [193, 0.98],
    [208, 0.985],
    [227, 1.015],
    [243, 1],
    [288, 1]
  ]);

  const mouthOpen: Key[] = [
    [0, 0],
    [143, 0],
    [150, 0.10],
    [160, 0.36],
    [173, 0.72],
    [185, 0.94],
    [193, 1],
    [200, 0.97],
    [209, 0.75],
    [218, 0.38],
    [227, 0.06],
    [233, 0],
    [288, 0]
  ];

  const closedCavityY = [
    23, 23, 22, 17, 24, 27, 29, 28, 26
  ];

  const openCavityY = [
    22, 19, 18, 15, 29, 43, 61, 65, 48
  ];

  const closedCavityX = [
    -70, -43, -15, 6, 12, 5, -26, -54, -71
  ];

  const openCavityX = [
    -70, -43, -15, 6, 14, 8, -16, -48, -65
  ];

  if (
    closedCavityX.length !== cavityPoints.length ||
    closedCavityY.length !== cavityPoints.length ||
    openCavityX.length !== cavityPoints.length ||
    openCavityY.length !== cavityPoints.length
  ) {
    throw new Error(
      "dino: mouth cavity vertex count mismatch"
    );
  }

  cavityPoints.forEach((p, index) => {
    const xKeys: Key[] = mouthOpen.map(
      ([f, amount, easing]): Key => [
        f,
        closedCavityX[index] +
          (
            openCavityX[index] -
            closedCavityX[index]
          ) * amount,
        easing
      ]
    );

    const yKeys: Key[] = mouthOpen.map(
      ([f, amount, easing]): Key => [
        f,
        closedCavityY[index] +
          (
            openCavityY[index] -
            closedCavityY[index]
          ) * amount,
        easing
      ]
    );

    // FIX:
    // mouth-cavity uses the same single-subpath convention.
    //
    // dino-mouth-cavity#p0_0
    // dino-mouth-cavity#p0_1
    // ...
    // dino-mouth-cavity#p0_8

    vertexTrack(
      "mouth-cavity",
      index,
      "x",
      xKeys,
      0
    );

    vertexTrack(
      "mouth-cavity",
      index,
      "y",
      yKeys,
      0
    );

    p.x = closedCavityX[index];
    p.y = closedCavityY[index];
  });

  const mouthVisibility: Key[] = [
    [0, 0],
    [145, 0],
    [152, 0.65],
    [158, 1],
    [218, 1],
    [226, 0.62],
    [233, 0],
    [288, 0]
  ];

  tr(
    "mouth-cavity",
    "opacity",
    mouthVisibility
  );

  tr(
    "mouth-interior",
    "opacity",
    mouthVisibility
  );

  tr("tongue", "y", [
    [0, 39],
    [149, 27],
    [160, 33],
    [173, 42],
    [185, 49],
    [193, 52],
    [200, 51],
    [209, 45],
    [218, 35],
    [229, 28],
    [243, 39],
    [288, 39]
  ]);

  tr("tongue", "x", [
    [0, -29],
    [149, -29],
    [173, -26],
    [193, -23],
    [200, -23],
    [218, -27],
    [243, -29],
    [288, -29]
  ]);

  tr("tongue", "rotation", [
    [0, 0],
    [150, 0],
    [174, -8],
    [193, -12],
    [200, -11],
    [216, -5],
    [234, 0],
    [288, 0]
  ]);

  tr("tongue", "scaleY", [
    [0, 1],
    [149, 0.65],
    [164, 0.86],
    [185, 1],
    [193, 1.04],
    [200, 1.02],
    [218, 0.85],
    [232, 0.65],
    [243, 1],
    [288, 1]
  ]);

  tr("upper-tooth-secondary", "opacity", [
    [0, 0],
    [149, 0],
    [158, 0.8],
    [169, 1],
    [214, 1],
    [224, 0.6],
    [231, 0],
    [288, 0]
  ]);

  tr("smile-dimple", "opacity", [
    [0, 1],
    [145, 1],
    [160, 0.3],
    [182, 0.12],
    [200, 0.12],
    [218, 0.4],
    [232, 1],
    [288, 1]
  ]);

  // ==========================================================
  // 27. Cheek expression
  // ==========================================================

  tr("cheek-near-core", "opacity", [
    [0, 0.43],
    [135, 0.43],
    [151, 0.48],
    [174, 0.55],
    [193, 0.65],
    [201, 0.63],
    [220, 0.53],
    [239, 0.45],
    [253, 0.43],
    [288, 0.43]
  ]);

  tr("cheek-far", "opacity", [
    [0, 0.42],
    [135, 0.42],
    [153, 0.46],
    [175, 0.52],
    [194, 0.58],
    [202, 0.56],
    [221, 0.48],
    [240, 0.43],
    [254, 0.42],
    [288, 0.42]
  ]);

  tr("cheek-near-soft", "scaleX", [
    [0, 1],
    [144, 1],
    [174, 1.035],
    [193, 1.095],
    [201, 1.08],
    [224, 1.02],
    [244, 1],
    [288, 1]
  ]);

  tr("cheek-near-soft", "scaleY", [
    [0, 1],
    [144, 1],
    [174, 1.025],
    [193, 1.075],
    [201, 1.065],
    [224, 1.015],
    [244, 1],
    [288, 1]
  ]);

  // ==========================================================
  // 28. Shared body shadow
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
    [288, 1]
  ]);

  tr("shadow-middle", "opacity", [
    [0, 0.09 * shadowOpacity],
    [41, 0.09 * shadowOpacity],
    [55, 0.075 * shadowOpacity, FALL],
    [62, 0.13 * shadowOpacity, SETTLE],
    [78, 0.09 * shadowOpacity],
    [98, 0.075 * shadowOpacity, FALL],
    [105, 0.13 * shadowOpacity, SETTLE],
    [124, 0.09 * shadowOpacity],
    [190, 0.08 * shadowOpacity],
    [228, 0.105 * shadowOpacity],
    [245, 0.09 * shadowOpacity],
    [288, 0.09 * shadowOpacity]
  ]);

  const shadowTailKeys: Key[] = [];

  for (let f = 0; f <= END; f += 4) {
    const t = f === END ? 0 : f;
    const phase = TAU * 3 * t / END - 1.08;

    shadowTailKeys.push([
      f,
      61 + Math.sin(phase) * 4.5,
      "linear"
    ]);
  }

  tr("shadow-tail", "x", shadowTailKeys);

  // ==========================================================
  // 29. Validate actual vertex IDs and track references
  // ==========================================================
  //
  // Generate the same vertex key set used by rivWriter.ts.
  //
  // This catches:
  //   incorrect suffix
  //   incorrect shape ID
  //   incorrect subpath index
  //   incorrect point index
  //   accidental duplicate animation tracks

  const registeredVertexIds = new Set<string>();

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
      subpaths.some(sp => sp.points.length < 2)
    ) {
      throw new Error(
        `dino: invalid polygon '${shape.id}'`
      );
    }

    subpaths.forEach((sp, subpathIndex) => {
      sp.points.forEach((p, pointIndex) => {
        const vertexKey =
          `${shape.id}#p${subpathIndex}_${pointIndex}`;

        if (
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.y)
        ) {
          throw new Error(
            `dino: invalid coordinates at '${vertexKey}'`
          );
        }

        registeredVertexIds.add(vertexKey);
      });
    });
  }

  const trackKeys = new Set<string>();

  for (const track of tracks) {
    const target = track.target;

    if (target.includes("#p")) {
      // Require the writer's exact path vertex syntax.
      const match = /^(.+)#p(\d+)_(\d+)$/.exec(target);

      if (!match) {
        throw new Error(
          `dino: invalid path vertex ID '${target}' ` +
          "(expected: <shapeId>#p<subpathIndex>_<pointIndex>)"
        );
      }

      if (!registeredVertexIds.has(target)) {
        throw new Error(
          `dino: unregistered path vertex '${target}'`
        );
      }

      const shapeId = match[1];
      const subpathIndex = Number(match[2]);
      const pointIndex = Number(match[3]);

      resolvePathVertex(
        shapeId,
        subpathIndex,
        pointIndex
      );

      if (
        track.property !== "x" &&
        track.property !== "y"
      ) {
        throw new Error(
          `dino: unexpected vertex property ` +
          `'${track.property}' for '${target}'`
        );
      }
    } else {
      if (
        !localGroups.has(target) &&
        !localShapes.has(target)
      ) {
        throw new Error(
          `dino: animation target '${target}' not found`
        );
      }
    }

    const trackKey =
      `${target}/${track.property}`;

    if (trackKeys.has(trackKey)) {
      throw new Error(
        `dino: duplicate animation track '${trackKey}'`
      );
    }

    trackKeys.add(trackKey);
  }

  // ==========================================================
  // 30. Normalize static pose
  // ==========================================================
  //
  // Ensure that static artboard rendering and frame zero
  // use identical transform and vertex values.

  for (const track of tracks) {
    const first = track.keyframes[0];

    if (
      !first ||
      first.frame !== 0 ||
      typeof first.value !== "number"
    ) {
      continue;
    }

    const value = first.value;

    if (track.target.includes("#p")) {
      const match =
        /^(.+)#p(\d+)_(\d+)$/.exec(track.target);

      if (!match) {
        throw new Error(
          `dino: invalid vertex target '${track.target}'`
        );
      }

      const point = resolvePathVertex(
        match[1],
        Number(match[2]),
        Number(match[3])
      );

      if (track.property === "x") {
        point.x = value;
      } else if (track.property === "y") {
        point.y = value;
      }

      continue;
    }

    const node =
      localGroups.get(track.target) ??
      localShapes.get(track.target);

    if (!node) {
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
  // 31. Loop invariants
  // ==========================================================

  for (const track of tracks) {
    const keys = track.keyframes;

    if (keys.length === 0) {
      throw new Error(
        `dino: empty animation track '${track.target}'`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (first.frame !== 0) {
      throw new Error(
        `dino: missing first frame: ` +
        `${track.target}/${track.property}`
      );
    }

    if (last.frame !== duration) {
      throw new Error(
        `dino: missing final frame: ` +
        `${track.target}/${track.property}`
      );
    }

    if (
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(first.value - last.value) > 1e-6
    ) {
      throw new Error(
        `dino: discontinuous loop: ` +
        `${track.target}/${track.property}`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `dino: non-finite keyframe: ` +
          `${track.target}/${track.property}`
        );
      }

      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `dino: invalid keyframe index: ` +
          `${track.target}/${track.property}`
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1].frame
      ) {
        throw new Error(
          `dino: invalid keyframe order: ` +
          `${track.target}/${track.property}`
        );
      }
    }
  }

  // ==========================================================
  // 32. Register animation
  // ==========================================================
  //
  // All path vertex targets now use:
  //
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // Expected animated path vertices:
  //
  //   tail-main:        13 vertices / 26 tracks
  //   tail-form-shadow: 10 vertices / 20 tracks
  //   tail-highlight:    4 vertices /  8 tracks
  //   mouth-cavity:      9 vertices / 18 tracks
  //
  // Total: 36 vertices / 72 vertex tracks.
  //
  // Every vertex target is validated against the same
  // registration convention as rivWriter.ts.

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}
