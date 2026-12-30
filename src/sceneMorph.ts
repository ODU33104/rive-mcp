// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// "property":"points" のトラック（何コマ目でこの輪郭、の並び）を頂点ごとのトラックへ展開する。
// 頂点数・始点・回り方向・角度の巻き戻りはここで合わせる。
import type { AnimationSpec, ArtboardSpec, KeyframeSpec, SceneSpec, ShapeSpec, TrackSpec } from "./rivWriter.js";
import { artboardsOf, round2, toVerts, type PointSpec, type Smooth, type Vert } from "./scenePoints.js";
import { easeAt, shiftKeys, type Key } from "./sceneKeyShift.js";

interface PointsKey extends KeyframeSpec {
  points?: unknown[];
  subpaths?: unknown[][];
  pose?: number; // このトラックの pose 番目のキーと同じ輪郭
}
export interface PointsTrack {
  target?: string;
  targets?: string[];
  property: "points";
  keyframes: PointsKey[];
  stagger?: number; // 頂点ごとの時間差（コマ）
  echo?: { count?: number; lag?: number; opacity?: number; widen?: number; target?: string }; // target: targets のうち残像を付ける 1 つ
  align?: boolean;
  vertices?: number;
  simplify?: unknown;
}
/** 展開で作ったトラックの印。指定が無くても見た目の変わらないキーは間引く */
export type GeneratedTrack = TrackSpec & { generated?: boolean; simplify?: unknown };

type MorphShape = ShapeSpec & { smooth?: Smooth };
const DEG = 180 / Math.PI;

// ---- ベジェの弧長パラメータ化 ------------------------------------------------
const SAMPLES = 24;
interface Seg { p: number[][]; straight: boolean; start: number; table: number[] }
const bez = (p: number[][], t: number, k: number): number => {
  const u = 1 - t;
  return u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k];
};
const deriv = (p: number[][], t: number, k: number): number => {
  const u = 1 - t;
  return 3 * (u * u * (p[1][k] - p[0][k]) + 2 * u * t * (p[2][k] - p[1][k]) + t * t * (p[3][k] - p[2][k]));
};

function outline(verts: Vert[], closed: boolean) {
  const n = verts.length, segs: Seg[] = [];
  let total = 0;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    const straight = Math.hypot(a.ox, a.oy) < 1e-6 && Math.hypot(b.ix, b.iy) < 1e-6;
    // 直線は制御点を 1/3 に置くと弧長と t が比例する
    const p = [[a.x, a.y],
      straight ? [a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3] : [a.x + a.ox, a.y + a.oy],
      straight ? [b.x - (b.x - a.x) / 3, b.y - (b.y - a.y) / 3] : [b.x + b.ix, b.y + b.iy],
      [b.x, b.y]];
    const table = [0];
    for (let s = 1; s <= SAMPLES; s++)
      table.push(table[s - 1] + Math.hypot(bez(p, s / SAMPLES, 0) - bez(p, (s - 1) / SAMPLES, 0), bez(p, s / SAMPLES, 1) - bez(p, (s - 1) / SAMPLES, 1)));
    segs.push({ p, straight, start: total, table });
    total += table[SAMPLES];
  }
  const tIn = (seg: Seg, len: number): number => {
    const d = len - seg.start;
    if (d <= 0) return 0;
    if (d >= seg.table[SAMPLES]) return 1;
    let s = 1;
    while (seg.table[s] < d) s++;
    return (s - 1 + (d - seg.table[s - 1]) / (seg.table[s] - seg.table[s - 1] || 1)) / SAMPLES;
  };
  const segAt = (len: number): Seg => segs.find((s) => len <= s.start + s.table[SAMPLES] + 1e-9) ?? segs[segs.length - 1];
  const wrap = (u: number): number => (closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u)));
  return {
    total: total || 1, segs, tIn, segAt,
    at(u: number): number[] {
      const len = wrap(u) * total, s = segAt(len), t = tIn(s, len);
      return [bez(s.p, t, 0), bez(s.p, t, 1)];
    },
    fraction: (i: number): number => (i < segs.length ? segs[i].start / (total || 1) : 1),
  };
}

