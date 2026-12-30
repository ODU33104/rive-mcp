// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// 検出済みの UI 要素 + 役割から、動くプロトタイプのシーン仕様を組み立てる。
import type { UiElement } from "./uiDetect.js";
import type {
  SceneSpec, ShapeSpec, ImageSpec, GroupSpec, AnimationSpec, TrackSpec, StateMachineSpec,
  TextSpec, FontSpec,
  SMStateSpec,
  SMTransitionSpec,
} from "./rivWriter.js";
import type { PresetSpec, PresetName } from "./motionPresets.js";

export type Role =
  | "background" | "nav" | "header" | "card" | "panel" | "button"
  | "text" | "icon" | "image" | "chart" | "list-item" | "badge"
  | "divider" | "avatar" | "input" | "fab";

export interface RoleMotion {
  entrance: string;
  idle?: string;
  hover?: "lift" | "grow" | "tint" | "spin";
  press?: boolean;
}

/**
 * entrance / idle には motionPresets.ts の PRESET_NAMES に実在する名前だけを書く。
 * 存在しない名前は展開時に黙って無視され、「動かない .riv」ができる。
 * 例外は "chart-grow"（Task 6 でこのファイルが自前で組む合成モーション）。
 *
 * idle は常時ループする「待機中の動き」の枠なので、AMBIENT_PRESETS に
 * 属する名前だけを書く。heartbeat/attention 等のワンショット強調系を
 * 書くと一度動いて止まり、それ以降は静止したプロトタイプになる。
 */
export const ROLE_MOTION: Record<Role, RoleMotion> = {
  background:  { entrance: "fade-in" },
  nav:         { entrance: "slide-in" },
  header:      { entrance: "slide-in" },
  card:        { entrance: "pop-cascade", idle: "float", hover: "lift" },
  panel:       { entrance: "stagger-in", idle: "float" },
  button:      { entrance: "swoop-in", hover: "grow", press: true },
  fab:         { entrance: "swoop-in", idle: "breathing", hover: "grow", press: true },
  text:        { entrance: "fade-in" },
  icon:        { entrance: "pop-cascade", hover: "spin" },
  image:       { entrance: "fade-in" },
  chart:       { entrance: "chart-grow" },
  "list-item": { entrance: "stagger-in", hover: "tint" },
  badge:       { entrance: "pop-cascade", idle: "glow-pulse" },
  divider:     { entrance: "fade-in" },
  avatar:      { entrance: "pop-cascade", hover: "spin" },
  input:       { entrance: "fade-in", hover: "tint" },
};

export function motionFor(role: string): RoleMotion {
  return ROLE_MOTION[role as Role] ?? ROLE_MOTION.panel;
}

/** 要素をどこまで動かしてよいか。 */
export type MotionCapability = "free" | "fade-only" | "merge";

/** 位置を動かさない入場。fade-only の要素はこれだけを使う。 */
export const FADE_ONLY_ENTRANCE = "fade-in";

// 信頼度がこれ未満、かつ小さい要素は、独立した要素として出さずに背景へ残す。
// 「動かさない」だけでは、要素として存在する以上いつか誰かが動かす。
const MERGE_CONFIDENCE_MAX = 0.05;
const MERGE_AREA_MAX_PX = 1200;

/**
 * **矩形で切り出したラスタは背景が焼き付いている。**
 * このプロトタイプでは最下層に元画像そのものが残るので、焼き付いた切り出しを
 * 動かすと元の位置にも同じ絵が見えたまま二重になる。静止していれば完全に一致するので、
 * 再構成誤差では原理的に検出できない（だから信頼度で守るしかない）。
 *
 * alpha matte が付いている要素だけは、背景が透明なので自由に動かしてよい。
 *
 * 判定は semanticHint ではなく **matteEligible** を見る。写真が「テキスト行」として
 * 誤検出されることがあり、意味のラベルは信用できない（pageScript.ts の matte 推定を参照）。
 */
export function motionCapabilityOf(el: {
  renderMode: string;
  matteEligible?: boolean;
  matteConfidence?: number;
  ownPixels?: boolean;
  rect: [number, number, number, number];
}): MotionCapability {
  // ベクター図形は塗りで再構成されるので焼き付きが無い。制限しない。
  if (el.renderMode !== "raster") return "free";
  // ベクター入力の raster（<image> の中身・ラスタ降格したテキスト）は自分の画素だけを
  // 持っていて、周りは透明。スクリーンショットの矩形切り出しとは別物なので制限しない。
  if (el.ownPixels) return "free";
  if (el.matteEligible) return "free";
  const area = el.rect[2] * el.rect[3];
  if ((el.matteConfidence ?? 0) < MERGE_CONFIDENCE_MAX && area <= MERGE_AREA_MAX_PX) return "merge";
  return "fade-only";
}

