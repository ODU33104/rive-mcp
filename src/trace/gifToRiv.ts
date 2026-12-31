// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// GIF → 触れて編集できる .riv。返す前に公式ランタイムで描いて元の絵と比べ、崩れていれば断る
import type { RiveHost } from "../riveHost.js";
import { decodePng } from "../differential/png.js";
import { optimizeRiv } from "../rivOptimize.js";
import { createRiv } from "../rivWriter.js";
import { decodeGif } from "./gifDecode.js";
import { quantile } from "./raster.js";
import { removeFlatBackground, type Clip } from "./regions.js";
import { HardToTrace, traceClip, type Trace } from "./trace.js";
import { buildTraceScene, type TraceScene } from "./traceScene.js";

const MAX_SIDE = 512;
const MIN_SIDE = 320; // これより小さい絵は、輪郭が画素の段になるので広げてから追う
const MAX_FRAMES = 120;
/** 絵の面積のうち、色がはっきり違ってよい割合（%） */
export const MEAN_LIMIT = 6;
export const WORST_LIMIT = 15;

export interface Match { mean: number; worst: number; worstFrame: number }
export interface GifToRivResult {
  bytes: Uint8Array;
  trace: Trace;
  built: TraceScene;
  match: Match;
  source: { width: number; height: number; frames: number; seconds: number };
  clip: Clip;
}
/** この絵は向かない、という断り。reason は利用者にそのまま見せる */
export class UnsuitableArtwork extends Error {
  constructor(readonly reason: string, readonly match?: Match) { super(reason); }
}

/** コマの長さがまちまちでも同じ間隔に並べ直し、多すぎるコマと大きすぎる絵を減らす */
export function normalizeClip(bytes: Uint8Array): { clip: Clip; fps: number; source: GifToRivResult["source"]; slack: number } {
  const g = decodeGif(bytes), total = g.delaysMs.reduce((a, b) => a + b, 0);
  const sorted = [...g.delaysMs].sort((a, b) => a - b), base = sorted[sorted.length >> 1];
  const count = Math.max(1, Math.min(MAX_FRAMES, Math.round(total / base))), step = total / count;
  const picked: Uint8Array[] = [];
  for (let i = 0, k = 0, end = g.delaysMs[0]; i < count; i++) {
    const t = (i + 0.5) * step;
    while (t >= end && k < g.frames.length - 1) end += g.delaysMs[++k];
    picked.push(g.frames[k]);
  }
  const side = Math.max(g.width, g.height), scale = side < MIN_SIDE ? Math.min(6, MIN_SIDE / side) : Math.min(1, MAX_SIDE / side), resize = scale > 1 ? enlarge : shrink, w = Math.max(1, Math.round(g.width * scale)), h = Math.max(1, Math.round(g.height * scale));
  const cache = new Map<Uint8Array, Uint8Array>();
  const frames = picked.map((f) => (scale === 1 ? f.slice() : (cache.get(f) ?? cache.set(f, resize(f, g.width, g.height, w, h)).get(f)!).slice()));
  return { clip: { width: w, height: h, frames, ...(scale > 1 ? { source: { width: g.width, height: g.height, frames: picked } } : {}) }, fps: 1000 / step, source: { width: g.width, height: g.height, frames: g.frames.length, seconds: Math.round(total) / 1000 }, slack: scale > 1 ? Math.ceil(scale / 2) : 0 };
}

const apart = (a: number, b: number): number => Math.max(Math.abs((a & 255) - (b & 255)), Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)));
/**
 * 小さい絵を広げる。色を混ぜて広げると、縁に元の絵に無い色の帯ができて別の面になってしまう。
 * 周りの画素の投票で 1 色を選び、元からある縁の中間色は、両側の色へ混ざり具合のぶんだけ票を分ける。
 */
