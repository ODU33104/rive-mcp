// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Shared drawing and motion parts for the buddy characters; see LICENSE and AGENTS.md.
//
// Conventions: y grows downward and the "rig" group sits on the ground line, so everything
// is authored with y = 0 at the feet and negative y going up. Motion is authored as one
// value per 60 fps frame (Samples), combined freely, then fitted to as few keys as possible.
import type { GroupSpec, KeyframeSpec, SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";
import { generateTokens, hexToOklch, oklch } from "../designTokens.js";

export type Samples = number[];
export type Pt = [number, number] | { x: number; y: number; corner?: boolean; radius?: number; cubic?: NonNullable<NonNullable<ShapeSpec["points"]>[number]["cubic"]> };
type Fill = NonNullable<ShapeSpec["fill"]>;
type Ease = "io" | "in" | "out" | "back";

export interface KitOptions {
  pal: Record<string, string>;
  theme: "light" | "dark";
  speed: number;
  seed: string; // the registry color: with it, art keeps its authored colors
  line: string; // outline color, a darker tone of the coat and never black
  frames: number; // loop length at speed 1
  size?: number; // overall scale of the character
}
export interface PartOptions {
  x?: number; y?: number; rotation?: number; opacity?: number;
  edge?: boolean | string; // own contour, for parts lying on top of the body (paws, props)
  outline?: boolean; // default true: joins the shared silhouette outline
  outlineColor?: string;
  smooth?: boolean; // points are plain positions, curved through automatically
}
export interface EyeOptions {
  dx: number; y: number; w?: number; h?: number; color?: string;
  blinks?: number[]; // frames at which the eyes are fully closed
  happy?: Array<[number, number]>; // closed upward-arc eyes from..to
  lid?: boolean; // curve the eye into its lash while it closes (a plain flattened eye can read as a glare)
  hosts?: { ids: [string, string]; x: number; y: number }; // existing left/right groups, at (-x, y) and (x, y) of `parent`, that carry the open eyes
  sleep?: Array<[number, number]>; // resting lash held from..to, for dozing
  quick?: boolean; // swap to the lash while the eye is still round, so no in-between frame looks like a glare
}

export const GROUND = 91;
const LINE = 2.1;
const EYE = "#33242F";
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0;
const curve: Record<Ease, (t: number) => number> = {
  io: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};

// ---- Geometry ---------------------------------------------------------------

/** Soft bun: 4 vertices. `low` moves the widest line down (0 = middle), `top`/`bottom`/`side` set how full the curves are (0.55 = ellipse). */
export function bun(w: number, h: number, o: { low?: number; top?: number; bottom?: number; side?: number } = {}): Pt[] {
  const { low = 0, top = 0.56, bottom = 0.6, side = 0.56 } = o;
  const a = w / 2, b = h / 2, y = low * b, up = (b + y) * side, down = (b - y) * side;
  return [
    { x: 0, y: -b, cubic: { rotation: 0, distance: a * top } },
    { x: a, y, cubic: { rotation: 90, inDistance: up, outDistance: down } },
    { x: 0, y: b, cubic: { rotation: 180, distance: a * bottom } },
    { x: -a, y, cubic: { rotation: -90, inDistance: down, outDistance: up } },
  ];
}
/** Pointed-oval standing on y = 0 and growing upward; for ears, leaves, petals and seeds. */
export function petal(w: number, len: number, o: { belly?: number; tip?: number; base?: number } = {}): Pt[] {
  const { belly = 0.55, tip = 0.5, base = 0.45 } = o;
  const a = w / 2, y = -len * belly;
  return [
    { x: 0, y: -len, cubic: { rotation: 0, distance: a * tip } },
    { x: a, y, cubic: { rotation: 90, inDistance: len * (1 - belly) * 0.55, outDistance: len * belly * 0.55 } },
    { x: 0, y: 0, cubic: { rotation: 180, distance: a * base } },
    { x: -a, y, cubic: { rotation: -90, inDistance: len * belly * 0.55, outDistance: len * (1 - belly) * 0.55 } },
  ];
}
/** Rounded spikes around an ellipse arc (degrees, 0 = right, 270 = top); `sweep` combs the tips away from the top, `uneven` shortens every other one. */
export function spikes(rx: number, ry: number, count: number, depth: number, from: number, to: number, o: { round?: number; sweep?: number; uneven?: number } = {}): Pt[] {
  const { round = 6, sweep = 0, uneven = 0 } = o;
  const at = (deg: number, k: number): [number, number] => [Math.cos((deg * Math.PI) / 180) * rx * k, Math.sin((deg * Math.PI) / 180) * ry * k];
  const step = (to - from) / count, out: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const [vx, vy] = at(from + step * i, 1 - depth), mid = from + step * (i + 0.5), away = Math.max(-1, Math.min(1, (mid - 270) / 40));
    const [tx, ty] = at(mid + sweep * away, i % 2 ? 1 - uneven : 1);
    out.push({ x: vx, y: vy, radius: round * 0.4 }, { x: tx, y: ty, radius: round });
  }
  const [ex, ey] = at(to, 1 - depth);
  if (to - from < 360) out.push({ x: ex, y: ey, radius: round * 0.4 });
  return out;
}

