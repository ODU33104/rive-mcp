// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// VS Code の代わりに最小の API と webview を用意して拡張を動かす。実物の VS Code は起動しない。
// VS Code の webview は window.parent を自分自身に差し替えるので、ここでも同じにして確かめる。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { brokenFiles } from "../benchmark/cases.mjs";
import { detectBrowser } from "../dist/browserSetup.js";

execFileSync(process.execPath, ["scripts/build-vscode.mjs"], { stdio: "inherit" });
const { RivEditor, VIEW_TYPE, check } = await import("../vscode/editor.js");
const { RULES } = await import("../vscode/rules.js");

// ---- 規則の英語の説明に漏れがない ----
const source = readFileSync("src/rivLint.ts", "utf8");
const rules = new Set([...source.matchAll(/rule: [^"\n]*"([a-z-]+)"(?: : "([a-z-]+)")?/g)].flatMap((m) => m.slice(1).filter(Boolean)));
assert.ok(rules.size >= 17, `規則を拾えていない: ${[...rules]}`);
assert.deepEqual([...rules].filter((r) => !RULES[r]), [], "英語の説明がない規則");
assert.deepEqual(Object.keys(RULES).filter((r) => !rules.has(r)), [], "もう使われていない規則");
const manifest = JSON.parse(readFileSync("vscode/package.json", "utf8"));
assert.equal(manifest.contributes.customEditors[0].viewType, VIEW_TYPE);
for (const name of manifest.files) if (!name.includes("*")) readFileSync("vscode/" + name);
console.log("PASS 規則の説明と同梱ファイル");

const shots = process.env.RIVE_PREVIEW_SHOTS;
const work = resolve("local/vscode-test");
await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
const rating = await readFile("samples/ref/rating.riv"), vehicles = await readFile("samples/vehicles.riv");
for (const bytes of [rating, vehicles]) assert.ok(check(bytes, "en").every((f) => !/[ぁ-んァ-ヶ]/.test(f.text + f.targets)), "英語の画面に日本語が混ざらない");

const uriOf = (path) => {
  const url = pathToFileURL(path);
  return { path: decodeURIComponent(url.pathname), fsPath: path, toString: () => url.href };
};
function event() {
  const fns = new Set();
  return { fns, on: (f) => { fns.add(f); return { dispose: () => fns.delete(f) }; }, fire: (v) => { for (const f of fns) f(v); } };
}
const browser = await chromium.launch({ headless: true, executablePath: detectBrowser().executablePath });
const COLORS = {
  "vscode-dark": { "editor-background": "#1f1f1f", "editor-foreground": "#cccccc", descriptionForeground: "#9d9d9d", "editorError-foreground": "#f14c4c", "editorWarning-foreground": "#cca700", "editorInfo-foreground": "#3794ff" },
  "vscode-light": { "editor-background": "#ffffff", "editor-foreground": "#3b3b3b", descriptionForeground: "#5f5f5f", "editorError-foreground": "#c72e0f", "editorWarning-foreground": "#7a5b00", "editorInfo-foreground": "#1a5fb4" },
};

async function open(path, { language = "en", theme = "vscode-dark" } = {}) {
  const change = event(), received = event(), disposed = event(), posted = [], errors = [], requests = [];
  const page = await browser.newPage({ viewport: { width: 820, height: 900 } });
  page.on("pageerror", (e) => errors.push(String(e)));
  // ViewModel のないファイルでは、ランタイム自身がこの文を必ず出す
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Could not find a View Model linked to")) errors.push(m.text()); });
  page.on("request", (r) => { if (/^(https?|wss?):/.test(r.url())) requests.push(r.url()); });
  const api = {
    env: { language },
    Uri: { joinPath: () => ({}) },
    RelativePattern: class {},
    workspace: {
      fs: { readFile: async (u) => new Uint8Array(await readFile(u.fsPath)) },
      createFileSystemWatcher: () => ({ onDidChange: change.on, onDidCreate: event().on, onDidDelete: event().on, dispose() {} }),
    },
  };
  const webview = {
    onDidReceiveMessage: received.on,
    postMessage({ bytes, ...rest }) {
      posted.push({ ...rest, bytes });
      return page.evaluate(([data, b64]) => {
        if (b64 !== null) data.bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        dispatchEvent(new MessageEvent("message", { data }));
      }, [rest, bytes ? Buffer.from(bytes).toString("base64") : null]);
    },
  };
  const uri = uriOf(path), editor = new RivEditor(api);
  editor.resolveCustomEditor(editor.openCustomDocument(uri), { webview, onDidDispose: disposed.on });
  assert.equal(webview.options.enableScripts, true);
  await page.exposeFunction("toExtension", (m) => received.fire(m));
  // VS Code が webview の先頭に入れる準備と同じもの
  const vars = Object.entries(COLORS[theme]).map(([k, v]) => `--vscode-${k}:${v}`).join(";");
  const setup = `<script>window.parent = window; window.acquireVsCodeApi = () => ({ postMessage: (m) => window.toExtension(m) });</script>`;
  await page.setContent(webview.html.replace("<html ", `<html style="${vars}" `).replace("<body>", `<body data-vscode-theme-kind="${theme}">${setup}`));
  const view = () => page.frames().find((f) => f !== page.mainFrame());
  const settled = () => page.waitForFunction(() => {
    const w = document.getElementById("view").contentWindow, m = w.document.getElementById("msg");
    return w.__preview && m && (m.hidden || (m.textContent && !/Loading|読み込んで/.test(m.textContent)));
  }, null, { timeout: 30000 });
  await settled();
  return {
    page, view, uri, change, posted, errors, requests, settled,
    shot: (name) => (shots ? page.screenshot({ path: join(shots, name + ".png") }) : undefined),
    async close() { disposed.fire(); assert.equal(change.fns.size, 0, "閉じたら監視をやめる"); await page.close(); },
  };
}

try {
  {
    const file = resolve(work, "it's [a] 100% 日本.riv");
    await writeFile(file, rating);
    const v = await open(file);
    assert.ok(await v.view().evaluate(() => !!window.__preview.player), "ランタイムで再生する");
    assert.equal(await v.view().evaluate(() => document.getElementById("name").textContent), "it's [a] 100% 日本.riv");
    const lit = await v.view().evaluate(() => {
      const c = document.getElementById("canvas"), copy = document.createElement("canvas");
      copy.width = c.width; copy.height = c.height;
      const g = copy.getContext("2d");
      window.__preview.player.draw(); g.drawImage(c, 0, 0);
      return g.getImageData(0, 0, c.width, c.height).data.some((x) => x > 0);
    });
    assert.ok(lit, "絵が出ている");
    assert.match(await v.page.locator("#checks").innerText(), /^Checks/);
    assert.equal(await v.view().evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(31, 31, 31)", "エディタの配色に合わせる");
    const [outer, inner] = await v.page.evaluate(() => { const f = document.getElementById("view"); return [f.clientHeight, f.contentDocument.getElementById("app").getBoundingClientRect().height]; });
    assert.ok(Math.abs(outer - inner) <= 1, `画面の高さに合わせる: ${outer} / ${inner}`);
    await v.shot("vscode-dark");

    // 書き直されたら読み直す。続けて何度知らせが来ても 1 回にまとめ、ほかのファイルの知らせは無視する
    await writeFile(file, vehicles);
    const before = v.posted.length;
    await v.view().evaluate(() => { window.old = true; });
    for (let i = 0; i < 4; i++) v.change.fire(v.uri);
    v.change.fire(uriOf(resolve(work, "other.riv")));
    await v.page.waitForFunction(() => !document.getElementById("view").contentWindow.old, null, { timeout: 15000 });
    await v.settled();
    assert.equal(v.posted.length, before + 1, "読み直しは 1 回");
    assert.equal(v.posted.at(-1).bytes.length, vehicles.length);
    assert.ok(await v.view().evaluate(() => !!window.__preview.player));

    // 見ていた動きは、読み直しのあとも同じものを開く
    const scene = await v.view().evaluate(() => {
      const s = document.getElementById("scene");
      s.selectedIndex = s.options.length - 1; s.onchange();
      window.old = true;
      return window.__preview.player.scene;
    });
    assert.ok(scene);
    v.change.fire(v.uri);
    await v.page.waitForFunction(() => !document.getElementById("view").contentWindow.old, null, { timeout: 15000 });
    await v.settled();
    assert.deepEqual(await v.view().evaluate(() => window.__preview.player.scene), scene);
    assert.deepEqual(v.errors, []);
    assert.deepEqual(v.requests, [], "外部へ通信しない");
    await v.close();
  }
  console.log("PASS 再生・配色・読み直し");

  // ---- 壊れたファイル: 固まらず、何が壊れているかを出す ----
  const loop = brokenFiles().find((f) => f.id.includes("parent-loop") && f.id.includes("rating")).bytes;
  for (const [name, bytes, language, shown] of [
    ["loop", loop, "en", /hang the Rive runtime/],
    ["cut", rating.subarray(0, 200), "ja", null],
    ["empty", Buffer.alloc(0), "en", /Could not/],
    ["text", Buffer.from("not a riv"), "ja", /表示できません/],
  ]) {
    const path = resolve(work, `${name}.riv`);
    await writeFile(path, bytes);
    const v = await open(path, { language, theme: "vscode-light" });
    if (shown) assert.match(await v.view().evaluate(() => document.getElementById("msg").textContent), shown, name);
    assert.match(await v.page.locator("#checks").innerText(), language === "ja" ? /エラー/ : /Error/, name);
    await v.shot("vscode-" + name);
    await v.close();
  }
  console.log("PASS 壊れたファイル");
} finally {
  await browser.close();
  await rm(work, { recursive: true, force: true });
}