function enlarge(f: Uint8Array, W: number, H: number, w: number, h: number): Uint8Array {
  const CLEAR = 1 << 24, SAME = 40, R = 2, n = W * H, px = new Int32Array(n), other = new Int32Array(n), share = new Float32Array(n).fill(1), calm = new Uint8Array(n);
  for (let i = 0; i < n; i++) px[i] = f[i * 4 + 3] >= 128 ? f[i * 4] | (f[i * 4 + 1] << 8) | (f[i * 4 + 2] << 16) : CLEAR;
  const far = (a: number, b: number): number => (a === b ? 0 : a === CLEAR || b === CLEAR ? 255 : apart(a, b)), first = px.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, p = px[i];
    if (p === CLEAR) continue;
    let best = 14;
    for (const d of [1, W, W + 1, W - 1]) {
      const a = px[i - d], b = px[i + d];
      if (a === CLEAR || b === CLEAR || apart(a, b) <= SAME || apart(a, p) < 8 || apart(b, p) < 8) continue;
      let up = 0, down = 0, miss = 0;
      for (const s of [0, 8, 16]) { const A = (a >> s) & 255, B = (b >> s) & 255, P = (p >> s) & 255; up += (P - B) * (A - B); down += (A - B) ** 2; }
      const k = up / down;
      if (k <= 0.05 || k >= 0.95) continue;
      for (const s of [0, 8, 16]) { const A = (a >> s) & 255, B = (b >> s) & 255; miss = Math.max(miss, Math.abs(B + (A - B) * k - ((p >> s) & 255))); }
      if (miss < best) { best = miss; first[i] = a; other[i] = b; share[i] = k; }
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let same = 1;
    for (let v = Math.max(0, y - R); same && v <= Math.min(H - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(W - 1, x + R); u++) if (px[v * W + u] !== px[y * W + x]) { same = 0; break; }
    calm[y * W + x] = same;
  }
  const o = new Uint8Array(w * h * 4), color = new Int32Array(64), votes = new Float64Array(64);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = ((x + 0.5) * W) / w - 0.5, v = ((y + 0.5) * H) / h - 0.5, cx = Math.max(0, Math.min(W - 1, Math.round(u))), cy = Math.max(0, Math.min(H - 1, Math.round(v))), i = (y * w + x) * 4;
    if (calm[cy * W + cx]) { const p = px[cy * W + cx]; if (p !== CLEAR) { o[i] = p & 255; o[i + 1] = (p >> 8) & 255; o[i + 2] = (p >> 16) & 255; o[i + 3] = 255; } continue; }
    let m = 0;
    const vote = (c: number, k: number): void => { for (let q = 0; q < m; q++) if (color[q] === c) { votes[q] += k; return; } color[m] = c; votes[m++] = k; };
    for (let b = cy - R; b <= cy + R; b++) for (let a = cx - R; a <= cx + R; a++) {
      const j = Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a)), k = Math.exp(-2 * ((a - u) ** 2 + (b - v) ** 2)); // σ = 0.5 画素
      vote(first[j], k * share[j]);
      if (share[j] < 1) vote(other[j], k * (1 - share[j]));
    }
    let win = 0, most = -1;
    for (let q = 0; q < m; q++) { let sum = 0; for (let r = 0; r < m; r++) if (far(color[q], color[r]) <= SAME) sum += votes[r]; if (sum > most) { most = sum; win = color[q]; } }
    if (win === CLEAR) continue;
    let R0 = 0, G0 = 0, B0 = 0;
    for (let q = 0; q < m; q++) if (far(color[q], win) <= SAME) { R0 += (color[q] & 255) * votes[q]; G0 += ((color[q] >> 8) & 255) * votes[q]; B0 += ((color[q] >> 16) & 255) * votes[q]; }
    o[i] = R0 / most; o[i + 1] = G0 / most; o[i + 2] = B0 / most; o[i + 3] = 255;
  }
  return o;
}
function shrink(f: Uint8Array, W: number, H: number, w: number, h: number): Uint8Array {
  const o = new Uint8Array(w * h * 4), sx = W / w, sy = H / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = [0, 0, 0, 0];
    let area = 0;
    for (let v = Math.floor(y * sy); v < Math.min(H, Math.ceil((y + 1) * sy)); v++) {
      const wy = Math.min(v + 1, (y + 1) * sy) - Math.max(v, y * sy);
      for (let u = Math.floor(x * sx); u < Math.min(W, Math.ceil((x + 1) * sx)); u++) {
        const a = wy * (Math.min(u + 1, (x + 1) * sx) - Math.max(u, x * sx)), i = (v * W + u) * 4, q = (a * f[i + 3]) / 255;
        s[0] += f[i] * q; s[1] += f[i + 1] * q; s[2] += f[i + 2] * q; s[3] += q; area += a;
      }
    }
    const i = (y * w + x) * 4;
    if (s[3] / area >= 0.5) { o[i] = s[0] / s[3]; o[i + 1] = s[1] / s[3]; o[i + 2] = s[2] / s[3]; o[i + 3] = 255; }
  }
  return o;
}

/**
 * 待機と反応を公式ランタイムで描き、元のコマと画素で比べる。
 * slack は広げた絵のためのもの。元の 1 画素を数画素に広げると縁の位置は半画素ぶん決まらないので、
 * その範囲に互いの色があれば同じとみなす。両側から確かめるので、細い線が消えたときは違いとして残る。
 */
