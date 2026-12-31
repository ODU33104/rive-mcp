// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// .riv を開く読み取り専用エディタ。プレイヤーは MCP Apps 用の画面（src/previewView.ts）をそのまま iframe に入れ、
// ここの webview がホスト役をする。チェックは rivLint を拡張側の Node で動かす。外部との通信はしない。
import { readFileSync } from "node:fs";
import { groupFindings, lintRiv } from "./build/dist/rivLint.js";
import { readRiv } from "./build/dist/rivBinary.js";
import { parentLoops } from "./build/dist/rivRefs.js";
import { RULES } from "./rules.js";

export const VIEW_TYPE = "rive-mcp.preview";
const MAX_TARGETS = 5;

const TEXT = {
  en: { checks: "Checks", clean: "No problems found", error: "Error", warning: "Warning", info: "Hint", more: "more",
    loop: "This file is not played: an object is its own ancestor, which would hang the Rive runtime.", gone: "The file is gone. The last version is still shown." },
  ja: { checks: "チェック", clean: "問題は見つかりませんでした", error: "エラー", warning: "警告", info: "ヒント", more: "件",
    loop: "再生していません。親子関係が循環していて、再生すると Rive のランタイムが止まらなくなるファイルです。", gone: "ファイルがなくなりました。最後に読んだ内容を表示しています。" },
};

/** 再生するとランタイムが戻ってこなくなるファイルか */
function hangs(bytes) {
  let objects;
  try { objects = readRiv(bytes, { tolerant: true }).objects; } catch { return false; }
  const starts = objects.flatMap((o, i) => (o.typeName === "Artboard" ? [i] : []));
  return starts.some((start, i) => parentLoops(objects, start, starts[i + 1] ?? objects.length).length > 0);
}

/** 画面に出すチェック結果 */
export function check(bytes, language) {
  const ja = /^ja/i.test(language);
  let findings;
  try { findings = lintRiv(bytes); } catch (e) { findings = [{ severity: "error", rule: "parse-error", message: e instanceof Error ? e.message : String(e) }]; }
  return groupFindings(findings, Infinity).map((g) => {
    const targets = g.targets ?? [];
    const names = targets.slice(0, MAX_TARGETS).join(", ");
    const rest = targets.length - MAX_TARGETS;
    return {
      severity: g.severity, rule: g.rule, count: g.count,
      text: ja ? g.message : RULES[g.rule] ?? g.rule,
      targets: rest > 0 ? names + (ja ? ` 他${rest}件` : ` and ${rest} more`) : names,
    };
  });
}

const STYLE = `
html,body{height:100%}
body{margin:0;padding:0;color:var(--vscode-editor-foreground);background:var(--vscode-editor-background);font:14px/1.5 var(--vscode-font-family,system-ui,sans-serif)}
#view{display:block;width:100%;border:0;height:420px}
#checks{padding:4px 12px 24px}
h2{font-size:14px;margin:0 0 8px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li{display:grid;grid-template-columns:72px 1fr;gap:12px;padding-top:8px;border-top:1px solid var(--vscode-panel-border,#8884)}
p{margin:0;overflow-wrap:anywhere}
b[data-s=error]{color:var(--vscode-editorError-foreground)}
b[data-s=warning]{color:var(--vscode-editorWarning-foreground)}
b[data-s=info]{color:var(--vscode-editorInfo-foreground)}
small{display:block;font-size:13px;color:var(--vscode-descriptionForeground)}
`;

