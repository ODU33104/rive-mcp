// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 輪郭を拾うための画素処理。マスクは外接矩形ぶんだけを持つ。

export interface Mask { x: number; y: number; w: number; h: number; d: Uint8Array }

export function quantile(values: ArrayLike<number>, q: number): number {
  const v = Float64Array.from(values).sort();
  if (!v.length) return 0;
  const i = (v.length - 1) * q, lo = Math.floor(i);
  return v[lo] + (v[Math.min(v.length - 1, lo + 1)] - v[lo]) * (i - lo);
}
export const median = (v: ArrayLike<number>): number => quantile(v, 0.5);

/** 同じ値が上下左右につながった塊に番号を振る */
export function components(v: Int16Array, w: number, h: number): { id: Int32Array; boxes: Array<{ value: number; area: number; x0: number; y0: number; x1: number; y1: number }> } {
  const id = new Int32Array(w * h).fill(-1), stack = new Int32Array(w * h);
  const boxes: Array<{ value: number; area: number; x0: number; y0: number; x1: number; y1: number }> = [];
  for (let s = 0; s < id.length; s++) {
    if (id[s] >= 0) continue;
    const value = v[s], n = boxes.length, b = { value, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
    let top = 0;
    stack[top++] = s; id[s] = n;
    while (top) {
      const p = stack[--top], x = p % w, y = (p / w) | 0;
      b.area++;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      if (x > 0 && id[p - 1] < 0 && v[p - 1] === value) { id[p - 1] = n; stack[top++] = p - 1; }
      if (x < w - 1 && id[p + 1] < 0 && v[p + 1] === value) { id[p + 1] = n; stack[top++] = p + 1; }
      if (y > 0 && id[p - w] < 0 && v[p - w] === value) { id[p - w] = n; stack[top++] = p - w; }
      if (y < h - 1 && id[p + w] < 0 && v[p + w] === value) { id[p + w] = n; stack[top++] = p + w; }
    }
    boxes.push(b);
  }
  return { id, boxes };
}

/** 内側の抜けを全部ふさぐ */
export function fillHoles(m: Mask): Mask {
  const W = m.w + 2, H = m.h + 2, out = new Uint8Array(W * H), stack = [0];
  out[0] = 1;
  while (stack.length) {
    const p = stack.pop()!, x = p % W, y = (p / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx && dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx;
      if (out[q] || (nx > 0 && ny > 0 && nx <= m.w && ny <= m.h && m.d[(ny - 1) * m.w + nx - 1])) continue;
      out[q] = 1; stack.push(q);
    }
  }
  const d = new Uint8Array(m.w * m.h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) d[y * m.w + x] = out[(y + 1) * W + x + 1] ? 0 : 1;
  return { ...m, d };
}

/** 四角い筆で r 画素太らせる（外接矩形も広がる） */
export function dilate(m: Mask, r: number): Mask {
  const w = m.w + 2 * r, h = m.h + 2 * r, tmp = new Uint8Array(w * m.h), d = new Uint8Array(w * h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) tmp.fill(1, y * w + x, y * w + x + 2 * r + 1);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < w; x++) if (tmp[y * w + x]) for (let k = 0; k <= 2 * r; k++) d[(y + k) * w + x] = 1;
  return { x: m.x - r, y: m.y - r, w, h, d };
}

