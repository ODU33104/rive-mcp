// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 1 本の追跡 → 動き・色・抜けを持った部品（形が急に変わるところで分かれる）
import { fitCurves, splitByShape, steady, thin, unwrap, type Curve, type VertexCurves } from "./outline.js";
import { toLab, type Region } from "./regions.js";
import type { Shade } from "./shade.js";

export interface TracedHole { vertices: VertexCurves[] }
export interface TracedPart {
  track: number; // 同じ番号 = 同じ部品（形が急に変わるところで分かれる）
  start: number;
  end: number;
  color: number;
  shade?: Shade;
  tint?: Array<[number, [number, number, number]]>; // 色が変わっていく部品の [コマ, 色]
  area: number;
  depth: number; // 他の部品の上に何段浮いているか（目・鼻・ハイライト）
  x: Curve;
  y: Curve;
  rotation?: Curve;
  scale?: Curve;
  vertices: VertexCurves[];
  holes: TracedHole[];
}
type Face = Pick<Region, "t" | "color" | "rgb" | "area">;
export interface PieceInput {
  track: number;
  depth: number;
  shaded: boolean;
  faces: Face[];
  lines: Float64Array[]; // コマごとの輪郭
  holes: Array<Array<{ track: number; line: Float64Array }>>; // コマごとの抜け
}
/** 部品の座標の原点・向き・大きさ（コマごと） */
export interface Pose { cx: Float64Array; cy: Float64Array; turn: Float64Array; scale: Float64Array }
export interface PieceOutput { part: TracedPart; from: number; count: number; pose: Pose }