/** Stripe wrapped around a default `bun(w, h)` between two heights; `sag` bows it downward. */
export function band(w: number, h: number, from: number, to: number, sag = 0, low = 0): Pt[] {
  const a = w / 2, b = h / 2, c = low * b;
  const edge = (y: number): number => a * Math.sqrt(Math.max(0, 1 - ((y - c) / (y < c ? b + c : b - c)) ** 2));
  const row = (y: number, dir: 1 | -1): Pt[] => [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((t): Pt => [t * dir * edge(y), y + sag * (1 - t * t)]);
  return [...row(from, 1), ...[0.33, 0.67].map((t): Pt => { const y = from + (to - from) * t; return [edge(y), y]; }), ...row(to, -1), ...[0.33, 0.67].map((t): Pt => { const y = to + (from - to) * t; return [-edge(y), y]; })];
}

// ---- Motion: plain functions over one loop ----------------------------------

export class Motion {
  constructor(readonly n: number) {}
  make(f: (frame: number) => number): Samples { return Array.from({ length: this.n }, (_, i) => f(i)); }
  /** Poses [frame, value, ease]; holds by repeating a value, wraps around the loop. */
  pose(keys: Array<[number, number, Ease?]>): Samples {
    const last = keys[keys.length - 1];
    return this.make((f) => {
      let i = keys.findIndex((k) => k[0] > f);
      if (i < 0) i = keys.length;
      const a = i ? keys[i - 1] : [last[0] - this.n, last[1]] as const;
      const b = i < keys.length ? keys[i] : [keys[0][0] + this.n, keys[0][1], keys[0][2]] as const;
      return a[1] + (b[1] - a[1]) * curve[b[2] ?? "io"](clamp01((f - a[0]) / (b[0] - a[0] || 1)));
    });
  }
  /** Whole cycles per loop keep it seamless. */
  wave(cycles: number, amp: number, phase = 0): Samples { return this.make((f) => amp * Math.sin(2 * Math.PI * ((f / this.n) * cycles + phase))); }
  /** 1 inside from..to with soft shoulders, 0 outside; multiply with `gate` to switch a motion on. */
  window(from: number, to: number, soft = 10): Samples { return this.pose([[from, 0], [from + soft, 1], [to - soft, 1], [to, 0]]); }
  sum(...s: Samples[]): Samples { return this.make((f) => s.reduce((a, b) => a + b[f], 0)); }
  gate(a: Samples, b: Samples): Samples { return this.make((f) => a[f] * b[f]); }
  scale(a: Samples, k: number): Samples { return a.map((v) => v * k); }
  /** Damped spring chasing `src`; run to its steady cycle so it still loops. */
  spring(src: Samples, hz: number, damping: number): Samples {
    const w = 2 * Math.PI * hz, dt = 1 / 240;
    let x = src[0], v = 0;
    const out: Samples = [];
    for (let i = 0; i < this.n * 5; i++) {
      if (i >= this.n * 4) out.push(x);
      const a = src[i % this.n], b = src[(i + 1) % this.n];
      for (let s = 0; s < 4; s++) { v += (w * w * (a + ((b - a) * s) / 4 - x) - 2 * damping * w * v) * dt; x += v * dt; }
    }
    return out;
  }
  /** How far a soft part trails behind its carrier: feed to rotation (ears, tails) or scale (cheeks). */
  drag(src: Samples, gain: number, hz = 2.4, damping = 0.28): Samples {
    const f = this.spring(src, hz, damping);
    return f.map((v, i) => (v - src[i]) * gain);
  }
  /** One jump: y (negative = up) plus the squash that announces and absorbs it. */
  hop(at: number, height: number, air = 24): { y: Samples; squash: Samples } {
    const y = this.make((f) => { const t = (f - at) / air; return t > 0 && t < 1 ? -height * 4 * t * (1 - t) : 0; });
    const k = Math.min(1, height / 26);
    const squash = this.pose([[at - 16, 0], [at - 5, -0.12 * k], [at + 3, 0.1 * k, "out"], [at + air / 2, 0], [at + air - 3, 0.06 * k], [at + air + 5, -0.13 * k, "out"], [at + air + 15, 0.045 * k], [at + air + 25, 0]]);
    return { y, squash };
  }
}

// ---- Kit --------------------------------------------------------------------

export class Kit {
  readonly m: Motion;
  readonly line: string;
  private readonly groups: GroupSpec[] = [];
  private under: ShapeSpec[] = [];
  private over: ShapeSpec[] = [];
  private readonly tracks: TrackSpec[] = [];
  private readonly user: { l: number; c: number; h: number } | null;

  constructor(private readonly scene: SceneSpec, private readonly o: KitOptions) {
    this.m = new Motion(o.frames);
    const own = (generateTokens({ seed: o.seed, scheme: o.theme }).palette as Record<string, string>).primary;
    this.user = own === o.pal.primary ? null : hexToOklch(o.pal.primary);
    this.line = this.coat(o.line, 0.8);
    const s = o.size ?? 1;
    // On a dark page a black shadow vanishes and a light one glows; keep it faint and neutral.
    this.groups.push({ id: "ground", parent: "root", x: 0, y: GROUND, scaleX: s, scaleY: s }, { id: "jump", parent: "ground", x: 0, y: 0 }, { id: "rig", parent: "jump", x: 0, y: 0 });
  }

  /** Authored color, or the same tone moved to the user's hue. `weight` = how strongly it takes the color (white fur ~0.3, coat ~0.8). */
  coat(hex: string, weight = 0.8): string {
    if (!this.user) return hex;
    const c = hexToOklch(hex);
    return oklch(c.l - (c.l > 0.9 ? 0.08 * weight : 0), this.user.c * weight, this.user.h);
  }
  group(id: string, parent: string, x = 0, y = 0, extra: Partial<GroupSpec> = {}): string {
    this.groups.push({ id, parent, x, y, ...extra });
    return id;
  }
  /** Top-lit body fill: flat color that eases into its shade near the lower edge. */
  soft(base: string, shade: string, h: number, from = 0.45): Fill {
    return { gradient: { type: "linear", start: { x: 0, y: -h / 2 }, end: { x: 0, y: h / 2 }, stops: [{ color: base, position: 0 }, { color: base, position: from }, { color: shade, position: 1 }] } };
  }
  /** Filled part. All `outline` parts share one contour drawn behind everything, so joints never show a seam. */
  part(id: string, parent: string, path: Pt[], fill: string | Fill, o: PartOptions = {}): string {
    const base = { type: "polygon", parent, x: o.x ?? 0, y: o.y ?? 0, rotation: o.rotation, points: path, ...(o.smooth ? { smooth: true } : {}) } as unknown as ShapeSpec;
    if (o.outline !== false) this.under.push({ ...base, id: `${id}Outline`, stroke: { color: o.outlineColor ?? this.line, thickness: LINE * 2, join: "round" } });
    this.over.push({
      ...base, id, opacity: o.opacity, fill: typeof fill === "string" ? { color: fill } : fill,
      ...(o.edge ? { stroke: { color: typeof o.edge === "string" ? o.edge : this.line, thickness: LINE * 0.8, join: "round" as const } } : {}),
    });
    return id;
  }
  /** Things in front of the body (flower, apple, seed): parts drawn inside share their own contour instead of the silhouette's. */
  front(draw: () => void): void {
    const { under, over } = this;
    this.under = []; this.over = [];
    draw();
    over.push(...this.under, ...this.over);
    this.under = under; this.over = over;
  }
  /** Flat marking without contour. */
  mark(id: string, parent: string, path: Pt[], fill: string | Fill, o: PartOptions = {}): string { return this.part(id, parent, path, fill, { ...o, outline: false }); }
  /** Soft-edged glow: cheeks, chin shade, light patches. */
  haze(id: string, parent: string, x: number, y: number, w: number, h: number, color: string, alpha: number, core = 0.35): string {
    const a = (v: number): string => "#" + Math.round(255 * v).toString(16).padStart(2, "0") + color.slice(1);
    this.over.push({ id, type: "ellipse", parent, x, y, width: w, height: w, scaleY: h / w, fill: { gradient: { type: "radial", start: { x: 0, y: 0 }, end: { x: w / 2, y: 0 }, stops: [{ color: a(alpha), position: 0 }, { color: a(alpha), position: core }, { color: a(0), position: 1 }] } } });
    return id;
  }
  /** Round-capped open stroke through the points. */
  stroke(id: string, parent: string, pts: Pt[], color: string, thickness: number, o: PartOptions = {}): string {
    this.over.push({ id, type: "polygon", parent, x: o.x ?? 0, y: o.y ?? 0, rotation: o.rotation, opacity: o.opacity, closed: false, smooth: true, points: pts, stroke: { color, thickness, cap: "round", join: "round" } } as unknown as ShapeSpec);
    return id;
  }
  /** Round-ended arm, leg or tail: a thick stroke that shares the outline like any part (`edge` = its own contour, for limbs in front). */
  limb(id: string, parent: string, pts: Pt[], color: string, w: number, o: PartOptions = {}): string {
    const base = { type: "polygon", parent, x: o.x ?? 0, y: o.y ?? 0, rotation: o.rotation, closed: false, smooth: true, points: pts } as unknown as ShapeSpec;
    const back: ShapeSpec = { ...base, id: `${id}Outline`, stroke: { color: o.outlineColor ?? (typeof o.edge === "string" ? o.edge : this.line), thickness: w + LINE * (o.edge ? 1.7 : 2), cap: "round", join: "round" } };
    if (o.edge) this.over.push(back); else if (o.outline !== false) this.under.push(back);
    this.over.push({ ...base, id, stroke: { color, thickness: w, cap: "round", join: "round" } });
    return id;
  }
  /** Contact shadow; shrinks while the character is in the air. */
  shadow(w: number, y?: Samples): void {
    this.groups.push({ id: "shadowPivot", parent: "ground", x: 0, y: 1 });
    const dark = this.o.theme === "dark";
    this.haze("shadow", "shadowPivot", 0, 0, w, w * 0.15, dark ? "#1A1420" : "#6B4B58", dark ? 0.26 : 0.18, 0.5);
    this.under.unshift(this.over.pop()!);
    if (y) for (const p of ["scaleX", "scaleY"] as const) this.animate("shadowPivot", p, y.map((v) => v / 95));
  }

  /** The family eye: tall dark bean, warm lower glow, two catchlights on the same side; closes to a drawn lash line. */
  eyes(parent: string, o: EyeOptions): void {
    const { dx, y, w = 17, h = 21, color = EYE, blinks = [], happy = [], sleep = [], quick = false, lid = false, hosts } = o;
    const warm = oklch(0.52, 0.07, hexToOklch(color).h);
    const shut: Array<[number, number, "Rest" | "Joy"]> = [...blinks.map((f): [number, number, "Rest"] => [f - 2, f + 3, "Rest"]), ...sleep.map(([a, b]): [number, number, "Rest"] => [a, b, "Rest"]), ...happy.map(([a, b]): [number, number, "Joy"] => [a, b, "Joy"])].sort((a, b) => a[0] - b[0]);
    for (const [side, s] of [["L", -1], ["R", 1]] as const) {
      const g = hosts ? this.group(`eye${side}`, hosts.ids[s < 0 ? 0 : 1], s * (dx - hosts.x), y - hosts.y) : this.group(`eye${side}`, parent, s * dx, y);
      this.mark(`eyeBall${side}`, g, bun(w, h, { top: 0.6, bottom: 0.6 }), { gradient: { type: "linear", start: { x: 0, y: -h / 2 }, end: { x: 0, y: h / 2 }, stops: [{ color, position: 0 }, { color, position: 0.5 }, { color: warm, position: 1 }] } });
      this.mark(`eyeLight${side}`, g, bun(w * 0.42, w * 0.46), "#FFFFFF", { x: -w * 0.14, y: -h * 0.2 });
      this.mark(`eyeSpark${side}`, g, bun(w * 0.2, w * 0.2), "#FFFFFF", { x: w * 0.17, y: h * 0.2, opacity: 0.9 });
      const a = w * 0.56;
      if (blinks.length || sleep.length) this.stroke(`eyeRest${side}`, parent, [[-a, -1], [0, 2.8], [a, -1]], color, 2.7, { x: s * dx, y: y + 2, opacity: 0 });
      if (happy.length) this.stroke(`eyeJoy${side}`, parent, [[-a, 2.5], [0, -3.8], [a, 2.5]], color, 3, { x: s * dx, y, opacity: 0 });
      if (!shut.length) continue;
      if (lid) { this.lids(side, g, h, blinks, happy); continue; }
      // The eye flattens almost to a line, overlaps the drawn lash for two frames, then the lash curls up into the smile.
      this.animate(g, "scaleY", this.m.pose(shut.flatMap(([f, t, q]): Array<[number, number, Ease?]> => (quick ? [[f - 3, 0], [f, -0.2, "in"], [t, -0.2], [t + 3, 0, "out"]] : q === "Joy" ? [[f - 5, 0], [f + 1, -0.84, "in"], [t - 1, -0.84], [t + 6, 0, "out"]] : [[f - 4, 0], [f + 1, -0.8, "in"], [t - 1, -0.8], [t + 5, 0, "out"]]))));
      this.toggle(g, 1, shut.map(([f, t]) => (quick ? [f, t] : [f + 1, t - 1])));
      for (const kind of ["Rest", "Joy"] as const) { const on = shut.filter((q) => q[2] === kind).map((q): [number, number] => [q[0], q[1]]); if (on.length) this.toggle(`eye${kind}${side}`, 0, on); }
      if (happy.length) this.animate(`eyeJoy${side}`, "scaleY", this.m.pose(happy.flatMap(([f, t]): Array<[number, number, Ease?]> => [[f, quick ? -0.25 : -0.6], [f + 5, 0, "out"], [t - 5, 0], [t, quick ? -0.25 : -0.6, "in"]])));
    }
  }
  /** Closing by eyelid: the upper edge comes down as a curve that already has the shape of the lash (or of the smile) it turns into. */
  private lids(side: "L" | "R", g: string, h: number, blinks: number[], happy: Array<[number, number]>): void {
    const m = this.m, ball = `eyeBall${side}`, none = m.make(() => 0);
    const rest = blinks.length ? m.pose(blinks.flatMap((f): Array<[number, number, Ease?]> => [[f - 4, 0], [f, 1, "in"], [f + 3, 1], [f + 7, 0, "out"]])) : none;
    const joy = happy.length ? m.pose(happy.flatMap(([a, b]): Array<[number, number, Ease?]> => [[a - 4, 0], [a, 1, "in"], [b, 1], [b + 5, 0, "out"]])) : none;
    const both = m.sum(rest, joy);
    this.animate(g, "scaleY", m.scale(both, -0.7));
    this.animate(g, "y", m.scale(rest, 2));
    for (const i of [1, 3]) this.bend(ball, i, "y", m.sum(m.scale(rest, -h * 0.42), m.scale(joy, h * 0.42)));
    if (blinks.length) this.bend(ball, 0, "y", m.scale(rest, h * 0.34));
    if (happy.length) this.bend(ball, 2, "y", m.scale(joy, -h * 0.34));
    const dim = runs(both, 0.45);
    this.toggle(`eyeLight${side}`, 1, dim);
    this.toggle(`eyeSpark${side}`, 1, dim);
    // The drawn lash takes over early: a lower lid leaves a flat-topped eye that reads as a glare.
    this.toggle(g, 1, runs(both, 0.2));
    if (blinks.length) this.toggle(`eyeRest${side}`, 0, runs(rest, 0.2));
    if (!happy.length) return;
    this.toggle(`eyeJoy${side}`, 0, runs(joy, 0.2));
    this.animate(`eyeJoy${side}`, "scaleY", m.pose(happy.flatMap(([a, b]): Array<[number, number, Ease?]> => [[a, -0.5], [a + 5, 0, "out"], [b - 5, 0], [b, -0.5, "in"]])));
  }
  /** Blush, nose and a small cat-lip mouth kept close to the eyes. `open` (0..1 samples) drops a little smiling jaw. */
  muzzle(parent: string, o: { y: number; cheekDx: number; cheekY: number; nose?: string; noseW?: number; lip?: string; blush?: string; blushW?: number; w?: number; open?: Samples }): string {
    const { y, w = 6.2, noseW = 7.5, blush = "#FF8FA0", blushW = 25, nose = "#E8798A", lip = "#7A4A50" } = o;
    for (const [side, s] of [["L", -1], ["R", 1]] as const) this.haze(`cheek${side}`, parent, s * o.cheekDx, o.cheekY, blushW, blushW * 0.64, blush, 0.62);
    const g = this.group("mouth", parent, 0, y);
    if (o.open) {
      const jaw = this.group("jaw", g, 0, 4.2);
      this.mark("jawBack", jaw, bun(w * 1.7, w * 1.9, { low: -0.5, top: 0.8 }), "#B4485A", { y: w * 0.75 });
      this.mark("tongue", jaw, bun(w * 1.05, w * 0.75), "#FF9AA6", { y: w * 1.25 });
      this.animate(jaw, "scaleY", o.open.map((v) => Math.max(0.02, v) - 1));
      this.toggle(jaw, 0, runs(o.open, 0.04));
    }
    this.stroke("lips", g, [[-w, 3.6], [-w * 0.5, 6.4], { x: 0, y: 3.8, corner: true }, [w * 0.5, 6.4], [w, 3.6]], lip, 2.1);
    this.mark("nose", g, bun(noseW, noseW * 0.7, { low: -0.25, top: 0.7, bottom: 0.4 }), nose);
    return g;
  }

  /** Adds motion on top of the authored rest pose (opacity is absolute). Constant input writes nothing. */
  animate(target: string, property: TrackSpec["property"], s: Samples): void {
    const g = [...this.groups, ...this.over].find((q) => q.id === target);
    if (!g) throw new Error(`kit: unknown target ${target}`);
    const scale = property === "scaleX" || property === "scaleY";
    const rest = property === "opacity" ? 0 : ((g as unknown as Record<string, number | undefined>)[property] ?? (scale ? 1 : 0));
    const keys = fit(s.map((v) => rest + v), scale ? 0.002 : property === "opacity" ? 0.01 : 0.12);
    if (keys.length) this.push(target, property, keys);
  }
  /** Moves one outline point of a part (index into its points), for hair, hoods and jelly. */
  bend(part: string, index: number, property: "x" | "y", s: Samples): void {
    const p = (this.over.find((q) => q.id === part)?.points as unknown as Array<{ x: number; y: number }> | undefined)?.[index];
    if (!p) throw new Error(`kit: ${part} has no point ${index}`);
    const rest = Array.isArray(p) ? (p as number[])[property === "x" ? 0 : 1] : p[property];
    const keys = fit(s.map((v) => rest + v), 0.12);
    if (!keys.length) return;
    this.push(`${part}#p0_${index}`, property, keys);
    if (this.under.some((q) => q.id === `${part}Outline`)) this.push(`${part}Outline#p0_${index}`, property, keys);
  }
  /** Volume-keeping stretch: positive = taller. */
  squash(target: string, s: Samples): void {
    this.animate(target, "scaleY", s);
    this.animate(target, "scaleX", s.map((v) => -v * 0.75));
  }
  /** Switches opacity on the listed frame ranges without fading. */
  toggle(target: string, rest: 0 | 1, ranges: Array<[number, number]>): void {
    const keys: KeyframeSpec[] = [{ frame: 0, value: rest }];
    for (const [a, b] of ranges) keys.push({ frame: a, value: 1 - rest, easing: "hold" }, { frame: b, value: rest, easing: "hold" });
    keys.push({ frame: this.m.n, value: rest, easing: "hold" });
    const g = [...this.groups, ...this.over].find((q) => q.id === target);
    if (g) g.opacity = rest;
    this.push(target, "opacity", keys);
  }
  /** Whole turns between two frames, then an instant reset that nobody can see. */
  turn(target: string, from: number, to: number, turns = 1): void {
    this.push(target, "rotation", [{ frame: 0, value: 0 }, { frame: from, value: 0, easing: "hold" }, { frame: to, value: 360 * turns, easing: [0.4, 0, 0.35, 1] }, { frame: to + 2, value: 0, easing: "hold" }, { frame: this.m.n, value: 0, easing: "hold" }]);
  }
  /** Hands over the drawing only, for templates that bring their own timelines. */
  still(): void {
    this.scene.groups!.push(...this.groups);
    this.scene.shapes!.push(...this.under, ...this.over);
  }
  private push(target: string, property: TrackSpec["property"], keys: KeyframeSpec[]): void {
    const out: KeyframeSpec[] = [];
    for (const k of keys) {
      const q = { ...k, frame: Math.round(k.frame / this.o.speed) };
      if (out.length && out[out.length - 1].frame >= q.frame) out[out.length - 1] = q; else out.push(q);
    }
    out[0].frame = 0;
    this.tracks.push({ target, property, keyframes: out });
  }
  finish(name = "idle"): void {
    this.scene.groups!.push(...this.groups);
    this.scene.shapes!.push(...this.under, ...this.over);
    this.scene.animations!.push({ name, fps: 60, duration: Math.round(this.m.n / this.o.speed), loop: "loop", tracks: this.tracks });
  }
}

/** Frame ranges in which the samples exceed the threshold. */
export function runs(s: Samples, over: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  s.forEach((v, i) => { if (v > over && !(s[i - 1] > over)) out.push([i, s.length]); if (v <= over && s[i - 1] > over) out[out.length - 1][1] = i; });
  return out;
}

/** Fewest cubic keys that follow a looping curve within `eps`. */
function fit(s: Samples, eps: number): KeyframeSpec[] {
  const n = s.length;
  if (Math.max(...s) - Math.min(...s) < eps) return [];
  const at = (i: number): number => s[((i % n) + n) % n];
  const slope = (i: number): number => (at(i + 1) - at(i - 1)) / 2;
  const keys: KeyframeSpec[] = [{ frame: 0, value: r3(at(0)) }];
  for (let i = 0; i < n;) {
    let j = i + 1;
    const ok = (e: number): boolean => {
      const h = e - i, a = at(i), b = at(e), ma = slope(i) * h, mb = slope(e) * h;
      if (Math.abs(b - a) < eps / 50 && Math.abs(ma) + Math.abs(mb) > eps) return false;
      for (let f = 1; f < h; f++) {
        const t = f / h, u = 1 - t;
        if (Math.abs(a * u * u * (1 + 2 * t) + ma * t * u * u + b * t * t * (3 - 2 * t) - mb * t * t * u - at(i + f)) > eps) return false;
      }
      return true;
    };
    for (let e = i + 2, miss = 0; e <= n && miss < 6; e++) if (ok(e)) { j = e; miss = 0; } else miss++;
    const d = at(j) - at(i), h = j - i;
    keys.push({ frame: j, value: r3(at(j)), easing: j === i + 1 || Math.abs(d) < eps / 50 ? "linear" : [0.3333, r3((slope(i) * h) / d / 3), 0.6667, r3(1 - (slope(j) * h) / d / 3)] });
    i = j;
  }
  return keys;
}
