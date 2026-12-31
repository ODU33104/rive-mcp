// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 部品の一覧 → 触れる場面。待機・タップの反応・視線・ばらす・色替えを付ける
import type { SceneSpec } from "../rivWriter.js";
import type { Curve } from "./outline.js";
import { median, quantile } from "./raster.js";
import { hex, toLab } from "./regions.js";
import type { Trace, TracedPart } from "./trace.js";

type Shape = NonNullable<SceneSpec["shapes"]>[number];
type Animation = NonNullable<SceneSpec["animations"]>[number];
type Track = Animation["tracks"][number];
type Key = Track["keyframes"][number];

/** 1 コマを何目盛りに割るか */
const TICKS = 3;

export interface IdleWindow { from: number; to: number; whole: boolean }
export interface TraceScene {
  scene: SceneSpec;
  idle: IdleWindow;
  pad: number;
  fps: number;
  reactFrames: number; // 0 = タップで再生する動きは無い（ずっと動いている絵）
  pieces: Array<{ id: string; color: string; x: number; y: number; depth: number; shapes: string[] }>;
  colors: Array<{ property: string; color: string; share: number }>;
}

/** 動きが静かで、普段の姿に近い区間を選ぶ。無ければ全体を待機にする */
export function pickIdle(tr: Pick<Trace, "motion" | "fromMedian" | "frames">): IdleWindow {
  const N = tr.frames, whole: IdleWindow = { from: 0, to: N, whole: true }, busy = quantile(tr.motion, 0.9);
  const LEN = Math.max(6, Math.round(N * 0.08));
  if (N < 24 || busy <= 0) return whole;
  const calm = busy * 0.4, usual = median(tr.fromMedian) * 1.25 + 0.3;
  let best = whole, top = -Infinity;
  for (let a = 0; a + LEN < N; a++) {
    let away = 0;
    for (let b = a; b < N; b++) {
      if (tr.fromMedian[b] > usual) break;
      away += tr.fromMedian[b];
      const n = b - a;
      if (n >= LEN) {
        const score = Math.min(n, 45) - (6 * away) / (n + 1) / (usual + 1e-6);
        if (score > top) { top = score; best = { from: a, to: b, whole: false }; }
      }
      if (tr.motion[b] > calm) break;
    }
  }
  // 静かな区間を除いた残りに、見せ場になる動きが要る
  return best.whole || N - (best.to - best.from) < 8 ? whole : best;
}

