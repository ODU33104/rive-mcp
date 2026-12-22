// generators — 群れ・枝・揺れる紐・立ち上る粒を、数行の宣言から図形とトラックに展開する。
// 結果は seed で決まり、動きの周期はアニメーション長の整数分の 1 に固定する（ループの継ぎ目を作らない）。
import type { AnimationSpec, ArtboardSpec, KeyframeSpec, SceneSpec, ShapeSpec, TrackSpec } from "./rivWriter.js";
import { artboardsOf, random, round2 } from "./scenePoints.js";

type Options = Record<string, unknown>;
interface Ctx {
  id: string;
  duration: number;
  rnd: () => number;
  num: (name: string, fallback: number, min?: number) => number;
  int: (name: string, fallback: number, min: number, max: number) => number;
  color: (i: number) => string;
  colors: number;
  opts: Options;
  shape: (s: Options & { id: string }) => void;
  track: (target: string, property: string, keyframes: KeyframeSpec[]) => void;
  points: (target: string, keyframes: Options[]) => void;
}

const COMMON = ["type", "id", "x", "y", "z", "parent", "animation", "seed", "opacity", "color", "colors"];
const TAU = Math.PI * 2;
const frac = (v: number): number => v - Math.floor(v);
const key = (frame: number, value: number, easing?: "hold"): KeyframeSpec => ({ frame, value: round2(value), ...(easing ? { easing } : {}) });
const sampled = (duration: number, count: number): number[] =>
  Array.from({ length: Math.min(count, duration) + 1 }, (_, i) => Math.round((duration * i) / Math.min(count, duration)));

/** 周回する群れ */
function orbit(c: Ctx): void {
  const count = c.int("count", 12, 1, 200), turns = c.int("turns", 1, -20, 20), size = c.num("size", 8, 0), spread = c.num("spread", 0.25, 0);
  if (!turns) throw new Error(`generator '${c.id}': turns must not be 0 (negative turns reverse the direction)`);
  const radius = c.opts.radius ?? 100;
  const [rx, ry] = Array.isArray(radius) ? (radius as number[]) : [radius as number, radius as number];
  if (!Number.isFinite(rx) || !Number.isFinite(ry)) throw new Error(`generator '${c.id}': radius must be a number or [rx, ry]`);
  const kind = (c.opts.shape as string | undefined) ?? "dot";
  const custom = c.opts.points as number[][] | undefined;
  if (!["dot", "fish", "points"].includes(kind) || (kind === "points" && !custom?.length))
    throw new Error(`generator '${c.id}': shape must be "dot", "fish" or "points" (with "points": [[x,y], ...] facing right)`);
  const frames = sampled(c.duration, 32 * Math.abs(turns));
  for (let i = 0; i < count; i++) {
    const phase = TAU * ((i + c.rnd() * 0.8) / count), wide = 1 + spread * (c.rnd() * 2 - 1), scale = 0.7 + c.rnd() * 0.6;
    const id = `${c.id}_${i}`, s = size * scale;
    const angle = (f: number) => phase + (TAU * turns * f) / c.duration;
    if (kind === "dot") c.shape({ id, type: "ellipse", width: round2(s), height: round2(s), fill: { color: c.color(i) } });
    else {
      // 尾は 2 点でくびれを交差させる（縮小しても塊に見えない）
      const outline = custom ?? [[1, 0], [0.45, -0.3], [-0.2, -0.22], [-0.55, 0], [-1, -0.34], [-0.82, 0], [-1, 0.34], [-0.55, 0], [-0.2, 0.22], [0.45, 0.3]];
      const unit = custom ? scale : s;
      c.shape({ id, type: "polygon", points: outline.map(([x, y]) => ({ x: round2(x * unit), y: round2(y * unit) })), fill: { color: c.color(i) } });
    }
    c.track(id, "x", frames.map((f) => key(f, rx * wide * Math.cos(angle(f)))));
    c.track(id, "y", frames.map((f) => key(f, ry * wide * Math.sin(angle(f)))));
    if (kind === "dot") continue;
    let prev: number | undefined;
    c.track(id, "rotation", frames.map((f) => {
      let deg = (Math.atan2(ry * Math.cos(angle(f)) * turns, -rx * Math.sin(angle(f)) * turns) * 180) / Math.PI;
      if (prev !== undefined) deg -= Math.round((deg - prev) / 360) * 360;
      prev = deg;
      return key(f, deg);
    }));
  }
}