// webview の中で動く。window.parent は VS Code が差し替えているので、プレイヤーは内側の iframe に入れて話す
const SCRIPT = String.raw`
(() => {
"use strict";
const vscode = acquireVsCodeApi(), $ = (id) => document.getElementById(id);
const boot = JSON.parse($("boot").textContent), T = boot.text, view = $("view");
const CHUNK = 1500000;
let file = null, started = false, picked = null;
const send = (m) => view.contentWindow.postMessage(Object.assign({ jsonrpc: "2.0" }, m), "*");
const VARS = { "--color-background-primary": "--vscode-editor-background", "--color-background-secondary": "--vscode-editorWidget-background",
  "--color-text-primary": "--vscode-editor-foreground", "--color-text-secondary": "--vscode-descriptionForeground",
  "--color-border-primary": "--vscode-panel-border", "--color-ring-primary": "--vscode-focusBorder", "--font-sans": "--vscode-font-family" };
function context() {
  const css = getComputedStyle(document.documentElement), variables = {};
  for (const [to, from] of Object.entries(VARS)) variables[to] = css.getPropertyValue(from).trim();
  const kind = document.body.dataset.vscodeThemeKind || "";
  return { theme: /light/.test(kind) ? "light" : "dark", locale: boot.language, styles: { variables }, containerDimensions: { maxHeight: Math.max(400, innerHeight - 80) } };
}
function open() {
  if (!file || !started) return;
  if (file.refuse) return send({ method: "ui/notifications/tool-result", params: { isError: true, content: [{ type: "text", text: T.loop }] } });
  send({ method: "ui/notifications/tool-result", params: { content: [], _meta: { "rive-mcp/preview": Object.assign({ path: file.name }, picked) } } });
}
function chunk(offset) {
  const part = file.bytes.subarray(offset, offset + CHUNK);
  let bin = "";
  for (let i = 0; i < part.length; i += 32768) bin += String.fromCharCode.apply(null, part.subarray(i, i + 32768));
  return { content: [{ type: "text", text: JSON.stringify({ total: file.bytes.length, offset }) }, { type: "resource", resource: { uri: "file", blob: btoa(bin) } }] };
}
function fromView(m) {
  if (m.method === "ui/initialize") return send({ id: m.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "vscode", version: "1" }, hostCapabilities: { serverTools: {} }, hostContext: context() } });
  if (m.method === "ui/notifications/initialized") { started = true; return open(); }
  if (m.method === "ui/notifications/size-changed") { view.style.height = m.params.height + "px"; return; }
  if (m.method === "tools/call") {
    const a = m.params.arguments;
    return send({ id: m.id, result: a.mode === "file" && file ? chunk(a.offset || 0) : { isError: true, content: [{ type: "text", text: "WebAssembly is not available in this window" }] } });
  }
  if (m.id !== undefined && m.method) send({ id: m.id, result: {} });
}
function list(findings) {
  const title = document.createElement("h2"), ul = document.createElement("ul");
  title.textContent = T.checks;
  for (const f of findings) {
    const li = document.createElement("li"), b = document.createElement("b"), p = document.createElement("p"), small = document.createElement("small");
    b.dataset.s = f.severity; b.textContent = T[f.severity];
    small.textContent = f.rule + (f.count > 1 ? " × " + f.count : "") + (f.targets ? ": " + f.targets : "");
    p.append(f.text, small); li.append(b, p); ul.append(li);
  }
  const none = document.createElement("p");
  none.textContent = T.clean;
  $("checks").replaceChildren(title, findings.length ? ul : none);
}
function fromEditor(m) {
  if (m.type === "gone") { const p = document.createElement("p"); p.textContent = T.gone; $("checks").prepend(p); return; }
  if (m.type !== "file") return;
  const again = file !== null;
  // 書き直されたファイルは画面ごと作り直す。見ていたアートボードと動きは引き継ぐ
  if (again) {
    const now = view.contentWindow.__preview && view.contentWindow.__preview.player;
    if (now) picked = { artboard: now.artboard, stateMachine: now.scene && now.scene.kind === "sm" ? now.scene.name : undefined, animation: now.scene && now.scene.kind === "anim" ? now.scene.name : undefined };
  }
  file = { name: m.name, refuse: m.refuse, bytes: new Uint8Array(m.bytes) };
  list(m.findings);
  if (again) { started = false; view.srcdoc = boot.view; } else open();
}
addEventListener("message", (e) => {
  if (e.source === view.contentWindow) { if (e.data && e.data.jsonrpc === "2.0") fromView(e.data); } else if (e.data) fromEditor(e.data);
});
const refresh = () => { if (started) send({ method: "ui/notifications/host-context-changed", params: context() }); };
addEventListener("resize", refresh);
new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ["data-vscode-theme-kind", "data-vscode-theme-id", "class"] });
view.srcdoc = boot.view;
vscode.postMessage({ type: "ready" });
})();
`;

let view;
export function pageHtml(language) {
  view ??= readFileSync(new URL("./build/preview.html", import.meta.url), "utf8");
  const text = /^ja/i.test(language) ? TEXT.ja : TEXT.en;
  const boot = JSON.stringify({ language, text, view }).replace(/</g, "\\u003c");
  const csp = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; frame-src 'self'";
  return `<!doctype html><html lang="${text === TEXT.ja ? "ja" : "en"}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Rive preview</title><style>${STYLE}</style></head>
<body><iframe id="view" title="Rive preview"></iframe><section id="checks" aria-live="polite"></section>
<script type="application/json" id="boot">${boot}</script><script>${SCRIPT}</script></body></html>`;
}

export class RivEditor {
  constructor(vscode) { this.vscode = vscode; }

  openCustomDocument(uri) { return { uri, dispose() {} }; }

  resolveCustomEditor(document, panel) {
    const { workspace, env, Uri, RelativePattern } = this.vscode;
    const { uri } = document, { webview } = panel, language = env.language;
    let timer, ready = false, sent = 0;
    const load = async () => {
      const mine = ++sent;
      let bytes;
      try { bytes = await workspace.fs.readFile(uri); } catch { if (mine === sent) webview.postMessage({ type: "gone" }); return; }
      if (mine !== sent) return;
      const buffer = Buffer.from(bytes);
      webview.postMessage({ type: "file", name: uri.path.split("/").pop(), bytes: new Uint8Array(buffer), refuse: hangs(buffer), findings: check(buffer, language) });
    };
    // 書き出しは数回に分けて届くことがあるので、落ち着いてから読む
    const changed = (at) => {
      if (at.toString() !== uri.toString() || !ready) return;
      clearTimeout(timer);
      timer = setTimeout(load, 200);
    };
    const watcher = workspace.createFileSystemWatcher(new RelativePattern(Uri.joinPath(uri, ".."), "*.riv"));
    const listeners = [watcher, watcher.onDidChange(changed), watcher.onDidCreate(changed), watcher.onDidDelete(changed),
      webview.onDidReceiveMessage((m) => { if (m?.type === "ready") { ready = true; load(); } })];
    panel.onDidDispose(() => { clearTimeout(timer); sent++; for (const l of listeners) l.dispose(); });
    webview.options = { enableScripts: true, localResourceRoots: [] };
    webview.html = pageHtml(language);
  }
}
