// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 面の境目を追った線を、元の画素の中間色から割り出した本当の縁の位置へ動かす

/** 縁を読むための元のコマ。scale は元の 1 画素が輪郭の座標で何画素か、x・y は元の絵の左上がある場所 */
export interface Source { frames: Uint8Array[]; width: number; height: number; scaleX: number; scaleY: number; x: number; y: number; opaque: boolean }

const REACH = 1.75, STEP = 0.25; // 元の画素で数えた、縁の両側へ見に行く距離と刻み
const NEEDED = 48; // 両側の色がこれより近い境目は読めない
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

function reader(s: Source, t: number): (x: number, y: number, o: Float64Array, at: number) => void {
  const f = s.frames[t], { width: W, height: H } = s;
  return (x, y, o, at) => {
    const u = clamp((x - s.x) / s.scaleX - 0.5, 0, W - 1), v = clamp((y - s.y) / s.scaleY - 0.5, 0, H - 1), x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    o[at] = o[at + 1] = o[at + 2] = o[at + 3] = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const p = (Math.min(H - 1, y0 + j) * W + Math.min(W - 1, x0 + i)) * 4, a = s.opaque ? 1 : f[p + 3] / 255, k = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * a;
      o[at] += f[p] * k; o[at + 1] += f[p + 1] * k; o[at + 2] += f[p + 2] * k; o[at + 3] += 255 * k;
    }
  };
}

/**
 * c は面積が正になる向きの閉曲線。hidden は、他の面の下へもぐらせた（縁ではない）場所で true を返す。
 * 内側の色の割合を法線に沿って足し合わせると縁の位置が出る。別の色が混ざる場所は隣の点にならう。
 */
export function sharpen(c: Float64Array, source: Source, t: number, hidden: (x: number, y: number) => boolean): Float64Array {
  const n = c.length / 2, read = reader(source, t), unit = Math.min(source.scaleX, source.scaleY), M = Math.round((2 * REACH) / STEP) + 1, S = new Float64Array(M * 4);
  const move = new Float64Array(n), known = new Uint8Array(n), nx = new Float64Array(n), ny = new Float64Array(n), under = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = ((i + n - 2) % n) * 2, b = ((i + 2) % n) * 2, dx = c[b] - c[a], dy = c[b + 1] - c[a + 1], l = Math.hypot(dx, dy) + 1e-9, x = c[i * 2], y = c[i * 2 + 1];
    nx[i] = dy / l; ny[i] = -dx / l;
    if (hidden(x - nx[i], y - ny[i])) { under[i] = 1; continue; }
    for (let k = 0; k < M; k++) { const d = (k * STEP - REACH) * unit; read(x + nx[i] * d, y + ny[i] * d, S, k * 4); }
    const E = (M - 1) * 4;
    let size = 0;
    for (let q = 0; q < 4; q++) size += (S[q] - S[E + q]) ** 2;
    if (size < NEEDED * NEEDED) continue;
    let sum = 0, clean = true;
    for (let k = 0; k < M && clean; k++) {
      let dot = 0, miss = 0;
      for (let q = 0; q < 4; q++) dot += (S[k * 4 + q] - S[E + q]) * (S[q] - S[E + q]);
      const f = dot / size;
      for (let q = 0; q < 4; q++) miss = Math.max(miss, Math.abs(S[E + q] + (S[q] - S[E + q]) * f - S[k * 4 + q]));
      if (miss > Math.max(24, Math.sqrt(size) * 0.18) || f < -0.2 || f > 1.2) clean = false;
      sum += clamp(f, 0, 1) * (k === 0 || k === M - 1 ? 0.5 : 1);
    }
    const d = sum * STEP - REACH;
    if (clean && Math.abs(d) < 1.1) { move[i] = d * unit; known[i] = 1; }
  }
  // 読めなかった点は、近くの読めた点の動きを受け継ぐ
  const near = Math.max(3, Math.round(3 * unit)), filled = move.slice();
  for (let i = 0; i < n; i++) if (!known[i] && !under[i]) {
    let s = 0, w = 1;
    for (let d = -near; d <= near; d++) { const j = (((i + d) % n) + n) % n; if (known[j]) { const k = 1 / Math.abs(d); s += move[j] * k; w += k; } }
    filled[i] = s / w;
  }
  const p = c.slice();
  for (let i = 0; i < n; i++) { p[i * 2] += nx[i] * filled[i]; p[i * 2 + 1] += ny[i] * filled[i]; }
  return calm(p, 1.1 * unit, 0.3 * unit);
}

/** 線に沿ってならす。小さな丸が縮まないよう縮んだぶんを戻し、角が丸まらないよう動かす量を limit までにする */
function calm(c: Float64Array, sigma: number, limit: number): Float64Array {
  const n = c.length / 2, len = new Float64Array(n), k = 1 / (2 * sigma * sigma);
  let total = 0;
  for (let i = 0; i < n; i++) { const j = ((i + 1) % n) * 2; total += len[i] = Math.hypot(c[j] - c[i * 2], c[j + 1] - c[i * 2 + 1]); }
  const far = Math.min(2.5 * sigma, total / 4);
  const blur = (p: Float64Array): Float64Array => {
    const o = new Float64Array(p.length);
    for (let i = 0; i < n; i++) {
      let w = (len[i] + len[(i + n - 1) % n]) / 2 + 1e-6, x = p[i * 2] * w, y = p[i * 2 + 1] * w;
      for (const step of [1, n - 1]) for (let j = i, d = 0; ;) {
        d += step === 1 ? len[j] : len[(j + n - 1) % n];
        if (d > far) break;
        j = (j + step) % n;
        const g = Math.exp(-d * d * k) * ((len[j] + len[(j + n - 1) % n]) / 2 + 1e-6);
        x += p[j * 2] * g; y += p[j * 2 + 1] * g; w += g;
      }
      o[i * 2] = x / w; o[i * 2 + 1] = y / w;
    }
    return o;
  };
  const once = blur(c), twice = blur(once), o = new Float64Array(c.length);
  for (let i = 0; i < c.length; i += 2) {
    const dx = 2 * once[i] - twice[i] - c[i], dy = 2 * once[i + 1] - twice[i + 1] - c[i + 1], s = Math.min(1, limit / (Math.hypot(dx, dy) + 1e-9));
    o[i] = c[i] + dx * s; o[i + 1] = c[i + 1] + dy * s;
  }
  return o;
}
