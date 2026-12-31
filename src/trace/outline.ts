// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 1 本の追跡の輪郭列を、全コマで頂点数が同じベジェ曲線に直す。頂点が対応しているので、そのままキーフレームになる。
import { hasThickSpot, median, perimeter, quantile, rasterize } from "./raster.js";

/** [コマ, 値] の折れ線 */
export type Curve = Array<[number, number]>;
export interface VertexCurves { x: Curve; y: Curve; outRotation: Curve; outDistance: Curve; inRotation: Curve; inDistance: Curve }

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export function resample(c: Float64Array, n: number): Float64Array {
  const m = c.length / 2, out = new Float64Array(n * 2), total = perimeter(c);
  let i = 0, at = 0, len = Math.hypot(c[2 % (2 * m)] - c[0], c[3 % (2 * m)] - c[1]);
  for (let k = 0; k < n; k++) {
    const s = (total * k) / n;
    while (at + len < s && i < m - 1) { at += len; i++; const j = (i + 1) % m; len = Math.hypot(c[j * 2] - c[i * 2], c[j * 2 + 1] - c[i * 2 + 1]); }
    const j = (i + 1) % m, f = len ? (s - at) / len : 0;
    out[k * 2] = c[i * 2] + (c[j * 2] - c[i * 2]) * f; out[k * 2 + 1] = c[i * 2 + 1] + (c[j * 2 + 1] - c[i * 2 + 1]) * f;
  }
  return out;
}

function normals(p: Float64Array): Float64Array {
  const n = p.length / 2, o = new Float64Array(p.length);
  for (let i = 0; i < n; i++) {
    const a = ((i + n - 1) % n) * 2, b = ((i + 1) % n) * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) + 1e-9;
    o[i * 2] = dx / l; o[i * 2 + 1] = dy / l;
  }
  return o;
}
function mean(p: Float64Array): [number, number] {
  let x = 0, y = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; }
  return [(2 * x) / p.length, (2 * y) / p.length];
}

/** 前のコマの点 P が、次のコマの輪郭 c のどこへ行ったか（一周の対応を動的計画で解く） */
export function follow(P: Float64Array, c: Float64Array): Float64Array {
  const K = P.length / 2, R = 4, M = K * R, Q = resample(c, M), per = perimeter(c) / K;
  const [px, py] = mean(P), [qx, qy] = mean(Q), P0 = new Float64Array(P.length);
  for (let i = 0; i < K; i++) { P0[i * 2] = P[i * 2] - px + qx; P0[i * 2 + 1] = P[i * 2 + 1] - py + qy; }
  const nP = normals(P0), nQ = normals(Q), turn = Math.max(9, (per * 3) ** 2);
  const cost = (i: number, m: number): number => (P0[i * 2] - Q[m * 2]) ** 2 + (P0[i * 2 + 1] - Q[m * 2 + 1]) ** 2 + (1 - nP[i * 2] * nQ[m * 2] - nP[i * 2 + 1] * nQ[m * 2 + 1]) * turn;
  let s0 = 0, best = Infinity;
  for (let s = 0; s < M; s++) {
    let sum = 0;
    for (let i = 0; i < K && sum < best; i++) sum += cost(i, (i * R + s) % M);
    if (sum < best) { best = sum; s0 = s; }
  }
  const B = Math.min(Math.floor(M / 3), 40), nO = 2 * B + 1, lam = (0.7 * per * per) / (R * R), LO = -3, HI = 8;
  let D = new Float64Array(nO).fill(1e12), E = new Float64Array(nO);
  const back = new Int8Array(K * nO), pos = (i: number, o: number): number => (((i * R + s0 + o - B) % M) + M) % M;
  D[B] = cost(0, pos(0, B));
  for (let i = 1; i < K; i++) {
    for (let o = 0; o < nO; o++) {
      let v = 1e13, k = 0;
      for (let st = Math.max(LO, o - nO + 1); st <= HI && st <= o; st++) { const d = D[o - st] + lam * st * st; if (d < v) { v = d; k = st; } }
      back[i * nO + o] = k;
      E[o] = v < 1e12 ? v + cost(i, pos(i, o)) : 1e12;
    }
    [D, E] = [E, D];
  }
  let j = B, low = Infinity;
  for (let o = 0; o < nO; o++) { const off = o - B; if (off >= R * 2) break; const v = D[o] + lam * off * off; if (v < low) { low = v; j = o; } }
  const out = new Float64Array(P.length);
  for (let i = K - 1; i >= 0; i--) { const m = pos(i, j); out[i * 2] = Q[m * 2]; out[i * 2 + 1] = Q[m * 2 + 1]; j -= back[i * nO + j]; }
  return out;
}