// ---- Task 6: シーン組み立て ------------------------------------------------

export interface PrototypeElement extends UiElement {
  role: string;
  name?: string;
}

export interface PrototypeInput {
  elements: PrototypeElement[];
  source: { width: number; height: number; kind?: "svg" | "figma" };
  interactions: boolean;
  motion: { entranceMs?: number; stagger?: number; ambient?: boolean };
  /** vector-text 要素が参照するフォント。参照されているのに渡さないと createRiv が落ちる */
  fonts?: FontSpec[];
}

type AnimWithPresets = AnimationSpec & { presets?: PresetSpec[] };

const FPS = 60;

// buildPresetTracks(motionPresets.ts) は各プリセットの所要時間ぶん
// fit(at+秒数) が anim.duration を超えると例外を投げる。entrance 側の
// duration をここで先読みして安全マージンを取らないと、entranceMs が
// 短い/要素が多いケースで createRiv がそのまま落ちる
const ENTRANCE_PRESET_SEC: Record<string, number> = {
  "fade-in": 0.3, "rise-in": 0.45, "drop-in": 0.5, "slide-in": 0.4,
  "pop-in": 0.6, "bounce-in": 0.65, "stagger-in": 0.56, "swoop-in": 0.6,
  "pop-cascade": 0.62,
};

function clampRect(
  rect: [number, number, number, number], w: number, h: number
): [number, number, number, number] {
  const [x, y, rw, rh] = rect;
  const nx = Math.max(0, Math.min(x, w));
  const ny = Math.max(0, Math.min(y, h));
  const nw = Math.max(0, Math.min(rw - (nx - x), w - nx));
  const nh = Math.max(0, Math.min(rh - (ny - y), h - ny));
  return [nx, ny, nw, nh];
}

/** 角丸矩形を 1px 外側に広げたポリゴン。base や祖先ラスタからベクター塗りの元画素を
 *  消すのに使う。外側に広げるのは、境界のアンチエイリアス画素まで確実に消すため —
 *  内側に寄せると 1px の輪郭が焼き付いたまま残り、塗りが動く前から額縁のように見える
 *  （実測 2026-09-01: サインインカードの入場中、ボタンの位置に青い輪郭が浮いていた）。
 *  代償は静止時の 1px の透明リング（下の artboard 背景が覗く）で、明色地では見えない。
 *  角は 1/4 円弧を 6 分割で近似 */
function roundedCutPolygon(
  rect: [number, number, number, number], radius: number
): Array<[number, number]> {
  const inset = -1;
  const [x, y, w, h] = rect;
  const x0 = x + inset, y0 = y + inset, x1 = x + w - inset, y1 = y + h - inset;
  if (x1 - x0 < 2 || y1 - y0 < 2) return polygonOf(rect);
  const r = Math.max(0, Math.min(radius - inset, (x1 - x0) / 2, (y1 - y0) / 2));
  if (r < 2) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pts: Array<[number, number]> = [];
  const arc = (cx: number, cy: number, a0: number): void => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  arc(x1 - r, y0 + r, -Math.PI / 2);
  arc(x1 - r, y1 - r, 0);
  arc(x0 + r, y1 - r, Math.PI / 2);
  arc(x0 + r, y0 + r, Math.PI);
  return pts;
}

