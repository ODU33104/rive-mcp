// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// GIF → 触れる .riv。元の絵との一致、操作への反応、断り方、分担数で結果が変わらないことを確かめる
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import gifenc from "gifenc";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { decodePng } from "../dist/differential/png.js";
import { createRiv } from "../dist/rivWriter.js";
import { normalizeClip } from "../dist/trace/gifToRiv.js";
import { sharpen } from "../dist/trace/edge.js";
import { contour } from "../dist/trace/raster.js";
import { removeFlatBackground } from "../dist/trace/regions.js";
import { traceClip } from "../dist/trace/trace.js";

const dir = "local/test-gif", SIZE = 120, PALETTE = [[255, 255, 255], [240, 140, 40], [40, 60, 160], [30, 30, 30], [60, 170, 90]];
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

/** 体・腹・目 2 つの絵。前半は小さく揺れ、後半で大きく跳ねる。隅の点は形が続かない絵にするためのもの */
function makeGif(frames, noise = false, swap = false) {
  const gif = gifenc.GIFEncoder();
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let t = 0; t < frames; t++) {
    const px = new Uint8Array(SIZE * SIZE), calm = t < frames / 2, dy = calm ? Math.sin((t / frames) * 4 * Math.PI) * 1.5 : -26 * Math.sin(((t - frames / 2) / (frames / 2)) * Math.PI);
    const disc = (cx, cy, r, color) => { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r) px[y * SIZE + x] = color; };
    if (noise) for (let i = 0; i < 260; i++) disc(random() * SIZE, random() * SIZE, 2 + random() * 5, 1 + Math.floor(random() * 4));
    else { disc(60, 78 + dy, 32, 1); disc(60, 90 + dy, 15, 2); disc(48, 68 + dy, 5, 3); disc(72, 68 + dy, 5, 3); if (swap && t > 14 && t < 21) disc(60, 38 + dy, 14, 4); }
    gif.writeFrame(px, SIZE, SIZE, { palette: PALETTE, delay: 50 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

const good = makeGif(24);
writeFileSync(`${dir}/good.gif`, good);
writeFileSync(`${dir}/noise.gif`, makeGif(8, true));
writeFileSync(`${dir}/swap.gif`, makeGif(24, false, true));
writeFileSync(`${dir}/still.gif`, makeGif(1));
writeFileSync(`${dir}/movie.gif`, Buffer.from("RIFF0000WEBP"));

const client = new Client({ name: "gif-test", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...process.env, RIVE_MCP_PROFILE: "full" }, stderr: "pipe" }));
const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { error: !!r.isError, text: r.content[0].text, images: r.content.filter((c) => c.type === "image").map((c) => c.data) }; };
const fromGif = (gif, args = {}) => call("riv_from_gif", { path: `${dir}/${gif}.gif`, outPath: `${dir}/${gif}.riv`, ...args });
/** はっきり色が違う画素の割合（%） */
const differs = (a, b) => { const p = decodePng(Buffer.from(a, "base64")).rgba, q = decodePng(Buffer.from(b, "base64")).rgba; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 40) n++; return (n / (p.length / 4)) * 100; };