/** 枝分かれ（深さごとに 1 図形） */
function branches(c: Ctx): void {
  const depth = c.int("depth", 4, 1, 6), length = c.num("length", 70, 0), angle = c.num("angle", -90), spread = c.num("spread", 32);
  const shrink = c.num("shrink", 0.72, 0), thickness = c.num("thickness", 8, 0), sway = c.num("sway", 5, 0), cycles = c.int("cycles", 1, 1, 20);
  interface Node { depth: number; parent: number; turn: number; length: number; phase: number; bend: number }
  const nodes: Node[] = [{ depth: 0, parent: -1, turn: 0, length, phase: c.rnd() * TAU, bend: (c.rnd() - 0.5) * 0.12 }];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.depth + 1 >= depth) continue;
    for (const side of [-1, 1]) {
      nodes.push({
        depth: n.depth + 1, parent: i, turn: side * spread * (0.7 + c.rnd() * 0.6), length: n.length * shrink * (0.85 + c.rnd() * 0.3),
        phase: c.rnd() * TAU, bend: (c.rnd() - 0.5) * 0.3,
      });
    }
  }
  const pose = (t: number): number[][][][] => {
    const ends: { x: number; y: number; deg: number }[] = [];
    const levels: number[][][][] = Array.from({ length: depth }, () => []);
    nodes.forEach((n) => {
      const from = n.parent < 0 ? { x: 0, y: 0, deg: angle } : ends[n.parent];
      const deg = from.deg + n.turn + sway * Math.sin(TAU * cycles * t - n.depth * 0.8 + n.phase * 0.4);
      const r = (deg * Math.PI) / 180, dx = Math.cos(r) * n.length, dy = Math.sin(r) * n.length;
      const end = { x: from.x + dx, y: from.y + dy, deg };
      ends.push(end);
      levels[n.depth].push([[from.x, from.y], [from.x + dx / 2 - dy * n.bend, from.y + dy / 2 + dx * n.bend], [end.x, end.y]].map((p) => p.map(round2)));
    });
    return levels;
  };
  const frames = sway ? sampled(c.duration, 12 * cycles) : [0];
  const poses = frames.map((f) => pose(f / c.duration));
  for (let d = 0; d < depth; d++) {
    const id = `${c.id}_${d}`;
    const still = poses.length === 1;
    c.shape({
      id, type: "polygon", closed: false, smooth: true,
      ...(still ? { subpaths: poses[0][d].map((points) => ({ points })) } : {}),
      stroke: { color: c.color(d), thickness: round2(thickness * shrink ** d), cap: "round", join: "round" },
    });
    if (!still) c.points(id, frames.map((frame, k) => ({ frame, subpaths: poses[k][d] })));
  }
}

