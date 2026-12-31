// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// コマごとの画素を「同じ色の面」に分ける。なだらかに色が移る面は、色の段で割らずに 1 つへまとめる。
import { sharpen, type Source } from "./edge.js";
import { components, contour, dilate, fillHoles, median, overlap, type Mask } from "./raster.js";

export interface Region {
  t: number;
  color: number; // 色の一覧の番号（濃淡の面では一番広い色）。-1 は抜けた背景
  shaded: boolean;
  lab: [number, number, number];
  rgb: [number, number, number];
  mask: Mask; // 見えている部分
  full: Mask; // 内側をふさいだ形
  area: number;
  cx: number;
  cy: number;
  z: number;
}
/** source は広げる前のコマ（広げたときだけ）。opaque は、抜いた背景の色が画素に残っている印 */
export interface Clip { width: number; height: number; frames: Uint8Array[]; source?: { width: number; height: number; frames: Uint8Array[] }; opaque?: boolean }

const srgb = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const cube = Float32Array.from({ length: 4097 }, (_, i) => { const t = i / 4096; return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; });
export function toLab(r: number, g: number, b: number): [number, number, number] {
  const R = srgb[r], G = srgb[g], B = srgb[b];
  const x = cube[Math.min(4096, Math.round(((0.412453 * R + 0.35758 * G + 0.180423 * B) / 0.950456) * 4096))];
  const y = cube[Math.min(4096, Math.round((0.212671 * R + 0.71516 * G + 0.072169 * B) * 4096))];
  const z = cube[Math.min(4096, Math.round(((0.019334 * R + 0.119193 * G + 0.950227 * B) / 1.088754) * 4096))];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dist2 = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number): number => (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2;
export const hex = (c: ArrayLike<number>): string => "#" + [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(c[i]))).toString(16).padStart(2, "0")).join("");

const labTable = new Map<number, [number, number, number]>();
function labOf(r: number, g: number, b: number): [number, number, number] {
  const k = (r << 16) | (g << 8) | b;
  let v = labTable.get(k);
  if (!v) { v = toLab(r, g, b); if (labTable.size > 200_000) labTable.clear(); labTable.set(k, v); }
  return v;
}

/** 透明の無い GIF で、外周が 1 色ならその色のつながりを背景として抜く。抜いたら true */
export function removeFlatBackground(clip: Clip): boolean {
  const { width: w, height: h, frames } = clip;
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
  const first = frames[0], count = new Map<number, number>();
  for (const f of frames) for (const p of edge) { if (f[p * 4 + 3] < 128) return false; const k = (f[p * 4] >> 3 << 10) | (f[p * 4 + 1] >> 3 << 5) | (f[p * 4 + 2] >> 3); count.set(k, (count.get(k) ?? 0) + 1); }
  const top = [...count].sort((a, b) => b[1] - a[1])[0];
  if (top[1] < edge.length * frames.length * 0.6) return false;
  const seed = edge.find((p) => ((first[p * 4] >> 3 << 10) | (first[p * 4 + 1] >> 3 << 5) | (first[p * 4 + 2] >> 3)) === top[0]);
  if (seed === undefined) return false;
  const [r, g, b] = first.subarray(seed * 4, seed * 4 + 3), stack = new Int32Array(w * h);
  for (const f of frames) {
    const near = (p: number): boolean => f[p * 4 + 3] > 0 && Math.max(Math.abs(f[p * 4] - r), Math.abs(f[p * 4 + 1] - g), Math.abs(f[p * 4 + 2] - b)) <= 12;
    let top2 = 0;
    const push = (p: number): void => { if (near(p)) { f[p * 4 + 3] = 0; stack[top2++] = p; } };
    edge.forEach(push);
    while (top2) {
      const p = stack[--top2], x = p % w;
      if (x) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < w * (h - 1)) push(p + w);
    }
  }
  clip.opaque = true;
  return true;
}

