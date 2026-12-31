// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_from_gif の本体。入力の確認・保存・結果の説明を受け持つ
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname } from "node:path";
import { encodePng } from "./critique.js";
import { commitOutput, snapshotOutput } from "./createService.js";
import { safePath } from "./pathGuard.js";
import type { RiveHost } from "./riveHost.js";
import { gifToRiv, UnsuitableArtwork, type GifToRivResult } from "./trace/gifToRiv.js";

const MAX_GIF_BYTES = 40 * 1024 * 1024;
const COLUMNS = 4;

export interface FromGifInput { path: string; outPath: string; outSpec?: string; idleStart?: number; idleEnd?: number; force?: boolean; overwrite?: boolean }

export async function rivFromGif(host: Pick<RiveHost, "renderFrames" | "getPage">, input: FromGifInput): Promise<{ text: string; image: string }> {
  const src = safePath(input.path), out = safePath(input.outPath), spec = input.outSpec === undefined ? null : safePath(input.outSpec);
  if (extname(out).toLowerCase() !== ".riv") throw new Error("outPath must end in .riv");
  if (spec && extname(spec).toLowerCase() !== ".json") throw new Error("outSpec must end in .json");
  if (!existsSync(src)) throw new Error(`File not found: ${src}`);
  if (statSync(src).size > MAX_GIF_BYTES) throw new Error("The GIF is larger than 40 MB. Shorten it or make it smaller first");
  const gif = readFileSync(src);
  if (gif.toString("latin1", 0, 3) !== "GIF") throw new Error(`Not a GIF: ${src}. Export the video, WebP or APNG as a GIF first (for example: ffmpeg -i in.mp4 -vf "fps=20,scale=400:-1" out.gif)`);
  // 上書きできない出力先は、変換に時間を使う前に断る
  const files = [out, ...(spec ? [spec] : [])].map((path) => ({ path, before: snapshotOutput(path) }));
  for (const { path, before } of files) if (before !== null && !input.overwrite) throw new Error(`${path} already exists. Pass overwrite: true to replace it`);
  if ((input.idleStart === undefined) !== (input.idleEnd === undefined)) throw new Error("Pass idleStart and idleEnd together (seconds)");

  const shots = new Map<number, { rgba: Buffer; width: number }>();
  let r: GifToRivResult;
  try {
    r = await gifToRiv(host, gif, {
      name: basename(src, extname(src)), force: input.force, keep: (t, rgba, width) => shots.set(t, { rgba, width }),
      idleSeconds: input.idleStart === undefined ? undefined : { from: input.idleStart, to: input.idleEnd! },
    });
  } catch (e) {
    if (!(e instanceof UnsuitableArtwork)) throw e;
    throw new Error(`This GIF is not a good fit, so nothing was written: ${e.reason}. Flat, cartoon-style artwork with clear shapes works best.${e.match ? " Pass force: true to write the result anyway." : ""}`);
  }
  commitOutput(out, r.bytes, input.overwrite ?? false, files[0].before);
  if (spec) { mkdirSync(dirname(spec), { recursive: true }); writeFileSync(spec, JSON.stringify(r.built.scene) + "\n"); }

  const { idle, reactFrames, pieces, colors } = r.built, frames = r.clip.frames.length, seconds = (f: number): number => Math.round((f / r.trace.fps) * 100) / 100;
  const inputs = [
    ...(reactFrames ? [{ name: "tap", type: "trigger", does: "plays the whole original motion once, then returns to idle" }] : []),
    { name: "lookX", type: "number -100..100", does: "turns the artwork left and right with depth between the pieces" },
    { name: "lookY", type: "number -100..100", does: "the same, up and down" },
    { name: "apart", type: "boolean", does: "pulls the pieces apart" },
  ];
  const bound = colors.map((c) => `${c.property} ${c.color}`).join(", ");
  const text = [
    `Created ${out} (${r.bytes.length} bytes) from ${basename(src)}: ${pieces.length} vector pieces, ${frames} frames at ${Math.round(r.trace.fps * 10) / 10} fps.`,
    `Compared with the GIF frame by frame in the official Rive runtime: ${r.match.mean}% of the artwork differs on average, ${r.match.worst}% in the worst frame (${r.match.worstFrame}).`,
    `Play state machine "main". Inputs: ${inputs.map((i) => `${i.name} (${i.type}) ${i.does}`).join("; ")}.`,
    idle.whole ? "The motion never settles, so the whole clip is the idle loop." : `Idle loops ${seconds(idle.from)}-${seconds(idle.to)} s of the GIF; pass idleStart/idleEnd to choose another part.`,
    `Colors in ViewModel "Look": ${bound || "none"}. Pieces that change color during the clip keep their own animation and are not listed.`,
    spec ? `Editable scene spec: ${spec} (change it and pass it to riv_create as scenePath).` : "Pass outSpec to also get the editable scene spec, or use riv_edit on the file.",
    "Image: top row is the GIF, bottom row is the .riv. Check that the user has the rights to the source artwork before publishing it.",
  ].join("\n");
  return { text, image: contactSheet(r, shots) };
}

/** 上に元のコマ、下に書き出した .riv を並べる */
function contactSheet(r: GifToRivResult, shots: Map<number, { rgba: Buffer; width: number }>): string {
  const { width: w, height: h, frames } = r.clip, k = Math.min(1, 180 / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k)), W = cw * COLUMNS, sheet = new Uint8Array(W * ch * 2 * 4).fill(255);
  const seen = [...shots.keys()].sort((a, b) => a - b), pad = r.built.pad;
  for (let c = 0; c < COLUMNS; c++) {
    const t = seen[Math.floor((c * seen.length) / COLUMNS)], shot = shots.get(t)!;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) / k)), sy = Math.min(h - 1, Math.floor((y + 0.5) / k));
      const from = (sy * w + sx) * 4, drawn = ((sy + pad) * shot.width + sx + pad) * 4, to = (y * W + c * cw + x) * 4;
      if (frames[t][from + 3] >= 128) sheet.set(frames[t].subarray(from, from + 3), to);
      sheet.set(shot.rgba.subarray(drawn, drawn + 3), to + ch * W * 4);
    }
  }
  return Buffer.from(encodePng(sheet, W, ch * 2)).toString("base64");
}
