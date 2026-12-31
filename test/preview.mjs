// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// MCP Apps のホスト役を自前で用意し、仕様の既定CSPを付けた iframe でプレビューを動かす。
// wasm を許すホストと許さないホストの両方で、読み込み・操作・巻き戻しを確かめる。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { detectBrowser } from "../dist/browserSetup.js";
import { writeRiv } from "../dist/rivWriter.js";
import { supportsPreview } from "../dist/previewApp.js";

const shots = process.env.RIVE_PREVIEW_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "rive-preview-"));
const UI = { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } };
const env = { ...process.env, RIVE_MCP_ROOTS: [process.cwd(), work].join(delimiter) };
delete env.RIVE_MCP_UI;
delete env.RIVE_MCP_PROFILE;

async function connect(capabilities, extraEnv = {}) {
  const client = new Client({ name: "preview-test", version: "1" }, { capabilities });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...env, ...extraEnv } }));
  return client;
}

// ---- 宣言: 対応しないクライアントには何も見せない ----
assert.equal(supportsPreview({}, undefined), false);
assert.equal(supportsPreview({ extensions: UI }, undefined), true);
assert.equal(supportsPreview({ extensions: UI }, "off"), false);
assert.equal(supportsPreview({}, "on"), true);
const rating = resolve("samples/ref/rating.riv"), multitouch = resolve("samples/ref/multitouch.riv"), showcase = resolve("samples/showcase.riv");
{
  const plain = await connect({});
  const { tools } = await plain.listTools();
  assert.ok(tools.some((t) => t.name === "riv_preview"));
  assert.ok(!tools.some((t) => t.name === "riv_preview_data"), "画面専用のツールは見せない");
  assert.ok(tools.every((t) => !t._meta?.ui && !t._meta?.["ui/resourceUri"]));
  const r = await plain.callTool({ name: "riv_preview", arguments: { path: rating } });
  assert.ok(!r.isError, JSON.stringify(r.content[0]));
  assert.ok(r.content.some((c) => c.type === "text" && c.text.length > 40), "画面のないクライアントにも文章で伝わる");
  assert.ok(r.content.some((c) => c.type === "image"), "静止画も返る");
  await plain.close();
}
console.log("PASS UI非対応クライアントは文章と静止画だけ");

const mcp = await connect({ extensions: UI });
const listed = (await mcp.listTools()).tools;
for (const name of ["riv_preview", "riv_create", "riv_from_gif", "riv_quick_create", "riv_critique"]) {
  assert.equal(listed.find((t) => t.name === name)._meta.ui.resourceUri, "ui://rive-mcp/preview.html", name);
}
assert.deepEqual(listed.find((t) => t.name === "riv_preview_data")._meta.ui.visibility, ["app"]);
const resource = (await mcp.readResource({ uri: "ui://rive-mcp/preview.html" })).contents[0];
assert.equal(resource.mimeType, "text/html;profile=mcp-app");
assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(resource.text.replace(/<script type="application\/octet-stream"[^]*?<\/script>/g, "")), "外部URLを含まない");
console.log("PASS UI対応クライアントへの宣言");

// ---- ホスト役 ----
const CSP = (wasm) => `default-src 'none'; script-src 'self' 'unsafe-inline'${wasm ? " 'wasm-unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'`;
const HOST = `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="v" sandbox="allow-scripts" style="border:0;width:100%;height:900px;display:block"></iframe><script>
const v = document.getElementById("v"), log = window.log = [];
const send = (m) => v.contentWindow.postMessage(Object.assign({ jsonrpc: "2.0" }, m), "*");
addEventListener("message", async (e) => {
  const m = e.data; if (e.source !== v.contentWindow || m.jsonrpc !== "2.0") return;
  log.push({ method: m.method, params: m.params });
  if (m.method === "ui/initialize") return send({ id: m.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "test", version: "1" }, hostCapabilities: { serverTools: {} }, hostContext: window.ctx } });
  if (m.method === "ui/notifications/initialized") { send({ method: "ui/notifications/tool-input", params: { arguments: window.scene.args } }); send({ method: "ui/notifications/tool-result", params: window.scene.result }); return; }
  if (m.method === "tools/call") { try { send({ id: m.id, result: await window.callServer(m.params) }); } catch (x) { send({ id: m.id, error: { code: -32000, message: String(x) } }); } return; }
  if (m.id !== undefined) send({ id: m.id, result: {} });
});
</script>`;
const web = createServer((q, r) => {
  const wasm = q.url.includes("wasm=1");
  if (q.url.startsWith("/view")) { r.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP(wasm) }); r.end(resource.text); }
  else { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(HOST); }
});
await new Promise((ok) => web.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${web.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: detectBrowser().executablePath });

