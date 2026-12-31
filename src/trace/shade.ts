// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// なだらかな色の移り変わりを、直線か円のグラデーション 1 つに当てはめる
import type { Region } from "./regions.js";

export interface Shade {
  type: "linear" | "radial";
  start: { x: number; y: number }; // 部品の座標
  end: { x: number; y: number };
  stops: Array<{ position: number; rgb: [number, number, number] }>;
}

const BINS = 5;

export function fitShade(tr: Region[], frames: Uint8Array[], w: number, local: (x: number, y: number, i: number) => [number, number]): Shade | undefined {
  // 数コマから画素を集め、部品の座標にそろえる
  const pick = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => Math.floor(f * tr.length)), s: number[][] = [];
  for (const n of new Set(pick)) {
    const r = tr[n], f = frames[r.t], step = Math.max(1, Math.floor(Math.sqrt(r.area / 400)));
    for (let y = 1; y < r.mask.h - 1; y += step) for (let x = 1; x < r.mask.w - 1; x += step) {
      const i = y * r.mask.w + x;
      if (!r.mask.d[i] || !r.mask.d[i - 1] || !r.mask.d[i + 1] || !r.mask.d[i - r.mask.w] || !r.mask.d[i + r.mask.w]) continue;
      const p = ((y + r.mask.y) * w + x + r.mask.x) * 4;
      s.push([...local(x + r.mask.x + 0.5, y + r.mask.y + 0.5, n), f[p], f[p + 1], f[p + 2]]);
    }
  }
  if (s.length < 30) return undefined;
  const fit = (value: (p: number[]) => number): { error: number; lo: number; hi: number; colors: Array<[number, number, number]> } => {
    const v = s.map(value), sorted = [...v].sort((a, b) => a - b), lo = sorted[Math.floor(v.length * 0.01)], hi = Math.max(lo + 1, sorted[Math.floor((v.length - 1) * 0.99)]);
    const bins = Array.from({ length: BINS }, () => [0, 0, 0, 0]);
    // 区間の両端に重みを分けて平均し、端の色が内側へ寄るのを抑える
    v.forEach((q, i) => { const u = Math.max(0, Math.min(1, (q - lo) / (hi - lo))) * (BINS - 1), k = Math.round(u), g = Math.max(0.02, 1 - 2.4 * Math.abs(u - k)); const b = bins[k]; b[0] += s[i][2] * g; b[1] += s[i][3] * g; b[2] += s[i][4] * g; b[3] += g; });
    const colors: Array<[number, number, number]> = [];
    bins.forEach((b, k) => { colors[k] = b[3] ? [b[0] / b[3], b[1] / b[3], b[2] / b[3]] : [NaN, NaN, NaN]; });
    for (let k = 0; k < BINS; k++) if (Number.isNaN(colors[k][0])) colors[k] = colors.slice(0, k).reverse().find((c) => !Number.isNaN(c[0])) ?? colors.slice(k).find((c) => !Number.isNaN(c[0]))!;
    let error = 0;
    v.forEach((q, i) => { const u = Math.max(0, Math.min(1, (q - lo) / (hi - lo))) * (BINS - 1), k = Math.min(BINS - 2, Math.floor(u)), f = u - k; for (let c = 0; c < 3; c++) error += (colors[k][c] * (1 - f) + colors[k + 1][c] * f - s[i][2 + c]) ** 2; });
    return { error: error / s.length, lo, hi, colors };
  };
  let line = { ...fit((p) => p[0]), angle: 0 };
  for (let a = 7.5; a < 180; a += 7.5) { const c = Math.cos((a * Math.PI) / 180), n = Math.sin((a * Math.PI) / 180), f = fit((p) => p[0] * c + p[1] * n); if (f.error < line.error) line = { ...f, angle: (a * Math.PI) / 180 }; }
  const xs = s.map((p) => p[0]), ys = s.map((p) => p[1]), bx = [Math.min(...xs), Math.max(...xs)], by = [Math.min(...ys), Math.max(...ys)];
  let round = { ...fit((p) => Math.hypot(p[0], p[1])), x: 0, y: 0 };
  for (let span = 1, n = 0; n < 2; n++, span /= 4) {
    const ox = round.x, oy = round.y;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const x = ox + ((bx[1] - bx[0]) / 4) * i * span, y = oy + ((by[1] - by[0]) / 4) * j * span, f = fit((p) => Math.hypot(p[0] - x, p[1] - y));
      if (f.error < round.error) round = { ...f, x, y };
    }
  }
  const useRound = round.error < line.error * 0.8, f = useRound ? round : line;
  const at = (v: number): { x: number; y: number } => (useRound ? { x: round.x + v, y: round.y } : { x: Math.cos(line.angle) * v, y: Math.sin(line.angle) * v });
  // 円は中心から測るので、段の位置を 0..hi に置き直す
  const pos = (k: number): number => (useRound ? (f.lo + ((f.hi - f.lo) * k) / (BINS - 1)) / f.hi : k / (BINS - 1));
  let stops = f.colors.map((rgb, k) => ({ position: Math.round(pos(k) * 1000) / 1000, rgb }));
  for (let k = stops.length - 2; k > 0; k--) { // 直線で結べる段は省く
    const a = stops[k - 1], b = stops[k + 1], u = (stops[k].position - a.position) / (b.position - a.position);
    if (stops[k].rgb.every((v, c) => Math.abs(a.rgb[c] + (b.rgb[c] - a.rgb[c]) * u - v) < 5)) stops = stops.filter((_, i) => i !== k);
  }
  return { type: useRound ? "radial" : "linear", start: useRound ? at(0) : at(f.lo), end: at(f.hi), stops };
}
