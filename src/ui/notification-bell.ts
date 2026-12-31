// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, alpha } from "./kit.js";
import { keyProbe } from "./sm.js";
import { SPRING, springFor, simulate, follow, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type: the bell swings from its hanging point as a damped pendulum and stops at rest.
const CROSSFADE_MS = 70;
const PENDULUM = springFor({ overshoot: 0.6, settle: 0.6 });
const LAG = springFor({ overshoot: 0.15, settle: 0.4 });
const BELL_Y = -42; // hanging point in root space (group origin)
const SWING = 12;   // initial target; the short kick reaches less than this
const CLAPPER_PIVOT = 40;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves: Curve[] = [];
  const add = (target: string, props: TrackSpec["property"][], c: Curve) => {
    curves.push(c);
    for (const p of props) tracks.push(bakeTrack(target, p, c, o));
  };
  const both: TrackSpec["property"][] = ["scaleX", "scaleY"];
  const gold = vgrad("#FFD960", "#FF9F1A", 76, 32), deep = "#F2890F";

  // --- shapes (figures kept from the old template; clapper now hangs from its own pivot group) ---
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: -2, scaleX: 1.45, scaleY: 1.45 },
    { id: "bell", parent: "stage", x: 0, y: BELL_Y },
    { id: "clapper-arm", parent: "bell", x: 0, y: CLAPPER_PIVOT },
  );
  scene.shapes!.push(
    { id: "halo", parent: "stage", type: "ellipse", x: 0, y: 0, width: 132, height: 132, fill: { color: k.tint } },
  );
  // Sound waves: one arc pair per side, pulsing outward while the bell rings.
  const WAVES = [{ r: 58, a: 24, at: 0.02, w: 6 }, { r: 72, a: 20, at: 0.12, w: 5 }];
  const waveIds: string[] = [];
  WAVES.forEach((w, n) => {
    for (const side of [-1, 1]) {
      const id = "sound" + n + (side < 0 ? "l" : "r");
      waveIds.push(id);
      scene.groups!.push({ id, parent: "stage", x: 0, y: -4, opacity: 0 });
      scene.shapes!.push({ id: id + "-arc", parent: id, type: "polygon", x: 0, y: 0, closed: false,
        points: Array.from({ length: 9 }, (_, i) => { const t = ((i / 8) * 2 - 1) * (w.a * Math.PI / 180); return { x: side * w.r * Math.cos(t), y: w.r * Math.sin(t) }; }),
        stroke: { color: k.main, thickness: w.w, cap: "round", join: "round" } });
    }
  });
  scene.shapes!.push(
    shadow({ id: "bell-shadow", parent: "bell", color: "#E07800", width: 74, height: 62, y: 48, blur: 14 }),
    { id: "clapper", parent: "clapper-arm", type: "ellipse", x: 0, y: 81 - CLAPPER_PIVOT, width: 23, height: 20, fill: { color: deep } },
    { id: "cap", parent: "bell", type: "ellipse", x: 0, y: 0, width: 17, height: 15, fill: { color: deep } },
    { id: "bell-shell", parent: "bell", type: "polygon", x: 0, y: 0, fill: gold,
      points: [{ x: 0, y: 0, radius: 14 }, { x: 29, y: 13, radius: 18 }, { x: 32, y: 48, radius: 11 }, { x: 45, y: 68, radius: 8 }, { x: -45, y: 68, radius: 8 }, { x: -32, y: 48, radius: 11 }, { x: -29, y: 13, radius: 18 }] },
    { id: "rim", parent: "bell", type: "rect", x: 0, y: 69, width: 96, height: 10, cornerRadius: 5, fill: { color: deep } },
    { id: "bell-light", parent: "bell", type: "polygon", x: 0, y: 0, closed: false, points: [{ x: -21, y: 46 }, { x: -19, y: 22, radius: 14 }, { x: -7, y: 11 }], stroke: { color: alpha("#ffffff", 0.75), thickness: 7, cap: "round", join: "round" } },
    { id: "notice", parent: "stage", type: "ellipse", x: 35, y: -31, width: 30, height: 30, fill: vgrad("#FF7A8A", "#F0304E", 30), stroke: { color: "#ffffff", thickness: 3.5 } },
  );

  // --- ring: hop (-3), kick the pendulum, clapper and badge follow ---
  const rot = simulate({ from: 0, steps: [{ at: 0, to: SWING }, { at: 0.08, to: 0 }], spring: PENDULUM });
  add("bell", ["rotation"], rot);
  add("bell", ["y"], simulate({ from: BELL_Y, steps: [{ at: 0, to: BELL_Y - 3 }, { at: 0.08, to: BELL_Y }], spring: SPRING.calm }));
  add("clapper-arm", ["rotation"], follow(rot, LAG, { gain: 1.45, delay: 0.05 }));
  add("notice", both, simulate({ from: 1, steps: [{ at: 0.1, to: 1.25 }, { at: 0.18, to: 1 }], spring: SPRING.pop }));

  WAVES.forEach((w, n) => {
    const fade = simulate({ from: 0, steps: [{ at: w.at, to: 1 }, { at: w.at + 0.22, to: 0 }, { at: w.at + 0.36, to: 0.7 }, { at: w.at + 0.56, to: 0 }], spring: SPRING.snap });
    const size = simulate({ from: 0.86, steps: [{ at: w.at, to: 1.08 }, { at: w.at + 0.34, to: 0.9 }, { at: w.at + 0.36, to: 1.08 }], spring: SPRING.calm });
    for (const id of waveIds.filter((s) => s.startsWith("sound" + n))) { add(id, ["opacity"], fade); add(id, both, size); }
  });

  // --- idle: one-frame rest pose; every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    hold("bell", "rotation", 0), hold("bell", "y", BELL_Y), hold("clapper-arm", "rotation", 0),
    ...both.map((p) => hold("notice", p, 1)),
    ...waveIds.flatMap((id) => [hold(id, "opacity", 0), ...both.map((p) => hold(id, p, 0.86))]),
  ];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "ring", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "ring2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "ring", animation: "ring" }, { name: "ring2", animation: "ring2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "ring", durationMs: mix, easing: "ease-out", condition: play },
      { from: "ring", to: "ring2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "ring2", to: "ring", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return keyProbe(scene, "ring", "bell", "rotation", "play", mix);
};