/** 曲線の形を変えずに頂点数を count にする。phase は閉じた線の 0 番頂点の位置（周長の割合） */
function resample(verts: Vert[], closed: boolean, count: number, phase: number): Vert[] {
  const o = outline(verts, closed);
  // 元の頂点（角や曲がりの要）は必ずどれかの番号に残し、間の番号は等分する
  const own = verts.map((_, i) => (closed ? (((o.fraction(i) - phase) % 1) + 1) % 1 : o.fraction(i))).sort((a, b) => a - b);
  const slot: number[] = [];
  const last = closed ? count - 1 : count - 2;
  own.forEach((rel, c) => {
    if (!closed && c === 0) return slot.push(0);
    if (!closed && c === own.length - 1) return slot.push(count - 1);
    const lo = c ? slot[c - 1] + 1 : 0;
    slot.push(Math.max(lo, Math.min(Math.round(rel * count), last - (own.length - (closed ? 1 : 2) - c))));
  });
  const rel = new Array<number>(count);
  for (let c = 0; c < own.length; c++) {
    const wraps = c === own.length - 1;
    if (wraps && !closed) { rel[slot[c]] = own[c]; break; }
    const i0 = slot[c], i1 = wraps ? slot[0] + count : slot[c + 1];
    const r0 = own[c], r1 = wraps ? own[0] + 1 : own[c + 1];
    for (let i = i0; i < i1; i++) rel[i % count] = r0 + ((r1 - r0) * (i - i0)) / (i1 - i0) - (i >= count ? 1 : 0);
  }
  const out: Vert[] = rel.map((r) => {
    const [x, y] = o.at(r + phase);
    return { x, y, ix: 0, iy: 0, ox: 0, oy: 0 };
  });
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const j = (i + 1) % count;
    let u0 = closed ? (((rel[i] + phase) % 1) + 1) % 1 : rel[i];
    let span = closed ? (((rel[j] - rel[i]) % 1) + 1) % 1 : rel[j] - rel[i];
    if (u0 > 1 - 1e-9 && closed) u0 = 0;
    const seg = o.segAt((closed ? (u0 + span / 2) % 1 : u0 + span / 2) * o.total);
    if (seg.straight) continue;
    const t0 = o.tIn(seg, u0 * o.total);
    let end = (u0 + span) * o.total;
    if (closed && end > o.total + 1e-6) end -= o.total;
    const t1 = o.tIn(seg, end), k = (t1 - t0) / 3;
    out[i].ox = k * deriv(seg.p, t0, 0); out[i].oy = k * deriv(seg.p, t0, 1);
    out[j].ix = -k * deriv(seg.p, t1, 0); out[j].iy = -k * deriv(seg.p, t1, 1);
  }
  return out;
}