export async function compareWithSource(host: Pick<RiveHost, "renderFrames">, bytes: Uint8Array, clip: Clip, fps: number, built: TraceScene, keep?: (t: number, rgba: Buffer, width: number) => void, slack = 0): Promise<Match> {
  const N = clip.frames.length, { from, to, whole } = built.idle, seen = new Map<number, { art: number; off: number }>();
  const width = Math.ceil(clip.width + built.pad * 2), pad = built.pad;
  const runs = [{ animation: "idle", start: from, count: whole ? N : to - from + 1 }, ...(built.reactFrames ? [{ animation: "react", start: to, count: built.reactFrames }] : [])];
  await Promise.all(runs.map(async (run) => {
    // PNG は可逆で、生の画素より受け渡しが速い。目盛りは整数の fps なので、コマの時刻はそこから出す
    const r = await host.renderFrames(Buffer.from(bytes), { animation: run.animation, frameCount: run.count, fps: built.fps / 3, width, format: "png", background: "#ffffff" });
    r.frames.forEach((data, i) => {
      const t = (run.start + i) % N, a = decodePng(Buffer.from(data, "base64")).rgba, b = clip.frames[t];
      let art = 0, off = 0;
      const nearby = (x: number, y: number): boolean => {
        const p = ((y + pad) * r.width + x + pad) * 4, q = (y * clip.width + x) * 4;
        let mine = false, theirs = false;
        for (let v = Math.max(0, y - slack); v <= Math.min(clip.height - 1, y + slack); v++) for (let u = Math.max(0, x - slack); u <= Math.min(clip.width - 1, x + slack); u++) {
          const P = ((v + pad) * r.width + u + pad) * 4, Q = (v * clip.width + u) * 4;
          let m = 0, o = 0;
          for (let c = 0; c < 3; c++) { m = Math.max(m, Math.abs(a[p + c] - (b[Q + 3] >= 128 ? b[Q + c] : 255))); o = Math.max(o, Math.abs((b[q + 3] >= 128 ? b[q + c] : 255) - a[P + c])); }
          mine ||= m <= 40; theirs ||= o <= 40;
          if (mine && theirs) return true;
        }
        return false;
      };
      for (let y = 0; y < clip.height; y++) for (let x = 0; x < clip.width; x++) {
        const p = ((y + pad) * r.width + x + pad) * 4, q = (y * clip.width + x) * 4, solid = b[q + 3] >= 128;
        let drawn = false, d = 0;
        for (let c = 0; c < 3; c++) { const s = solid ? b[q + c] : 255; if (s < 250 || a[p + c] < 250) drawn = true; d = Math.max(d, Math.abs(s - a[p + c])); }
        if (drawn || solid) { art++; if (d > 40 && !(slack && nearby(x, y))) off++; }
      }
      seen.set(t, { art, off });
      keep?.(t, a, r.width);
    });
  }));
  // 絵がほとんど出ていないコマは、数画素の差で跳ね上がらないよう大きく写っているコマの面積の 1/4 を下限にする
  const full = quantile([...seen.values()].map((v) => v.art), 0.9), l = [...seen].map(([t, v]): [number, number] => [t, (v.off / Math.max(1, v.art, full / 4)) * 100]), worst = l.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { mean: rd(l.reduce((a, b) => a + b[1], 0) / l.length), worst: rd(worst[1]), worstFrame: worst[0] };
}
const rd = (v: number): number => Math.round(v * 100) / 100;

export async function gifToRiv(host: Pick<RiveHost, "renderFrames"> & Partial<Pick<RiveHost, "getPage">>, gif: Uint8Array, options: { name?: string; idleSeconds?: { from: number; to: number }; force?: boolean; keep?: (t: number, rgba: Buffer, width: number) => void } = {}): Promise<GifToRivResult> {
  const { clip, fps, source, slack } = normalizeClip(gif);
  if (clip.frames.length < 2) throw new UnsuitableArtwork("it has only one frame, so there is no motion to bring over");
  const last = clip.frames.length - 1, idle = options.idleSeconds && { from: Math.max(0, Math.round(options.idleSeconds.from * fps)), to: Math.min(last, Math.round(options.idleSeconds.to * fps)) };
  if (idle && !(idle.from < idle.to)) throw new Error(`The idle part must start before it ends and lie inside the GIF (0-${source.seconds} s)`);
  removeFlatBackground(clip);
  // 見比べに使うブラウザの起動は、輪郭を取っている間に済ませる（失敗は見比べのときに伝わる）
  void host.getPage?.().catch(() => undefined);
  let trace: Trace;
  try { trace = await traceClip(clip, fps); } catch (e) { if (e instanceof HardToTrace) throw new UnsuitableArtwork(e.message); throw e; }
  if (!trace.parts.length) throw new UnsuitableArtwork("no shape stays on screen long enough to follow");
  const built = buildTraceScene(trace, options.name ?? "Traced", idle);
  const bytes = optimizeRiv(createRiv(built.scene).bytes, { tolerance: 0.0004, removeUnreferenced: false }).bytes;
  const match = await compareWithSource(host, bytes, clip, fps, built, options.keep, slack);
  if (!options.force && (match.mean > MEAN_LIMIT || match.worst > WORST_LIMIT)) throw new UnsuitableArtwork(`the result does not look close enough to the original (on average ${match.mean}% of the artwork has clearly different colors, ${match.worst}% in the worst frame)`, match);
  return { bytes, trace, built, match, source, clip };
}
