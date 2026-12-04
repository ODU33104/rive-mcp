// rive-mcp — dino v4
// Original vector character: a sleepy baby dinosaur.
//
// ============================================================
// 第3周版の自己採点
// ============================================================
//
// Repository: ODU33104/rive-mcp
// Branch: chars-wip
// Commit: 940eb43
// File: src/chars/dino.ts
// Blob: 5b7ff910a72b9172e67e0a6fb28ae235924f2444
//
// GitHub接続でブランチ版と指定コミット版を再取得。
// 両者のblob SHAが一致することを確認済み。
//
// (1) 輪郭が滑らか                         4 / 5
//     前周4 → 今回4
//
//     下顎先端の尖りが改善し、尻尾も滑らかになった。
//     ベジェハンドルの追従は適切な改善だった。
//     ただし、あくび時の口の左端が直線的で、
//     上顎と下顎の間に硬い膜を張ったように見える。
//     ここはまだ有機的な輪郭として完成していない。
//
// (2) パーツのずれ・離れがない             4 / 5
//     前周4 → 今回4
//
//     通常時の接続には大きな問題がない。
//     尻尾の影とハイライトの接続も改善している。
//     ただし、開口時の舌と下顎の境界が不自然。
//     舌が口の中に収まるというより、
//     下顎の上に貼り付いたように見える。
//
// (3) 外形の高さが画面の55%以上            5 / 5
//     前周5 → 今回5
//
//     添付の384×384px画像では、接地影を除いた
//     背びれ上端から足裏までの高さは目視で約300px。
//     高さ基準で約78〜81%。
//     面積は判定に使用していない。
//     現在のサイズを維持する。
//
// (4) 表情が生きている                     4 / 5
//     前周3 → 今回4
//
//     半閉眼時に虹彩が潰れなくなった。
//     固定された眼球の丸い外周線も解消されている。
//     あくび時に舌が確認できるようになった。
//
//     ただし、t2.4では眼球が上方に寄って見え、
//     眠気というより上目遣いに見える。
//     t3.6では目が細い楕円形になっており、
//     あくびの表情としては力が弱い。
//
//     舌も明るいピンクの平面的な帯に見える。
//     口腔の奥行き、舌の丸み、上下の唇の関係を
//     さらに調整する必要がある。
//
// (5) 動きが自然                           4 / 5
//     前周4 → 今回4
//
//     尻尾の頂点と接線が連動している。
//     頭、胴体、背びれの時間差も設計されている。
//
//     一方、足踏みの重心移動が小さく、
//     足だけを持ち上げる動きに見える可能性がある。
//
//     また、現行sampleKeysは出発側のeasingを使うが、
//     writerは到着側のeasingを採用する。
//     通常トラックとサンプリングトラックの補間規則が
//     一致していない。これはコード上の改善対象。
//
//     静止画4時点とコードによる暫定評価。
//     動画全体の再生確認をしていないため満点にはしない。
//
// (6) 他キャラとのシルエットの差           5 / 5
//     前周5 → 今回5
//
//     大きな吻、連続した背びれ、短い前脚、
//     太い後脚、上向きの尻尾で十分に識別できる。
//     他キャラ全種類の最新版との横並び比較は未実施。
//
// ------------------------------------------------------------
// 第2周: 4 / 4 / 5 / 3 / 4 / 5 = 25 / 30
// 第3周: 4 / 4 / 5 / 4 / 4 / 5 = 26 / 30
//
// 改善幅: +1点
//
// 第3周で表情の構造的な問題はかなり解消された。
// ただし、完成度の改善幅は小さくなっている。
//
// 次の改善ではパーツを増やすよりも、
// 表情と動きの意味を明確にすることが重要。
//
// ============================================================
// 第3周 → 第4周の変更点
// ============================================================
//
// 01. 半閉眼時の眼裂形状を修正。
//     上まぶたを下降させ、下まぶたの移動を抑える。
//     左右の目尻の位置も自然に追従させる。
//
// 02. 眠気が強まると視線もわずかに下がる。
//     半閉眼時の不自然な上目遣いを抑える。
//
// 03. 完全閉眼時には目尻から目尻までの柔らかな曲線を
//     表示する。眼球外周や白目は残さない。
//
// 04. あくび終盤まで閉眼を保持する。
//     口が大きく開いている間に目が先に開く問題を抑える。
//
// 05. 眉をあくび中に持ち上げすぎない。
//     眠そうな眉から満足げな眉へ変化させる。
//
// 06. 口腔左端を丸くし、下顎の実際の回転に追従。
//     開口部分が三角形の膜のようになる現象を抑える。
//
// 07. 舌を少し小さくし、口腔下部へ配置。
//     舌の根元を暗く、中央を明るくする。
//
// 08. 舌の描画を下顎より奥、上顎より奥に配置。
//     舌が下顎の外側へ重なることを防ぐ。
//
// 09. 口腔と舌の位置・表示量を同じ開口量から計算。
//
// 10. 足踏みの前に反対側の支持脚へ重心を移す。
//     接地の反動を胴体・頭・背びれへ順番に伝える。
//
// 11. 接地影を各足の実際の中心位置に近づける。
//
// 12. 胴体の潰れと伸びをわずかに強調する。
//     頭の変形は控えめにして元の顔を維持する。
//
// 13. 全トラックのイージング規則を統一する。
//     内部Keyは出発側easingとして定義し、
//     TrackSpecに変換する際に到着側へ移す。
//     writer側の仕様に合わせる。
//
// 14. 高密度サンプリングは実際の出力フレーム数に
//     合わせる。丸めによる重複フレームを避ける。
//
// 15. 頂点型を実際のハンドル長から判定する。
//     Mirrored / Asymmetric の不一致を再発させない。
//
// 16. 初期形状とフレーム0を同期した後、
//     writerと同じ許可リストで全頂点トラックを検証する。
//
// 17. 変化しないプロパティのトラックは生成しない。
//     不必要なキーフレームと.rivの肥大化を抑える。
//
// 18. 既存デザイン、配色、主な輪郭座標、ID体系、
//     60fps、240〜300フレームの契約を維持する。
//
// ============================================================
// 検証上の注意
// ============================================================
//
// ・940eb43のコードと添付画像に基づく修正版。
// ・以下は1ファイル完結の完全置換用コード。
// ・既存の形状と演出を維持しながら、共通処理を整理した。
// ・イージングの統一と口腔のレイヤー変更は今回の設計判断。
// ・頂点型判定は確認済みのwriter仕様に合わせている。
// ・第4周のtsc、createRiv、実ランタイム描画は未実施。
// ・今回の採点は第3周の実画像に対する評価であり、
//   第4周の完成度を保証するものではない。
// ・GitHubへの書き込みは実施していない。
//
// ============================================================

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];

