// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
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
    advice.push(`1コマのJSが ${run.jsMsPerFrame}ms（60fpsの枠は16.7ms）。下の上位から頂点と重ね塗りを減らすか、Web Workerで描いてください（riv_generate_code worker:true）`);
  }
  if (rebuiltTotal > 1000 && rebuilt[0]) {
    advice.push(`頂点キーで毎コマ形を作り直す頂点が ${rebuiltTotal} 個。"${rebuilt[0].name}" から、揺れを親やボーンの変形に置き換えるか頂点を減らしてください`);
  }
  const heavyBlend = blend.filter((l) => l.vertices >= 1000);
  if (heavyBlend.length) {
    const l = heavyBlend[0];
    advice.push(`入力 "${l.input}" の blendDirect が "${l.targets[0].name}" など ${l.vertices} 頂点を動かします。動かない部分は対象のグループから外してください`);
  }
  if (run.perFrame.clip > 20) advice.push(`clip が毎コマ ${run.perFrame.clip} 回。クリッピングをまとめると軽くなります`);
  if (run.perFrame.gradient > 100) advice.push(`グラデーション生成が毎コマ ${run.perFrame.gradient} 回。小さい図形は単色にできます`);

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
    note: "fps と ms はこの PC のヘッドレス実行での目安（入力は初期値のまま）。実機の値ではありません",
  };
}
