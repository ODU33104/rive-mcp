// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 範囲を保証する編集: 範囲外が1画素も変わらないときだけ書き込み、変わるときは止めて差分画像を返す
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createRiv } from "../dist/rivWriter.js";
import { editRiv } from "../dist/rivEdit.js";

const dir = mkdtempSync(join(tmpdir(), "riv-scope-"));
const src = join(dir, "face.riv"), out = join(dir, "out.riv");
const track = (target, property, ...values) => ({ target, property, keyframes: values.map((value, i) => ({ frame: i * 30, value })) });
const scene = {
  artboard: { name: "Face", width: 200, height: 200 },
  shapes: [
    { type: "ellipse", id: "head", x: 100, y: 100, width: 120, height: 120, fill: { color: "#FFCC66" } },
    { type: "ellipse", id: "eye", x: 80, y: 90, width: 16, height: 16, fill: { color: "#222222" } },
    { type: "rect", id: "badge", x: 170, y: 30, width: 30, height: 30, fill: { color: "#3366FF" } },
  ],
  animations: [
    { name: "idle", fps: 60, durationFrames: 60, loop: "loop", tracks: [track("head", "y", 100, 104, 100)] },
    { name: "happy", fps: 60, durationFrames: 60, loop: "loop", tracks: [track("head", "y", 100, 80, 100), track("eye", "scaleY", 1, 0.2, 1)] },
    { name: "sad", fps: 60, durationFrames: 60, loop: "loop", tracks: [track("head", "y", 100, 112, 100)] },
  ],
  stateMachine: {
    name: "Mood",
    inputs: [{ name: "happy", type: "trigger" }, { name: "sad", type: "bool" }],
    layers: [{
      name: "Base",
      states: ["idle", "happy", "sad"].map((name) => ({ name, animation: name })),
      transitions: [
        { from: "entry", to: "idle" },
        { from: "idle", to: "happy", condition: { input: "happy" } },
        { from: "idle", to: "sad", condition: { input: "sad", op: "==", value: true } },
        { from: "sad", to: "idle", condition: { input: "sad", op: "==", value: false } },
      ],
    }],
  },
};
writeFileSync(src, createRiv(scene).bytes);
const original = readFileSync(src);

const client = new Client({ name: "scope-test", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...process.env, RIVE_MCP_ROOTS: dir }, stderr: "pipe" }));
const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
  return { error: !!r.isError, text: r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n"), images: r.content.filter((c) => c.type === "image").length };
};
const edit = (edits, scope) => { rmSync(out, { force: true }); return call("riv_edit", { path: src, outPath: out, edits, scope }); };
const wrote = () => { try { return readFileSync(out).length > 0; } catch { return false; } };
const jump = (animation, frame, value) => [{ op: "setKeyframes", name: "head", animation, property: "y", mode: "add", keyframes: [{ frame, value }] }];
const kept = (r) => Number(/(\d+) frames outside the scope are pixel-identical/.exec(r.text)?.[1] ?? 0);
const pass = (label, r, why = "") => {
  assert.ok(!r.error && kept(r) > 0 && wrote(), `${label}: ${r.text}`);
  console.log(`PASS ${label}（範囲外 ${kept(r)} コマが一致）${why}`);
};
const blocked = (label, r, pattern) => {
  assert.ok(r.error && r.images === 1 && !wrote(), `${label}: ${r.text}`);
  assert.match(r.text, /Not written[\s\S]*changed outside the scope/, label);
  assert.match(r.text, pattern, label);
  assert.deepEqual(readFileSync(src), original, `${label}: 元のファイル`);
  console.log(`PASS ${label}`);
};

try {
  let r = await edit(jump("happy", 30, 60), { animations: ["happy"] });
  pass("happyだけの変更は通る", r);
  assert.match(r.text, /Inside the scope: [1-9]\d* of \d+ frames changed/);

  blocked("happyの範囲で頭の色を変えると止まる",
    await edit([{ op: "set", name: "head", type: "Shape", set: { x: 90 } }], { animations: ["happy"] }), /Face \/ (idle|sad|Mood)/);
  blocked("happyの範囲でsadを直すと止まる", await edit(jump("sad", 30, 150), { animations: ["happy"] }), /Face \/ sad/);

  // 状態機械は、範囲外の状態だけを通る場面が必ず比較に入る
  r = await edit(jump("sad", 30, 150), { animations: ["happy"] });
  assert.match(r.text, /Face \/ Mood \{"sad":true\}/, "状態機械でも見つける");
  console.log("PASS 状態機械の再生でも範囲外の変化を見つける");

  pass("時間の範囲内だけの変更は通る", await edit(
    [{ op: "setKeyframes", name: "eye", animation: "happy", property: "scaleY", keyframes: [{ frame: 0, value: 1 }, { frame: 30, value: 0.2 }, { frame: 45, value: 1.6 }, { frame: 60, value: 1 }] }],
    { animations: ["happy"], time: [0.5, 1] }));
  blocked("時間の範囲外まで動くと止まる", await edit(jump("happy", 30, 60), { animations: ["happy"], time: [0.5, 1] }), /Face \/ happy/);

  const badge = [{ op: "set", name: "badge", type: "Shape", set: { x: 165 } }];
  pass("画面領域の中だけの変更は通る", await edit(badge, { region: [145, 10, 50, 40] }));
  blocked("画面領域からはみ出すと止まる", await edit(badge, { region: [156, 10, 44, 40] }), /px at/);
  blocked("領域と状態の両方を満たさない変更は止まる", await edit(badge, { region: [145, 10, 50, 40], animations: ["happy"] }), /Face \/ (idle|sad)/);

  r = await edit(jump("happy", 30, 60), { animations: ["hapy"] });
  assert.ok(r.error && /not found: hapy\. Available: idle, happy, sad/.test(r.text) && !wrote(), r.text);
  r = await edit(jump("happy", 30, 60), {});
  assert.ok(r.error && /at least one of/.test(r.text), r.text);
  console.log("PASS 綴り間違いと空の範囲は断る");

  r = await edit([{ op: "set", name: "happy", type: "LinearAnimation", set: { name: "joy" } }], { animations: ["happy"] });
  assert.ok(r.error && !wrote() && /list of artboards, animations/.test(r.text), r.text);
  console.log("PASS 名前が変わる編集は止まる");

  // 別の方法で直したファイルも同じ基準で比べられる
  const other = join(dir, "other.riv");
  writeFileSync(other, editRiv(original, jump("happy", 30, 60)).bytes);
  r = await call("riv_visual_diff", { pathA: src, pathB: other, scope: { animations: ["happy"] } });
  assert.ok(!r.error && kept(r) > 0, r.text);
  r = await call("riv_visual_diff", { pathA: src, pathB: other, scope: { animations: ["sad"] } });
  assert.ok(r.error && r.images === 1, r.text);
  console.log("PASS riv_visual_diff の scope");
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}
