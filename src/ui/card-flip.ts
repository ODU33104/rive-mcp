// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, vgrad, shadow, star, alpha } from "./kit.js";
import { SPRING, springFor, simulate, map, evalCurve, bakeTrack, durationFrames, type Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec, ShapeSpec } from "../rivWriter.js";

// Trigger type: every play turns the card half a turn (front -> back, then back -> front), so the end pose of one
// flip is the start pose of the next. The card's scaleX is cos(angle); past 90 degrees it goes negative (a real turn),
// and the back face carries a static scaleX of -1 so it reads unmirrored.
const SPIN = springFor({ overshoot: 0.07, settle: 0.5 });
const LIFT = SPRING.travel;
const CROSSFADE_MS = 70;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const o = { fps: 60, speed };

  // --- shapes ---
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.35, scaleY: 1.35 },
    { id: "card", parent: "stage", x: 0, y: 0 },
    { id: "front", parent: "card", x: 0, y: 0 },
    { id: "back", parent: "card", x: 0, y: 0, opacity: 0, scaleX: -1 },
  );
  const S = scene.shapes!;
  S.push(
    { ...shadow({ id: "shadow", parent: "card", color: theme === "dark" ? "#000000" : k.lo, width: 132, height: 156, y: 9, cornerRadius: 20, blur: 18 }), opacity: 0.55 },
    { id: "base", parent: "card", type: "rect", x: 0, y: 0, width: 132, height: 156, cornerRadius: 20, fill: vgrad(s.top, s.bottom, 156), stroke: { color: s.edge, thickness: 1.5 } },
    { id: "front-top", parent: "front", type: "rect", x: 0, y: -24, width: 114, height: 90, cornerRadius: 13, fill: vgrad(k.hi, k.lo, 90) },
    { id: "front-orb", parent: "front", type: "ellipse", x: 0, y: -24, width: 48, height: 48, fill: { color: alpha("#ffffff", 0.95) } },
    { ...star("front-star", "front", 17, k.main), y: -24 },
    { id: "front-title", parent: "front", type: "rect", x: -16, y: 40, width: 80, height: 9, cornerRadius: 4.5, fill: { color: s.ink } },
    { id: "front-sub", parent: "front", type: "rect", x: -28, y: 57, width: 56, height: 7, cornerRadius: 3.5, fill: { color: s.line } },
    { id: "back-top", parent: "back", type: "rect", x: 0, y: -24, width: 114, height: 90, cornerRadius: 13, fill: vgrad(k.mint, "#12a67a", 90) },
    { id: "back-badge", parent: "back", type: "ellipse", x: 0, y: -24, width: 52, height: 52, fill: { color: "#FFFFFF" } },
    { id: "back-check", parent: "back", type: "polygon", x: 0, y: -24, closed: false, points: [{ x: -13, y: 1 }, { x: -4, y: 10 }, { x: 14, y: -10 }], stroke: { color: "#12a67a", thickness: 7, cap: "round", join: "round" } },
  );
  for (let i = 0; i < 3; i++) S.push({ id: "back-line" + i, parent: "back", type: "rect", x: -9 * i, y: 36 + i * 14, width: 96 - i * 18, height: 7, cornerRadius: 3.5, fill: { color: i ? s.line : s.ink } });

  const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10); };
  const dss = (x: number) => (x <= 0 || x >= 1 ? 0 : 30 * x * x * (1 - x) * (1 - x));
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });

  // One half-turn from `a0` degrees. Wind-up back 10 degrees first, then a spring that overshoots ~7% (the landing bounce).
  const flip = (name: string, a0: number) => {
    const a1 = a0 + 180;
    const ang = simulate({ from: a0, steps: [{ at: 0, to: a0 - 14 }, { at: 0.07, to: a1 }], spring: SPIN });
    // Lift: dip while winding up, rise through the turn (the card comes toward the viewer), settle flat.
    const lift = simulate({ from: 1, steps: [{ at: 0, to: 0.97 }, { at: 0.07, to: 1.04 }, { at: 0.27, to: 1 }], spring: LIFT });
    const rise = simulate({ from: 0, steps: [{ at: 0, to: 2 }, { at: 0.07, to: -6 }, { at: 0.27, to: 0 }], spring: LIFT });
    const n = Math.max(ang.values.length, lift.values.length, rise.values.length), hz = ang.hz;
    const at = (c: Curve, i: number) => evalCurve(c, i / hz);
    const mk = (fn: (a: number, da: number, L: number, dL: number) => [number, number]): Curve => {
      const values: number[] = [], velocities: number[] = [];
      for (let i = 0; i < n; i++) { const a = at(ang, i), l = at(lift, i); const [p, v] = fn((a.p * Math.PI) / 180, (a.v * Math.PI) / 180, l.p, l.v); values.push(p); velocities.push(v); }
      return { hz, values, velocities };
    };
    const tracks: TrackSpec[] = [];
    const curves: Curve[] = [];
    const add = (target: string, p: TrackSpec["property"], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, p, c, o)); };
    add("card", "scaleX", mk((a, da, L, dL) => [Math.cos(a) * L, -Math.sin(a) * da * L + Math.cos(a) * dL]));
    add("card", "scaleY", mk((_a, _da, L, dL) => [L, dL]));
    add("card", "y", { hz, values: Array.from({ length: n }, (_, i) => at(rise, i).p), velocities: Array.from({ length: n }, (_, i) => at(rise, i).v) });
    // Face swap sits at edge-on (cos = 0) where the whole card is a sliver; a narrow smooth step keeps it hidden.
    const frontVis = mk((a, da) => { const c = Math.cos(a), u = (c + 0.06) / 0.12; return [ss(u), (dss(u) / 0.12) * -Math.sin(a) * da]; });
    add("front", "opacity", frontVis);
    add("back", "opacity", map(frontVis, (x) => 1 - x));
    // Shadow spreads and thins as the card lifts.
    add("shadow", "scaleX", map({ hz, values: Array.from({ length: n }, (_, i) => at(lift, i).p), velocities: Array.from({ length: n }, (_, i) => at(lift, i).v) }, (L) => 1 + 2 * (L - 1)));
    add("shadow", "opacity", map({ hz, values: Array.from({ length: n }, (_, i) => at(lift, i).p), velocities: Array.from({ length: n }, (_, i) => at(lift, i).v) }, (L) => 0.55 - 5 * (L - 1)));
    return { name, tracks, duration: durationFrames(curves, o) };
  };
  const A = flip("flip", 0), B = flip("flip2", 180);
  // Idle = front showing, card flat. The twin states cover both faces, so every key is present in each animation.
  const idle: TrackSpec[] = [
    hold("card", "scaleX", 1), hold("card", "scaleY", 1), hold("card", "y", 0),
    hold("front", "opacity", 1), hold("back", "opacity", 0), hold("shadow", "scaleX", 1), hold("shadow", "opacity", 0.55),
  ];
  scene.animations!.push(
    { name: A.name, fps: 60, duration: A.duration, loop: "oneShot", tracks: A.tracks },
    { name: B.name, fps: 60, duration: B.duration, loop: "oneShot", tracks: B.tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );
  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "active", animation: "flip" }, { name: "active2", animation: "flip2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "active", durationMs: mix, easing: "ease-out", condition: play },
      { from: "active", to: "active2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "active2", to: "active", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "card", property: "scaleX", steps: [{ input: "play", advance: 1.0 / speed }], expected: [-1], tolerance: 0.05 };
};