/** 似た色どうしだけの平均で、減色の粒（ディザ）をならす */
function smoothDither(f: Uint8Array, w: number, h: number): Uint8Array {
  const o = f.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (y * w + x) * 4;
    if (f[p + 3] < 128) continue;
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const q = p + (dy * w + dx) * 4;
      if (f[q + 3] < 128 || Math.abs(f[q] - f[p]) + Math.abs(f[q + 1] - f[p + 1]) + Math.abs(f[q + 2] - f[p + 2]) > 60) continue;
      r += f[q]; g += f[q + 1]; b += f[q + 2]; n++;
    }
    o[p] = r / n; o[p + 1] = g / n; o[p + 2] = b / n;
  }
  return o;
}

const pairOf = (a: number, b: number, K: number): number => (a < b ? a * K + b : b * K + a);
function nearestIn(C: number[][], l: ArrayLike<number>, i = 0): number { let k = 0, best = Infinity; for (let j = 0; j < C.length; j++) { const d = dist2(l, i, C[j], 0); if (d < best) { best = d; k = j; } } return k; }
const labAt = (f: Uint8Array, p: number): [number, number, number] => (f[p * 4 + 3] < 128 ? [100, 0, 0] : labOf(f[p * 4], f[p * 4 + 1], f[p * 4 + 2]));

/** コマごとの処理。受け持ちのコマ（own）だけを計算するので、スレッドに分けても結果は同じになる */
export class FrameStage {
  private flats: Uint8Array[] = [];
  private labs: Float32Array[] = [];
  private C: number[][] = [];
  private linked: Array<{ cc: ReturnType<typeof components>; links: Map<string, [number, number, number]> }> = [];
  private regions: Region[][] = [];
  private holes: Region[][] = [];
  constructor(private w: number, private h: number, private frames: Uint8Array[], private own: number[], private source: Source) {}

  /** 塗りが平らな画素を探す。smooth なら先にディザをならす（コマを書き換える） */
  findFlat(smooth: boolean): { flat: number; inner: number } {
    const { w, h } = this;
    let flat = 0, inner = 0;
    this.flats = this.own.map((t) => {
      const f = this.frames[t];
      if (smooth) f.set(smoothDither(smoothDither(f, w, h), w, h));
      const m = flatPixels(f, w, h);
      for (let p = 0; p < m.length; p++) { if (f[p * 4 + 3] >= 128) inner++; flat += m[p]; }
      return m;
    });
    return { flat, inner };
  }

  histogram(): { sum: Float64Array; cnt: Float64Array } {
    const sum = new Float64Array(32768 * 3), cnt = new Float64Array(32768);
    this.own.forEach((t, n) => { const f = this.frames[t], flat = this.flats[n]; for (let p = 0; p < flat.length; p++) if (flat[p]) { const r = f[p * 4], g = f[p * 4 + 1], b = f[p * 4 + 2], k = (r >> 3 << 10) | (g >> 3 << 5) | (b >> 3); sum[k * 3] += r; sum[k * 3 + 1] += g; sum[k * 3 + 2] += b; cnt[k]++; } });
    return { sum, cnt };
  }

