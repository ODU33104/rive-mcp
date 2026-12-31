// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Shared look and motion pieces for UI templates: colour derivation, soft shadow, glossy disc, sparkle, ripple ring.
// Colours are #AARRGGBB when they carry alpha.
import { hexToOklch, oklch } from "../designTokens.js";
import type { SceneSpec, TrackSpec, ShapeSpec } from "../rivWriter.js";
import { SPRING, springFor, simulate, map, bakeTrack, type Curve } from "../motion.js";

// Palette lightness/chroma are tuned for text contrast and look muddy as flat fills, so keep only the hue
// (and relative chroma) and pick the lightness at which that hue stays clean.
const LIGHTNESS: Array<[number, number]> = [[0, 0.66], [30, 0.65], [60, 0.75], [90, 0.82], [130, 0.76], [165, 0.72], [200, 0.72], [250, 0.64], [280, 0.6], [320, 0.66], [360, 0.66]];
const lightnessAt = (h: number) => {
  const i = Math.max(1, LIGHTNESS.findIndex(([x]) => x >= h));
  const [a, la] = LIGHTNESS[i - 1], [b, lb] = LIGHTNESS[i];
  return la + ((lb - la) * (h - a)) / (b - a);
};
export const alpha = (hex: string, a: number) => "#" + Math.round(a * 255).toString(16).padStart(2, "0") + hex.slice(-6);

export interface Look {
  main: string; hi: string; lo: string; tint: string; tint2: string; neutral: string; card: string;
  /** Glyph colour that reads on a `main` fill. */
  on: string;
  gold: string; pink: string; sky: string; mint: string;
  /** Hue-shifted sibling of `main`. */
  hue: (deg: number) => string;
}
export function look(palette: Record<string, string>, theme: "light" | "dark"): Look {
  const { c, h } = hexToOklch(palette.primary);
  const C = c < 0.02 ? c : Math.min(c * 1.5, 0.21), dark = theme === "dark";
  const hue = (deg: number) => { const H = (h + deg + 360) % 360; return oklch(lightnessAt(H), C, H); };
  const L = lightnessAt(h);
  // Deepen greens toward teal (the other way turns olive); everything else toward the cooler/redder neighbour.
  const turn = h > 110 && h < 200 ? 12 : -12;
  return {
    main: oklch(L, C, h),
    hi: oklch(Math.min(L + 0.1, 0.89), C, (h + 360 - turn) % 360),
    lo: oklch(L - 0.08, C * 1.05, (h + turn + 360) % 360),
    // Translucent so the same pale disc and track read on light and dark backgrounds alike.
    tint: alpha(oklch(L, C, h), dark ? 0.15 : 0.13),
    tint2: alpha(oklch(L, C, h), dark ? 0.27 : 0.22),
    neutral: alpha(oklch(0.62, 0.045, h), dark ? 0.5 : 0.34),
    card: "#ffffff",
    on: L > 0.74 ? oklch(0.29, 0.06, h) : "#ffffff",
    gold: oklch(0.84, 0.165, 85), pink: oklch(0.71, 0.2, 355), sky: oklch(0.78, 0.13, 225), mint: oklch(0.82, 0.14, 165),
    hue,
  };
}

/** Vertical light-to-deep gradient for a shape of height h centred on its origin (or on cy). */
export const vgrad = (top: string, bottom: string, h: number, cy = 0) => ({
  gradient: { type: "linear" as const, start: { x: 0, y: cy - h / 2 }, end: { x: 0, y: cy + h / 2 }, stops: [{ color: top, position: 0 }, { color: bottom, position: 1 }] },
});

/** Soft round falloff. A radial gradient, not vector feathering, which the Canvas preview cannot draw. */
export const soft = (color: string, a: number, r: number) => ({
  gradient: { type: "radial" as const, start: { x: 0, y: 0 }, end: { x: r, y: 0 }, stops: [{ color: alpha(color, a), position: 0 }, { color: alpha(color, a * 0.85), position: 0.6 }, { color: alpha(color, 0), position: 1 }] },
});