async function open({ tool = "riv_preview", args, wasm = true, width = 760, ctx = { theme: "light", locale: "en-US" } }) {
  const result = await mcp.callTool({ name: tool, arguments: args });
  assert.ok(!result.isError, JSON.stringify(result.content?.[0]));
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.exposeFunction("callServer", (p) => mcp.callTool(p));
  await page.goto(origin + "/host");
  await page.evaluate(([scene, c, src]) => { window.scene = scene; window.ctx = c; document.getElementById("v").src = src; }, [{ args, result }, ctx, `/view?wasm=${wasm ? 1 : 0}`]);
  const view = await (await page.waitForSelector("#v")).contentFrame();
  await view.waitForURL(/\/view/);
  await view.waitForFunction(() => document.getElementById("msg").hidden || /Could not|表示できません/.test(document.getElementById("msg").textContent), null, { timeout: 60000 });
  assert.equal(await view.evaluate(() => document.getElementById("msg").hidden), true, await view.evaluate(() => document.getElementById("msg").textContent));
  return { page, view, errors, shot: (name) => (shots ? page.screenshot({ path: join(shots, name + ".png") }) : undefined) };
}
/** 指定した刻みへ動かして、そのときの絵を取る */
const pixels = (view, tick) => view.evaluate((t) => { const p = window.__preview.player; p.seek(t); p.draw(); return document.getElementById("canvas").toDataURL(); }, tick);
const stop = (view) => view.evaluate(() => window.__preview.setPlaying(false));