const reverse = (v: Vert[]): Vert[] => [...v].reverse().map((p) => ({ x: p.x, y: p.y, ix: p.ox, iy: p.oy, ox: p.ix, oy: p.iy }));
function area(v: Vert[]): number {
  const o = outline(v, true);
  const s = Array.from({ length: 48 }, (_, i) => o.at(i / 48));
  return s.reduce((a, p, i) => a + p[0] * s[(i + 1) % 48][1] - s[(i + 1) % 48][0] * p[1], 0);
}
function samples(v: Vert[], closed: boolean, count: number): number[][] {
  const o = outline(v, closed);
  const s = Array.from({ length: count }, (_, i) => o.at(closed ? i / count : i / (count - 1)));
  const cx = s.reduce((a, p) => a + p[0], 0) / count, cy = s.reduce((a, p) => a + p[1], 0) / count;
  return s.map((p) => [p[0] - cx, p[1] - cy]);
}
const cost = (a: number[][], b: number[][], shift: number): number =>
  a.reduce((sum, p, i) => { const q = b[(i + shift) % b.length]; return sum + (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; }, 0);

/** 頂点数を count にそろえ、直前の輪郭と点の対応がねじれない始点・向きを選ぶ */
function matchPoses(poses: Vert[][], closed: boolean, count: number, align: boolean): Vert[][] {
  let prev: number[][] | undefined;
  let winding = 0;
  return poses.map((source) => {
    let verts = source, shift = 0;
    if (align && closed) {
      const a = area(verts);
      if (!winding) winding = Math.sign(a);
      else if (Math.sign(a) !== winding) verts = reverse(verts);
      if (prev) {
        const s = samples(verts, true, count);
        let best = Infinity;
        for (let k = 0; k < count; k++) { const c = cost(prev, s, k); if (c < best) { best = c; shift = k; } }
      }
    } else if (align && prev && cost(prev, samples(reverse(verts), false, count), 0) < cost(prev, samples(verts, false, count), 0)) {
      verts = reverse(verts);
    }
    const out = resample(verts, closed, count, closed ? shift / count : 0);
    prev = samples(out, closed, count);
    return out;
  });
}

// ---- 頂点の表現（角度・長さ） -------------------------------------------------
const nearAngle = (a: number, ref: number): number => a - Math.round((a - ref) / 360) * 360;

/** 長さ 0 のハンドルは、同じ輪郭の辺の向き（曲線が実際に出ていく方向）を持たせる。別の輪郭の向きを借りると、伸びる途中で曲線に段ができる */
const angles = (vectors: number[][], fallback: number[][]): number[] =>
  vectors.map(([x, y], i) => (Math.hypot(x, y) > 1e-3 ? Math.atan2(y, x) * DEG : Math.atan2(fallback[i][1], fallback[i][0]) * DEG));

/** 各頂点の [入り側, 出側] の辺の向き */
function edgeDirs(v: Vert[]): number[][][] {
  return v.map((p, i) => {
    const a = v[(i + v.length - 1) % v.length], b = v[(i + 1) % v.length];
    return [[a.x + a.ox - p.x, a.y + a.oy - p.y], [b.x + b.ix - p.x, b.y + b.iy - p.y]];
  });
}

interface VertexChannels { base: PointSpec; values: Record<string, number[]>; handles: number[][] } // handles: [ix,iy,ox,oy]
/** 全部の輪郭を見て頂点の種類を決め、種類ごとのプロパティの値の列を作る */
function channels(poses: Vert[], dirs: number[][][]): VertexChannels {
  const x = poses.map((v) => round2(v.x)), y = poses.map((v) => round2(v.y));
  const li = poses.map((v) => round2(Math.hypot(v.ix, v.iy))), lo = poses.map((v) => round2(Math.hypot(v.ox, v.oy)));
  const values: Record<string, number[]> = { x, y };
  const handles = poses.map((v) => [v.ix, v.iy, v.ox, v.oy]);
  if (li.every((d) => d < 0.05) && lo.every((d) => d < 0.05)) return { base: { x: x[0], y: y[0] }, values, handles };
  const collinear = poses.every((v, i) => li[i] < 0.05 || lo[i] < 0.05 || (v.ix * v.ox + v.iy * v.oy) / (Math.hypot(v.ix, v.iy) * Math.hypot(v.ox, v.oy)) < -0.99996);
  if (collinear) {
    const rot = angles(poses.map((v, i) => (lo[i] > 0.05 ? [v.ox, v.oy] : [-v.ix, -v.iy])), dirs.map((d) => d[1])).map(round2);
    values.rotation = rot;
    if (li.every((d, i) => d === lo[i])) values.distance = li;
    else { values.inDistance = li; values.outDistance = lo; }
    return { base: { x: x[0], y: y[0], cubic: { rotation: rot[0], inDistance: li[0], outDistance: lo[0] } }, values, handles };
  }
  values.outRotation = angles(poses.map((v) => [v.ox, v.oy]), dirs.map((d) => d[1])).map(round2);
  values.inRotation = angles(poses.map((v) => [v.ix, v.iy]), dirs.map((d) => d[0])).map(round2);
  values.inDistance = li; values.outDistance = lo;
  return { base: { x: x[0], y: y[0], cubic: { rotation: values.outRotation[0], inRotation: values.inRotation[0], inDistance: li[0], outDistance: lo[0] } }, values, handles };
}

const isAngle = (prop: string): boolean => /rotation$/i.test(prop);
const varies = (prop: string, v: number[]): boolean =>
  v.some((q) => Math.abs(isAngle(prop) ? nearAngle(q - v[0], 0) : q - v[0]) > 0.009);

// ---- キー列 ------------------------------------------------------------------
/** ハンドルの組 → そのプロパティの値。向きの無いハンドルは undefined */
function handleValue(prop: string, [ix, iy, ox, oy]: number[]): number | undefined {
  const vec = prop === "inRotation" ? [ix, iy] : prop === "outRotation" ? [ox, oy] : prop === "rotation" ? [ox - ix, oy - iy] : null;
  if (vec) return Math.hypot(vec[0], vec[1]) > 1e-3 ? Math.atan2(vec[1], vec[0]) * DEG : undefined;
  return prop === "inDistance" ? Math.hypot(ix, iy) : Math.hypot(ox, oy);
}

/**
 * 1 頂点の 1 プロパティのキー列。ランタイムはハンドルを角度と長さで別々に補間するので、大きく回る区間を
 * そのまま渡すと隣の頂点と食い違って輪ができる。そういう区間は制御点が直線で動く場合の値を途中にも置く
 */
function vertexKeys(ch: VertexChannels, prop: string, use: Use): Key[] {
  const all = ch.values[prop], kfs = use.track.keyframes, turning = prop !== "x" && prop !== "y";
  let prev = all[use.first];
  const near = (v: number): number => (prev = isAngle(prop) ? nearAngle(v, prev) : v);
  const keys: Key[] = [];
  kfs.forEach((kf, i) => {
    let easing = kf.easing;
    if (i && turning) {
      const a = kfs[i - 1].frame, span = kf.frame - a;
      const from = ch.handles[use.first + i - 1], to = ch.handles[use.first + i];
      const swing = Math.max(...["inRotation", "outRotation"].map((p) => Math.abs(nearAngle((handleValue(p, to) ?? 0) - (handleValue(p, from) ?? 0), 0))));
      const steps = swing > 60 ? Math.min(Math.ceil(swing / 30), Math.floor(span / 2)) : 0;
      if (steps > 1 && easeAt(easing, 0.5) !== undefined) {
        for (let s = 1; s < steps; s++) {
          const frame = a + Math.round((span * s) / steps), t = easeAt(easing, (frame - a) / span)!;
          const mixed = handleValue(prop, from.map((v, k) => v + (to[k] - v) * t));
          keys.push({ frame, value: round2(mixed === undefined ? prev : near(mixed)), easing: "linear" });
        }
        easing = "linear";
      }
    }
    keys.push({ frame: kf.frame, value: round2(i ? near(all[use.first + i]) : prev), easing, amplitude: kf.amplitude, period: kf.period });
  });
  return keys;
}

// ---- 展開本体 ----------------------------------------------------------------
interface Use { anim: AnimationSpec; track: PointsTrack; first: number } // first: poses 内の開始位置

function expandShape(ab: ArtboardSpec, shape: MorphShape, uses: Use[]): void {
  const who = `points track for '${shape.id}'`;
  if (shape.points || shape.subpaths?.some((s) => s.points))
    throw new Error(`${who}: remove 'points' from the shape — the first keyframe of the points track defines the outline`);
  const poses: unknown[][][] = []; // [keyframe][subpath][point]
  for (const use of uses) {
    use.first = poses.length;
    let prevFrame = -1;
    use.track.keyframes.forEach((k, i) => {
      if (!Number.isInteger(k.frame) || k.frame <= prevFrame || k.frame > use.anim.duration)
        throw new Error(`${who}: keyframe frames must be integers in ascending order within 0..${use.anim.duration} (animation '${use.anim.name}'), got ${k.frame}`);
      prevFrame = k.frame;
      let pose: unknown[][] | undefined = k.subpaths ?? (k.points ? [k.points] : undefined);
      if (!pose && k.pose !== undefined) {
        if (!(k.pose >= 0 && k.pose < i)) throw new Error(`${who}: 'pose' must be the index of an earlier keyframe in the same track, got ${k.pose}`);
        pose = poses[use.first + k.pose];
      }
      pose ??= poses[poses.length - 1];
      if (!pose) throw new Error(`${who}: the first keyframe needs 'points' (or 'subpaths' for several outlines)`);
      if (pose.some((p) => !Array.isArray(p) || p.length < 2)) throw new Error(`${who}: keyframe at frame ${k.frame} needs at least 2 points per outline`);
      if (pose.some((p) => p.some((q) => !!(q as { radius?: number })?.radius)))
        throw new Error(`${who}: 'radius' cannot be morphed — use {"x":..,"y":..,"corner":true} for sharp points and plain [x,y] with "smooth":true for round ones`);
      poses.push(pose);
    });
    if (!use.track.keyframes.length) throw new Error(`${who}: keyframes is empty`);
  }
  const subCount = shape.subpaths?.length ?? poses[0].length;
  if (poses.some((p) => p.length !== subCount))
    throw new Error(`${who}: every keyframe needs the same number of outlines (expected ${subCount})`);

  const wanted = uses.find((u) => u.track.vertices !== undefined)?.track.vertices;
  const align = uses.find((u) => u.track.align !== undefined)?.track.align;
  const subs = Array.from({ length: subCount }, (_, k) => {
    const sp = shape.subpaths?.[k] as (NonNullable<ShapeSpec["subpaths"]>[number] & { smooth?: Smooth }) | undefined;
    const closed = sp?.closed ?? shape.closed ?? true;
    let verts = poses.map((p, i) => toVerts(p[k], closed, sp?.smooth ?? shape.smooth, `${who}, keyframe ${i}`));
    const counts = verts.map((v) => v.length), max = Math.max(...counts);
    // 点数が同じなら書いた順がそのまま対応なので、指定が無い限り触らない
    if (wanted !== undefined || align === true || counts.some((c) => c !== max)) {
      const count = wanted ?? Math.ceil(max * 1.5);
      if (!Number.isInteger(count) || count < max) throw new Error(`${who}: 'vertices' must be an integer >= ${max} (the largest keyframe outline)`);
      verts = matchPoses(verts, closed, count, align !== false);
    }
    const n = verts[0].length;
    const dirs = verts.map(edgeDirs);
    return { closed, list: Array.from({ length: n }, (_, j) => channels(verts.map((v) => v[j]), dirs.map((d) => d[j]))) };
  });

  const echo = uses.map((u) => u.track.echo).find((e) => e && (!e.target || e.target === shape.id));
  const count = echo ? echo.count ?? 3 : 0, lag = echo?.lag ?? 4, fade = echo?.opacity ?? 0.5;
  if (!Number.isInteger(count) || count < 0 || count > 12 || !Number.isInteger(lag) || lag < 0)
    throw new Error(`${who}: echo needs integer count (0-12) and lag (frames >= 0)`);

  const drawn: MorphShape = { ...shape };
  delete drawn.smooth;
  delete drawn.points;
  drawn.subpaths = subs.map((s) => ({ closed: s.closed, points: s.list.map((c) => c.base) }));
  const copies: MorphShape[] = [drawn];
  for (let e = 1; e <= count; e++) {
    copies.unshift({
      ...drawn,
      id: `${shape.id}~echo${e}`,
      opacity: (shape.opacity ?? 1) * fade ** e,
      ...(shape.stroke ? { stroke: { ...shape.stroke, thickness: shape.stroke.thickness * (1 + (echo!.widen ?? 0) * e) } } : {}),
    });
  }
  ab.shapes!.splice(ab.shapes!.indexOf(shape), 1, ...copies);

  for (const use of uses) {
    const stagger = use.track.stagger ?? 0;
    if (!(stagger >= 0)) throw new Error(`${who}: stagger must be >= 0 frames`);
    copies.forEach((copy) => {
      const e = copy === drawn ? 0 : Number(copy.id.slice(copy.id.lastIndexOf("~echo") + 5));
      subs.forEach((sub, k) => sub.list.forEach((ch, j) => {
        const n = sub.list.length;
        // 閉じた線は往復の遅れにする（一周の継ぎ目で時間が飛ばないように）
        const along = sub.closed ? 1 - Math.abs(1 - (2 * j) / n) : j / Math.max(1, n - 1);
        const delay = Math.round(stagger * along) + lag * e;
        for (const [prop, all] of Object.entries(ch.values)) {
          if (!varies(prop, all)) continue;
          const keys = vertexKeys(ch, prop, use);
          (use.anim.tracks as GeneratedTrack[]).push({
            target: `${copy.id}#p${k}_${j}`,
            property: prop as TrackSpec["property"],
            keyframes: shiftKeys(keys, delay, use.anim.duration, (use.anim.loop ?? "loop") === "loop", isAngle(prop), who) as KeyframeSpec[],
            generated: true,
            simplify: use.track.simplify,
          });
        }
      }));
    });
  }
}

export function expandMorph(spec: SceneSpec): void {
  for (const ab of artboardsOf(spec)) {
    const byShape = new Map<string, Use[]>();
    for (const anim of ab.animations ?? []) {
      anim.tracks = anim.tracks.filter((raw) => {
        const track = raw as unknown as PointsTrack;
        if (track.property !== "points") return true;
        const targets = track.targets ?? (track.target ? [track.target] : []);
        if (track.echo?.target && !targets.includes(track.echo.target))
          throw new Error(`points track echo.target '${track.echo.target}' must be one of its targets: ${targets.join(", ")}`);
        if (!targets.length) throw new Error(`points track in '${anim.name}' needs 'target' or 'targets'`);
        if (!Array.isArray(track.keyframes)) throw new Error(`points track for '${targets[0]}' needs keyframes: [{"frame":0,"points":[[x,y],...]}]`);
        for (const id of targets) {
          const uses = byShape.get(id) ?? [];
          if (uses.some((u) => u.anim === anim)) throw new Error(`animation '${anim.name}' has two points tracks for '${id}'; merge their keyframes`);
          byShape.set(id, [...uses, { anim, track, first: 0 }]);
        }
        return false;
      });
    }
    for (const [id, uses] of byShape) {
      const shape = ab.shapes?.find((s) => s.id === id) as MorphShape | undefined;
      if (!shape || shape.type !== "polygon")
        throw new Error(`points track target '${id}' must be a shape of type "polygon". Polygons here: ${(ab.shapes ?? []).filter((s) => s.type === "polygon").map((s) => s.id).join(", ") || "none"}`);
      const clash = uses.flatMap((u) => u.anim.tracks).find((t) => t.target.startsWith(`${id}#p`) && !(t as GeneratedTrack).generated);
      if (clash) throw new Error(`'${id}' has both a points track and a manual vertex track (${clash.target}); keep only one`);
      expandShape(ab, shape, uses.map((u) => ({ ...u })));
    }
  }
}