/** Coloured soft shadow. */
export function shadow(o: { id: string; parent: string; color: string; width: number; height: number; x?: number; y?: number; cornerRadius?: number; opacity?: number; blur?: number; points?: ShapeSpec["points"] }): ShapeSpec {
  const blur = o.blur ?? 18, base = { id: o.id, parent: o.parent, x: o.x ?? 0, y: o.y ?? 0, opacity: o.opacity ?? 1 };
  if (!o.points && o.cornerRadius === undefined) {
    const width = o.width + blur, height = o.height + blur;
    return { ...base, type: "ellipse" as const, width, height, fill: soft(o.color, 0.5, Math.max(width, height) / 2) };
  }
  // A gradient cannot follow a rect or polygon outline, so a paler wide stroke stands in for the soft edge.
  return {
    ...base,
    ...(o.points ? { type: "polygon" as const, points: o.points } : { type: "rect" as const, width: o.width * 0.9, height: o.height * 0.92, cornerRadius: o.cornerRadius }),
    fill: { color: alpha(o.color, 0.2) },
    stroke: { color: alpha(o.color, 0.07), thickness: blur * 0.45 },
  };
}

/** The common "solid object": coloured shadow, gradient disc, thin rim light. */
export function orb(scene: SceneSpec, o: { id: string; parent: string; d: number; look: Look }): void {
  const { id, parent, d, look: k } = o;
  scene.shapes!.push(
    shadow({ id: id + "-shadow", parent, color: k.lo, width: d * 0.86, height: d * 0.86, y: d * 0.1 }),
    { id, parent, type: "ellipse", x: 0, y: 0, width: d, height: d, fill: vgrad(k.hi, k.lo, d) },
    { id: id + "-rim", parent, type: "ellipse", x: 0, y: 0, width: d - 6, height: d - 6, stroke: { color: alpha("#ffffff", 0.28), thickness: 2.5 } },
  );
}

/** Four-point sparkle. */
export function star(id: string, parent: string, r: number, color: string): ShapeSpec {
  const w = r * 0.3;
  return {
    id, parent, type: "polygon", x: 0, y: 0, fill: { color },
    points: [[0, -r], [w, -w], [r, 0], [w, w], [0, r], [-w, w], [-r, 0], [-w, -w]].map(([x, y]) => ({ x, y, radius: 1.5 })),
  };
}

export const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value }] });

const FAST = springFor({ settle: 0.28 });

/** Sparkles flying outward. Returns the tracks plus the matching rest (hidden) tracks, which key the same properties. */
export function sparks(scene: SceneSpec, o: { prefix: string; parent: string; n: number; from: number; to: number; size: number; colors: string[]; at: number; speed: number; phase?: number }) {
  const bo = { fps: 60, speed: o.speed };
  const tracks: TrackSpec[] = [], rest: TrackSpec[] = [], curves: Curve[] = [];
  for (let i = 0; i < o.n; i++) {
    const id = o.prefix + i, a = ((i + (o.phase ?? 0.5)) * 2 * Math.PI) / o.n - Math.PI / 2, t0 = o.at + i * 0.012;
    scene.groups!.push({ id, parent: o.parent, x: o.from * Math.cos(a), y: o.from * Math.sin(a), opacity: 0, scaleX: 0.3, scaleY: 0.3 });
    scene.shapes!.push(star(id + "-star", id, i % 2 ? o.size * 0.7 : o.size, o.colors[i % o.colors.length]));
    const dist = simulate({ from: o.from, steps: [{ at: t0, to: i % 2 ? o.to * 0.9 : o.to }], spring: SPRING.calm });
    const fade = simulate({ from: 0, steps: [{ at: t0, to: 1 }, { at: t0 + 0.17, to: 0 }], spring: FAST });
    const size = simulate({ from: 0.3, steps: [{ at: t0, to: 1.1 }, { at: t0 + 0.15, to: 0.3 }], spring: FAST });
    const x = map(dist, (r) => r * Math.cos(a)), y = map(dist, (r) => r * Math.sin(a));
    curves.push(x, y, fade, size);
    tracks.push(bakeTrack(id, "x", x, bo), bakeTrack(id, "y", y, bo), bakeTrack(id, "opacity", fade, bo), bakeTrack(id, "scaleX", size, bo), bakeTrack(id, "scaleY", size, bo));
    rest.push(hold(id, "x", o.from * Math.cos(a)), hold(id, "y", o.from * Math.sin(a)), hold(id, "opacity", 0), hold(id, "scaleX", 0.3), hold(id, "scaleY", 0.3));
  }
  return { tracks, rest, curves };
}

