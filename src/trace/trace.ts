// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// コマ列 → 重なり順・動き・色を持った部品の一覧
import { Crew } from "./crew.js";
import type { Source } from "./edge.js";
import { toPart, type PieceInput, type TracedPart } from "./piece.js";
import { overlap } from "./raster.js";
import { hex, palette, usualLight, type Clip, type Outline, type Region } from "./regions.js";
import { fitShade } from "./shade.js";
import { track } from "./track.js";

export type { TracedHole, TracedPart } from "./piece.js";
export interface Trace {
  width: number;
  height: number;
  frames: number;
  fps: number;
  colors: string[];
  parts: TracedPart[];
  motion: number[];
  fromMedian: number[];
  flatShare: number;
  regionsPerFrame: number;
}
export class HardToTrace extends Error {}

const LIMIT_REGIONS = 140;
const LIMIT_TRACKS = 900;

export async function traceClip(clip: Clip, fps: number, threads?: number): Promise<Trace> {
  // 縁の計算が画面の端で切れないよう、絵のまわりだけを余白つきで切り出す
  const box = contentBox(clip), M = 6, w = box.w + 2 * M, h = box.h + 2 * M, N = clip.frames.length, size = w * h;
  const memory = new SharedArrayBuffer(size * 4 * N);
  const frames = clip.frames.map((f, t) => {
    const o = new Uint8Array(memory, size * 4 * t, size * 4);
    // 余白にも元の画素を写す。抜いた背景の色が、縁の位置を読む手がかりになる
    const x0 = Math.max(0, box.x - M), x1 = Math.min(clip.width, box.x + box.w + M);
    for (let y = Math.max(0, box.y - M); y < Math.min(clip.height, box.y + box.h + M); y++) o.set(f.subarray((y * clip.width + x0) * 4, (y * clip.width + x1) * 4), ((y - box.y + M) * w + x0 - box.x + M) * 4);
    return o;
  });
  const small = clip.source, source: Source = small
    ? { ...small, frames: share(small.frames), scaleX: clip.width / small.width, scaleY: clip.height / small.height, x: M - box.x, y: M - box.y, opaque: !!clip.opaque }
    : { width: w, height: h, frames, scaleX: 1, scaleY: 1, x: 0, y: 0, opaque: !!clip.opaque };
  const crew = await Crew.open(w, h, frames, source, threads);
  try {
    // 受け持ちごとの結果を、コマの順に並べ直す
    const inOrder = <T>(lists: T[][]): T[] => { const o: T[] = []; lists.forEach((l, k) => l.forEach((v, i) => { o[crew.own[k][i]] = v; })); return o; };
    const flatness = (l: Array<{ flat: number; inner: number }>): number => l.reduce((a, v) => a + v.flat, 0) / Math.max(1, l.reduce((a, v) => a + v.inner, 0));
    let flatShare = flatness(await crew.all("findFlat", () => [false]));
    if (flatShare < 0.72) flatShare = flatness(await crew.all("findFlat", () => [true]));
    const { C, rgb } = palette(...addUp((await crew.all("histogram", () => [])).map((v) => [v.sum, v.cnt])));
    const [smooth, edge] = addUp((await crew.all("label", () => [C])).map((v) => [v.smooth, v.edge]));
    const found = await crew.all("collect", () => [smooth, edge]);
    const regions = inOrder(found.map((v) => v.regions)), holes = inOrder(found.map((v) => v.holes));

    const regionsPerFrame = regions.reduce((n, r) => n + r.length, 0) / N;
    if (regionsPerFrame > LIMIT_REGIONS) throw new HardToTrace(`it breaks into about ${Math.round(regionsPerFrame)} separate color areas per frame (photos, film footage and noisy textures do this)`);
    const tracks = track(regions), holeTracks = track(holes);
    if (tracks.length > LIMIT_TRACKS) throw new HardToTrace(`its shapes change too much from frame to frame to follow (${tracks.length} separate pieces)`);
    const meanArea = (tr: Region[]): number => tr.reduce((a, r) => a + r.area, 0) / tr.length;
    const order = tracks.sort((a, b) => meanArea(b) - meanArea(a));
    order.forEach((tr, z) => tr.forEach((r) => { r.z = z; }));

    const mid = usualLight(frames, size);
    const moved = inOrder(await crew.all("motion", () => [mid]));
    const drawn = await crew.all("outlines", (own) => [own.map((t) => regions[t].map((r) => r.z))]);
    const faces = new Map<Region, Outline>(), gaps = new Map<Region, Float64Array | null>();
    inOrder(drawn.map((v) => v.faces)).forEach((l, t) => l.forEach((v, i) => faces.set(regions[t][i], v)));
    inOrder(drawn.map((v) => v.holes)).forEach((l, t) => l.forEach((v, i) => gaps.set(holes[t][i], v)));

    const depth: number[] = [];
    order.forEach((tr, z) => {
      const seen = tr.map((r) => faces.get(r)?.nested).filter((v) => v !== undefined), inside = seen.filter((v) => v.inside);
      if (!seen.length || inside.length / seen.length <= 0.85) { depth[z] = 0; return; }
      const votes = new Map<number, number>();
      inside.forEach((v) => votes.set(v.parent, (votes.get(v.parent) ?? 0) + 1));
      depth[z] = depth[[...votes].sort((a, b) => b[1] - a[1])[0][0]] + 1;
    });

    // 部品の内側にある背景の抜け
    const holesOf = new Map<Region, PieceInput["holes"][number]>();
    holeTracks.forEach((tr, i) => {
      if (tr.length < 2 && tr[0].area <= 80) return;
      for (const g of tr) for (const r of regions[g.t]) {
        const line = gaps.get(g);
        if (!line || r.area <= g.area || overlap(r.full, g.full) <= g.area * 0.9) continue;
        holesOf.set(r, [...(holesOf.get(r) ?? []), { track: i, line }]);
      }
    });

    const list: PieceInput[] = [], parts: TracedPart[] = [], dx = box.x - M, dy = box.y - M;
    order.forEach((tr, z) => {
      if (tr.length < 2 && tr[0].area < 60) return;
      const lines = tr.map((r) => faces.get(r)!.line);
      if (lines.some((c) => !c)) return;
      list.push({
        track: z, depth: depth[z], shaded: tr.filter((r) => r.shaded).length > tr.length / 2, lines: lines as Float64Array[],
        faces: tr.map(({ t, color, rgb, area }) => ({ t, color, rgb, area })), holes: tr.map((r) => holesOf.get(r) ?? []),
      });
    });
    (await crew.pieces(list)).forEach((made, i) => made.forEach(({ part, from, count, pose }) => {
      if (list[i].shaded && !part.tint) part.shade = fitShade(order[list[i].track].slice(from, from + count), frames, w, (x, y, t) => { const p = toPart(pose, Float64Array.of(x, y), t); return [p[0], p[1]]; });
      for (const k of part.x) k[1] += dx;
      for (const k of part.y) k[1] += dy;
      parts.push(part);
    }));
    return { width: clip.width, height: clip.height, frames: N, fps, colors: rgb.map(hex), parts, motion: moved.map((v) => v[0]), fromMedian: moved.map((v) => v[1]), flatShare, regionsPerFrame };
  } finally { await crew.close(); }
}

/** スレッドで分け合える場所へ写す */
const share = (l: Uint8Array[]): Uint8Array[] => { const memory = new SharedArrayBuffer(l.reduce((a, f) => a + f.length, 0)); let at = 0; return l.map((f) => { const o = new Uint8Array(memory, at, f.length); o.set(f); at += f.length; return o; }); };
const addUp = (l: Array<[Float64Array, Float64Array]>): [Float64Array, Float64Array] => l.reduce(([a, b], [c, d]) => [a.map((v, i) => v + c[i]), b.map((v, i) => v + d[i])]);

function contentBox(clip: Clip): { x: number; y: number; w: number; h: number } {
  let x0 = clip.width, y0 = clip.height, x1 = -1, y1 = -1;
  for (const f of clip.frames) for (let p = 0, i = 3; i < f.length; p++, i += 4) if (f[i] >= 128) { const x = p % clip.width, y = (p / clip.width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new HardToTrace("every frame is empty or a single flat color");
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