/** マスクの縁を画素より細かい精度で拾った閉曲線（x,y の並び・面積が正になる向き）。最も大きい輪だけ返す */
export function contour(m: Mask): Float64Array | null {
  let area = 0;
  for (const v of m.d) area += v;
  const pad = 4, w = m.w + 2 * pad, h = m.h + 2 * pad, sigma = area < 150 ? 0.6 : 0.9;
  const kernel = Array.from({ length: 7 }, (_, i) => Math.exp(-((i - 3) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b);
  const a = new Float32Array(w * h), g = new Float32Array(w * h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) for (let k = 0; k < 7; k++) a[(y + pad) * w + x + pad + k - 3] += kernel[k] / sum;
  for (let y = pad; y < h - pad; y++) for (let x = 0; x < w; x++) { const v = a[y * w + x]; if (v) for (let k = 0; k < 7; k++) g[(y + k - 3) * w + x] += (v * kernel[k]) / sum; }
  // マーチングスクエア。辺の番号 = 画素*2（横）/ 画素*2+1（縦）
  const nextOf = new Map<number, number>();
  const on = (x: number, y: number): boolean => g[y * w + x] > 0.5;
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const c = (on(x, y) ? 1 : 0) | (on(x + 1, y) ? 2 : 0) | (on(x + 1, y + 1) ? 4 : 0) | (on(x, y + 1) ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const p = y * w + x, T = p * 2, B = (p + w) * 2, L = p * 2 + 1, R = (p + 1) * 2 + 1;
    const link = (s: number, e: number): void => { nextOf.set(s, e); };
    switch (c) { // 内側を進行方向の右に見る
      case 1: link(L, T); break; case 2: link(T, R); break; case 3: link(L, R); break; case 4: link(R, B); break;
      case 5: link(L, T); link(R, B); break; case 6: link(T, B); break; case 7: link(L, B); break; case 8: link(B, L); break;
      case 9: link(B, T); break; case 10: link(T, R); link(B, L); break; case 11: link(B, R); break; case 12: link(R, L); break;
      case 13: link(R, T); break; case 14: link(T, L); break;
    }
  }
  let best: Float64Array | null = null, bestArea = 0;
  while (nextOf.size) {
    const start = nextOf.keys().next().value as number, pts: number[] = [];
    let e: number | undefined = start;
    while (e !== undefined && nextOf.has(e)) {
      const p = e >> 1, x = p % w, y = (p / w) | 0, v = g[p], u = e & 1 ? g[p + w] : g[p + 1], f = (0.5 - v) / (u - v);
      pts.push(x + (e & 1 ? 0 : f) + 0.5 - pad + m.x, y + (e & 1 ? f : 0) + 0.5 - pad + m.y);
      const n: number = nextOf.get(e)!;
      nextOf.delete(e);
      e = n;
    }
    const c = Float64Array.from(pts), s = Math.abs(signedArea(c));
    if (s > bestArea) { bestArea = s; best = c; }
  }
  if (!best || best.length < 16) return null;
  const n = best.length / 2, out = new Float64Array(best.length);
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) out[i * 2 + k] = (best[((i + n - 1) % n) * 2 + k] + 4 * best[i * 2 + k] + best[((i + 1) % n) * 2 + k]) / 6;
  return signedArea(out) > 0 ? out : reversed(out);
}

export function signedArea(c: Float64Array): number {
  let a = 0;
  for (let i = 0, n = c.length; i < n; i += 2) { const j = (i + 2) % n; a += c[i] * c[j + 1] - c[j] * c[i + 1]; }
  return a / 2;
}
export function reversed(c: Float64Array): Float64Array {
  const o = new Float64Array(c.length), n = c.length / 2;
  for (let i = 0; i < n; i++) { o[i * 2] = c[(n - 1 - i) * 2]; o[i * 2 + 1] = c[(n - 1 - i) * 2 + 1]; }
  return o;
}
export function perimeter(c: Float64Array): number {
  let s = 0;
  for (let i = 0, n = c.length; i < n; i += 2) { const j = (i + 2) % n; s += Math.hypot(c[j] - c[i], c[j + 1] - c[i + 1]); }
  return s;
}

/** 多角形を画素の中心で塗る（偶奇） */
export function rasterize(c: Float64Array, x0: number, y0: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h), n = c.length, xs: number[] = [];
  for (let y = 0; y < h; y++) {
    const cy = y0 + y + 0.5;
    xs.length = 0;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, ay = c[i + 1], by = c[j + 1];
      if (ay <= cy === by <= cy) continue;
      xs.push(c[i] + ((cy - ay) / (by - ay)) * (c[j] - c[i]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - x0 - 0.5)), b = Math.min(w - 1, Math.floor(xs[k + 1] - x0 - 0.5));
      for (let x = a; x <= b; x++) out[y * w + x] = 1;
    }
  }
  return out;
}

/** r 半径の四角が丸ごと入る場所があるか（細い食い違いを無視するため） */
export function hasThickSpot(d: Uint8Array, w: number, h: number, size: number): boolean {
  const run = new Uint16Array(w); // 正方形の最大辺（動的計画）
  for (let y = 0; y < h; y++) {
    let diag = 0;
    for (let x = 0; x < w; x++) {
      const up = run[x];
      run[x] = d[y * w + x] ? 1 + Math.min(up, diag, x ? run[x - 1] : 0) : 0;
      if (run[x] >= size) return true;
      diag = up;
    }
  }
  return false;
}

/** a を (dx, dy) ずらしたときに b と重なる画素の数 */
export function overlap(a: Mask, b: Mask, dx = 0, dy = 0): number {
  const ax = a.x + dx, ay = a.y + dy;
  const x0 = Math.max(ax, b.x), x1 = Math.min(ax + a.w, b.x + b.w), y0 = Math.max(ay, b.y), y1 = Math.min(ay + a.h, b.y + b.h);
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += a.d[(y - ay) * a.w + x - ax] & b.d[(y - b.y) * b.w + x - b.x];
  return n;
}
