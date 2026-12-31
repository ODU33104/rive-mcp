// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, star, vgrad } from "./kit.js";
import { pose, toggleSM } from "./sm.js";

const S0 = 0.86, Y0 = 10;
type Bezier = [number, number, number, number];

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const ms = (n: number) => Math.round(n / speed);
  const rect = (id: string, x: number, y: number, width: number, height: number, cornerRadius: number, extra: Record<string, unknown> = {}) =>
    ({ type: "rect" as const, id, parent: "root", x, y, width, height, cornerRadius, ...extra });

  // Text and buttons are separate groups so they can arrive one after the other, after the panel.
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.3, scaleY: 1.3 },
    { id: "dialog", parent: "stage", x: 0, y: Y0, scaleX: S0, scaleY: S0, opacity: 0 },
    { id: "dialog-text", parent: "dialog", x: 0, y: 6, opacity: 0 },
    { id: "dialog-buttons", parent: "dialog", x: 0, y: 6, opacity: 0 },
  );
  // A small app screen underneath, so the closed state still shows what the dialog opens over.
  panel(scene, { id: "page", parent: "stage", width: 180, height: 160, cornerRadius: 22, look: k, theme });
  const page = { parent: "stage" };
  scene.shapes!.push(
    rect("backline1", -34, -67, 80, 12, 6, { ...page, fill: { color: sf.line } }),
    rect("page-card1", -40, -19, 68, 46, 10, { ...page, fill: vgrad(k.pink, k.hue(60), 46) }),
    rect("page-card2", 40, -19, 68, 46, 10, { ...page, fill: vgrad(k.mint, k.sky, 46) }),
    rect("backline2", 0, 20, 148, 10, 5, { ...page, fill: { color: sf.line } }),
    rect("page-button", 0, 50, 92, 18, 9, { ...page, fill: vgrad(k.hi, k.lo, 18) }),
    rect("backdrop", 0, 0, 180, 160, 22, { ...page, fill: { color: "#3A4366" }, opacity: 0 }),
  );
  panel(scene, { id: "dialog-panel", parent: "dialog", width: 136, height: 132, cornerRadius: 22, look: k, theme });
  scene.shapes!.push(
    rect("hero", 0, -34, 122, 50, 16, { parent: "dialog", fill: vgrad(k.hi, k.lo, 50) }),
    { ...star("hero-star1", "dialog-text", 7, k.gold), x: -42, y: -42 },
    { ...star("hero-star2", "dialog-text", 5, "#FFFFFF"), x: -31, y: -23 },
    { ...star("hero-star3", "dialog-text", 7, k.gold), x: 42, y: -28 },
    { ...star("hero-star4", "dialog-text", 5, "#FFFFFF"), x: 32, y: -46 },
    { type: "ellipse" as const, id: "icon", parent: "dialog-text", x: 0, y: -34, width: 36, height: 36, fill: { color: "#FFFFFF" } },
    {
      type: "polygon" as const, id: "tick", parent: "dialog-text", x: 0, y: -34, closed: false,
      points: [{ x: -8, y: 0 }, { x: -2, y: 6 }, { x: 9, y: -6 }],
      stroke: { color: k.main, thickness: 5, cap: "round" as const, join: "round" as const },
    },
    rect("heading", 0, 5, 78, 11, 5.5, { parent: "dialog-text", fill: { color: sf.ink } }),
    rect("line1", 0, 20, 98, 7, 3.5, { parent: "dialog-text", fill: { color: sf.line } }),
    rect("cancel", -30, 44, 52, 24, 12, { parent: "dialog-buttons", fill: { color: sf.line } }),
    rect("ok", 30, 44, 52, 24, 12, { parent: "dialog-buttons", fill: vgrad(k.hi, k.lo, 24) }),
  );

  const BACKDROP = 0.2; // light enough that the screen behind stays readable
  // First in the list so galleries show the open dialog; the state machine never uses it.
  pose(scene, "preview", [["backdrop", "opacity", BACKDROP], ["dialog", "scaleX", 1], ["dialog", "scaleY", 1], ["dialog", "y", 0], ["dialog", "opacity", 1], ["dialog-text", "y", 0], ["dialog-text", "opacity", 1], ["dialog-buttons", "y", 0], ["dialog-buttons", "opacity", 1]]);
  pose(scene, "backdrop_on", [["backdrop", "opacity", BACKDROP]]);
  pose(scene, "panel_on", [["dialog", "scaleX", 1], ["dialog", "scaleY", 1], ["dialog", "y", 0], ["dialog", "opacity", 1]]);
  pose(scene, "text_on", [["dialog-text", "y", 0], ["dialog-text", "opacity", 1]]);
  pose(scene, "buttons_on", [["dialog-buttons", "y", 0], ["dialog-buttons", "opacity", 1]]);
  pose(scene, "backdrop_off", [["backdrop", "opacity", 0]]);
  pose(scene, "panel_off", [["dialog", "scaleX", S0], ["dialog", "scaleY", S0], ["dialog", "y", Y0], ["dialog", "opacity", 0]]);
  pose(scene, "text_off", [["dialog-text", "y", 6], ["dialog-text", "opacity", 0]]);
  pose(scene, "buttons_off", [["dialog-buttons", "y", 6], ["dialog-buttons", "opacity", 0]]);

  const OUT: Bezier = [0.4, 0, 0.6, 1]; // shrinking exit, no overshoot
  scene.stateMachine = toggleSM({
    input: "isOpen",
    layers: [
      { name: "Backdrop", off: "backdrop_off", on: "backdrop_on", ms: ms(200), easing: [0.2, 0, 0.2, 1], easingOff: [0.3, 0, 0.5, 1] },
      { name: "Panel", off: "panel_off", on: "panel_on", ms: ms(280), easing: [0.25, 0.5, 0.3, 1.3], msOff: ms(170), easingOff: OUT },
      { name: "Text", off: "text_off", on: "text_on", ms: ms(340), easing: [0.5, 0, 0.3, 1], msOff: ms(120), easingOff: OUT },
      { name: "Buttons", off: "buttons_off", on: "buttons_on", ms: ms(400), easing: [0.5, 0, 0.3, 1], msOff: ms(120), easingOff: OUT },
    ],
  });

  return {
    target: "dialog", property: "scaleX",
    steps: [{ input: "isOpen", value: true, advance: 0.7 / speed }, { input: "isOpen", value: false, advance: 0.7 / speed }, { input: "isOpen", value: true, advance: 0.7 / speed }],
    expected: [1, S0, 1], tolerance: 0.025,
  };
};