/** 揺れる紐・触手（色ごとに 1 図形） */
function strands(c: Ctx): void {
  const count = c.int("count", 7, 1, 100), width = c.num("width", 120, 0), length = c.num("length", 140, 0), segments = c.int("segments", 6, 2, 24);
  const angle = (c.num("angle", 90) * Math.PI) / 180, amplitude = c.num("amplitude", 16, 0), waves = c.num("waves", 1, 0);
  const cycles = c.int("cycles", 1, 1, 20), thickness = c.num("thickness", 3, 0);
  const each = Array.from({ length: count }, (_, i) => ({ root: count === 1 ? 0 : (i / (count - 1) - 0.5) * width, phase: c.rnd() * TAU, scale: 0.75 + c.rnd() * 0.4 }));
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const pose = (i: number, t: number): number[][] =>
    Array.from({ length: segments + 1 }, (_, j) => {
      const u = j / segments, along = length * each[i].scale * u, side = amplitude * u * Math.sin(TAU * (waves * u - cycles * t) + each[i].phase);
      // 根元は angle に直交する線の上に並ぶ
      return [round2(-dy * each[i].root + dx * along - dy * side), round2(dx * each[i].root + dy * along + dx * side)];
    });
  const frames = amplitude ? sampled(c.duration, 12 * cycles) : [0];
  for (let k = 0; k < Math.min(c.colors, count); k++) {
    const id = `${c.id}_${k}`, mine = each.map((_, i) => i).filter((i) => i % c.colors === k);
    const still = frames.length === 1;
    c.shape({
      id, type: "polygon", closed: false, smooth: true,
      ...(still ? { subpaths: mine.map((i) => ({ points: pose(i, 0) })) } : {}),
      stroke: { color: c.color(k), thickness, cap: "round", join: "round" },
    });
    if (!still) c.points(id, frames.map((frame) => ({ frame, subpaths: mine.map((i) => pose(i, frame / c.duration)) })));
  }
}

/** 立ち上る泡・粒子。上端で消えて下から出直す */
function rise(c: Ctx): void {
  const count = c.int("count", 30, 1, 500), width = c.num("width", 200, 0), height = c.num("height", 200, 0), size = c.num("size", 6, 0);
  const drift = c.num("drift", 10, 0), cycles = c.int("cycles", 1, 1, 20), fade = Math.min(0.5, c.num("fade", 0.15, 0.01));
  const style = (c.opts.style as string | undefined) ?? "dot";
  if (style !== "dot" && style !== "bubble") throw new Error(`generator '${c.id}': style must be "dot" or "bubble"`);
  const period = c.duration / cycles;
  if (period < 10) throw new Error(`generator '${c.id}': cycles is too high for a ${c.duration}-frame animation (each rise needs at least 10 frames)`);
  for (let i = 0; i < count; i++) {
    const id = `${c.id}_${i}`, x = (c.rnd() - 0.5) * width, p = (i + c.rnd()) / count, sway = c.rnd() * TAU, s = round2(size * (0.5 + c.rnd()));
    c.shape({
      id, type: "ellipse", width: s, height: s,
      ...(style === "bubble" ? { stroke: { color: c.color(i), thickness: round2(Math.max(0.8, s * 0.14)) } } : { fill: { color: c.color(i) } }),
    });
    const phase = (f: number) => frac(p + f / period);
    const wraps: number[] = [];
    for (let k = 1; k <= cycles + 1; k++) {
      const w = Math.round((k - p) * period);
      if (w > 0 && w < c.duration - 1) wraps.push(w);
    }
    const y = [key(0, -height * phase(0))];
    for (const w of wraps) y.push(key(w, -height), key(w + 1, 0, "hold"));
    y.push(key(c.duration, -height * phase(c.duration)));
    c.track(id, "y", y);
    c.track(id, "x", sampled(c.duration, 12 * cycles).map((f) => key(f, x + drift * Math.sin((TAU * f) / period + sway))));
    const visible = (ph: number) => Math.max(0, Math.min(1, ph / fade, (1 - ph) / fade));
    const marks = new Set([0, c.duration]);
    for (const w of wraps) [w, w + 1].forEach((f) => marks.add(f));
    for (let k = 0; k <= cycles + 1; k++) {
      for (const ph of [fade, 1 - fade]) {
        const f = Math.round((k + ph - p) * period);
        if (f > 0 && f < c.duration) marks.add(f);
      }
    }
    c.track(id, "opacity", [...marks].sort((a, b) => a - b).map((f) => key(f, wraps.some((w) => f === w || f === w + 1) ? 0 : visible(phase(f)))));
  }
}