try {
  // ---- wasm を許すホスト: 本物のランタイム、入力、巻き戻し ----
  {
    const { page, view, errors, shot } = await open({ args: { path: rating } });
    assert.ok(await view.evaluate(() => !!window.__preview.player), "ランタイムで動く");
    await stop(view);
    const input = (await view.evaluate(() => window.__preview.player.controls())).find((c) => c.from === "input" && c.kind !== "trigger");
    assert.ok(input, "入力がある");
    assert.ok(await view.evaluate(() => document.getElementById("inputs").childElementCount > 0));
    const before = await pixels(view, 30);
    await view.evaluate((c) => window.__preview.player.act({ from: c.from, name: c.name, kind: c.kind, value: c.kind === "boolean" ? !c.value : 3 }), input);
    const after = await pixels(view, 75);
    assert.notEqual(after, await pixels(view, 0), "操作で絵が変わる");
    assert.equal(await pixels(view, 30) === before, false, "操作した刻みの絵は操作後のもの");
    assert.equal(await pixels(view, 75), after, "巻き戻して同じ時刻へ戻すと同じ絵になる");
    await shot("live-rating");
    // 手で触る: 数値欄を書き換えると会話側へ状態が伝わる
    const field = view.locator("#inputs input").first();
    if (input.kind === "number") await field.fill("2"); else await field.click();
    await page.waitForFunction(() => window.log.some((m) => m.method === "ui/update-model-context"), null, { timeout: 5000 });
    const text = await page.evaluate(() => window.log.filter((m) => m.method === "ui/update-model-context").at(-1).params.content[0].text);
    assert.match(text, /rating\.riv/);
    assert.ok(text.includes(input.name + "="), text);
    assert.ok(await page.evaluate(() => window.log.some((m) => m.method === "ui/notifications/size-changed")));
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS 入力の操作と巻き戻しが一致");

  {
    const { page, view, errors, shot } = await open({ args: { path: multitouch } });
    await stop(view);
    // 押す・離すの記録も再生し直せる
    const point = async (name, x, y) => view.evaluate(([n, px, py]) => { const p = window.__preview.player, b = p.ab.bounds; p.act({ from: "pointer", name: n, id: 0, x: b.minX + (b.maxX - b.minX) * px, y: b.minY + (b.maxY - b.minY) * py }); }, [name, x, y]);
    await pixels(view, 60);
    await point("pointerMove", 0.5, 0.5); await point("pointerDown", 0.5, 0.5);
    await pixels(view, 70);
    await point("pointerUp", 0.5, 0.5);
    const end = await pixels(view, 100);
    await pixels(view, 0);
    assert.equal(await pixels(view, 100), end, "ポインター操作も同じ絵に戻る");
    await shot("live-multitouch");
    assert.deepEqual(errors, []);
    await page.close();
  }
  
  {
    // 図形の x につないだ ViewModel の数値。変えると動き、巻き戻すと操作前の値と絵に戻る
    const file = join(work, "card.riv");
    writeFileSync(file, writeRiv([
      { type: "Backboard", props: {} },
      { type: "ViewModel", props: { name: "Card" } },
      { type: "ViewModelPropertyNumber", props: { name: "x" } },
      { type: "ViewModelInstance", props: { name: "Default", viewModelId: 0 } },
      { type: "ViewModelInstanceNumber", props: { viewModelPropertyId: 0, propertyValue: 40 } },
      { type: "Artboard", props: { name: "Card", width: 200, height: 100, viewModelId: 0 } },
      { type: "Shape", props: { name: "box", parentId: 0, x: 40, y: 50 } },
      { type: "DataBindContext", props: { propertyKey: 13, flags: 0, sourcePathIds: new Uint8Array([0, 0]) } },
      { type: "Rectangle", props: { parentId: 1, width: 30, height: 30 } },
      { type: "Fill", props: { parentId: 1 } },
      { type: "SolidColor", props: { parentId: 3, colorValue: 0xffff0000 } },
      { type: "LinearAnimation", props: { name: "idle", fps: 60, duration: 120 } },
    ]));
    const { page, view, errors } = await open({ args: { path: file } });
    await stop(view);
    const value = () => view.evaluate(() => window.__preview.player.controls().find((c) => c.from === "vm").value);
    const before = await pixels(view, 10);
    assert.equal(await value(), 40);
    await pixels(view, 20);
    await view.evaluate(() => window.__preview.player.act({ from: "vm", name: "x", kind: "number", value: 150 }));
    const after = await pixels(view, 40);
    assert.notEqual(after, before, "ViewModelの値で図形が動く");
    assert.equal(await pixels(view, 10), before, "巻き戻すと操作前の絵");
    assert.equal(await value(), 40, "巻き戻すと操作前の値");
    assert.equal(await pixels(view, 40), after);
    assert.equal(await value(), 150);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS ViewModelとポインター操作の巻き戻し");

  // ---- riv_critique: フィルムストリップから該当の時刻へ ----
  {
    const { page, view, errors, shot } = await open({ tool: "riv_critique", args: { path: showcase }, ctx: { theme: "dark", locale: "ja-JP" } });
    assert.equal(await view.evaluate(() => document.documentElement.lang), "ja");
    const strip = view.locator("#strip");
    await strip.waitFor();
    const box = await strip.locator("img").boundingBox();
    await stop(view);
    await strip.click({ position: { x: box.width * 0.6, y: box.height / 2 } });
    await page.waitForTimeout(300);
    assert.ok(await view.evaluate(() => window.__preview.player.tick) > 0, "コマを押すとその時刻へ移る");
    await shot("critique-dark-ja");
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS フィルムストリップからの移動");

  // ---- 既定CSP（wasm禁止）: サーバーが描いたコマへ切り替わる ----
  {
    const { page, view, shot } = await open({ args: { path: rating }, wasm: false, width: 390 });
    const s = await view.evaluate(() => ({ live: !!window.__preview.player, frames: window.__preview.frames?.images.length, note: document.getElementById("note").textContent, over: document.documentElement.scrollWidth > innerWidth }));
    assert.equal(s.live, false);
    assert.ok(s.frames > 1, JSON.stringify(s));
    assert.match(s.note, /frames rendered by the server/);
    assert.equal(s.over, false, "スマホ幅で横にはみ出さない");
    await stop(view);
    await view.evaluate(() => window.__preview.seekTo(1));
    assert.equal(await view.evaluate(() => window.__preview.frames.index), 12);
    await shot("frames-phone");
    await page.close();
  }
  console.log("PASS wasmを許さないホストではコマ表示");
} finally {
  await browser.close();
  web.close();
  await mcp.close();
  rmSync(work, { recursive: true, force: true });
}
console.log("Preview: PASS");