/** 重なりや分離で形が急に変わるコマを境に、列を分ける */
export function splitByShape(cs: Float64Array[]): Array<{ start: number; points: Float64Array[] }> {
  const K = Math.round(clamp(median(cs.map(perimeter)) / 2.2, 20, 260));
  const out: Array<{ start: number; points: Float64Array[] }> = [];
  let P = [resample(cs[0], K)], start = 0, hist: number[] = [];
  for (let t = 1; t < cs.length; t++) {
    const prev = P[P.length - 1], q = follow(prev, cs[t]), n = q.length / 2;
    const dx = Float64Array.from({ length: n }, (_, i) => q[i * 2] - prev[i * 2]), dy = Float64Array.from({ length: n }, (_, i) => q[i * 2 + 1] - prev[i * 2 + 1]);
    const mx = median(dx), my = median(dy), j = quantile(dx.map((v, i) => Math.hypot(v - mx, dy[i] - my)), 0.97);
    const base = hist.length ? median(hist.slice(-4)) : j;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < cs[t].length; i += 2) { x0 = Math.min(x0, cs[t][i]); x1 = Math.max(x1, cs[t][i]); y0 = Math.min(y0, cs[t][i + 1]); y1 = Math.max(y1, cs[t][i + 1]); }
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
    const w = Math.ceil(x1) - x0 + 2, h = Math.ceil(y1) - y0 + 2, a = rasterize(q, x0, y0, w, h), b = rasterize(cs[t], x0, y0, w, h);
    for (let i = 0; i < a.length; i++) a[i] ^= b[i];
    if (j > Math.max(9, 2.6 * base + 5) || hasThickSpot(a, w, h, 5)) { out.push({ start, points: P }); P = [resample(cs[t], K)]; start = t; hist = []; }
    else { P.push(q); hist.push(j); }
  }
  out.push({ start, points: P });
  return out;
}

/** 時間方向のふるえ取り。動かす量は 0.6px まで */
export function steady(P: Float64Array[]): Float64Array[] {
  const n = P.length, at = (t: number): Float64Array => P[clamp(t, 0, n - 1)];
  if (n < 7) return P;
  return P.map((p, t) => {
    const [a, b, d, e] = [at(t - 2), at(t - 1), at(t + 1), at(t + 2)], o = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 2) {
      const f = (k: number): number => (-3 * a[k] + 12 * b[k] + 17 * p[k] + 12 * d[k] - 3 * e[k]) / 35 - p[k];
      const dx = f(i), dy = f(i + 1), s = Math.min(1, 0.6 / (Math.hypot(dx, dy) + 1e-9));
      o[i] = p[i] + dx * s; o[i + 1] = p[i + 1] + dy * s;
    }
    return o;
  });
}