type Group = NonNullable<SceneSpec["groups"]>[number];

type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;

type Easing = NonNullable<
  TrackSpec["keyframes"][number]["easing"]
>;

// Internal convention: easing belongs to the outgoing segment.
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
const EPSILON = 0.0001;

const SOFT: Easing = [0.42, 0, 0.58, 1];
const LIFT: Easing = [0.18, 0.72, 0.32, 1];
const FALL: Easing = [0.58, 0.02, 0.92, 0.72];
const SETTLE: Easing = [0.18, 0.72, 0.32, 1];
const CLOSE: Easing = [0.55, 0, 0.82, 0.45];
const OPEN: Easing = [0.16, 0.72, 0.34, 1];
const SLEEPY: Easing = [0.45, 0.02, 0.62, 1];

const VERTEX_TYPE_PROPS: Record<
  VertexType,
  readonly VertexProperty[]
> = {
  StraightVertex: [
    "x", "y", "radius"
  ],

  CubicMirroredVertex: [
    "x", "y", "rotation", "distance"
  ],

  CubicAsymmetricVertex: [
    "x", "y", "rotation",
    "inDistance", "outDistance"
  ],

  CubicDetachedVertex: [
    "x", "y",
    "inRotation", "outRotation",
    "inDistance", "outDistance"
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
// 01. Writer-compatible vertex classification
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

  const d = getDistances(p);

  return d.inDistance === d.outDistance
    ? "CubicMirroredVertex"
    : "CubicAsymmetricVertex";
}

function requiredVertexType(
  samples: Point[]
): VertexType {
  if (samples.length === 0) {
    throw new Error("dino: empty vertex samples");
  }

  if (samples.every(p => !p.cubic)) {
    return "StraightVertex";
  }

  if (samples.some(p => !p.cubic)) {
    throw new Error(
      "dino: mixed straight/cubic animation"
    );
  }

  if (
    samples.some(
      p => p.cubic?.inRotation !== undefined
    )
  ) {
    return "CubicDetachedVertex";
  }

  return samples.some(p => {
    const d = getDistances(p);
    return d.inDistance !== d.outDistance;
  })
    ? "CubicAsymmetricVertex"
    : "CubicMirroredVertex";
}

function normalizeVertex(
  source: Point,
  type: VertexType,
  initial: boolean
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
    throw new Error("dino: missing cubic handles");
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
    throw new Error("dino: invalid cubic handles");
  }

  switch (type) {
    case "CubicMirroredVertex":
      if (inDistance !== outDistance) {
        throw new Error(
          "dino: mirrored vertex has unequal handles"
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

    case "CubicAsymmetricVertex":
      if (
        initial &&
        inDistance === outDistance
      ) {
        outDistance += EPSILON;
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

    case "CubicDetachedVertex":
      return {
        x: p.x,
        y: p.y,
        cubic: {
          rotation,
          inRotation:
            p.cubic.inRotation ??
            rotation + 180,
          inDistance,
          outDistance
        }
      };
  }
}

function vertexValue(
  p: Point,
  property: VertexProperty
): number {
  const d = getDistances(p);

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
      return p.cubic?.inRotation ??
        (p.cubic?.rotation ?? 0) + 180;

    case "distance":
    case "inDistance":
      return d.inDistance;

    case "outDistance":
      return d.outDistance;
  }
}

// ============================================================
// 02. Timing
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
// 03. Character builder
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

  const animatedTypes =
    new Map<string, VertexType>();

  const trackRegistry =
    new Set<string>();

  const existingIds = new Set<string>([
    ...shapes.map(s => s.id),
    ...groups.map(g => g.id)
  ]);

  void pal;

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

    plateLight: "#FFD8A3",
    plate: "#F4AE73",
    plateShade: "#D4865B",

    blush: "#F29A8D",
    blushWarm: "#F5B09A",
    blushLight: "#FFD0AC",

    mouthDeep: "#392B38",
    mouth: "#653D49",
    throat: "#975B69",

    tongue: "#E9939E",
    tongueLight: "#FFD0C5",
    tongueShade: "#B95E79",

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
  // 04. Animation generation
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
    if (keys.length < 2) {
      throw new Error(
        `dino: insufficient keys '${target}/${property}'`
      );
    }

    if (
      keys[0][0] !== 0 ||
      keys[keys.length - 1][0] !== END
    ) {
      throw new Error(
        `dino: invalid source timeline '${target}/${property}'`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      if (
        !Number.isFinite(keys[i][0]) ||
        !Number.isFinite(keys[i][1]) ||
        (i > 0 && keys[i][0] <= keys[i - 1][0])
      ) {
        throw new Error(
          `dino: invalid source key '${target}/${property}'`
        );
      }
    }

    const first = keys[0][1];

    if (
      Math.abs(
        first - keys[keys.length - 1][1]
      ) > 1e-7
    ) {
      throw new Error(
        `dino: source loop discontinuity '${target}/${property}'`
      );
    }

    // Static properties are already represented by ShapeSpec
    // or GroupSpec. Avoid emitting redundant animation tracks.
    if (
      keys.every(
        key => Math.abs(key[1] - first) < 1e-9
      )
    ) {
      return;
    }

    const registryKey =
      `${target}/${property}`;

    if (trackRegistry.has(registryKey)) {
      throw new Error(
        `dino: duplicate track '${registryKey}'`
      );
    }

    trackRegistry.add(registryKey);

    const keyframes: TrackSpec["keyframes"] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value] = keys[i];

      // Internal keys specify outgoing interpolation.
      // Writer consumes easing on the destination key.
      const entry: TrackSpec["keyframes"][number] = {
        frame: frame(f),
        value,
        ...(i > 0
          ? { easing: keys[i - 1][2] ?? SOFT }
          : {})
      };

      const previous =
        keyframes[keyframes.length - 1];

      if (
        previous &&
        previous.frame === entry.frame
      ) {
        // Preserve the segment entering this output frame.
        keyframes[keyframes.length - 1] = {
          ...entry,
          easing: previous.easing
        };
      } else {
        keyframes.push(entry);
      }
    }

    // The beginning and end of the animation must be identical.
    keyframes[0].value = first;

    keyframes[keyframes.length - 1].value =
      first;

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  function setNodeValue(
    node: Group | ShapeSpec,
    property: TrackSpec["property"],
    value: number
  ): void {
    switch (property) {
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
          `dino: unsupported node property '${property}'`
        );
    }
  }

  function tr(
    name: string,
    property: TrackSpec["property"],
    keys: Key[]
  ): void {
    const target = id(name);

    const node =
      localGroups.get(target) ??
      localShapes.get(target);

    if (!node) {
      throw new Error(
        `dino: missing node '${target}'`
      );
    }

    setNodeValue(
      node,
      property,
      keys[0][1]
    );

    addTrack(
      target,
      property,
      keys
    );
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
    property: TrackSpec["property"],
    fn: (f: number) => number,
    step = 1
  ): void {
    const frames = sampleFrames(step);

    const keys: Key[] =
      frames.map(f => [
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
    const shape = localShapes.get(shapeId);

    if (!shape || shape.type !== "polygon") {
      throw new Error(
        `dino: missing polygon '${shapeId}'`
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
        `dino: missing vertex ` +
        `'${shapeId}#p${subpathIndex}_${pointIndex}'`
      );
    }

    return p;
  }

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

    const vType = classifyVertex(p);

    if (
      !VERTEX_TYPE_PROPS[vType].includes(property)
    ) {
      throw new Error(
        `dino: vertex '${target}' (${vType}) ` +
        `does not support '${property}'`
      );
    }

    const expected = animatedTypes.get(target);

    if (expected && expected !== vType) {
      throw new Error(
        `dino: vertex type changed '${target}'`
      );
    }

    animatedTypes.set(target, vType);

    addTrack(
      target,
      property,
      keys
    );
  }

  function animatePath(
    name: string,
    base: Point[],
    transform: (
      p: Point,
      index: number,
      f: number
    ) => Point,
    step = 2
  ): void {
    const frames = sampleFrames(step);

    // Snapshot the entire original path before changing any
    // ShapeSpec point.
    const original = base.map(clonePoint);

    original.forEach((p, index) => {
      const samples = frames.map(f =>
        clonePoint(
          transform(
            clonePoint(p),
            index,
            f === END ? 0 : f
          )
        )
      );

      const type =
        requiredVertexType(samples);

      const normalized = samples.map(
        (q, sampleIndex) =>
          normalizeVertex(
            q,
            type,
            sampleIndex === 0 ||
              sampleIndex === samples.length - 1
          )
      );

      const first = normalized[0];

      // Commit the actual initial vertex type before creating
      // tracks. This prevents Mirrored/Asymmetric mismatch.
      const destination = resolveVertex(
        id(name),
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

      const target =
        `${id(name)}#p0_${index}`;

      const actualType =
        classifyVertex(destination);

      if (actualType !== type) {
        throw new Error(
          `dino: failed to establish '${target}' type`
        );
      }

      animatedTypes.set(target, type);

      for (
        const property of VERTEX_TYPE_PROPS[type]
      ) {
        const isAngle =
          property === "rotation" ||
          property === "inRotation" ||
          property === "outRotation";

        let previous =
          vertexValue(first, property);

        const keys: Key[] =
          normalized.map((q, i) => {
            let value =
              vertexValue(q, property);

            if (isAngle && i > 0) {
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
  // 05. Performance timing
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
    return clamp(-jawAt(f) / 35, 0, 1);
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
    [218, 1, OPEN],
    [228, 0.70, SLEEPY],
    [238, 0.30, OPEN],
    [250, 0],

    [264, 0, CLOSE],
    [268, 1, "hold"],
    [270, 1, OPEN],
    [278, 0],

    [END, 0]
  ];

  // ==========================================================
  // 06. Hierarchy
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
  // 07. Ground shadows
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
  // 08. Continuous tail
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
  // 09. Dorsal plates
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
          111, h * 0.22, 4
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
      { opacity: 0.50 }
    );
  }

  plate(
    "tail-plate",
    "tail",
    12, -14,
    21, 18, 20
  );

  // ==========================================================
  // 10. Hind feet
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

    oval(
      `${parent}-haunch-pin-light`, parent,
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
        { opacity: 0.63 }
      );
    }
  }

  makeFoot("foot-far", false);

  // ==========================================================
  // 11. Forearms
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
  // 12. Body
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
    const [name, x, y, w, h, r]
    of backPlates
  ) {
    plate(name, "back-plates", x, y, w, h, r);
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
  // 13. Head crest
  // ==========================================================

  const crestPlates: Array<
    [string, number, number, number, number, number]
  > = [
    ["crest-rear", 39, -46, 28, 29, 50],
    ["crest-middle", 20, -60, 30, 32, 21],
    ["crest-front", -6, -61, 25, 25, -12]
  ];

  for (
    const [name, x, y, w, h, r]
    of crestPlates
  ) {
    plate(name, "crest", x, y, w, h, r);
  }

  // ==========================================================
  // 14. Mouth cavity
  // ==========================================================
  //
  // Painter order:
  //
  // cavity
  //   -> throat
  //   -> tongue
  //   -> lower jaw
  //   -> upper head
  //   -> upper teeth
  //
  // Lower jaw covers the bottom edge of the tongue.
  // The cavity extends slightly beneath the jaw so that
  // opening the mouth cannot expose a background-colored gap.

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
    const amount =
      clamp(-angle / 35, 0, 1);

    const front =
      jawWorld(-72, 4, angle);

    const middle =
      jawWorld(-47, -1, angle);

    const rear =
      jawWorld(-19, -3, angle);

    const cornerX =
      lerp(-73, -69, amount);

    const cornerY =
      lerp(25, 37, amount);

    return [
      curve(
        -72, 21.5,
        -9,
        4, 10
      ),

      smooth(
        -50, 20,
        0, 10
      ),

      smooth(
        -23, 20,
        -5, 11
      ),

      smooth(
        2, 17,
        26, 7
      ),

      smooth(
        12, 28,
        95,
        5 + 3 * amount
      ),

      smooth(
        rear.x,
        rear.y + 5,
        151 + angle * 0.35,
        6 + 2 * amount
      ),

      smooth(
        middle.x,
        middle.y + 5,
        180 + angle,
        9
      ),

      smooth(
        front.x,
        front.y + 2.5,
        -158 + angle * 0.4,
        6
      ),

      curve(
        cornerX,
        cornerY,
        -94,
        5 + 3 * amount,
        4 + 3 * amount
      )
    ];
  }

  const cavityPoints = cavityAt(0);
  const mouthClipPoints = cavityAt(0);

  path(
    "mouth-cavity", "mouth",
    0, 0,
    cavityPoints,
    C.mouthDeep,
    {
      fill: shaded(
        "#302632",
        "#754755",
        90, 65,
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
  // 15. Mouth interior and rounded tongue
  // ==========================================================

  oval(
    "throat", "mouth-interior",
    -5, 33, 27, 26, C.throat,
    {
      opacity: 0.29,
      rotation: 12
    }
  );

  oval(
    "throat-depth", "mouth-interior",
    0, 30, 16, 19, C.mouthDeep,
    {
      opacity: 0.64,
      rotation: 15
    }
  );

  path(
    "tongue-shape", "tongue",
    0, 0,
    points(
      [-20, 1, -64, 4],
      [-12, -7, -18, 6],
      [-2, -8, 5, 5],
      [8, -7, 16, 5],
      [18, -1, 65, 4],
      [16, 7, 148, 6],
      [-1, 10, 180, 8],
      [-17, 7, -140, 5]
    ),
    C.tongue,
    {
      fill: shaded(
        C.tongueLight,
        C.tongueShade,
        40, 23,
        C.tongue
      ),
      stroke: stroke(
        FINE,
        "#8D4B61"
      )
    }
  );

  path(
    "tongue-form-light", "tongue",
    0, 0,
    points(
      [-15, -1, -37, 4],
      [-6, -5, -3, 5],
      [5, -4, 22, 5],
      [9, 0, 110, 3],
      [0, 3, 180, 6],
      [-11, 2, -156, 4]
    ),
    C.tongueLight,
    {
      opacity: 0.34
    }
  );

  oval(
    "tongue-shine", "tongue",
    -10, -3, 9, 2.7, "#FFE1D5",
    {
      opacity: 0.58,
      rotation: -12
    }
  );

  line(
    "tongue-fold", "tongue",
    0, 0,
    [
      curve(0, -6, 90, 0, 2.5),
      smooth(1, -1, 80, 2),
      curve(2, 3, 75, 2, 0)
    ],
    C.tongueShade,
    FINE,
    {
      opacity: 0.62
    }
  );

  // ==========================================================
  // 16. Lower jaw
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

  line(
    "jaw-inner-rim", "jaw",
    0, 0,
    [
      curve(-67, 2.2, -5, 0, 9),
      smooth(-44, -0.5, -4, 11),
      smooth(-22, -1.5, -4, 9),
      curve(-5, -3.8, -14, 6, 0)
    ],
    "#B3C994",
    1.55,
    {
      opacity: 0
    }
  );

  // ==========================================================
  // 17. Main upper head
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
  // 18. Teeth and smile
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
      curve(-23, 0, 6, 0, 7),
      smooth(0, 2, 0, 9),
      curve(22, -3, -25, 7, 0)
    ],
    C.ink,
    DETAIL,
    {
      opacity: 0
    }
  );

  // ==========================================================
  // 19. Anatomical eye aperture
  // ==========================================================
  //
  // Four cubic vertices form the visible eye opening.
  //
  // Upper lid closes first.
  // Lower lid remains almost fixed during the early stages.
  // The final closure converges toward a gentle curved seam.
  //
  // Iris, pupil and catchlights are independent shapes.
  // They are never flattened by a scaleY blink.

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
      lerp(ry, 3.8, late);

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

    // Near closure, the side tangent gradually becomes
    // more horizontal to produce a soft almond-like aperture.
    const sideRotation =
      90 - 48 * late;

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
        sideRotation,
        upperDistance,
        lowerDistance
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
        -sideRotation,
        lowerDistance,
        upperDistance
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

    // A softly shaded crease above the descending upper lid.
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
        curve(-w * 0.36, 1.3, -17, 0, 3),
        smooth(0, -0.7, 0, w * 0.22),
        curve(w * 0.36, 1, 17, 3, 0)
      ],
      C.skinDeep,
      FINE,
      {
        opacity: 0.58
      }
    );

    // No ellipse or eye-socket border in the fully closed pose.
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
          -w * 0.44,
          1.3,
          18, 0, w * 0.16
        ),

        smooth(
          0,
          3.5,
          0,
          w * 0.23
        ),

        curve(
          w * 0.44,
          1.3,
          -18,
          w * 0.16, 0
        )
      ],
      C.ink,
      2.3
    );

    line(
      `${parent}-closed-fold`,
      `${parent}-closed`,
      0, -3.8,
      [
        curve(
          -w * 0.29,
          0.8,
          15, 0, 3
        ),

        smooth(
          0,
          2.0,
          0, 4
        ),

        curve(
          w * 0.29,
          0.5,
          -20, 3, 0
        )
      ],
      C.skinDeep,
      FINE,
      {
        opacity: 0.36
      }
    );

    // Far eye follows one nominal frame later.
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

    sampledTrack(
      `${parent}-open`,
      "opacity",
      eyeVisible
    );

    sampledTrack(
      `${parent}-closed`,
      "opacity",
      f => 1 - eyeVisible(f)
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
      f => {
        const c = closedAt(f);

        return lerp(
          -h / 2 - 3,
          -1.8,
          c
        );
      }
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
        1 - mouthAmount(f) * 0.065,
      2
    );

    sampledTrack(
      `${parent}-closed`,
      "rotation",
      f =>
        (near ? -1 : 1) *
        mouthAmount(f) *
        2.2,
      2
    );

    const gazeX =
      near ? -3 : -2.5;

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
      [218, gazeX],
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
      [218, 2.8],
      [234, 2.4],
      [250, 1.5],
      [END, 1.5]
    ];

    // During partial closure, the gaze shifts slightly downward.
    // The iris dimensions and catchlights remain unchanged.
    sampledTrack(
      `${parent}-gaze`,
      "y",
      f =>
        sampleKeys(gazeYKeys, f) +
        2.4 *
        Math.sin(
          Math.PI * closedAt(f)
        )
    );
  }

  makeEye("eye-far", false);
  makeEye("eye-near", true);

  // ==========================================================
  // 20. Eyebrows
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
  // 21. Cheeks and freckles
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
  // 22. Continuous tail deformation
  // ==========================================================
  //
  // Shared deformation field for silhouette, shading,
  // highlights and the small tail plate.
  //
  // The root remains stationary.
  // Distal motion increases quadratically.
  // Tangent vectors follow the local deformation gradient.

  function tailField(
    x: number,
    y: number,
    f: number
  ): Vec {
    const u = clamp(
      (x + 12) / 94,
      0, 1
    );

    const phase =
      TAU * 3 * f / END -
      u * 1.08;

    const bend = u * u;

    const amplitude =
      11.4 -
      2.2 * mouthAmount(f);

    const dy =
      Math.sin(phase) *
        amplitude *
        bend +
      Math.sin(phase * 2 + 0.3) *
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
    const q =
      tailField(p.x, p.y, f);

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
      (b.x - a.x) /
      (2 * epsilon);

    const vy =
      (b.y - a.y) /
      (2 * epsilon);

    const r = unwrapAngle(
      Math.atan2(vy, vx) / DEG,
      p.cubic.rotation
    );

    const scale = clamp(
      Math.hypot(vx, vy),
      0.70,
      1.35
    );

    const d = getDistances(p);

    if (
      d.inDistance === d.outDistance
    ) {
      return {
        x: q.x,
        y: q.y,
        cubic: {
          rotation: r,
          distance:
            d.inDistance * scale
        }
      };
    }

    return {
      x: q.x,
      y: q.y,
      cubic: {
        rotation: r,
        inDistance:
          d.inDistance * scale,
        outDistance:
          d.outDistance * scale
      }
    };
  }

  for (
    const [name, vertices] of [
      ["tail-main", tailPoints],
      ["tail-form-shadow", tailShadePoints],
      ["tail-highlight", tailLightPoints]
    ] as Array<[string, Point[]]>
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
    f => tailField(12, -14, f).x,
    3
  );

  sampledTrack(
    "tail-plate",
    "y",
    f => tailField(12, -14, f).y,
    3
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
  // 23. Foot stomps
  // ==========================================================
  //
  // Anticipation -> lift -> short suspension -> fast impact.
  // Recovery is deliberately slower than the impact.
  //
  // Supporting foot has independent sole-based transforms.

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
        floor - liftHeight * 1.035,
        FALL
      ],
      [start + 29, floor, "hold"],
      [start + 42, floor],
      [END, floor]
    ]);

    tr(name, "rotation", [
      [0, 0],
      [start + 8, 0, LIFT],
      [start + 16, -7],
      [start + 22, -9, FALL],
      [start + 29, 0],
      [END, 0]
    ]);

    tr(name, "scaleY", [
      [0, 1],
      [start, 1],
      [start + 6, 0.975, LIFT],
      [start + 18, 1.025],
      [start + 22, 1.055, FALL],
      [start + 29, 0.87, SETTLE],
      [start + 35, 1.025],
      [start + 43, 1],
      [END, 1]
    ]);

    tr(name, "scaleX", [
      [0, 1],
      [start, 1],
      [start + 6, 1.025, LIFT],
      [start + 18, 0.985],
      [start + 22, 0.96, FALL],
      [start + 29, 1.105, SETTLE],
      [start + 35, 0.985],
      [start + 43, 1],
      [END, 1]
    ]);

    tr(shadowName, "opacity", [
      [0, 1],
      [start + 8, 1],
      [start + 18, 0.32],
      [start + 22, 0.27, FALL],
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
        [start + 8, 0.21 * shadowOpacity],
        [start + 18, 0.02 * shadowOpacity],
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
        [start + 42, 0.21 * shadowOpacity],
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
  // 24. Weight transfer
  // ==========================================================

  tr("upper", "x", [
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
  ]);

  tr("upper", "y", [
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
  ]);

  tr("upper", "rotation", [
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
  ]);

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

  tr("body", "scaleX", [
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
  ]);

  // ==========================================================
  // 26. Head overlap
  // ==========================================================

  tr("head-pivot", "y", [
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
  ]);

  tr("head-pivot", "rotation", [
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
  ]);

  tr("head", "scaleX", [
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
  ]);

  tr("head", "scaleY", [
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
  ]);

  // ==========================================================
  // 27. Dorsal plate follow-through
  // ==========================================================

  backPlates.forEach(
    ([name, , , , , baseRotation], index) => {
      const lag = index * 2;

      const amplitude =
        3 + index * 0.45;

      tr(name, "rotation", [
        [0, baseRotation],
        [26 + lag, baseRotation - 1.4],
        [43 + lag, baseRotation],
        [59 + lag, baseRotation - amplitude],
        [
          68 + lag,
          baseRotation + amplitude,
          SETTLE
        ],
        [79 + lag, baseRotation],
        [102 + lag, baseRotation - amplitude],
        [
          111 + lag,
          baseRotation + amplitude,
          SETTLE
        ],
        [126 + lag, baseRotation],
        [149 + lag, baseRotation - 1.8],
        [184 + lag, baseRotation + 2.4],
        [204 + lag, baseRotation + 1.8],
        [235 + lag, baseRotation - 2.2],
        [254 + lag, baseRotation],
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
        [63 + lag, baseRotation - 3.0],
        [
          72 + lag,
          baseRotation + 2.6,
          SETTLE
        ],
        [85 + lag, baseRotation],
        [106 + lag, baseRotation - 3.0],
        [
          115 + lag,
          baseRotation + 2.6,
          SETTLE
        ],
        [132 + lag, baseRotation],
        [150 + lag, baseRotation - 1.4],
        [187 + lag, baseRotation + 2.4],
        [204 + lag, baseRotation + 1.6],
        [236 + lag, baseRotation - 2.1],
        [254 + lag, baseRotation],
        [END, baseRotation]
      ]);
    }
  );

  // ==========================================================
  // 28. Forearm performance
  // ==========================================================

  tr("arm-near", "rotation", [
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
    [174, 11],
    [193, 18],
    [202, 19],
    [215, 12],
    [236, -5, SETTLE],
    [254, 0],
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
    [175, -42],
    [195, -44],
    [205, -43],
    [220, -39],
    [236, -36],
    [251, -38],
    [END, -38]
  ]);

  // ==========================================================
  // 29. Sleepy eyebrows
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
      [67, baseY + 1.8],
      [80, baseY],
      [94, baseY - 2.5],
      [110, baseY + 1.8],
      [125, baseY],
      [140, baseY + 2.7],
      [155, baseY + 1.8],
      [174, baseY + 0.8],
      [193, baseY - 1.0],
      [202, baseY - 0.5],
      [218, baseY + 1.0],
      [234, baseY + 2.0],
      [247, baseY - 1.0],
      [260, baseY],
      [END, baseY]
    ]);

    tr(name, "rotation", [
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
      [193, -3 * side],
      [202, -2 * side],
      [218, 3 * side],
      [234, 4 * side],
      [250, -2 * side],
      [260, 0],
      [END, 0]
    ]);
  }

  // ==========================================================
  // 30. Synchronized mouth animation
  // ==========================================================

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

  function mouthVisibility(
    f: number
  ): number {
    return smoothstep(
      mouthAmount(f) / 0.10
    );
  }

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

  // The tongue is anchored relative to the moving lower jaw,
  // but occupies the cavity above its painted lip.
  //
  // Its height increases with the mouth opening.
  // It must not form a broad pink strip over the jaw surface.

  function tonguePosition(
    f: number
  ): Vec {
    const amount =
      mouthAmount(f);

    const center =
      jawWorld(
        -43,
        -3,
        jawAt(f)
      );

    return {
      x: center.x + 1.8 * amount,

      y: center.y -
        lerp(
          2.5,
          10.0,
          amount
        )
    };
  }

  sampledTrack(
    "tongue",
    "x",
    f => tonguePosition(f).x
  );

  sampledTrack(
    "tongue",
    "y",
    f => tonguePosition(f).y
  );

  sampledTrack(
    "tongue",
    "rotation",
    f => jawAt(f) * 0.48
  );

  sampledTrack(
    "tongue",
    "scaleX",
    f =>
      lerp(
        0.76,
        0.97,
        smoothstep(mouthAmount(f))
      )
  );

  sampledTrack(
    "tongue",
    "scaleY",
    f =>
      lerp(
        0.24,
        0.92,
        smoothstep(mouthAmount(f))
      )
  );

  sampledTrack(
    "tongue",
    "opacity",
    f =>
      smoothstep(
        (mouthAmount(f) - 0.16) /
        0.26
      )
  );

  sampledTrack(
    "jaw-inner-rim",
    "opacity",
    f =>
      0.55 *
      smoothstep(
        (mouthAmount(f) - 0.15) /
        0.40
      )
  );

  sampledTrack(
    "upper-tooth-secondary",
    "opacity",
    f =>
      0.95 *
      smoothstep(
        (mouthAmount(f) - 0.08) /
        0.28
      )
  );

  sampledTrack(
    "smile-dimple",
    "opacity",
    f =>
      1 - 0.72 * mouthAmount(f),
    2
  );

  tr("satisfied-smile", "opacity", [
    [0, 0],
    [229, 0],
    [241, 0.65],
    [252, 0.55],
    [264, 0],
    [END, 0]
  ]);

  // ==========================================================
  // 31. Warmth and breathing in the cheeks
  // ==========================================================

  sampledTrack(
    "cheek-near-core",
    "opacity",
    f =>
      0.44 +
      0.17 *
        smoothstep(mouthAmount(f)),
    2
  );

  sampledTrack(
    "cheek-far",
    "opacity",
    f =>
      0.45 +
      0.13 *
        smoothstep(mouthAmount(f)),
    2
  );

  sampledTrack(
    "cheek-near-soft",
    "scaleX",
    f =>
      1 +
      0.07 *
        smoothstep(mouthAmount(f)),
    2
  );

  sampledTrack(
    "cheek-near-soft",
    "scaleY",
    f =>
      1 +
      0.055 *
        smoothstep(mouthAmount(f)),
    2
  );

  // ==========================================================
  // 32. Ground shadow response
  // ==========================================================

  tr("shadow-middle", "scaleX", [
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
  ]);

  tr("shadow-middle", "opacity", [
    [0, 0.09 * shadowOpacity],
    [41, 0.09 * shadowOpacity],
    [55, 0.075 * shadowOpacity, FALL],
    [62, 0.135 * shadowOpacity, SETTLE],
    [78, 0.09 * shadowOpacity],
    [98, 0.075 * shadowOpacity, FALL],
    [105, 0.135 * shadowOpacity, SETTLE],
    [124, 0.09 * shadowOpacity],
    [193, 0.08 * shadowOpacity],
    [233, 0.105 * shadowOpacity],
    [250, 0.09 * shadowOpacity],
    [END, 0.09 * shadowOpacity]
  ]);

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
  // 33. Hierarchy validation
  // ==========================================================

  for (
    const node of localGroups.values()
  ) {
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
        `dino: missing clipping shape '${node.clipBy}'`
      );
    }
  }

  for (
    const shape of localShapes.values()
  ) {
    if (
      shape.parent &&
      !localGroups.has(shape.parent)
    ) {
      throw new Error(
        `dino: missing parent '${shape.parent}'`
      );
    }

    if (
      shape.clipBy &&
      !localShapes.has(shape.clipBy)
    ) {
      throw new Error(
        `dino: missing clipping shape '${shape.clipBy}'`
      );
    }
  }

  // ==========================================================
  // 34. Final writer-compatible vertex registry
  // ==========================================================
  //
  // Reproduce the actual writer classification using the
  // finalized ShapeSpec, not an intermediate animation sample.
  //
  // The serialized vertex type is fixed for its entire lifetime.

  const actualVertexTypes =
    new Map<string, VertexType>();

  const actualVertices =
    new Map<string, Point>();

  for (
    const shape of localShapes.values()
  ) {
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
      (sp, subpathIndex) => {
        sp.points.forEach(
          (p, pointIndex) => {
            const target =
              `${shape.id}#p${subpathIndex}_${pointIndex}`;

            if (
              !Number.isFinite(p.x) ||
              !Number.isFinite(p.y)
            ) {
              throw new Error(
                `dino: invalid vertex '${target}'`
              );
            }

            if (p.cubic) {
              const d = getDistances(p);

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

            const expected =
              animatedTypes.get(target);

            if (
              expected &&
              actual !== expected
            ) {
              throw new Error(
                `dino: final vertex type mismatch ` +
                `'${target}': ` +
                `expected ${expected}, got ${actual}`
              );
            }

            actualVertexTypes.set(
              target,
              actual
            );

            actualVertices.set(
              target,
              p
            );
          }
        );
      }
    );
  }

  // ==========================================================
  // 35. Validate all animation tracks
  // ==========================================================

  const finalRegistry =
    new Set<string>();

  const vertexPattern =
    /^(.+)#p(\d+)_(\d+)$/;

  for (const track of tracks) {
    const registryKey =
      `${track.target}/${track.property}`;

    if (
      finalRegistry.has(registryKey)
    ) {
      throw new Error(
        `dino: duplicate final track '${registryKey}'`
      );
    }

    finalRegistry.add(registryKey);

    const keys = track.keyframes;

    if (keys.length < 2) {
      throw new Error(
        `dino: insufficient final keys '${registryKey}'`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration ||
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(first.value - last.value) > 1e-7
    ) {
      throw new Error(
        `dino: invalid loop '${registryKey}'`
      );
    }

    for (
      let i = 0;
      i < keys.length;
      i++
    ) {
      const key = keys[i];

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value) ||
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration ||
        (
          i > 0 &&
          key.frame <= keys[i - 1].frame
        )
      ) {
        throw new Error(
          `dino: invalid keyframe '${registryKey}'`
        );
      }
    }

    if (
      track.target.includes("#p")
    ) {
      if (
        !vertexPattern.test(track.target)
      ) {
        throw new Error(
          `dino: malformed vertex target '${track.target}'`
        );
      }

      const vType =
        actualVertexTypes.get(track.target);

      const p =
        actualVertices.get(track.target);

      if (!vType || !p) {
        throw new Error(
          `dino: unknown vertex '${track.target}'`
        );
      }

      const allowed: readonly string[] =
        VERTEX_TYPE_PROPS[vType];

      if (
        !allowed.includes(track.property)
      ) {
        throw new Error(
          `dino: Path vertex '${track.target}' ` +
          `(${vType}) does not support ` +
          `property '${track.property}'. ` +
          `Allowed: ${allowed.join(", ")}`
        );
      }

      const staticValue =
        vertexValue(
          p,
          track.property as VertexProperty
        );

      if (
        Math.abs(
          staticValue -
          first.value
        ) > 1e-7
      ) {
        throw new Error(
          `dino: static vertex mismatch '${registryKey}'`
        );
      }
    } else {
      const node =
        localGroups.get(track.target) ??
        localShapes.get(track.target);

      if (!node) {
        throw new Error(
          `dino: missing target '${track.target}'`
        );
      }

      let staticValue: number;

      switch (track.property) {
        case "x":
          staticValue = node.x;
          break;

        case "y":
          staticValue = node.y;
          break;

        case "rotation":
          staticValue = node.rotation ?? 0;
          break;

        case "scaleX":
          staticValue = node.scaleX ?? 1;
          break;

        case "scaleY":
          staticValue = node.scaleY ?? 1;
          break;

        case "opacity":
          staticValue = node.opacity ?? 1;
          break;

        default:
          throw new Error(
            `dino: unsupported transform '${registryKey}'`
          );
      }

      if (
        Math.abs(
          staticValue - first.value
        ) > 1e-7
      ) {
        throw new Error(
          `dino: static transform mismatch '${registryKey}'`
        );
      }
    }
  }

  // ==========================================================
  // 36. Eye vertex regression checks
  // ==========================================================
  //
  // For each animated eye path:
  //
  //   top:    Mirrored
  //   right:  Asymmetric
  //   bottom: Mirrored
  //   left:   Asymmetric
  //
  // Constant properties need no animation track.
  // The validation therefore checks actual vertex type,
  // rather than requiring every allowed property to be keyed.

  const eyeTypes: VertexType[] = [
    "CubicMirroredVertex",
    "CubicAsymmetricVertex",
    "CubicMirroredVertex",
    "CubicAsymmetricVertex"
  ];

  for (
    const eye of ["eye-far", "eye-near"]
  ) {
    for (
      const kind of ["clip", "outline"]
    ) {
      eyeTypes.forEach(
        (expected, pointIndex) => {
          const target =
            `${id(`${eye}-${kind}`)}#p0_${pointIndex}`;

          const actual =
            actualVertexTypes.get(target);

          if (
            actual !== expected
          ) {
            throw new Error(
              `dino: eye vertex regression '${target}': ` +
              `expected ${expected}, got ${actual}`
            );
          }
        }
      );
    }
  }

  // ==========================================================
  // 37. Paired path consistency
  // ==========================================================
  //
  // The mask and its visible counterpart must use the same
  // initial geometry and matching animation tracks.

  function assertMatchingPaths(
    aName: string,
    bName: string
  ): void {
    const a = localShapes.get(id(aName));
    const b = localShapes.get(id(bName));

    if (
      !a?.points ||
      !b?.points ||
      a.points.length !== b.points.length
    ) {
      throw new Error(
        `dino: paired path mismatch '${aName}/${bName}'`
      );
    }

    const bPoints = b.points;

    a.points.forEach((p, index) => {
      const q = bPoints[index];

      const type = classifyVertex(p);

      if (
        classifyVertex(q) !== type
      ) {
        throw new Error(
          `dino: paired vertex type mismatch ` +
          `'${aName}/${bName}#p0_${index}'`
        );
      }

      for (
        const property of VERTEX_TYPE_PROPS[type]
      ) {
        if (
          Math.abs(
            vertexValue(p, property) -
            vertexValue(q, property)
          ) > 1e-7
        ) {
          throw new Error(
            `dino: paired geometry mismatch ` +
            `'${aName}/${bName}#p0_${index}/${property}'`
          );
        }

        const aTarget =
          `${id(aName)}#p0_${index}`;

        const bTarget =
          `${id(bName)}#p0_${index}`;

        const aTrack = tracks.find(
          t =>
            t.target === aTarget &&
            t.property === property
        );

        const bTrack = tracks.find(
          t =>
            t.target === bTarget &&
            t.property === property
        );

        if (
          Boolean(aTrack) !== Boolean(bTrack)
        ) {
          throw new Error(
            `dino: paired track presence mismatch ` +
            `'${aTarget}/${property}'`
          );
        }

        if (aTrack && bTrack) {
          if (
            aTrack.keyframes.length !==
            bTrack.keyframes.length
          ) {
            throw new Error(
              `dino: paired track length mismatch ` +
              `'${aTarget}/${property}'`
            );
          }

          aTrack.keyframes.forEach(
            (key, keyIndex) => {
              const other =
                bTrack.keyframes[keyIndex];

              if (
                key.frame !== other.frame ||
                typeof key.value !== "number" ||
                typeof other.value !== "number" ||
                Math.abs(
                  key.value - other.value
                ) > 1e-7
              ) {
                throw new Error(
                  `dino: paired animation mismatch ` +
                  `'${aTarget}/${property}'`
                );
              }
            }
          );
        }
      }
    });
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
  // 38. Register final animation
  // ==========================================================
  //
  // At speed = 1:
  //
  // 0.00–0.45s: relaxed idle
  // 0.45–1.25s: first weight transfer and stomp
  // 1.26–2.10s: second weight transfer and stomp
  // 2.10–2.75s: sleepy anticipation
  // 2.45–3.22s: mouth gradually opens
  // 3.22–3.50s: full yawn, eyes fully closed
  // 3.50–3.92s: mouth closes before eyes reopen fully
  // 3.92–4.25s: satisfied recovery
  // 4.25–4.80s: relaxed idle and final blink
  //
  // Output frame range: 240–300
  // FPS: 60
  // Default duration: 288 frames
  //
  // All dynamic paths use cubic vertices.
  // All vertex targets use:
  //
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // The final property validation uses exactly the writer's
  // vertex-type classification and allowed property list.
  //
  // No incompatible distance/inDistance/outDistance
  // combination is intentionally emitted.

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}
