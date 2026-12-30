// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// A calm sun: the ray ring turns a full circle per loop
// while a breathing wave travels around it; the body breathes against the rays and the halo lags a quarter cycle.
const T = 12;
const B = 3;                     // breathing cycles per loop
const N = 12;
const TAU = Math.PI * 2;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const o = { fps: 60, speed };
  const { primary, primarySoft: soft, primaryStrong: strong } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  const grad = (a: string, b: string, w: number, h: number) => ({ gradient: { type: "linear" as const, start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });

  g.push({ id: "rays", parent: "root", x: 0, y: 0 }, { id: "sun-body", parent: "root", x: 0, y: 0 });
  sh.push({ id: "glow", parent: "root", type: "ellipse", x: 0, y: 0, width: 150, height: 150, fill: { color: soft }, opacity: 0.45 });
  for (let i = 0; i < N; i++) {
    const a = (i * Math.PI) / 6;
    sh.push({ id: "ray" + i, parent: "rays", type: "rect", x: Math.cos(a) * 62, y: Math.sin(a) * 62, width: 17, height: 6, cornerRadius: 3, rotation: i * 30, fill: { color: primary } });
  }
  sh.push(
    { id: "sun-disc", parent: "sun-body", type: "ellipse", x: 0, y: 0, width: 90, height: 90, fill: grad("#FFE2A0", strong, 90, 90) },
    { id: "sun-glint", parent: "sun-body", type: "ellipse", x: -14, y: -18, width: 40, height: 22, rotation: -32, opacity: 0.29, fill: { color: "#FFFFFF" } },
  );

  // Constant-speed turn is not periodic (360 != 0), so fill the ramp by hand. A tight tolerance stops bake() from
  // trimming the final slow samples (it would force the end velocity to 0 and break the seam).
  const ref = periodic(T, (ph) => ph * 0 + 1);
  const n = ref.values.length - 1;
  const spin: Curve = { hz: ref.hz, values: Array.from({ length: n + 1 }, (_, i) => 360 * i / n), velocities: new Array(n + 1).fill(360 / T) };

  const breath = (ph: number, lag = 0) => Math.sin(TAU * (B * ph - lag));
  const curves: Curve[] = [spin];
  const tracks = [bakeTrack("rays", "rotation", spin, { ...o, tolerance: 0.001 })];
  for (let i = 0; i < N; i++) {
    // wave number 2: two crests travel around the ring per loop
    const len = periodic(T, (ph) => 1 + 0.12 * breath(ph, (2 * i) / N));
    curves.push(len);
    tracks.push(bakeTrack("ray" + i, "scaleX", len, o));
  }
  const bodyS = periodic(T, (ph) => 1.02 - 0.02 * breath(ph, 0));
  const haloS = periodic(T, (ph) => 1 + 0.07 * breath(ph, 0.25));
  const haloO = periodic(T, (ph) => 0.45 + 0.07 * breath(ph, 0.25));
  curves.push(bodyS, haloS, haloO);
  tracks.push(bakeTrack("sun-body", "scaleX", bodyS, o), bakeTrack("sun-body", "scaleY", bodyS, o),
    bakeTrack("glow", "scaleX", haloS, o), bakeTrack("glow", "scaleY", haloS, o), bakeTrack("glow", "opacity", haloO, o));
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