  /** 画素に色番号を振り、なだらかな境目（濃淡の途中）の割合を色の組ごとに数える */
  label(C: number[][]): { smooth: Float64Array; edge: Float64Array } {
    const { w, h } = this, size = w * h, K = C.length;
    this.C = C;
    const code = new Int16Array(1 << 24 >> 3).fill(-1); // 7 ビットずつの色 → 一番近い番号
    const smooth = new Float64Array(K * K), edge = new Float64Array(K * K);
    this.own.forEach((t, n) => {
      const f = this.frames[t], lab = new Float32Array(size * 3).fill(0), near = new Int16Array(size), lb = new Int16Array(size), flat = this.flats[n];
      for (let p = 0; p < size; p++) {
        if (f[p * 4 + 3] < 128) { near[p] = lb[p] = -1; lab[p * 3] = 100; continue; }
        const r = f[p * 4], g = f[p * 4 + 1], b = f[p * 4 + 2], v = labOf(r, g, b), q = (r >> 1 << 14) | (g >> 1 << 7) | (b >> 1);
        lab[p * 3] = v[0]; lab[p * 3 + 1] = v[1]; lab[p * 3 + 2] = v[2];
        if (code[q] < 0) code[q] = nearestIn(C, labOf(r | 1, g | 1, b | 1)); // 先に来た色で決めると、コマの順番で結果が変わる
        near[p] = code[q];
      }
      for (let p = 0; p < size; p++) {
        if (near[p] < 0) continue;
        if (flat[p]) { lb[p] = near[p]; continue; }
        const x = p % w, y = (p / w) | 0; // 縁のにじんだ色は、すぐ隣の平らな面のどれかに寄せる
        let k = near[p], best = 900;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, ny = y + dy, q = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !flat[q]) continue;
          const d = dist2(lab, p * 3, C[near[q]], 0);
          if (d < best) { best = d; k = near[q]; }
        }
        lb[p] = k;
      }
      for (let pass = 0; pass < 2; pass++) absorbSpecks(lb, w, h);
      this.labs.push(lab);

      const cc = components(lb, w, h), links = new Map<string, [number, number, number]>();
      const see = (p: number, q: number, step: number): void => {
        const a = lb[p], b = lb[q];
        if (a === b || a < 0 || b < 0) return;
        const i = p - 2 * step, j = q + 2 * step;
        if (i < 0 || j >= size || lb[i] < 0 || lb[j] < 0) return;
        const ok = dist2(lab, i * 3, lab, j * 3) < 0.4 * dist2(C[a], 0, C[b], 0) + 4 ? 1 : 0, key = pairOf(a, b, K);
        smooth[key] += ok; edge[key]++;
        const ia = cc.id[p], ib = cc.id[q], s = ia < ib ? `${ia},${ib}` : `${ib},${ia}`, l = links.get(s);
        if (l) { l[0] += ok; l[1]++; } else links.set(s, [ok, 1, key]);
      };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; if (x > 1 && x < w - 3) see(p, p + 1, 1); if (y > 1 && y < h - 3) see(p, p + w, w); }
      this.linked.push({ cc, links });
    });
    return { smooth, edge };
  }

  /** 濃淡でつながる色の塊をまとめ、面と抜けの一覧にする */
  collect(smooth: Float64Array, edge: Float64Array): { regions: Region[][]; holes: Region[][] } {
    const { w } = this;
    this.linked.forEach(({ cc, links }, n) => {
      const up = cc.boxes.map((_, i) => i);
      const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (const [s, [ok, seen, key]] of links) {
        const prior = smooth[key] / edge[key];
        if (prior < 0.4 || (ok + 30 * prior) / (seen + 30) < 0.55) continue;
        const [a, b] = s.split(",").map(Number);
        up[root(a)] = root(b);
      }
      const groups = new Map<number, number[]>();
      cc.boxes.forEach((_, i) => { const r = root(i); const g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); });
      const rs: Region[] = [], hs: Region[] = [], lab = this.labs[n], t = this.own[n];
      for (const ids of groups.values()) {
        const bs = ids.map((i) => cc.boxes[i]), top = bs.reduce((a, b) => (b.area > a.area ? b : a));
        if (top.value < 0 && (ids.includes(cc.id[0]) || top.area < 40)) continue;
        const x = Math.min(...bs.map((b) => b.x0)), y = Math.min(...bs.map((b) => b.y0)), mw = Math.max(...bs.map((b) => b.x1)) - x + 1, mh = Math.max(...bs.map((b) => b.y1)) - y + 1;
        const d = new Uint8Array(mw * mh), set = new Set(ids), m = [0, 0, 0], tone = [0, 0, 0, 0], f = this.frames[t], flat = this.flats[n];
        let count = 0;
        for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const p = (y + j) * w + x + i; if (set.has(cc.id[p])) { d[j * mw + i] = 1; count++; for (let c = 0; c < 3; c++) m[c] += lab[p * 3 + c]; const k = flat[p] ? 1 : 0.01; for (let c = 0; c < 3; c++) tone[c] += f[p * 4 + c] * k; tone[3] += k; } }
        const mask = { x, y, w: mw, h: mh, d }, full = fillHoles(mask);
        let area = 0, cx = 0, cy = 0;
        for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) if (full.d[j * mw + i]) { area++; cx += x + i + 0.5; cy += y + j + 0.5; }
        (top.value < 0 ? hs : rs).push({ t, color: top.value, shaded: new Set(bs.map((b) => b.value)).size > 1, lab: m.map((v) => v / count) as [number, number, number], rgb: [tone[0] / tone[3], tone[1] / tone[3], tone[2] / tone[3]], mask, full, area, cx: cx / area, cy: cy / area, z: 0 });
      }
      this.regions.push(rs); this.holes.push(hs);
    });
    this.linked = [];
    return { regions: this.regions, holes: this.holes };
  }

  /** 次のコマとの色の差と、普段の姿（mid = 明るさの中央値）からの差 */
  motion(mid: Float32Array): Array<[number, number]> {
    const size = this.w * this.h, N = this.frames.length;
    const out = this.own.map((t, n): [number, number] => {
      const l = this.labs[n], next = this.frames[(t + 1) % N];
      let a = 0, b = 0;
      for (let p = 0; p < size; p += 3) { a += Math.sqrt(dist2(l, p * 3, labAt(next, p), 0)); b += Math.abs(l[p * 3] - mid[p]); }
      return [a / (size / 3), b / (size / 3)];
    });
    this.labs = [];
    return out;
  }

  /** 重なり順が決まったあとの輪郭。zs は collect が返した面の並びどおり */
  outlines(zs: number[][]): { faces: Outline[][]; holes: Array<Array<Float64Array | null>> } {
    const { w, h } = this, own = new Int32Array(w * h), low = new Int32Array(w * h);
    const faces = this.regions.map((rs, n) => {
      rs.forEach((r, i) => { r.z = zs[n][i]; });
      // 見えている部品の番号と、覆っている部品のうち一番奥の番号を画素に置く
      own.fill(-1); low.fill(1 << 30);
      for (const r of rs) {
        each(r.mask, w, (p) => { own[p] = r.z; });
        each(r.full, w, (p) => { if (r.z < low[p]) low[p] = r.z; });
      }
      return rs.map((r): Outline => {
        const fat = dilate(r.full, 3), grown: Mask = { ...fat, d: new Uint8Array(fat.d.length) };
        let total = 0, covered = 0;
        for (let y = 0; y < fat.h; y++) for (let x = 0; x < fat.w; x++) {
          const i = y * fat.w + x, px = fat.x + x, py = fat.y + y;
          if (!fat.d[i]) continue;
          total++;
          const inFull = x >= 3 && y >= 3 && x - 3 < r.full.w && y - 3 < r.full.h && r.full.d[(y - 3) * r.full.w + x - 3];
          const p = px >= 0 && py >= 0 && px < w && py < h ? py * w + px : -1;
          if (p >= 0 && low[p] < r.z) covered++;
          // 後から描く面の下へもぐらせ、境目のすき間を消す
          if (inFull || (p >= 0 && own[p] > r.z)) grown.d[i] = 1;
        }
        const raw = contour(grown), line = raw && sharpen(raw, this.source, r.t, (x, y) => { const px = Math.floor(x), py = Math.floor(y); return px >= 0 && py >= 0 && px < w && py < h && own[py * w + px] > r.z; });
        if (r.t % 3) return { line };
        let parent = -1, most = 0;
        for (const o of rs) if (o.z < r.z) { const m = overlap(o.full, fat); if (m > most || (m === most && o.z > parent)) { most = m; parent = o.z; } }
        return { line, nested: { inside: covered / total > 0.985 && parent >= 0, parent } };
      });
    });
    return { faces, holes: this.holes.map((hs) => hs.map((r) => { const c = contour(r.full); return c && sharpen(c, this.source, r.t, () => false); })) };
  }
}
export interface Outline { line: Float64Array | null; nested?: { inside: boolean; parent: number } }