try {
  const made = await fromGif("good", { outSpec: `${dir}/good.json` });
  assert.ok(!made.error, made.text);
  const mean = Number(made.text.match(/([\d.]+)% of the artwork differs/)[1]);
  assert.ok(mean < 3, `元の絵との違い ${mean}%`);
  assert.equal(made.images.length, 1);
  const pieces = Number(made.text.match(/(\d+) vector pieces/)[1]);
  assert.ok(pieces >= 4 && pieces <= 8, `部品 ${pieces}`);
  console.log(`PASS 変換（違い ${mean}%、部品 ${pieces}）`);

  // どの入力も絵を変え、戻せば元に戻る
  const play = async (steps) => {
    const r = await call("riv_play_state_machine", { path: `${dir}/good.riv`, stateMachine: "main", background: "#ffffff", steps: [...steps, { advance: 0, capture: true }] });
    assert.ok(!r.error && r.images.length === 1, r.text);
    return r.images[0];
  };
  const [rest, look, lookUp, apart, tapped, untouched] = await Promise.all([
    play([{ advance: 0.6 }]), play([{ input: "lookX", value: 100, advance: 0.6 }]), play([{ input: "lookY", value: -100, advance: 0.6 }]),
    play([{ input: "apart", value: true, advance: 0.6 }]), play([{ advance: 0.3 }, { input: "tap", advance: 0.3 }]), play([{ advance: 0.6 }]),
  ]);
  assert.equal(differs(rest, untouched), 0);
  const moved = { lookX: differs(rest, look), lookY: differs(rest, lookUp), apart: differs(rest, apart), tap: differs(rest, tapped) };
  for (const [name, d] of Object.entries(moved)) assert.ok(d > 0.3, `${name} で絵が変わらない（${d}%）`);
  console.log(`PASS 操作（${Object.entries(moved).map(([k, v]) => `${k} ${v.toFixed(1)}%`).join("、")}）`);

  // 部品が入れ替わる瞬間は、大きく動く部品も止まって待ち、同時に切り替わる。待機と反応は混ぜない（半透明の二重写しになる）
  const swapped = await fromGif("swap", { outSpec: `${dir}/swap.json` });
  assert.ok(!swapped.error, swapped.text);
  const cut = JSON.parse(readFileSync(`${dir}/swap.json`, "utf8"));
  const between = cut.stateMachine.layers.find((l) => l.name === "clip").transitions.filter((t) => t.from !== "entry");
  assert.ok(between.length === 2 && between.every((t) => !t.durationMs), "待機と反応を混ぜている");
  const valueAt = (keys, t) => { const n = keys.findIndex((k) => k.frame > t); if (n < 0) return keys.at(-1).value; if (!n) return keys[0].value; const [a, b] = [keys[n - 1], keys[n]]; return b.easing === "hold" ? a.value : a.value + ((b.value - a.value) * (t - a.frame)) / (b.frame - a.frame); };
  let checked = 0;
  for (const a of cut.animations.filter((x) => x.name === "idle" || x.name === "react")) {
    const moving = a.tracks.filter((t) => t.property !== "opacity" && typeof t.keyframes[0].value === "number");
    for (const T of new Set(a.tracks.filter((t) => t.property === "opacity").flatMap((t) => t.keyframes.slice(1).map((k) => k.frame)))) if (T % 3 === 2) for (const t of moving) {
      const drift = Math.abs(valueAt(t.keyframes, T - 0.01) - valueAt(t.keyframes, T - 2));
      assert.ok(drift < 0.4, `${a.name} ${t.target}.${t.property}: 切り替えの手前で ${drift} 動く`); checked++;
    }
  }
  assert.ok(checked > 0, "部品の入れ替わりが試されていない");
  console.log(`PASS 部品の入れ替わり（${checked} 件）`);

  // ViewModel の色を変えると、その色の面が変わる
  const scene = JSON.parse(readFileSync(`${dir}/good.json`, "utf8"));
  const instance = scene.viewModelInstances[0], key = Object.keys(instance.values).find((k) => k.startsWith("color"));
  instance.values[key] = "#00ff00";
  writeFileSync(`${dir}/green.riv`, createRiv(scene).bytes);
  const green = await call("riv_play_state_machine", { path: `${dir}/green.riv`, stateMachine: "main", background: "#ffffff", steps: [{ advance: 0.6, capture: true }] });
  assert.ok(differs(rest, green.images[0]) > 5, "色替えが効かない");
  console.log("PASS 色替え");

  // 断るときは理由を言い、ファイルを残さない
  for (const [gif, args, why] of [["noise", {}, /not a good fit.*nothing was written/i], ["still", {}, /only one frame/], ["movie", {}, /Not a GIF.*ffmpeg/], ["good", {}, /already exists/],
    ["good", { overwrite: true, idleStart: 0.2 }, /idleStart and idleEnd together/], ["good", { overwrite: true, idleStart: 0.9, idleEnd: 0.3 }, /inside the GIF/], ["good", { overwrite: true, outPath: `${dir}/x.png` }, /must end in \.riv/]]) {
    const r = await fromGif(gif, args);
    assert.ok(r.error, `${gif}: 断るはずが通った`);
    assert.match(r.text, why);
    if (gif !== "good") assert.ok(!existsSync(`${dir}/${gif}.riv`), `${gif}: 断ったのにファイルがある`);
  }
  const chosen = await fromGif("good", { overwrite: true, idleStart: 0.1, idleEnd: 0.4 });
  assert.match(chosen.text, /Idle loops 0\.1-0\.4 s/);
  console.log("PASS 断りと待機の指定");
} finally {
  await client.close();
}

const traces = [];
for (const threads of [1, 3]) { const { clip, fps } = normalizeClip(good); removeFlatBackground(clip); traces.push(JSON.stringify(await traceClip(clip, fps, threads))); }
assert.equal(traces[0], traces[1], "分担する数で結果が変わる");
console.log("PASS 分担数によらず同じ結果");

// 小さい絵の縁は、画素の段ではなく中間色が示す位置を通る
{
  const W = 60, k = 2, cx = 30.3, cy = 29.6, radius = 20.3, small = new Uint8Array(W * W * 4), mask = { x: 0, y: 0, w: W * k, h: W * k, d: new Uint8Array(W * k * W * k) };
  const share = (x, y) => { let n = 0; for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) if (Math.hypot(x + (u + 0.5) / 8 - cx, y + (v + 0.5) / 8 - cy) < radius) n++; return n / 64; };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const s = share(x, y), p = (y * W + x) * 4;
    small.set([255 - 215 * s, 255 - 195 * s, 255 - 95 * s, 255], p);
    if (s > 0.5) for (let v = 0; v < k; v++) mask.d.fill(1, (y * k + v) * W * k + x * k, (y * k + v) * W * k + x * k + k);
  }
  const off = (c) => { let m = 0; for (let i = 0; i < c.length; i += 2) m = Math.max(m, Math.abs(Math.hypot(c[i] - cx * k, c[i + 1] - cy * k) - radius * k)); return m; };
  const rough = contour(mask), fine = sharpen(rough, { frames: [small], width: W, height: W, scaleX: k, scaleY: k, x: 0, y: 0, opaque: true }, 0, () => false);
  assert.ok(off(fine) < 0.2 && off(rough) > off(fine) * 3, `縁のずれ ${off(rough)} → ${off(fine)}`);
  console.log(`PASS 縁の位置（ずれ ${off(rough).toFixed(2)} → ${off(fine).toFixed(2)} 画素）`);
}
rmSync(dir, { recursive: true, force: true });
console.log("GIF to Rive: PASS");