const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const usual = (v: number[]): number => { const n = new Map<number, number>(); for (const k of v) n.set(k, (n.get(k) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0][0]; };

/** 画面の座標 → 部品の座標 */
export function toPart(p: Pose, c: Float64Array, t: number): Float64Array {
  const s = 1 / p.scale[t], co = Math.cos(p.turn[t]) * s, si = Math.sin(p.turn[t]) * s, o = new Float64Array(c.length);
  for (let i = 0; i < c.length; i += 2) { const x = c[i] - p.cx[t], y = c[i + 1] - p.cy[t]; o[i] = x * co + y * si; o[i + 1] = y * co - x * si; }
  return o;
}

export function tracePiece(input: PieceInput): PieceOutput[] {
  const out: PieceOutput[] = [];
  for (const { start, points } of splitByShape(input.lines)) {
    const P = steady(points), n = P.length, K = P[0].length / 2, rs = input.faces.slice(start, start + n);
    const cx = new Float64Array(n), cy = new Float64Array(n), rot = new Float64Array(n), sc = new Float64Array(n).fill(1);
    const X = P.map((p, t) => { for (let i = 0; i < K; i++) { cx[t] += p[i * 2] / K; cy[t] += p[i * 2 + 1] / K; } return p.map((v, i) => v - (i & 1 ? cy[t] : cx[t])); });
    // 回転と拡大だけで説明できる部品は、頂点を動かさない
    const ref = X[n >> 1], norm = ref.reduce((s, v) => s + v * v, 0);
    let off = 0;
    X.forEach((p, t) => {
      let a = 0, b = 0;
      for (let i = 0; i < K; i++) { a += ref[i * 2] * p[i * 2 + 1] - ref[i * 2 + 1] * p[i * 2]; b += ref[i * 2] * p[i * 2] + ref[i * 2 + 1] * p[i * 2 + 1]; }
      rot[t] = Math.atan2(a, b); sc[t] = Math.hypot(a, b) / norm;
      const c = (b / norm), s = a / norm, e: number[] = [];
      for (let i = 0; i < K; i++) e.push(Math.hypot(ref[i * 2] * c - ref[i * 2 + 1] * s - p[i * 2], ref[i * 2] * s + ref[i * 2 + 1] * c - p[i * 2 + 1]));
      e.sort((u, v) => u - v);
      off = Math.max(off, e[Math.floor((K - 1) * 0.97)]);
    });
    const rigid = off < 1.3, turn = unwrap(rot);
    const part: TracedPart = {
      track: input.track, start: rs[0].t, end: rs[n - 1].t, color: usual(rs.map((r) => r.color)), area: mean(rs.map((r) => r.area)), depth: input.depth,
      x: thin(cx, 0.25), y: thin(cy, 0.25), vertices: fitCurves(rigid ? [ref] : X), holes: [],
    };
    if (rigid) {
      const ext = ref.reduce((m, v) => Math.max(m, Math.abs(v)), 0), deg = 180 / Math.PI;
      part.rotation = thin(turn.map((v) => (v - turn[n >> 1]) * deg), Math.max(0.4, (0.3 / ext) * deg));
      part.scale = thin(sc, 0.3 / ext);
    }
    const pose = { cx, cy, turn: rigid ? turn.map((v) => v - turn[n >> 1]) : new Float64Array(n), scale: rigid ? sc : new Float64Array(n).fill(1) };
    const local = (c: Float64Array, t: number): Float64Array => toPart(pose, c, t);
    // 色そのものが移り変わる面は、濃淡より色の変化を優先する
    const tint = input.shaded || new Set(rs.map((r) => r.color)).size > 1 ? tintOf(rs, input.shaded ? 16 : 9) : undefined;
    if (tint) part.tint = tint;
    part.holes = holeCurves(input.holes.slice(start, start + n), local, n);
    out.push({ part, from: start, count: n, pose });
  }
  return out;
}

/** はっきり変わっていく色だけをキーフレームにする。見分けのつかない揺れは 1 色とみなす */
function tintOf(rs: Face[], least: number): TracedPart["tint"] {
  const labs = rs.map((r) => toLab(...(r.rgb.map(Math.round) as [number, number, number]))), far = labs.some((l) => Math.hypot(l[0] - labs[0][0], l[1] - labs[0][1], l[2] - labs[0][2]) > least);
  if (!far) return undefined;
  const at = new Set([0, 1, 2].flatMap((c) => thin(rs.map((r) => r.rgb[c]), 5).map(([f]) => f)));
  return [...at].sort((a, b) => a - b).map((f) => [f, rs[f].rgb]);
}

/** 抜けの輪郭を、親の部品の座標で。無いコマは 1 点につぶしておく */
function holeCurves(holes: PieceInput["holes"], local: (c: Float64Array, t: number) => Float64Array, n: number): TracedHole[] {
  const runs = new Map<number, Array<{ t: number; c: Float64Array }>>();
  holes.forEach((l, t) => { for (const { track: k, line } of l) { const run = runs.get(k) ?? []; run.push({ t, c: local(line, t) }); runs.set(k, run); } });
  const out: TracedHole[] = [];
  for (const list of runs.values()) {
    for (let i = 0; i < list.length;) {
      let j = i + 1;
      while (j < list.length && list[j].t === list[j - 1].t + 1) j++;
      for (const { start, points } of splitByShape(list.slice(i, j).map((v) => v.c))) {
        const P = steady(points), t0 = list[i + start].t, t1 = t0 + P.length - 1;
        const vs = fitCurves(P.map(backwards), 0.75, 20);
        const point = (p: Float64Array): [number, number] => { let x = 0, y = 0; for (let k = 0; k < p.length; k += 2) { x += p[k]; y += p[k + 1]; } return [(2 * x) / p.length, (2 * y) / p.length]; };
        const a = point(P[0]), b = point(P[P.length - 1]);
        const span = (c: Curve, before: number | null, after: number | null): Curve => {
          const body: Curve = c.map(([f, v]) => [f + t0, v]);
          if (c.length === 1 && (t0 > 0 || t1 < n - 1) && (before !== null || after !== null)) body.push([t1, c[0][1]]);
          if (t0 > 0 && before !== null) body.unshift([0, before], [t0 - 1, before]);
          if (t1 < n - 1 && after !== null) body.push([t1 + 1, after], [n - 1, after]);
          return body.filter(([f], q) => q === 0 || f > body[q - 1][0]);
        };
        out.push({ vertices: vs.map((v) => ({ x: span(v.x, a[0], b[0]), y: span(v.y, a[1], b[1]), outRotation: span(v.outRotation, null, null), inRotation: span(v.inRotation, null, null), outDistance: span(v.outDistance, 0, 0), inDistance: span(v.inDistance, 0, 0) })) });
      }
      i = j;
    }
  }
  return out;
}
/** 外の輪郭と逆回りにして、塗りを抜く */
function backwards(c: Float64Array): Float64Array {
  const n = c.length / 2, o = new Float64Array(c.length);
  for (let i = 0; i < n; i++) { const j = (n - i) % n; o[i * 2] = c[j * 2]; o[i * 2 + 1] = c[j * 2 + 1]; }
  return o;
}
