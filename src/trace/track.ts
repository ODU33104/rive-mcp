// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 隣り合うコマで同じ面を結び、1 本の追跡にする。
import type { Region } from "./regions.js";
import { overlap } from "./raster.js";

const NO = 1e6;
/** 割り当て問題（行ごとに列を 1 つ）。戻り値は行 → 列 */
export function assign(cost: number[][]): number[] {
  const n = cost.length, m = cost[0]?.length ?? 0;
  if (!n || !m) return new Array(n).fill(-1);
  if (n > m) {
    const back = assign(Array.from({ length: m }, (_, j) => cost.map((r) => r[j]))), out = new Array(n).fill(-1);
    back.forEach((i, j) => { if (i >= 0) out[i] = j; });
    return out;
  }
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1), p = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < min[j]) { min[j] = c; way[j] = j0; }
        if (min[j] < delta) { delta = min[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
      j0 = j1;
    } while (p[j0]);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

export function track(regions: Region[][]): Region[][] {
  const all: Region[][] = [];
  let live: Region[][] = [];
  for (const now of regions) {
    const cost = live.map((tr) => {
      const a = tr[tr.length - 1], b0 = tr[tr.length - 2], px = a.cx + (b0 ? a.cx - b0.cx : 0), py = a.cy + (b0 ? a.cy - b0.cy : 0);
      return now.map((b) => {
        const ratio = b.area / a.area;
        if (ratio <= 0.45 || ratio >= 2.2) return NO;
        const tone = Math.hypot(a.lab[0] - b.lab[0], a.lab[1] - b.lab[1], a.lab[2] - b.lab[2]);
        // 色がだんだん変わる面は、形と場所がほぼ同じときだけ同じ部品とみなす
        const drift = a.color !== b.color && !((a.shaded || b.shaded) && tone < 14);
        if (drift && tone > 32) return NO;
        const d = Math.hypot(px - b.cx, py - b.cy);
        if (d > Math.max(45, Math.sqrt(a.area) * 0.8)) return NO;
        const i = overlap(a.full, b.full, Math.round(b.cx - a.cx), Math.round(b.cy - a.cy));
        const same = i / (a.area + b.area - i);
        return drift && same < 0.55 ? NO : 1 - same + d / 80 + (drift ? 0.2 : 0);
      });
    });
    const used = new Set<number>(), next: Region[][] = [];
    assign(cost).forEach((j, i) => { if (j >= 0 && cost[i][j] < 0.95) { live[i].push(now[j]); used.add(j); next.push(live[i]); } });
    now.forEach((r, j) => { if (!used.has(j)) { const tr = [r]; all.push(tr); next.push(tr); } });
    live = next;
  }
  return all;
}
