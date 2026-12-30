// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { SPRING, simulate, follow, map, bakeTrack, durationFrames, type Curve } from "../motion.js";
import { pose, toggleSM, easeCurve } from "./sm.js";

const X = 41; // indicator travel; the 170-wide rail minus the 76-wide bar leaves room for ~7% overshoot
const EASE: [number, number, number, number] = [0.3, 0, 0.3, 1.24];
const MOVE_MS = 260;
const STRETCH = 0.36; // peak extra width while sliding (height compensates to keep volume)

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const ms = (n: number) => Math.round(n / speed);
  const ink = theme === "dark" ? "#F1F5F9" : "#253047";
  const dim = 0.8;

  scene.groups!.push(
    { id: "indicator", parent: "root", x: -X, y: 0 },
    { id: "indicator-stretch", parent: "indicator", x: 0, y: 17 },
  );
  const rail = { id: "tabs", type: "rect" as const, parent: "root", x: 0, y: 0, width: 170, height: 52, cornerRadius: 17, fill: { color: palette.bg }, stroke: { color: palette.outline, thickness: 2 } };
  const stroke = { color: ink, thickness: 2.5, cap: "round" as const, join: "round" as const };
  const sq = [-5, 5].flatMap((a) => [-5, 5].map((b) => ({ x: a, y: b })));
  scene.shapes!.push(
    rail,
    { id: "selected", type: "rect", parent: "indicator-stretch", x: 0, y: 0, width: 76, height: 6, cornerRadius: 3, fill: { gradient: { type: "linear", start: { x: -38, y: -3 }, end: { x: 38, y: 3 }, stops: [{ color: palette.primary, position: 0 }, { color: palette.primaryStrong, position: 1 }] } } },
    { id: "first-icon", type: "polygon", parent: "root", x: -52, y: -5, points: [sq[0], sq[2], sq[3], sq[1], sq[0]], closed: false, stroke },
    { id: "first-label", type: "rect", parent: "root", x: -30, y: -5, width: 24, height: 5, cornerRadius: 2.5, fill: { color: ink } },
    { id: "second-icon", type: "ellipse", parent: "root", x: 29, y: -5, width: 12, height: 12, fill: { color: ink }, opacity: dim },
    { id: "second-label", type: "rect", parent: "root", x: 49, y: -5, width: 24, height: 5, cornerRadius: 2.5, fill: { color: ink }, opacity: dim },
  );

  pose(scene, "ind_off", [["indicator", "x", -X]]);
  pose(scene, "ind_on", [["indicator", "x", X]]);
  pose(scene, "lab_off", [["first-icon", "opacity", 1], ["first-label", "opacity", 1], ["second-icon", "opacity", dim], ["second-label", "opacity", dim]]);
  pose(scene, "lab_on", [["first-icon", "opacity", dim], ["first-label", "opacity", dim], ["second-icon", "opacity", 1], ["second-label", "opacity", 1]]);

  const o = { fps: 60, speed };
  // Stretch is windowed to the middle of the slide (done by the time the bar first reaches its target (the bezier arrives at ~half time, then overshoots)),
  // so the bar is never wide at the rail edge; sin^2 keeps value and slope at rest on both ends.
  const stretch = () => {
    const base = easeCurve(-X, X, EASE, MOVE_MS / 1000);
    const N = base.values.length - 1;
    const sx = follow(map({ ...base, values: base.values.map((_, i) => 1 + STRETCH * Math.sin(Math.PI * Math.min(1, Math.max(0, (i / N - 0.02) / 0.34))) ** 2) }, (x) => x), SPRING.snap);
    const sy = map(sx, (a) => 1 / a);
    return { sx, sy };
  };
  const st = stretch();
  // Selected label pops once the bar has nearly arrived.
  const bounce = simulate({ from: 1, steps: [{ at: 0.13, to: 1.06 }, { at: 0.2, to: 1 }], spring: SPRING.pop });
  const labels = ["first-icon", "first-label", "second-icon", "second-label"];
  const kf = (target: string, property: "scaleX" | "scaleY", v: number) => ({ target, property, keyframes: [{ frame: 0, value: v }] });
  const flat = (name: string) => ({ name, fps: 60, duration: 1, loop: "oneShot" as const });
  scene.animations!.push(
    { ...flat("stretch_rest"), tracks: [kf("indicator-stretch", "scaleX", 1), kf("indicator-stretch", "scaleY", 1)] },
    ...["stretch_on", "stretch_off"].map((name) => ({ name, fps: 60, duration: durationFrames([st.sx], o), loop: "oneShot" as const, tracks: [bakeTrack("indicator-stretch", "scaleX", st.sx, o), bakeTrack("indicator-stretch", "scaleY", st.sy, o)] })),
    { ...flat("bounce_rest"), tracks: labels.flatMap((l) => [kf(l, "scaleX", 1), kf(l, "scaleY", 1)]) },
    ...[["bounce_on", "second"], ["bounce_off", "first"]].map(([name, who]) => ({
      name, fps: 60, duration: durationFrames([bounce], o), loop: "oneShot" as const,
      tracks: labels.flatMap((l) => (["scaleX", "scaleY"] as const).map((p) => l.startsWith(who) ? bakeTrack(l, p, bounce, o) : kf(l, p, 1))),
    })),
  );
  const popMs = (c: Curve) => Math.round((durationFrames([c], o) * 1000) / 60);

  scene.stateMachine = toggleSM({
    input: "isSecond",
    layers: [
      { name: "Indicator", off: "ind_off", on: "ind_on", ms: ms(MOVE_MS), easing: EASE },
      { name: "Labels", off: "lab_off", on: "lab_on", ms: ms(180), easing: [0, 0, 0.2, 1] },
    ],
    decor: [
      { name: "Stretch", rest: "stretch_rest", onPop: "stretch_on", offPop: "stretch_off", popMs: popMs(st.sx) },
      { name: "Bounce", rest: "bounce_rest", onPop: "bounce_on", offPop: "bounce_off", popMs: popMs(bounce) },
    ],
  });
  const adv = 0.7 / speed;
  return {
    target: "indicator", property: "x",
    steps: [{ input: "isSecond", value: true, advance: adv }, { input: "isSecond", value: false, advance: adv }, { input: "isSecond", value: true, advance: adv }],
    expected: [X, -X, X], tolerance: 0.025,
  };
};