function polygonOf(rect: [number, number, number, number]): Array<[number, number]> {
  const [x, y, w, h] = rect;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

export function buildPrototypeScene(input: PrototypeInput): {
  spec: SceneSpec;
  rasterRegions: Array<{ name: string; polygon: Array<[number, number]>; matte?: { fg: string; bg: string; space: "srgb" | "linear" }; cut?: boolean; holes?: Array<Array<[number, number]>> }>;
  warnings: string[];
} {
  const warnings: string[] = [];
  const { width: srcW, height: srcH } = input.source;
  const byId = new Map(input.elements.map((e) => [e.id, e]));

  // 1) はみ出し矩形をクランプ（黙って直さず、必ず警告に積む）
  const clamped = new Map<number, [number, number, number, number]>();
  for (const el of input.elements) {
    const before = el.rect;
    const after = clampRect(before, srcW, srcH);
    clamped.set(el.id, after);
    if (after.some((v, i) => v !== before[i])) {
      warnings.push(`element ${el.id}: rect clamped to image bounds (${before.join(",")} -> ${after.join(",")})`);
    }
  }

  // 2) z順: ルートから深さ優先(pre-order)で振る。祖先は常に子孫より小さいzになるので、
  // 「panel を塗りつぶしても子は前面に残る」「テキスト画像はボタン矩形の上に乗る」が
  // ツリーの深さに関係なく成り立つ。z空間は shapes/images 共通(rivWriter.ts の既定値:
  // images=1000+ が shapes より常に前面になる仕様)なので、既定値に頼らずここで明示的に振る。
  // ルートの並び順がそのまま最背面からの描画順になる。y→x は「上にあるものほど背面」
  // というスクリーンショット経路の近似で、SVG のように**文書順が描画順そのもの**である
  // 入力では正解が別にある。両方が zIndex を持つときだけそちらを使う（既存経路は不変）。
  const roots = input.elements
    .filter((e) => e.parent === null)
    .sort((a, b) =>
      (a.zIndex !== undefined && b.zIndex !== undefined ? a.zIndex - b.zIndex : 0) ||
      a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0]);
  const zOf = new Map<number, number>();
  let zCounter = 1; // 0 は base 画像（最背面）用に予約
  const assignZ = (el: PrototypeElement): void => {
    zOf.set(el.id, zCounter++);
    for (const cid of el.children) {
      const child = byId.get(cid);
      if (child) assignZ(child);
    }
  };
  roots.forEach(assignZ);

  // 3) entrance の登場順: 親を持たない要素から幅優先
  const bfsOrder: PrototypeElement[] = [];
  const queue: PrototypeElement[] = [...roots];
  while (queue.length) {
    const el = queue.shift()!;
    bfsOrder.push(el);
    for (const cid of el.children) {
      const child = byId.get(cid);
      if (child) queue.push(child);
    }
  }

  // 4) 要素ごとにベクター化/ラスタ化/スキップを判定
  const shapes: ShapeSpec[] = [];
  const images: ImageSpec[] = [];
  const groups: GroupSpec[] = [];
  const texts: TextSpec[] = [];
  const rasterRegions: Array<{ name: string; polygon: Array<[number, number]>; matte?: { fg: string; bg: string; space: "srgb" | "linear" }; cut?: boolean; holes?: Array<Array<[number, number]>> }> = [];
  const targetIdOf = new Map<number, string>(); // 要素id -> shape/image id（アニメの対象）
  const capabilityOf = new Map<number, MotionCapability>();
  let mergedIntoBase = 0;

  for (const el of input.elements) {
    const rect = clamped.get(el.id)!;
    const [x, y, w, h] = rect;
    if (w <= 0 || h <= 0) continue; // 完全に画像外にクランプされた要素は描く意味が無い

    // ShapeSpec/ImageSpec の x/y は中心。検出結果は左上原点の矩形なので変換が要る
    // （変換を忘れると全要素が自分のサイズの半分ぶんズレる。lottieImport.ts の
    // 全面矩形配置と riv_slice_image の centerX/centerY が同じ規約）
    const cx = x + w / 2;
    const cy = y + h / 2;
    const z = zOf.get(el.id)!;

    // renderMode:"vector-panel" は「ベクター化の資格がある」の意味であって「必ずベクター化
    // される」ではない。実際にベクター矩形として再構築するのは fill を持つ場合だけ(このガード)。
    // 塗りつぶした矩形の元画素を base 画像から消さないのは、raster化するのが
    // renderMode:"raster" 要素だけだから。今は fill が常に不透明色なので、より高い z の矩形が
    // base側の同じ範囲を完全に隠して問題にならない。もし将来 fill を半透明にするなら、この
    // 矩形もラスタ削り取り対象に加えないと base の元画素が透けて二重露出する
    if (el.renderMode === "vector-panel" && el.fill) {
      const id = `el${el.id}`;
      const shape: ShapeSpec = { id, type: "rect", x: cx, y: cy, width: w, height: h, z, fill: { color: el.fill } };
      if (el.cornerRadius) shape.cornerRadius = el.cornerRadius;
      if (el.stroke) shape.stroke = { color: el.stroke.color, thickness: el.stroke.width };
      shapes.push(shape);
      targetIdOf.set(el.id, id);
      // **base に残った元画素を切り抜く。** base があるのはスクリーンショット経路だけ
      // （SVG/Figma 経路は source.kind が付き、base を貼らないので切るものが無い）。 静止状態では不透明な塗りが覆うので見えないが、
      // 入場や hover で塗りが動いた瞬間、下から同じ絵（焼き付き）が現れて二重になる
      // （実測 2026-09-01: swoop-in の入場中、ボタンが 2 枚見えた）。cut: true は
      // 画像アセットを作らず base から消すだけ
      if (!input.source.kind) {
        rasterRegions.push({
          name: `${id}_basecut`,
          polygon: roundedCutPolygon(rect, el.cornerRadius ?? 0),
          cut: true,
        });
      }
    } else if (el.renderMode === "vector-shape" && el.shapes?.length) {
      // 任意のベジェ形状。**アニメの対象はシェイプ自身ではなくラッパーグループ**にする
      // （riv_import_svg の imports と同じ方式）。ShapeSpec の座標系は「bbox 中心 = x,y、
      // 頂点はその相対」なので、グループを要素の中心に置いて子をその分だけ戻すと、
      // 拡大・回転が要素の中心を軸に起きる。グループを原点(0,0)に置くと
      // アートボード左上を軸に拡大されて pop 系の入場が崩れる。
      const gid = `el${el.id}`;
      groups.push({ id: gid, x: cx, y: cy });
      el.shapes.forEach((s, i) => {
        shapes.push({
          ...s,
          id: `${gid}_${s.id}`, // SVG 側の id が重複していても .riv 内では一意にする
          parent: gid,
          x: s.x - cx,
          y: s.y - cy,
          z: z + i * 1e-3,
        });
      });
      targetIdOf.set(el.id, gid);
    } else if (el.renderMode === "vector-text" && el.textRun) {
      // Text の原点は左上なので、そのまま拡大すると左上を軸に伸びる。vector-shape と同じく
      // 要素の中心に置いたラッパーグループを動かして、中心を軸にする
      const gid = `el${el.id}`;
      groups.push({ id: gid, x: cx, y: cy });
      const run = el.textRun;
      texts.push({
        id: `${gid}_text`,
        parent: gid,
        x: run.x - cx,
        y: run.y - cy,
        z,
        // name を付けると .riv のランタイムから文字列を差し替えられる。
        // 元データのレイヤー名（Figma で人が付けた名前）をそのまま使う
        runs: [{
          text: run.content,
          name: el.name ?? el.layerName ?? `el${el.id}`,
          fontSize: run.fontSize,
          color: run.color,
          font: run.font,
        }],
      });
      targetIdOf.set(el.id, gid);
    } else if (el.renderMode === "raster") {
      // capability が merge の要素は**そもそも切り出さない**。切り出さなければ
      // 背景画像の中に残り、周囲と一緒に動く。信頼度が極端に低い小片を
      // 独立した画像アセットにしても、動かせば壊れるものが1つ増えるだけ。
      let cap = motionCapabilityOf(el);
      // 「背景に残す」は、背景がその場所で見えているときにしか成立しない。親が塗りを持つ
      // vector-panel なら、その塗りが base を隠すので、残した画素は消える。
      // 反実仮想判定が乗せた patch（アクセントバー・破線）がまさにこれで、
      // 信頼度の低い小さなテキスト行も同じ経路で消えていた。fade-only に格下げして切り出す。
      const parent = el.parent === null ? undefined : byId.get(el.parent);
      if (cap === "merge" && parent && parent.renderMode === "vector-panel" && parent.fill) cap = "fade-only";
      capabilityOf.set(el.id, cap);
      if (cap === "merge") {
        mergedIntoBase++;
        continue;
      }
      const name = `el${el.id}_${el.role}`; // id を含むので role が衝突しても一意
      if (el.imageBytes) {
        // ベクター入力の画素は既に手元にある（<image> の中身、または降格したテキストの
        // 切り抜き）。元画像から切り出す必要が無いので rasterRegions には積まない
        images.push({ id: name, x: cx, y: cy, scale: el.imageScale ?? 1, z, bytes: el.imageBytes });
        targetIdOf.set(el.id, name);
        continue;
      }
      // matte を持つテキストは、矩形の切り出しではなく前景色+alpha として切り出す。
      // 判定は検出側で済んでおり、ここは「持っていれば渡す」だけ。
      rasterRegions.push({ name, polygon: polygonOf(rect), matte: el.matte });
      images.push({ id: name, x: cx, y: cy, scale: 1, z }); // bytes は attachRasterAssets が後で埋める
      targetIdOf.set(el.id, name);
    }
    // fill の無い vector-panel 要素は可視要素を持たない（base 画像側にそのまま残るだけ）
  }

  // 4.4) 祖先のラスタ切り抜きから、動くベクター子孫の領域を抜く。
  // base からの切り抜き(basecut)と同じ理由の親ラスタ版。カードがラスタで、その上の
  // ボタンがベクターのとき、カードの切り抜きにはボタンの画素が焼き付いている。
  // 静止時はベクターがぴったり覆うが、ベクターが動いた瞬間に焼き付きが現れる。
  const regionByName = new Map(rasterRegions.map((r) => [r.name, r]));
  for (const el of input.elements) {
    if (!(el.renderMode === "vector-panel" && el.fill)) continue;
    const hole = roundedCutPolygon(clamped.get(el.id)!, el.cornerRadius ?? 0);
    let p = el.parent;
    while (p !== null) {
      const anc = byId.get(p);
      if (!anc) break;
      if (anc.renderMode === "raster" && targetIdOf.has(anc.id)) {
        const reg = regionByName.get(`el${anc.id}_${anc.role}`);
        if (reg) (reg.holes ?? (reg.holes = [])).push(hole);
      }
      p = anc.parent;
    }
  }

  // 4.5) 動きの単位を「要素 + その子孫」にする
  //
  // ボタンの入場・hover・press が動かすべきなのはボタン**と上に乗るラベル**であって、
  // ボタンの矩形だけではない（実測 2026-09-01: hover でボタンだけ 5% 拡大し、ラベルが
  // 置き去りになった。入場も同様にラベルが先に定位置で待っていた）。
  // 動きを持ちうる free の要素ごとにグループ grp_<id> を要素中心に置き、自分の可視
  // ターゲットと子孫の可視ターゲットをその中へ移す。以降のプリセット（entrance/idle/
  // hover/press）はすべて grp_<id> を動かす。入れ子（カードの中のボタン）は BFS 順に
  // 処理するので、ボタンのグループはカードのグループの子になり、カードが動けば
  // ボタンごと動く。chart-grow は既に専用グループで包んでいるので対象外。
  const groupOf = new Map<number, string>();   // 要素id -> grp id
  // rivWriter は「グループは使う前に定義されていること」を要求する。grp は既存グループ
  // （vector-shape ラッパー等）の親になるので、**groups の先頭**に BFS 順で入れる
  // （BFS 順なら grp の親 grp も必ず先に来る）
  const grpDefs: GroupSpec[] = [];
  const reparent = (childTargetId: string, grpId: string, gx: number, gy: number): void => {
    const sMatch = shapes.find((o) => o.id === childTargetId);
    const iMatch = images.find((o) => o.id === childTargetId);
    const gMatch = groups.find((o) => o.id === childTargetId);
    const t = sMatch ?? iMatch ?? gMatch;
    if (!t || t.parent) return; // 既にどこかへ付け替え済みなら触らない
    t.parent = grpId;
    t.x = (t.x ?? 0) - gx;
    t.y = (t.y ?? 0) - gy;
  };
  for (const el of bfsOrder) {
    if (!targetIdOf.has(el.id)) continue;
    if ((capabilityOf.get(el.id) ?? "free") !== "free") continue;
    const m = motionFor(el.role);
    if (m.entrance === "chart-grow") continue; // 専用グループと二重に包まない
    // 位置も大きさも動かさない要素（fade だけ）はグループ不要。作ると子が全部
    // 「親に運ばれる」扱いになり、ページ全体の入場がロールに関係なく fade に潰れる
    // （実測 2026-09-01: 背景に grp を作ったら全要素の入場が fade-in になった）
    if (!(m.hover || m.press || m.idle || m.entrance !== "fade-in")) continue;
    const rect = clamped.get(el.id)!;
    const gx = rect[0] + rect[2] / 2;
    const gy = rect[1] + rect[3] / 2;
    const grpId = `grp_${el.id}`;
    // 親要素が既にグループを持つなら、その子として置く（座標は親グループ相対）
    const parentGrp = el.parent !== null ? groupOf.get(el.parent) : undefined;
    let ox = gx, oy = gy;
    if (parentGrp) {
      const pr = clamped.get(el.parent!)!;
      ox = gx - (pr[0] + pr[2] / 2);
      oy = gy - (pr[1] + pr[3] / 2);
    }
    grpDefs.push({ id: grpId, x: ox, y: oy, ...(parentGrp ? { parent: parentGrp } : {}) });
    groupOf.set(el.id, grpId);
    reparent(targetIdOf.get(el.id)!, grpId, gx, gy);
    // 直下の子で「自分のグループを持たない」ものだけをここへ入れる。
    // 自分のグループを持つ子（カードの中のボタン）は上の parentGrp 経由でぶら下がる
    for (const cid of el.children) {
      const child = byId.get(cid);
      if (!child || !targetIdOf.has(cid)) continue;
      const cm = motionFor(child.role);
      const childWillGroup = (capabilityOf.get(cid) ?? "free") === "free" &&
        (cm.hover || cm.press || cm.idle || cm.entrance !== "chart-grow");
      if (childWillGroup) continue; // 後で自分のグループとして parentGrp にぶら下がる
      reparent(targetIdOf.get(cid)!, grpId, gx, gy);
    }
  }
  groups.unshift(...grpDefs);
  /** アニメの対象: グループがあればグループ、無ければ可視ターゲット */
  const animTargetOf = (elId: number): string => groupOf.get(elId) ?? targetIdOf.get(elId)!;

  // 5) entrance タイムライン
  const entranceMs = input.motion.entranceMs ?? 1200;
  const animatable = bfsOrder.filter((el) => targetIdOf.has(el.id));

  // 要素ごとに固定staggerを積むと入場が要素数に比例して伸びる(60要素で4.0秒/120要素で7.6秒、
  // entranceMsを6倍超過)。段数を上限12で切り、同じ段の要素はまとめて動かすことで
  // ずれ幅の合計をentranceMsの半分に収め、残り半分を各要素自身の動きの尺にする
  const steps = Math.min(animatable.length, 12);
  const bucket = Math.max(1, Math.ceil(animatable.length / Math.max(1, steps)));
  const stagger =
    steps > 1
      ? Math.min(input.motion.stagger ?? 60, (entranceMs * 0.5) / (steps - 1))
      : input.motion.stagger ?? 60;
  const delayFor = (i: number) => Math.floor(i / bucket) * stagger;

  const entrancePresets: PresetSpec[] = [];
  const entranceTracks: TrackSpec[] = [];
  let maxEndFrame = Math.round((entranceMs / 1000) * FPS);

  animatable.forEach((el, i) => {
    const targetId = animTargetOf(el.id);
    const atFrame = Math.round((delayFor(i) / 1000) * FPS);
    // **焼き付いた切り出しを平行移動させない。** capability が fade-only の要素は
    // ロールの入場（rise-in/slide-in など位置を動かすもの）を使わず fade に落とす。
    const cap = capabilityOf.get(el.id) ?? "free";
    // 親がグループで動くなら、子は親と一緒に運ばれてくる。子自身の入場まで位置を
    // 動かすと親の動きと合成されて「ちぎれて飛んでくる」ように見える（実測 2026-09-01）。
    // 子はその場でフェードだけさせる
    const ridesParent = el.parent !== null && groupOf.has(el.parent);
    const preset = cap === "fade-only" || ridesParent ? FADE_ONLY_ENTRANCE : motionFor(el.role).entrance;

    if (preset === "chart-grow") {
      // chart-grow は既存プリセットに無いので自前でキーフレームを組む。
      // Riveのシェイプ/画像は自分の中心を軸にスケールされるため、素直に
      // scaleY 0→1 させると上下双方に伸びてしまう。矩形の下端にグループを置き、
      // シェイプ(またはラスタ画像)をそのグループのローカル座標へ移してから
      // 「グループのscaleY」を動かすことで、下端固定の成長に見せかける
      const rect = clamped.get(el.id)!;
      const [rx, ry, rw, rh] = rect;
      const groupId = `${targetId}_grow`;
      // rivWriter は「グループは使う前に定義されていること」を求める。対象が既に
      // グループ(vector-shape のラッパー)のときは、その手前に差し込まないと
      // 「親が見つからない」で createRiv が落ちる
      const growGroup: GroupSpec = { id: groupId, x: rx + rw / 2, y: ry + rh };
      const targetIdx = groups.findIndex((g) => g.id === targetId);
      if (targetIdx >= 0) groups.splice(targetIdx, 0, growGroup);
      else groups.push(growGroup);
      const shapeMatch = shapes.find((s) => s.id === targetId);
      const imageMatch = images.find((im) => im.id === targetId);
      // vector-shape の対象は既にラッパーグループ。そのグループを grow グループの子にする
      // （見落とすと、頂点を持たない空のグループを伸ばして「何も起きない chart」になる）
      const groupMatch = groups.find((g) => g.id === targetId);
      if (shapeMatch) {
        shapeMatch.parent = groupId;
        shapeMatch.x = 0;
        shapeMatch.y = -rh / 2;
      } else if (imageMatch) {
        imageMatch.parent = groupId;
        imageMatch.x = 0;
        imageMatch.y = -rh / 2;
      } else if (groupMatch) {
        groupMatch.parent = groupId;
        groupMatch.x = 0;
        groupMatch.y = -rh / 2;
      }
      const durSec = 0.5;
      const endFrame = atFrame + Math.round(durSec * FPS);
      entranceTracks.push({
        target: groupId,
        property: "scaleY",
        keyframes: [
          { frame: atFrame, value: 0, easing: "hold" },
          { frame: endFrame, value: 1, easing: "emphasized-decel" },
        ],
      });
      maxEndFrame = Math.max(maxEndFrame, endFrame);
    } else {
      entrancePresets.push({ preset: preset as PresetName, target: targetId, at: atFrame });
      const presetSec = ENTRANCE_PRESET_SEC[preset] ?? 0.65;
      maxEndFrame = Math.max(maxEndFrame, atFrame + Math.ceil(presetSec * FPS));
    }
  });

  const animations: AnimWithPresets[] = [];
  if (animatable.length) {
    animations.push({
      name: "entrance",
      fps: FPS,
      duration: maxEndFrame + 1,
      loop: "oneShot",
      tracks: entranceTracks,
      presets: entrancePresets,
    });
  }

  // 6) idle（常時ループ）タイムライン。RoleMotion.idle を持つ要素だけに適用するが、
  // ambient指定があればタイムライン自体は（対象が0件でも）必ず作る
  if (input.motion.ambient) {
    const idlePresets: PresetSpec[] = animatable
      // idle は float/breathing など位置や大きさを動かすものばかりなので、
      // 焼き付いた切り出し(fade-only)には付けない。常時ループする分、
      // 入場より二重露出が目立つ。
      .filter((el) => motionFor(el.role).idle && (capabilityOf.get(el.id) ?? "free") === "free")
      .map((el) => ({ preset: motionFor(el.role).idle as PresetName, target: animTargetOf(el.id) }));
    animations.push({ name: "idle", fps: FPS, duration: FPS * 4, loop: "loop", tracks: [], presets: idlePresets });
  }

  // 7) interactions ステートマシン（hover=Boolean入力 / press=Trigger入力）
  //
  // 入力の宣言だけでなく、**状態・アニメ・ポインタリスナーまで**ここで組む。
  // 2026-08-31 まで入力しか作っておらず、hover を true にしても画素が 1px も
  // 動かなかった（デモ GIF を作ろうとして発覚。テストも入力の存在しか見ていなかった）。
  //
  // 仕組み: 要素ごとに専用の SM レイヤーを 1 枚持たせる。
  //   Idle ⇄ Hover は hover_<id>(bool) で行き来し、Pressed へは press_<id>(trigger) で入る。
  //   アニメは対象そのものの相対的なプロパティ（scale/rotation/opacity。lift だけ絶対 y）を
  //   動かす短い oneShot で、ブレンドは遷移の durationMs に任せる。
  //   リスナー（enter/exit/down）も張るので、SM を再生できるランタイムなら
  //   入力を手で叩かなくてもポインタに反応する。
  let stateMachine: StateMachineSpec | undefined;
  if (input.interactions) {
    const smInputs: NonNullable<StateMachineSpec["inputs"]> = [];
    const layers: NonNullable<StateMachineSpec["layers"]> = [];
    const listeners: NonNullable<StateMachineSpec["listeners"]> = [];
    // 待機状態のアニメは「空」ではだめで、hover/press が触るプロパティの**基準値を
    // 書き続ける**必要がある。Rive はアニメが書かなくなった値を元に戻してくれないので、
    // 空アニメの idle に戻ると hover の姿勢のまま固まる（実測: hover 解除後も scale 1.05）。
    for (const el of animatable) {
      // hover(lift/grow/spin) と press はいずれも位置か大きさを変える。
      // 焼き付いた切り出しに付けると、触るたびに元の位置の絵と二重になる。
      if ((capabilityOf.get(el.id) ?? "free") !== "free") continue;
      const m = motionFor(el.role);
      if (!m.hover && !m.press) continue;
      const targetId = animTargetOf(el.id);
      const rect = clamped.get(el.id)!;
      // グループは要素中心に置いてあるので、lift の基準 y はグループ自身の y（親グループ相対）
      const grpMatch = groups.find((g) => g.id === targetId);
      const cy = grpMatch ? (grpMatch.y ?? 0) : rect[1] + rect[3] / 2;

      // hover の見た目。値は「気づくが叫ばない」程度（Studio の実物で確認した感覚値）
      const hoverTracks: TrackSpec[] = [];
      const hoverKf = (property: TrackSpec["property"], from: number, to: number): void => {
        hoverTracks.push({ target: targetId, property, keyframes: [
          { frame: 0, value: from, easing: "ease-out" },
          { frame: 5, value: to, easing: "emphasized-decel" },
        ]});
      };
      switch (m.hover) {
        case "lift": hoverKf("y", cy, cy - Math.max(4, rect[3] * 0.03)); break;
        case "grow": hoverKf("scaleX", 1, 1.05); hoverKf("scaleY", 1, 1.05); break;
        case "spin": hoverKf("rotation", 0, 12); break;
        case "tint": hoverKf("opacity", 1, 0.8); break;
      }

      const restTracks: TrackSpec[] = [];
      const restKf = (property: TrackSpec["property"], base: number): void => {
        restTracks.push({ target: targetId, property, keyframes: [{ frame: 0, value: base, easing: "hold" }] });
      };
      switch (m.hover) {
        case "lift": restKf("y", cy); break;
        case "grow": restKf("scaleX", 1); restKf("scaleY", 1); break;
        case "spin": restKf("rotation", 0); break;
        case "tint": restKf("opacity", 1); break;
      }
      if (m.press) { if (m.hover !== "grow") { restKf("scaleX", 1); restKf("scaleY", 1); } }
      animations.push({ name: `restfx_${el.id}`, fps: FPS, duration: 2, loop: "loop", tracks: restTracks });
      const states: SMStateSpec[] = [{ name: `idle_${el.id}`, animation: `restfx_${el.id}` }];
      const transitions: SMTransitionSpec[] = [{ from: "entry", to: `idle_${el.id}` }];
      if (m.hover) {
        smInputs.push({ name: `hover_${el.id}`, type: "bool", initial: false });
        states.push({ name: `hover_${el.id}`, animation: `hoverfx_${el.id}` });
        transitions.push(
          { from: `idle_${el.id}`, to: `hover_${el.id}`, durationMs: 120,
            condition: { input: `hover_${el.id}`, value: true } },
          // bool 条件は op で真偽を見る（value:false は writer が op 反転で解釈するが、
          // ここは意図を明示して op で書く）
          { from: `hover_${el.id}`, to: `idle_${el.id}`, durationMs: 160,
            condition: { input: `hover_${el.id}`, op: "!=" } },
        );
        animations.push({
          name: `hoverfx_${el.id}`, fps: FPS, duration: 6, loop: "oneShot", tracks: hoverTracks,
        });
        listeners.push(
          { target: targetId, type: "enter", actions: [{ input: `hover_${el.id}`, value: true }] },
          { target: targetId, type: "exit", actions: [{ input: `hover_${el.id}`, value: false }] },
        );
      }
      if (m.press) {
        smInputs.push({ name: `press_${el.id}`, type: "trigger" });
        // 沈んで戻るまでを 1 本の oneShot に。戻りは Pressed からの exitTime 遷移
        const pressFrames = 10; // 30fps で約 0.33 秒
        const pressTracks: TrackSpec[] = (["scaleX", "scaleY"] as const).map((property) => ({
          target: targetId, property, keyframes: [
            { frame: 0, value: 1, easing: "ease-out" },
            { frame: 3, value: 0.93, easing: "emphasized-decel" },
            { frame: pressFrames, value: 1, easing: "ease-out-back" },
          ]}));
        states.push({ name: `pressed_${el.id}`, animation: `pressfx_${el.id}` });
        const pressMs = Math.round((pressFrames / FPS) * 1000);
        for (const from of m.hover ? [`idle_${el.id}`, `hover_${el.id}`] : [`idle_${el.id}`]) {
          transitions.push({ from, to: `pressed_${el.id}`, durationMs: 40,
            condition: { input: `press_${el.id}` } });
        }
        transitions.push({ from: `pressed_${el.id}`, to: `idle_${el.id}`, exitTimeMs: pressMs, durationMs: 100 });
        animations.push({
          name: `pressfx_${el.id}`, fps: FPS, duration: pressFrames + 1, loop: "oneShot", tracks: pressTracks,
        });
        listeners.push({ target: targetId, type: "down", actions: [{ input: `press_${el.id}` }] });
      }
      layers.push({ name: `fx_${el.id}`, states, transitions });
    }
    stateMachine = { name: "Interactions", inputs: smInputs,
      ...(layers.length ? { layers } : {}), ...(listeners.length ? { listeners } : {}) };
  }

  // 何がどう制限されたかを黙って隠さない。プロトタイプが「思ったより動かない」ときの
  // 原因がここに出る。
  const fadeOnly = [...capabilityOf.values()].filter((c) => c === "fade-only").length;
  if (fadeOnly > 0) {
    warnings.push(
      `${fadeOnly} raster element(s) fade in place instead of moving: their crops carry ` +
        `the background with them, so moving them would show the same pixels twice.`
    );
  }
  if (mergedIntoBase > 0) {
    warnings.push(
      `${mergedIntoBase} small low-confidence raster element(s) were left in the background ` +
        `layer instead of becoming separate objects.`
    );
  }

  if (shapes.length === 0 && rasterRegions.length === 0 && images.length === 0 && texts.length === 0) {
    warnings.push(
      `no visual elements produced from ${input.elements.length} input element(s) ` +
        `(all were fully out of image bounds, or panel/line without fill)`
    );
  }

  const spec: SceneSpec = {
    artboard: { width: srcW, height: srcH },
    shapes,
    images,
    ...(texts.length ? { texts } : {}),
    // 参照されていないフォントを持ち込まない（1 つで数百 KB になる。サブセット後でも無駄）
    ...(texts.length && input.fonts?.length ? { fonts: input.fonts } : {}),
    ...(groups.length ? { groups } : {}),
    ...(animations.length ? { animations: animations as AnimationSpec[] } : {}),
    ...(stateMachine ? { stateMachine } : {}),
  };

  return { spec, rasterRegions, warnings };
}

export function attachRasterAssets(
  spec: SceneSpec,
  sliced: { parts: Array<{ name: string; png: string }>; base: string }
): void {
  const images = spec.images ?? (spec.images = []);
  const byId = new Map(images.map((im) => [im.id, im]));
  for (const part of sliced.parts) {
    const img = byId.get(part.name);
    if (!img) continue; // buildPrototypeScene が作らなかった名前は無視（呼び出し順の取り違え対策）
    img.bytes = b64(part.png);
  }
  const w = spec.artboard?.width ?? spec.artboards?.[0]?.width ?? 0;
  const h = spec.artboard?.height ?? spec.artboards?.[0]?.height ?? 0;
  images.push({ id: "base", x: w / 2, y: h / 2, scale: 1, z: 0, bytes: b64(sliced.base) });
}

function b64(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, "base64"));
}