/** A ring that expands from the object and fades: the "it landed" ripple. */
export function ripple(scene: SceneSpec, o: { id: string; parent: string; d: number; color: string; grow: number; at: number; speed: number; thickness?: number; cornerRadius?: number }) {
  const bo = { fps: 60, speed: o.speed };
  scene.shapes!.push({
    id: o.id, parent: o.parent, x: 0, y: 0, width: o.d, height: o.d, opacity: 0,
    ...(o.cornerRadius !== undefined ? { type: "rect" as const, cornerRadius: o.cornerRadius } : { type: "ellipse" as const }),
    stroke: { color: o.color, thickness: o.thickness ?? 5 },
  });
  const size = simulate({ from: 1, steps: [{ at: o.at, to: o.grow }, { at: o.at + 0.4, to: 1 }], spring: SPRING.calm });
  const fade = simulate({ from: 0, steps: [{ at: o.at, to: 1 }, { at: o.at + 0.09, to: 0 }], spring: FAST });
  return {
    curves: [size, fade],
    tracks: [bakeTrack(o.id, "scaleX", size, bo), bakeTrack(o.id, "scaleY", size, bo), bakeTrack(o.id, "opacity", fade, bo)],
    rest: [hold(o.id, "scaleX", 1), hold(o.id, "scaleY", 1), hold(o.id, "opacity", 0)],
  };
}

/** Neutral colours for cards and placeholder content; the hue follows the template's main colour. */
export function surface(k: Look, theme: "light" | "dark") {
  const { h } = hexToOklch(k.main), dark = theme === "dark";
  return {
    top: dark ? oklch(0.34, 0.025, h) : "#ffffff",
    bottom: dark ? oklch(0.28, 0.025, h) : oklch(0.97, 0.01, h),
    edge: dark ? alpha("#ffffff", 0.12) : alpha(oklch(0.5, 0.09, h), 0.18),
    line: dark ? oklch(0.47, 0.025, h) : oklch(0.89, 0.022, h),
    ink: dark ? oklch(0.93, 0.01, h) : oklch(0.36, 0.045, h),
  };
}

/** Raised card: soft shadow (`id-shadow`) under a gently shaded face (`id`). */
export function panel(scene: SceneSpec, o: { id: string; parent: string; width: number; height: number; cornerRadius: number; look: Look; theme: "light" | "dark"; x?: number; y?: number }): void {
  const { id, parent, width, height, cornerRadius, x = 0, y = 0 } = o, s = surface(o.look, o.theme), dark = o.theme === "dark";
  scene.shapes!.push(
    shadow({ id: id + "-shadow", parent, color: dark ? "#000000" : o.look.lo, width, height, x, y: y + 7, cornerRadius, blur: 16, opacity: dark ? 1 : 0.7 }),
    { id, parent, type: "rect", x, y, width, height, cornerRadius, fill: vgrad(s.top, s.bottom, height), stroke: { color: s.edge, thickness: 1.5 } },
  );
}
