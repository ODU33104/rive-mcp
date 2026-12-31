// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, shadow, vgrad } from "./kit.js";
import { pose, toggleSM } from "./sm.js";

const Y_OFF = 85, Y_ON = 43;
type Bezier = [number, number, number, number];

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const ms = (n: number) => Math.round(n / speed);
  const rect = (id: string, x: number, y: number, width: number, height: number, cornerRadius: number, extra: Record<string, unknown> = {}) =>
    ({ type: "rect" as const, id, parent: "root", x, y, width, height, cornerRadius, ...extra });

  // Icon and text are separate groups so they trail the card instead of moving as one block.
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.34, scaleY: 1.34 },
    { id: "toast", parent: "stage", x: 0, y: Y_OFF, opacity: 0 },
    { id: "toast-icon", parent: "toast", x: -55, y: 0, scaleX: 0.4, scaleY: 0.4, opacity: 0 },
    { id: "toast-text", parent: "toast", x: -6, y: 0, opacity: 0 },
  );
  panel(scene, { id: "screen", parent: "stage", width: 178, height: 151, cornerRadius: 22, look: k, theme });
  const page = { parent: "stage" };
  scene.shapes!.push(
    { type: "ellipse" as const, id: "avatar", parent: "stage", x: -64, y: -52, width: 20, height: 20, fill: vgrad(k.hi, k.lo, 20) },
    rect("toolbar", -20, -52, 54, 9, 4.5, { ...page, fill: { color: sf.ink } }),
    rect("content1", -39, -18, 70, 40, 9, { ...page, fill: { color: k.tint2 } }),
    rect("content2", 39, -18, 70, 40, 9, { ...page, fill: { color: k.tint2 } }),
    rect("content3", 0, 14, 148, 8, 4, { ...page, fill: { color: sf.line } }),
    rect("content4", -24, 30, 100, 8, 4, { ...page, fill: { color: sf.line } }),
    shadow({ id: "toast-shadow", parent: "toast", color: "#0B1020", width: 150, height: 40, y: 9, cornerRadius: 16, blur: 14, opacity: 0.55 }),
    rect("toast-card", 0, 0, 162, 46, 16, { parent: "toast", fill: vgrad(k.hi, k.lo, 46) }),
    { type: "ellipse" as const, id: "toast-disc", parent: "toast-icon", x: 0, y: 0, width: 28, height: 28, fill: { color: "#FFFFFF" } },
    {
      type: "polygon" as const, id: "toast-check", parent: "toast-icon", x: 0, y: 0, closed: false,
      points: [{ x: -6.5, y: 0 }, { x: -1.5, y: 5 }, { x: 7, y: -5 }],
      stroke: { color: k.lo, thickness: 3.8, cap: "round" as const, join: "round" as const },
    },
    rect("toast-title", 9, -7, 68, 8, 4, { parent: "toast-text", fill: { color: "#FFFFFF" } }),
    rect("toast-sub", 2, 8, 54, 6, 3, { parent: "toast-text", fill: { color: "#FFFFFF" }, opacity: 0.7 }),
  );

  // First in the list so galleries show the toast; the state machine never uses it.
  pose(scene, "preview", [["toast", "y", Y_ON], ["toast", "opacity", 1], ["toast-icon", "scaleX", 1], ["toast-icon", "scaleY", 1], ["toast-icon", "opacity", 1], ["toast-text", "x", 0], ["toast-text", "opacity", 1]]);
  pose(scene, "toast_off", [["toast", "y", Y_OFF], ["toast", "opacity", 0]]);
  pose(scene, "toast_on", [["toast", "y", Y_ON], ["toast", "opacity", 1]]);
  pose(scene, "icon_off", [["toast-icon", "scaleX", 0.4], ["toast-icon", "scaleY", 0.4], ["toast-icon", "opacity", 0]]);
  pose(scene, "icon_on", [["toast-icon", "scaleX", 1], ["toast-icon", "scaleY", 1], ["toast-icon", "opacity", 1]]);
  pose(scene, "text_off", [["toast-text", "x", -6], ["toast-text", "opacity", 0]]);
  pose(scene, "text_on", [["toast-text", "x", 0], ["toast-text", "opacity", 1]]);

  const OUT: Bezier = [0.45, 0, 0.6, 1]; // leaving: quick, no overshoot (a negative scale would flip the icon)
  scene.stateMachine = toggleSM({
    input: "isOpen",
    layers: [
      { name: "Toast", off: "toast_off", on: "toast_on", ms: ms(300), easing: [0.25, 0.6, 0.3, 1.3], msOff: ms(190), easingOff: OUT },
      { name: "Icon", off: "icon_off", on: "icon_on", ms: ms(360), easing: [0.5, 0, 0.3, 1.5], msOff: ms(120), easingOff: [0.4, 0, 0.6, 1] },
      { name: "Text", off: "text_off", on: "text_on", ms: ms(380), easing: [0.5, 0, 0.3, 1], msOff: ms(120), easingOff: [0.4, 0, 0.6, 1] },
    ],
  });
  return {
    target: "toast", property: "y",
    steps: [{ input: "isOpen", value: true, advance: 0.7 / speed }, { input: "isOpen", value: false, advance: 0.7 / speed }, { input: "isOpen", value: true, advance: 0.7 / speed }],
    expected: [Y_ON, Y_OFF, Y_ON], tolerance: 0.025,
  };
};