const TYPES: Record<string, { run: (c: Ctx) => void; options: string[]; color: string }> = {
  orbit: { run: orbit, options: ["count", "radius", "turns", "size", "shape", "points", "spread"], color: "#8FE9FF" },
  branches: { run: branches, options: ["length", "angle", "depth", "spread", "shrink", "thickness", "sway", "cycles"], color: "#FF8FA8" },
  strands: { run: strands, options: ["count", "width", "length", "segments", "angle", "amplitude", "waves", "cycles", "thickness"], color: "#C6A8FF" },
  rise: { run: rise, options: ["count", "width", "height", "size", "drift", "cycles", "style", "fade"], color: "#BDEBFF" },
};

type GeneratorBoard = ArtboardSpec & { generators?: Options[] };

export function expandGenerators(spec: SceneSpec): void {
  for (const ab of artboardsOf(spec) as GeneratorBoard[]) {
    const list = ab.generators;
    if (list === undefined) continue;
    delete ab.generators;
    if (!Array.isArray(list)) throw new Error(`generators must be an array, e.g. [{"type":"rise","id":"bubbles","x":200,"y":300}]`);
    list.forEach((opts, index) => {
      const type = TYPES[opts.type as string];
      if (!type) throw new Error(`generators[${index}]: type must be one of ${Object.keys(TYPES).join(", ")}; got ${JSON.stringify(opts.type)}`);
      const id = opts.id as string;
      if (typeof id !== "string" || !id) throw new Error(`generators[${index}] (${opts.type}) needs an "id"`);
      const unknown = Object.keys(opts).filter((k) => !COMMON.includes(k) && !type.options.includes(k));
      if (unknown.length) throw new Error(`generator '${id}': unknown option ${unknown.join(", ")}. Options for ${opts.type}: ${type.options.join(", ")} (plus ${COMMON.slice(2).join(", ")})`);

      const animations = (ab.animations ??= []);
      let anim: AnimationSpec | undefined = opts.animation ? animations.find((a) => a.name === opts.animation) : animations[0];
      if (!anim) {
        if (opts.animation && animations.length) throw new Error(`generator '${id}': animation '${String(opts.animation)}' is not defined`);
        anim = { name: (opts.animation as string) ?? "loop", fps: 60, duration: 240, loop: "loop", tracks: [] };
        animations.push(anim);
      }
      const tracks = (anim.tracks ??= []) as (TrackSpec & { generated?: boolean })[];
      const colors = Array.isArray(opts.colors) && opts.colors.length ? (opts.colors as string[]) : [(opts.color as string) ?? type.color];
      (ab.groups ??= []).push({
        id, x: (opts.x as number) ?? 0, y: (opts.y as number) ?? 0,
        ...(opts.parent ? { parent: opts.parent as string } : {}),
        ...(opts.opacity !== undefined ? { opacity: opts.opacity as number } : {}),
      });
      const num = (name: string, fallback: number, min?: number): number => {
        const v = opts[name] ?? fallback;
        if (typeof v !== "number" || !Number.isFinite(v) || (min !== undefined && v < min))
          throw new Error(`generator '${id}': ${name} must be a number${min !== undefined ? ` >= ${min}` : ""}, got ${JSON.stringify(v)}`);
        return v;
      };
      type.run({
        id,
        duration: anim.duration,
        rnd: random((opts.seed as number) ?? 1),
        num,
        int: (name, fallback, min, max) => {
          const v = num(name, fallback);
          // 周回や往復が整数でないとループの継ぎ目が飛ぶ
          if (!Number.isInteger(v) || v < min || v > max) throw new Error(`generator '${id}': ${name} must be an integer ${min}..${max}, got ${v}`);
          return v;
        },
        color: (i) => colors[i % colors.length],
        colors: colors.length,
        opts,
        shape: (s) => (ab.shapes ??= []).push({ parent: id, x: 0, y: 0, ...(opts.z !== undefined ? { z: opts.z } : {}), ...s } as unknown as ShapeSpec),
        track: (target, property, keyframes) => tracks.push({ target, property: property as TrackSpec["property"], keyframes, generated: true }),
        points: (target, keyframes) => tracks.push({ target, property: "points" as TrackSpec["property"], keyframes: keyframes as unknown as KeyframeSpec[] }),
      });
    });
  }
}
