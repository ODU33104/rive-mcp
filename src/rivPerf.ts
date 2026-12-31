// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_perf の中身: ヘッドレス実行の実測と、ファイル構造から分かる「毎コマ作り直す図形」をまとめる
import type { RiveHost } from "./riveHost.js";
import { loadScene, vertexKeyedShapes, blendDirectLoads, type SceneArtboard } from "./rivScene.js";

export interface PerfOptions {
  artboard?: string;
  stateMachine?: string;
  animation?: string;
  width?: number;
  height?: number;
  seconds?: number;
  top?: number;
}

function activeAnimations(ab: SceneArtboard, opts: PerfOptions): { label: string; names: Set<string> } {
  const sm = opts.animation
    ? undefined
    : (ab.stateMachines.find((s) => s.name === opts.stateMachine) ?? (opts.stateMachine ? undefined : ab.stateMachines[0]));
  if (sm) {
    return {
      label: `stateMachine "${sm.name}"`,
      names: new Set(sm.layers.flatMap((l) => l.states.flatMap((s) => s.animations))),
    };
  }
  const name = opts.animation ?? ab.animations[0]?.name ?? "";
  return { label: `animation "${name}"`, names: new Set([name]) };
}

export async function measurePerf(host: RiveHost, bytes: Buffer, opts: PerfOptions) {
  const seconds = Math.min(Math.max(opts.seconds ?? 3, 1), 15);
  const top = Math.min(Math.max(opts.top ?? 5, 1), 20);
  const run = await host.perf(bytes, { ...opts, seconds });

  const artboards = loadScene(bytes);
  const ab = artboards.find((a) => a.name === opts.artboard) ?? artboards[0];
  const active = ab ? activeAnimations(ab, opts) : { label: "", names: new Set<string>() };
  const rebuilt = ab ? vertexKeyedShapes(ab, active.names) : [];
  const blend = ab && !opts.animation
    ? blendDirectLoads(ab).filter((l) => !opts.stateMachine || l.stateMachine === opts.stateMachine)
    : [];
  const rebuiltTotal = rebuilt.reduce((s, r) => s + r.vertices, 0);

  const advice: string[] = [];
  if (run.jsMsPerFrame > 12) {
    advice.push(`JS takes ${run.jsMsPerFrame}ms per frame (60 fps allows 16.7ms). Reduce vertices and overdraw, starting from the top of the list below, or draw in a Web Worker (riv_generate_code worker:true)`);
  }
  if (rebuiltTotal > 1000 && rebuilt[0]) {
    advice.push(`${rebuiltTotal} vertices are rebuilt every frame by vertex keys. Starting with "${rebuilt[0].name}", move the parent or a bone instead, or use fewer vertices`);
  }
  const heavyBlend = blend.filter((l) => l.vertices >= 1000);
  if (heavyBlend.length) {
    const l = heavyBlend[0];
    advice.push(`blendDirect on input "${l.input}" moves ${l.vertices} vertices, including "${l.targets[0].name}". Take the parts that do not move out of the target group`);
  }
  if (run.perFrame.clip > 20) advice.push(`${run.perFrame.clip} clips per frame. Combining clips makes it lighter`);
  if (run.perFrame.gradient > 100) advice.push(`${run.perFrame.gradient} gradients are created per frame. Small shapes can use a solid color`);

  return {
    scene: active.label,
    size: `${run.width}x${run.height}`,
    fps: run.fps,
    jsMsPerFrame: run.jsMsPerFrame,
    frames: run.frames,
    perFrame: run.perFrame,
    rebuiltByVertexKeys: { vertices: rebuiltTotal, shapes: rebuilt.length, top: rebuilt.slice(0, top) },
    movedByBlendInput: blend.slice(0, top).map((l) => ({
      input: l.input,
      animation: l.animation,
      vertices: l.vertices,
      top: l.targets.slice(0, 3),
    })),
    advice,
    note: "fps and ms are estimates from a headless run on this computer with inputs at their initial values. They are not measurements from a real device",
  };
}