function each(m: Mask, w: number, f: (p: number) => void): void {
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) f((y + m.y) * w + x + m.x);
}

function flatPixels(f: Uint8Array, w: number, h: number): Uint8Array {
  // 3x3 の最小と最大を、横 3 つ → 縦 3 つの順に求める
  const size = w * h, out = new Uint8Array(size), lo = new Uint8Array(size), hi = new Uint8Array(size);
  for (let y = 1; y < h - 1; y++) out.fill(1, y * w + 1, y * w + w - 1);
  for (let c = 0; c < 4; c++) {
    for (let y = 0; y < h; y++) for (let x = 1, q = (y * w + 1) * 4 + c, p = y * w + 1; x < w - 1; x++, q += 4, p++) {
      const a = f[q - 4], b = f[q], d = f[q + 4];
      lo[p] = a < b ? (a < d ? a : d) : b < d ? b : d; hi[p] = a > b ? (a > d ? a : d) : b > d ? b : d;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1, p = y * w + 1; x < w - 1; x++, p++) {
      if (!out[p]) continue;
      const a = lo[p - w], b = lo[p], d = lo[p + w], l = a < b ? (a < d ? a : d) : b < d ? b : d;
      if (c === 3) { if (l < 128) out[p] = 0; continue; }
      const u = hi[p - w], v = hi[p], z = hi[p + w];
      if ((u > v ? (u > z ? u : z) : v > z ? v : z) - l >= 14) out[p] = 0;
    }
  }
  return out;
}

