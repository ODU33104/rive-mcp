// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, shadow, vgrad } from "./kit.js";
import { SPRING, simulate, follow, map, bakeTrack, durationFrames, type Curve } from "../motion.js";
import { pose, toggleSM, easeCurve } from "./sm.js";

const X = 41; // indicator travel; the 170-wide rail minus the 76-wide bar leaves room for ~7% overshoot
const EASE: [number, number, number, number] = [0.3, 0, 0.3, 1.24];
const MOVE_MS = 260;
const STRETCH = 0.36; // peak extra width while sliding (height compensates to keep volume)

const rect = (id: string, x: number, y: number, width: number, height: number, cornerRadius: number, color: string, opacity = 1) =>
  ({ id, type: "rect" as const, parent: "stage", x, y, width, height, cornerRadius, fill: { color }, opacity });

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const ms = (n: number) => Math.round(n / speed);
  const k = look(palette, theme), sf = surface(k, theme);

  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.32, scaleY: 1.32 },
  );
  panel(scene, { id: "page", parent: "stage", y: 38, width: 176, height: 78, cornerRadius: 18, look: k, theme });
  scene.shapes!.push(
    rect("page1-hero", -44, 38, 62, 52, 10, k.tint2),
    rect("page1-a", 34, 26, 74, 10, 5, sf.ink),
    rect("page1-b", 28, 43, 62, 8, 4, sf.line),
    rect("page1-c", 34, 57, 74, 8, 4, sf.line),
    ...[20, 38, 56].flatMap((y, i) => [
      { id: "page2-dot" + i, type: "ellipse" as const, parent: "stage", x: -62, y, width: 12, height: 12, fill: { color: k.main }, opacity: 0 },
      rect("page2-row" + i, 10, y, 112, 9, 4.5, sf.line, 0),
    ]),
  );
  panel(scene, { id: "tabs", parent: "stage", y: -34, width: 182, height: 54, cornerRadius: 27, look: k, theme });
  scene.groups!.push(
    { id: "indicator", parent: "stage", x: -X, y: -34 },
    { id: "indicator-stretch", parent: "indicator", x: 0, y: 0 },
  );
  scene.shapes!.push(
    shadow({ id: "selected-shadow", parent: "indicator-stretch", color: k.lo, width: 72, height: 34, y: 5, cornerRadius: 17, blur: 10, opacity: 0.5 }),
    { id: "selected", type: "rect", parent: "indicator-stretch", x: 0, y: 0, width: 82, height: 44, cornerRadius: 22, fill: vgrad(k.hi, k.lo, 44) },
  );
  // Each tab has an ink copy for the resting state and a white copy for when the pill is under it.
  const icon = (id: string, x: number, color: string, opacity: number, round: boolean) => round
    ? { id, type: "ellipse" as const, parent: "stage", x, y: -34, width: 13, height: 13, stroke: { color, thickness: 3.5 }, opacity }
    : { id, type: "rect" as const, parent: "stage", x, y: -34, width: 13, height: 13, cornerRadius: 3, stroke: { color, thickness: 3.5 }, opacity };
  const tab = (p: string, cx: number, round: boolean, on: number) => [
    icon(p + "-base-icon", cx - 16, sf.ink, 1 - on, round),
    rect(p + "-base-label", cx + 9, -34, 25, 7, 3.5, sf.ink, 1 - on),
    icon(p + "-icon", cx - 16, "#ffffff", on, round),
    rect(p + "-label", cx + 9, -34, 25, 7, 3.5, "#ffffff", on),
  ];
  scene.shapes!.push(...tab("first", -X, false, 1), ...tab("second", X, true, 0));

  pose(scene, "ind_off", [["indicator", "x", -X]]);
  pose(scene, "ind_on", [["indicator", "x", X]]);
  for (const [name, on] of [["lab_off", 0], ["lab_on", 1]] as const) {
    pose(scene, name, [
      ...["icon", "label"].flatMap((p) => [
        ["first-" + p, "opacity", 1 - on], ["first-base-" + p, "opacity", on],
        ["second-" + p, "opacity", on], ["second-base-" + p, "opacity", 1 - on],
      ] as [string, "opacity", number][]),
      ...["page1-hero", "page1-a", "page1-b", "page1-c"].map((t) => [t, "opacity", 1 - on] as [string, "opacity", number]),
      ...[0, 1, 2].flatMap((i) => [["page2-dot" + i, "opacity", on], ["page2-row" + i, "opacity", on]] as [string, "opacity", number][]),
    ]);
  }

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