/** 折れ線へ間引く。誤差は tol 以内 */
export function thin(v: ArrayLike<number>, tol: number): Curve {
  const n = v.length;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); }
  if (hi - lo <= tol * 1.2) return [[0, median(v)]];
  const keep = new Set([0, n - 1]), todo = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let worst = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const e = Math.abs(v[a] + ((v[b] - v[a]) * (i - a)) / (b - a) - v[i]); if (e > worst) { worst = e; at = i; } }
    if (at >= 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b).map((i) => [i, v[i]]);
}
export function unwrap(v: Float64Array): Float64Array {
  const o = v.slice();
  for (let i = 1; i < o.length; i++) o[i] = o[i - 1] + ((((v[i] - v[i - 1] + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return o;
}

interface Piece { ox: Float64Array; oy: Float64Array; a: Float64Array; nx: Float64Array; ny: Float64Array; b: Float64Array; error: Float64Array; count: number }

/** コマごとの点列 G（各 K 点）に、全コマ共通の節でベジェを当てる */
export function fitCurves(G: Float64Array[], maxError = 0.75, maxKnots = 48): VertexCurves[] {
  const N = G.length, K = G[0].length / 2, deg = 180 / Math.PI;
  const unit = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y) + 1e-9; return [x / l, y / l]; };
  const dir = (p: Float64Array, i: number, j: number): [number, number] => { i = ((i % K) + K) % K; j = ((j % K) + K) % K; return unit(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); };
  const angle = (a: [number, number], b: [number, number]): number => Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)) * deg;
  const tangent = (p: Float64Array, i: number, out: boolean): [number, number] => {
    const a = dir(p, i, i + 2), b = dir(p, i - 2, i), w = clamp((angle(a, b) - 30) / 25, 0, 1), m = unit(a[0] + b[0], a[1] + b[1]), s = out ? a : b;
    const [x, y] = unit(m[0] * (1 - w) + s[0] * w, m[1] * (1 - w) + s[1] * w);
    return out ? [x, y] : [-x, -y];
  };
  const fit = (i: number, j: number): Piece => {
    const n = (((j - i) % K) + K) % K || K, r: Piece = { ox: new Float64Array(N), oy: new Float64Array(N), a: new Float64Array(N), nx: new Float64Array(N), ny: new Float64Array(N), b: new Float64Array(N), error: new Float64Array(N * (n + 1)), count: n };
    const u = new Float64Array(n + 1), X = new Float64Array(n + 1), Y = new Float64Array(n + 1);
    for (let t = 0; t < N; t++) {
      const p = G[t], [ox, oy] = tangent(p, i, true), [nx, ny] = tangent(p, j % K, false);
      for (let k = 0; k <= n; k++) { const q = ((i + k) % K) * 2; X[k] = p[q]; Y[k] = p[q + 1]; u[k] = k ? u[k - 1] + Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1]) : 0; }
      const arc = u[n];
      for (let k = 0; k <= n; k++) u[k] /= arc + 1e-9;
      const dot = ox * nx + oy * ny, g = 0.002 * n;
      let a = arc / 3, b = arc / 3;
      for (let it = 0; it < 3; it++) {
        let c11 = g, c12 = 0, c22 = g, x1 = (g * arc) / 3, x2 = (g * arc) / 3;
        for (let k = 0; k <= n; k++) {
          const v = u[k], w = 1 - v, b1 = 3 * v * w * w, b2 = 3 * v * v * w, h0 = w * w * w + b1, h3 = v * v * v + b2;
          const rx = X[k] - X[0] * h0 - X[n] * h3, ry = Y[k] - Y[0] * h0 - Y[n] * h3;
          c11 += b1 * b1; c12 += b1 * b2 * dot; c22 += b2 * b2; x1 += b1 * (ox * rx + oy * ry); x2 += b2 * (nx * rx + ny * ry);
        }
        const det = c11 * c22 - c12 * c12;
        a = clamp((x1 * c22 - x2 * c12) / det, 0, arc * 0.9); b = clamp((c11 * x2 - c12 * x1) / det, 0, arc * 0.9);
        const q1x = X[0] + ox * a, q1y = Y[0] + oy * a, q2x = X[n] + nx * b, q2y = Y[n] + ny * b;
        for (let k = 0; k <= n; k++) {
          const v = u[k], w = 1 - v, B0 = w * w * w, B1 = 3 * v * w * w, B2 = 3 * v * v * w, B3 = v * v * v;
          const ex = X[0] * B0 + q1x * B1 + q2x * B2 + X[n] * B3 - X[k], ey = Y[0] * B0 + q1y * B1 + q2y * B2 + Y[n] * B3 - Y[k];
          if (it === 2) { r.error[t * (n + 1) + k] = Math.hypot(ex, ey); continue; }
          if (k === 0 || k === n) continue;
          const dx = 3 * (w * w * (q1x - X[0]) + 2 * v * w * (q2x - q1x) + v * v * (X[n] - q2x)), dy = 3 * (w * w * (q1y - Y[0]) + 2 * v * w * (q2y - q1y) + v * v * (Y[n] - q2y));
          u[k] = clamp(v - (ex * dx + ey * dy) / (dx * dx + dy * dy + 1e-6), 0, 1);
        }
      }
      r.ox[t] = ox; r.oy[t] = oy; r.nx[t] = nx; r.ny[t] = ny; r.a[t] = a; r.b[t] = b;
    }
    return r;
  };
  const turning = Float64Array.from({ length: K }, (_, i) => median(G.map((p) => angle(dir(p, i, i + 3), dir(p, i - 3, i)))));
  let knots: number[] = [];
  for (let i = 0; i < K; i++) {
    if (turning[i] <= 50) continue;
    let top = true;
    for (let d = -3; d <= 3; d++) if (turning[(i + d + K) % K] > turning[i]) top = false;
    if (top && (!knots.length || i - knots[knots.length - 1] > 2)) knots.push(i);
  }
  const base = knots[0] ?? 0;
  if (knots.length < 3) knots = [...new Set([...knots, base, (base + Math.floor(K / 3)) % K, (base + Math.floor((2 * K) / 3)) % K])].sort((a, b) => a - b);
  const cache = new Map<number, { p: Piece; worst: number; at: number }>();
  const piece = (i: number, j: number): { p: Piece; worst: number; at: number } => {
    let c = cache.get(i * K + j);
    if (!c) {
      const p = fit(i, j), n = p.count + 1, tops = new Float64Array(N);
      for (let t = 0; t < N; t++) for (let k = 0; k < n; k++) tops[t] = Math.max(tops[t], p.error[t * n + k]);
      let at = 0, most = -1;
      for (let k = 0; k < n; k++) { const q = quantile(Float64Array.from({ length: N }, (_, t) => p.error[t * n + k]), 0.9); if (q > most) { most = q; at = k; } }
      cache.set(i * K + j, c = { p, worst: quantile(tops, 0.95), at });
    }
    return c;
  };
  while (knots.length < maxKnots) {
    let pick: { from: number; c: { p: Piece; worst: number; at: number } } | null = null;
    knots.forEach((i, q) => { const c = piece(i, knots[(q + 1) % knots.length]); if (c.p.count >= 5 && (!pick || c.worst > pick.c.worst)) pick = { from: i, c }; });
    const p = pick as { from: number; c: { p: Piece; worst: number; at: number } } | null;
    if (!p || p.c.worst < maxError) break;
    knots = [...new Set([...knots, (p.from + clamp(p.c.at, 2, p.c.p.count - 2)) % K])].sort((a, b) => a - b);
  }
  const pieces = knots.map((i, q) => piece(i, knots[(q + 1) % knots.length]).p);
  const turn = (y: Float64Array, x: Float64Array, len: Float64Array): Curve => thin(unwrap(y.map((v, t) => Math.atan2(v, x[t]))).map((v) => v * deg), Math.max(1, (0.35 * deg) / Math.max(2, Math.max(...len))));
  return knots.map((i, q) => {
    const s = pieces[q], e = pieces[(q + pieces.length - 1) % pieces.length];
    return {
      x: thin(G.map((p) => p[i * 2]), 0.3), y: thin(G.map((p) => p[i * 2 + 1]), 0.3),
      outRotation: turn(s.oy, s.ox, s.a), outDistance: thin(s.a, 0.45), inRotation: turn(e.ny, e.nx, e.b), inDistance: thin(e.b, 0.45),
    };
  });
}