/** 平らな画素の色から、色の一覧を作る */
export function palette(sum: Float64Array, cnt: Float64Array): { C: number[][]; rgb: number[][] } {
  const total = cnt.reduce((a, b) => a + b, 0);
  const used = [...cnt.keys()].filter((k) => cnt[k] > 0).sort((a, b) => cnt[b] - cnt[a]);
  const binLab = used.map((k) => toLab(Math.round(sum[k * 3] / cnt[k]), Math.round(sum[k * 3 + 1] / cnt[k]), Math.round(sum[k * 3 + 2] / cnt[k])));
  const binRgb = used.map((k) => [sum[k * 3] / cnt[k], sum[k * 3 + 1] / cnt[k], sum[k * 3 + 2] / cnt[k]]);
  let C: number[][] = [];
  for (let i = 0; i < used.length && C.length < 48; i++) {
    if (cnt[used[i]] < Math.max(40, total * 0.0002)) break;
    if (C.every((c) => dist2(binLab[i], 0, c, 0) > 7.5 ** 2)) C.push([...binLab[i]]);
  }
  if (!C.length) C = [[0, 0, 0]];
  let rgb: number[][] = [];
  for (let it = 0; it < 7; it++) {
    const acc = C.map(() => [0, 0, 0, 0, 0, 0, 0]);
    binLab.forEach((l, i) => { const a = acc[nearestIn(C, l)], n = cnt[used[i]]; for (let c = 0; c < 3; c++) { a[c] += l[c] * n; a[c + 3] += binRgb[i][c] * n; } a[6] += n; });
    C = C.map((c, k) => (acc[k][6] ? acc[k].slice(0, 3).map((v) => v / acc[k][6]) : c));
    rgb = acc.map((a, k) => (a[6] ? a.slice(3, 6).map((v) => v / a[6]) : rgb[k] ?? [0, 0, 0]));
  }
  return { C, rgb };
}

/** 明るさの中央値（3 画素おき） */
export function usualLight(frames: Uint8Array[], size: number): Float32Array {
  const step = Math.max(1, Math.floor(frames.length / 15)), some = frames.filter((_, t) => t % step === 0), mid = new Float32Array(size), buf = new Float32Array(some.length);
  for (let p = 0; p < size; p += 3) { some.forEach((f, i) => { buf[i] = labAt(f, p)[0]; }); mid[p] = median(buf); }
  return mid;
}

function absorbSpecks(v: Int16Array, w: number, h: number): void {
  const { id, boxes } = components(v, w, h);
  const small = boxes.map((b, i) => ({ ...b, i })).filter((b) => b.area < (b.value >= 0 ? 16 : 30)).sort((a, b) => a.area - b.area);
  for (const b of small) {
    const votes = new Map<number, number>();
    for (let y = Math.max(0, b.y0 - 1); y <= Math.min(h - 1, b.y1 + 1); y++) for (let x = Math.max(0, b.x0 - 1); x <= Math.min(w - 1, b.x1 + 1); x++) {
      const p = y * w + x;
      if (id[p] === b.i) continue;
      let touch = false;
      for (let dy = -1; dy <= 1 && !touch; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && id[ny * w + nx] === b.i) { touch = true; break; } }
      if (touch) votes.set(v[p], (votes.get(v[p]) ?? 0) + 1);
    }
    let best = b.value, n = 0;
    for (const [k, c] of votes) if (c > n) { n = c; best = k; }
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (id[y * w + x] === b.i) v[y * w + x] = best;
  }
}