const at = (c: Curve, f: number): number => {
  if (f <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (f <= c[i][0]) { const [a, u] = c[i - 1], [b, v] = c[i]; return u + ((v - u) * (f - a)) / (b - a); }
  return c[c.length - 1][1];
};
const tintAt = (l: NonNullable<TracedPart["tint"]>, f: number): number[] => [0, 1, 2].map((c) => at(l.map(([t, v]) => [t, v[c]]), f));
const rd = (v: number, k = 100): number => Math.round(v * k) / k;

export function buildTraceScene(tr: Trace, name: string, window?: { from: number; to: number }): TraceScene {
  const N = tr.frames, w = tr.width, h = tr.height, u = Math.max(w, h) / 512, pad = Math.ceil(44 * u);
  const idle = window ? { ...window, whole: false } : pickIdle(tr), r0 = idle.whole ? 0 : idle.from, r1 = idle.to;
  const L = idle.whole ? 0 : (r0 - r1 + N) % N || N, FPS = Math.max(1, Math.round(tr.fps * TICKS));
  const CX = w / 2, CY = h * 0.95;
  const reaction: Track[] = [], calm: Track[] = [], shapes: Shape[] = [], look: Record<"L" | "R" | "U" | "D", Array<[string, string, number]>> = { L: [], R: [], U: [], D: [] }, burst: Array<[string, string, number]> = [];
  const groups: NonNullable<SceneSpec["groups"]> = [{ id: "body", x: CX + pad, y: CY + pad }, { id: "squash", parent: "body", x: 0, y: 0 }, { id: "tilt", parent: "squash", x: 0, y: 0 }];

  // 同じ部品のまとまりごとに、ばらす用と視線用の入れ物を作る
  const sets = new Map<number, { depth: number; area: number; x: number; y: number; n: number; color: number; shapes: string[] }>();
  for (const p of tr.parts) {
    const s = sets.get(p.track) ?? { depth: p.depth, area: 0, x: 0, y: 0, n: 0, color: p.color, shapes: [] }, n = p.end - p.start + 1;
    s.x += at(p.x, r0 - p.start) * n; s.y += at(p.y, r0 - p.start) * n; s.n += n; s.area = Math.max(s.area, p.area);
    sets.set(p.track, s);
  }
  const all = [...sets.values()], main = all.reduce((a, s) => (s.area > a.area ? s : a));
  for (const [k, s] of sets) {
    groups.push({ id: `piece${k}`, parent: "tilt", x: 0, y: 0 }, { id: `look${k}`, parent: `piece${k}`, x: 0, y: 0 });
    const d = s.depth ? (10 + 3 * (Math.min(2, s.depth) - 1)) * u : 0;
    if (d) { look.L.push([`look${k}`, "x", -d]); look.R.push([`look${k}`, "x", d]); look.U.push([`look${k}`, "y", -d * 0.8]); look.D.push([`look${k}`, "y", d * 0.8]); }
    if (s !== main) burst.push([`piece${k}`, "x", (s.x / s.n - main.x / main.n) * 0.45], [`piece${k}`, "y", (s.y / s.n - main.y / main.n) * 0.45 - 10 * u * s.depth]);
  }
  look.L.push(["tilt", "x", -13 * u], ["tilt", "rotation", -4]); look.R.push(["tilt", "x", 13 * u], ["tilt", "rotation", 4]);
  look.U.push(["tilt", "y", -9 * u]); look.D.push(["tilt", "y", 9 * u]);
  burst.push(["tilt", "scaleX", 0.72], ["tilt", "scaleY", 0.72], ["tilt", "y", -70 * u]);

  // 色: よく見える順に color0, color1 …。濃淡の面は段ごとに shade0 …
  const seen = new Map<number, number>();
  for (const p of tr.parts) if (!p.shade && !p.tint) seen.set(p.color, (seen.get(p.color) ?? 0) + p.area * (p.end - p.start + 1));
  const total = [...seen.values()].reduce((a, b) => a + b, 0) || 1;
  const flat = new Map([...seen].sort((a, b) => b[1] - a[1]).map(([c, v], i) => [c, { property: `color${i}`, color: tr.colors[c], share: v / total }]));
  const shades: Array<{ track: number; property: string; color: string; lab: number[] }> = [];
  const shadeProperty = (track: number, rgb: [number, number, number]): string => {
    const lab = toLab(...(rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))) as [number, number, number]));
    const near = shades.find((s) => s.track === track && Math.hypot(s.lab[0] - lab[0], s.lab[1] - lab[1], s.lab[2] - lab[2]) < 4);
    if (near) return near.property;
    shades.push({ track, property: `shade${shades.length}`, color: hex(rgb), lab });
    return shades[shades.length - 1].property;
  };

  const count = new Map<number, number>();
  const alive = (p: TracedPart, f: number): boolean => f >= p.start && f <= p.end;
  // 部品が入れ替わるコマ。その 1 コマ手前からは全部品を止め、同じ瞬間に次の姿へ切り替える。
  // 動かし続けると、形の違う部品どうしの境目がコマの間でずれ、隙間が見える
  const swap = Array.from({ length: N }, (_, f) => tr.parts.some((p) => alive(p, f) !== alive(p, (f + N - 1) % N)));
  for (const p of tr.parts) {
    const seg = count.get(p.track) ?? 0, id = `part${p.track}${seg ? `_${seg}` : ""}`, len = p.end - p.start;
    count.set(p.track, seg + 1); sets.get(p.track)!.shapes.push(id);
    const here = (c: Curve, f: number): number => at(c, Math.max(0, Math.min(len, f - p.start)));
    const add = (target: string, property: string, c: Curve, off = 0, k = 100): void => {
      if (c.length < 2) return;
      // 回り続ける部品は、つなぎ目で逆回りしないよう角度を足す
      const turn = /otation/.test(property) && !p.start && p.end === N - 1 ? 360 * Math.round((at(c, N - 1) - at(c, 0)) / 360) : 0;
      // ごくわずかしか動かない部品は、止めなくても隙間にならない（キーを増やさない）
      const jumps = (f: number): boolean => Math.abs(here(c, f) - here(c, (f + N - 1) % N)) > (k > 100 ? 0.002 : /otation/.test(property) ? 0.1 : 0.4);
      const tidy = (keys: Key[]): Key[] => keys.filter((q, n) => n === 0 || n === keys.length - 1 || q.value !== keys[n - 1].value || (q.value !== keys[n + 1].value && keys[n + 1].easing !== "hold"));
      const keys = (from: number, span: number): Key[] => {
        const own = c.map(([f]) => f + p.start), marks = [p.start, p.end, 0, N - 1, ...swap.flatMap((v, f) => (v && jumps(f) ? [f, (f + N - 1) % N] : []))];
        const fs = [...new Set([0, span, ...[...own, ...marks].flatMap((f) => [f - from, f - from + N])])].filter((f) => f >= 0 && f <= span).sort((a, b) => a - b);
        return tidy(fs.flatMap((f): Key[] => {
          const value = rd(here(c, (f + from) % N) + (f + from >= N ? turn : 0) + off, k), end = f === span && idle.whole;
          if (!f || !swap[(f + from) % N] || !jumps((f + from) % N)) return [{ frame: f * TICKS, value, easing: "linear" }];
          return end ? [{ frame: f * TICKS, value, easing: "hold" }] : [{ frame: f * TICKS - 1, value, easing: "hold" }, { frame: f * TICKS, value, easing: "linear" }];
        }));
      };
      const still = (l: Key[]): Key[] => (l.every((q) => Math.abs((q.value as number) - (l[0].value as number)) < (k > 100 ? 0.002 : 0.05)) ? l.slice(0, 1) : l);
      if (L) reaction.push({ target, property, keyframes: keys(r1, L) } as Track);
      calm.push({ target, property, keyframes: still(keys(r0, idle.whole ? N : r1 - r0)) } as Track);
    };
    const points = (vs: TracedPart["vertices"]): NonNullable<Shape["points"]> => vs.map((v) => ({ x: rd(here(v.x, r0)), y: rd(here(v.y, r0)), cubic: { rotation: rd(here(v.outRotation, r0)), outDistance: rd(here(v.outDistance, r0)), inRotation: rd(here(v.inRotation, r0)), inDistance: rd(here(v.inDistance, r0)) } }));
    const color = flat.get(p.color);
    shapes.push({
      id, type: "polygon", parent: `look${p.track}`, x: rd(here(p.x, r0) - CX), y: rd(here(p.y, r0) - CY), closed: true,
      rotation: p.rotation ? here(p.rotation, r0) : 0, scaleX: p.scale ? here(p.scale, r0) : 1, scaleY: p.scale ? here(p.scale, r0) : 1, opacity: alive(p, r0) ? 1 : 0,
      fill: p.shade
        ? { gradient: { type: p.shade.type, start: p.shade.start, end: p.shade.end, stops: p.shade.stops.map((s) => ({ color: hex(s.rgb), position: s.position, bind: { source: shadeProperty(p.track, s.rgb) } })) } }
        : p.tint ? { color: hex(tintAt(p.tint, r0 - p.start)) } : { color: color!.color, bind: { source: color!.property } },
      ...(p.holes.length ? { subpaths: [p.vertices, ...p.holes.map((q) => q.vertices)].map((v) => ({ closed: true, points: points(v) })) } : { points: points(p.vertices) }),
    } as Shape);
    if (p.tint) {
      const tint = p.tint, keys = (from: number, span: number): Key[] => [...new Set([0, span, ...tint.flatMap(([f]) => [f + p.start - from, f + p.start - from + N])])].filter((f) => f >= 0 && f <= span).sort((a, b) => a - b).map((f) => ({ frame: f * TICKS, color: hex(tintAt(tint, ((f + from) % N) - p.start)), easing: "linear" as const }));
      if (L) reaction.push({ target: id, property: "fillColor", keyframes: keys(r1, L) } as Track);
      calm.push({ target: id, property: "fillColor", keyframes: keys(r0, idle.whole ? N : r1 - r0) } as Track);
    }
    add(id, "x", p.x, -CX); add(id, "y", p.y, -CY);
    if (p.rotation) add(id, "rotation", p.rotation);
    if (p.scale) { add(id, "scaleX", p.scale, 0, 1000); add(id, "scaleY", p.scale, 0, 1000); }
    [p.vertices, ...p.holes.map((q) => q.vertices)].forEach((vs, sub) => vs.forEach((v, i) => { for (const [property, c] of Object.entries(v) as Array<[string, Curve]>) add(`${id}#p${sub}_${i}`, property, c); }));
    const shown = (from: number, span: number): Key[] => {
      const on = Array.from({ length: span + 1 }, (_, f) => (alive(p, (f + from) % N) ? 1 : 0));
      // 切り替えはコマの 1 目盛り手前（コマの時刻ちょうどを描いたときに、必ず次の姿になっている）
      return on.map((v, f) => ({ frame: f === span && idle.whole ? f * TICKS : Math.max(0, f * TICKS - 1), value: v, easing: "hold" as const })).filter((_, f) => f === 0 || on[f] !== on[f - 1]);
    };
    if (len < N - 1) {
      if (L) reaction.push({ target: id, property: "opacity", keyframes: shown(r1, L) } as Track);
      calm.push({ target: id, property: "opacity", keyframes: shown(r0, idle.whole ? N : r1 - r0) } as Track);
    }
  }

  const pose = (n: string, l: Array<[string, string, number]>): Animation => ({ name: n, fps: 60, duration: 1, loop: "oneShot", tracks: l.map(([target, property, v]) => ({ target, property, keyframes: [{ frame: 0, value: rd(v) }] })) }) as Animation;
  const zero = (n: string, l: Array<[string, string, number]>): Animation => pose(n, l.map(([t, q]) => [t, q, q.startsWith("scale") ? 1 : 0]));
  const breathe = { name: "breathe", fps: 60, duration: 168, loop: "loop", tracks: [["scaleY", 1.018], ["scaleX", 0.992]].map(([property, v]) => ({ target: "body", property, keyframes: [{ frame: 0, value: 1 }, { frame: 84, value: v, easing: "ease-in-out" }, { frame: 168, value: 1, easing: "ease-in-out" }] })) } as Animation;
  const press = { name: "press", fps: 60, duration: 26, loop: "oneShot", tracks: ([["scaleX", 1.07, 0.97], ["scaleY", 0.91, 1.04]] as const).map(([property, a, b]) => ({ target: "squash", property, keyframes: [{ frame: 0, value: 1 }, { frame: 5, value: a, easing: "ease-out" }, { frame: 14, value: b, easing: "ease-in-out" }, { frame: 26, value: 1, easing: "ease-in-out" }] })) } as Animation;
  const follow = (n: string, input: string): object => ({ name: n, states: [{ name: n, blend1d: { input, animations: [{ animation: `${n}-low`, value: -100 }, { animation: `${n}-center`, value: 0 }, { animation: `${n}-high`, value: 100 }] } }], transitions: [{ from: "entry", to: n }] });
  shapes.push({ id: "hit", type: "ellipse", x: CX + pad, y: h / 2 + pad, width: w * 0.94, height: h * 0.94, fill: { color: "#00000000" } } as Shape);
  const colors = [...flat.values(), ...shades.map((s) => ({ property: s.property, color: s.color, share: 0 }))];
  // 混ぜながら移ると、入れ替わる部品が半透明で重なって見える。反応の終わりは待機の始まりと同じ姿なので、そのまま切り替える
  const clipLayer = L
    ? { name: "clip", states: [{ name: "idle", animation: "idle" }, { name: "react", animation: "react" }], transitions: [{ from: "entry", to: "idle" }, { from: "idle", to: "react", condition: { input: "tap" } }, { from: "react", to: "idle", exitTimeMs: Math.round((L * TICKS * 1000) / FPS) }] }
    : { name: "clip", states: [{ name: "idle", animation: "idle" }], transitions: [{ from: "entry", to: "idle" }] };
  const scene = {
    artboard: { name, width: Math.ceil(w + pad * 2), height: Math.ceil(h + pad * 2) }, groups, shapes,
    viewModels: [{ name: "Look", properties: colors.map((c) => ({ name: c.property, type: "color" })) }],
    viewModelInstances: [{ name: "default", viewModel: "Look", values: Object.fromEntries(colors.map((c) => [c.property, c.color])) }], viewModel: "Look",
    animations: [
      { name: "idle", fps: FPS, duration: Math.max(1, (idle.whole ? N : r1 - r0) * TICKS), loop: idle.whole ? "loop" : "pingPong", tracks: calm },
      ...(L ? [{ name: "react", fps: FPS, duration: L * TICKS, loop: "oneShot", tracks: reaction }] : []),
      breathe, press, pose("lookX-low", look.L), zero("lookX-center", look.L), pose("lookX-high", look.R), pose("lookY-low", look.U), zero("lookY-center", look.U), pose("lookY-high", look.D),
      pose("rest", [["squash", "scaleX", 1], ["squash", "scaleY", 1]]), zero("together", burst), pose("apart", burst),
    ],
    stateMachine: {
      name: "main", inputs: [{ name: "tap", type: "trigger" }, { name: "lookX", type: "number", initial: 0 }, { name: "lookY", type: "number", initial: 0 }, { name: "apart", type: "bool", initial: false }],
      layers: [
        clipLayer, { name: "breathe", states: [{ name: "breathe", animation: "breathe" }], transitions: [{ from: "entry", to: "breathe" }] },
        follow("lookX", "lookX"), follow("lookY", "lookY"),
        { name: "press", states: [{ name: "rest", animation: "rest" }, { name: "press", animation: "press" }], transitions: [{ from: "entry", to: "rest" }, { from: "rest", to: "press", condition: { input: "tap" } }, { from: "press", to: "rest", exitTimeMs: 433 }] },
        { name: "apart", states: [{ name: "together", animation: "together" }, { name: "apart", animation: "apart" }], transitions: [{ from: "entry", to: "together" }, { from: "together", to: "apart", durationMs: 700, easing: "ease-out-back", condition: { input: "apart", value: true } }, { from: "apart", to: "together", durationMs: 500, easing: "ease-in-out", condition: { input: "apart", value: false } }] },
      ],
      listeners: [{ target: "hit", type: "down", actions: [{ input: "tap" }] }],
    },
  } as unknown as SceneSpec;
  return {
    scene, idle, pad, fps: FPS, reactFrames: L, colors,
    pieces: [...sets].map(([k, s]) => ({ id: `piece${k}`, color: tr.colors[s.color], x: Math.round(s.x / s.n + pad), y: Math.round(s.y / s.n + pad), depth: s.depth, shapes: s.shapes })),
  };
}
