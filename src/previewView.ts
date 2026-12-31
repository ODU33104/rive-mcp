// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// チャット内プレイヤー（MCP Apps の View）の中身。ホストの iframe 内で動くので、外部への通信は一切しない。
// 状態マシンは巻き戻せないため、操作を時刻つきで記録し、先頭から同じ刻みで再生し直して任意の時刻を再現する。

export const VIEW_CSS = String.raw`
:root{color-scheme:light dark;
 --bg:var(--color-background-primary,light-dark(#fff,#1b1b1d));--bg2:var(--color-background-secondary,light-dark(#f3f3f1,#29292c));
 --fg:var(--color-text-primary,light-dark(#1a1a1a,#f4f4f2));--fg2:var(--color-text-secondary,light-dark(#5b5b57,#b5b5b0));
 --line:var(--color-border-primary,light-dark(#d9d9d4,#424247));--ring:var(--color-ring-primary,light-dark(#2463eb,#7aa7ff));
 --r:var(--border-radius-md,8px)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 var(--font-sans,system-ui,sans-serif)}
#app{padding:12px;display:grid;gap:10px}
[hidden]{display:none!important}
button,select,input{font:inherit;color:inherit}
button,select{min-height:36px;border:1px solid var(--line);border-radius:var(--r);background:var(--bg);padding:0 12px;cursor:pointer}
button:hover,select:hover{background:var(--bg2)}
:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
@media (pointer:coarse){button,select,input[type=number],input[type=text]{min-height:44px}}
#stage{position:relative;display:flex;justify-content:center;border-radius:var(--r);overflow:hidden;background:var(--bg2);min-height:120px}
#stage[data-bg=light]{background:#fff}#stage[data-bg=dark]{background:#17171a}
#stage[data-bg=grid]{background:repeating-conic-gradient(light-dark(#e4e4e0,#303034) 0 25%,light-dark(#f7f7f5,#242427) 0 50%) 0 0/20px 20px}
canvas{display:block;touch-action:none;max-width:100%}
#msg{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:16px;color:var(--fg2)}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#play{width:44px;height:40px;padding:0;display:grid;place-items:center;background:var(--fg);color:var(--bg);border-color:var(--fg)}
#play svg{width:16px;height:16px;fill:currentColor}
#scrub{flex:1;min-width:120px;height:36px;accent-color:var(--fg);margin:0;cursor:pointer}
#time{font-variant-numeric:tabular-nums;color:var(--fg2);min-width:92px;text-align:right}
.head{justify-content:space-between}
#name{font-weight:600;overflow-wrap:anywhere}
#state{color:var(--fg2)}
#inputs{display:flex;gap:8px 14px;flex-wrap:wrap;align-items:center}
.field{display:inline-flex;gap:8px;align-items:center;min-height:36px}
.field input[type=checkbox]{width:20px;height:20px;accent-color:var(--fg);margin:0}
.field input[type=number]{width:84px}.field input[type=text]{width:150px}
.field input[type=number],.field input[type=text]{min-height:36px;border:1px solid var(--line);border-radius:var(--r);background:var(--bg);padding:0 8px}
.field input[type=color]{width:40px;height:32px;padding:2px;border:1px solid var(--line);border-radius:var(--r);background:var(--bg)}
#review{display:grid;gap:8px}
#review img{display:block;max-width:100%;border-radius:var(--r);background:#fff}
#strip{padding:0;min-height:0;border:0;background:none;width:100%;text-align:left}
#note{color:var(--fg2);margin:0}
`;

export const VIEW_BODY = String.raw`
<main id="app">
 <div class="row head"><span id="name"></span><span id="state" aria-live="polite"></span></div>
 <div id="stage" data-bg="grid"><canvas id="canvas" width="1" height="1"></canvas><div id="msg" role="status"></div></div>
 <div class="row" id="transport" hidden>
  <button id="play" type="button"></button>
  <input id="scrub" type="range" min="0" max="1" step="0.001" value="0">
  <output id="time"></output>
 </div>
 <div class="row" id="pickers" hidden>
  <select id="artboard" hidden></select><select id="scene"></select><select id="bg"></select>
 </div>
 <div id="inputs" hidden></div>
 <div id="review" hidden></div>
 <p id="note" hidden></p>
</main>`;

export const VIEW_SCRIPT = String.raw`
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const STEP = 1 / 60, MAX_TIME = 60, PROTOCOL = "2026-01-26", META = "rive-mcp/preview";
const TEXT = {
  en: { loading: "Loading the animation…", play: "Play", pause: "Pause", scrub: "Time", artboard: "Artboard", scene: "Animation or state machine",
    bg: "Background", grid: "Checkerboard", light: "Light", dark: "Dark", sm: "State machine", anim: "Animation", state: "State", strip: "Filmstrip: jump to a frame",
    frames: "This host blocks the Rive runtime, so these are frames rendered by the server.", still: "This host does not let the preview read files. Showing the returned images.",
    failed: "Could not show the animation", cancelled: "Cancelled", end: "Paused at 60 s. Drag the slider back to continue from an earlier time.", empty: "This artboard has no animation." },
  ja: { loading: "アニメーションを読み込んでいます…", play: "再生", pause: "一時停止", scrub: "時刻", artboard: "アートボード", scene: "アニメーション／状態マシン",
    bg: "背景", grid: "格子", light: "明るい", dark: "暗い", sm: "状態マシン", anim: "アニメーション", state: "状態", strip: "フィルムストリップ: 押したコマへ移動",
    frames: "このアプリではRiveランタイムを動かせないため、サーバーで描いたコマを表示しています。", still: "このアプリではプレビューからファイルを読めないため、返ってきた画像を表示しています。",
    failed: "表示できませんでした", cancelled: "中止されました", end: "60秒で停止しました。スライダーを戻すと、その時刻から続けられます。", empty: "このアートボードには動きがありません。" },
};
let T = TEXT.en;

// ---- ホストとの通信 -------------------------------------------------
let nextId = 1, host = {}, connected = false;
const pending = new Map();
const post = (m) => parent.postMessage(Object.assign({ jsonrpc: "2.0" }, m), "*");
const notify = (method, params) => post({ method, params: params || {} });
function request(method, params, timeout) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timed out")); }, timeout || 30000);
    pending.set(id, { resolve, reject, timer });
    post({ id, method, params });
  });
}
async function callTool(args) {
  const r = await request("tools/call", { name: "riv_preview_data", arguments: args }, 60000);
  if (r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || "tool error");
  return r;
}
window.addEventListener("message", (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (!m || m.jsonrpc !== "2.0") return;
  if (m.id !== undefined && !m.method) {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id); clearTimeout(p.timer);
    if (m.error) p.reject(new Error(m.error.message || "error")); else p.resolve(m.result || {});
    return;
  }
  const p = m.params || {};
  if (m.method === "ui/notifications/tool-input") toolArgs = p.arguments || {};
  else if (m.method === "ui/notifications/tool-result") onResult(p);
  else if (m.method === "ui/notifications/tool-cancelled") message(T.cancelled);
  else if (m.method === "ui/notifications/host-context-changed") applyContext(p);
  else if (m.method === "ui/resource-teardown") { setPlaying(false); post({ id: m.id, result: {} }); }
  else if (m.id !== undefined) {
    if (m.method === "ping") post({ id: m.id, result: {} });
    else post({ id: m.id, error: { code: -32601, message: "Method not found" } });
  }
});
let context = {};
function applyContext(c) {
  context = Object.assign(context, c);
  if (c.theme === "light" || c.theme === "dark") document.documentElement.style.colorScheme = c.theme;
  const vars = c.styles && c.styles.variables;
  if (vars) for (const k of Object.keys(vars)) if (k.startsWith("--") && vars[k]) document.documentElement.style.setProperty(k, vars[k]);
  if (c.styles && c.styles.css && c.styles.css.fonts) $("host-fonts").textContent = c.styles.css.fonts;
  if (c.locale) { T = /^ja/i.test(c.locale) ? TEXT.ja : TEXT.en; document.documentElement.lang = T === TEXT.ja ? "ja" : "en"; labels(); }
  if (c.containerDimensions) layout();
}
let lastSize = "";
new ResizeObserver(() => {
  layout();
  const box = $("app").getBoundingClientRect(), key = Math.ceil(box.width) + "x" + Math.ceil(box.height);
  if (connected && key !== lastSize) { lastSize = key; notify("ui/notifications/size-changed", { width: Math.ceil(box.width), height: Math.ceil(box.height) }); }
}).observe($("app"));

// ---- 表示 -------------------------------------------------------------
const ICON = { play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v13l11-6.5z"/></svg>', pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z"/></svg>' };
function message(text) { $("msg").textContent = text || ""; $("msg").hidden = !text; }
function noteText(text) { $("note").textContent = text || ""; $("note").hidden = !text; }
function labels() {
  $("scrub").setAttribute("aria-label", T.scrub);
  for (const [id, key] of [["artboard", "artboard"], ["scene", "scene"], ["bg", "bg"]]) $(id).setAttribute("aria-label", T[key]);
  const now = $("stage").dataset.bg;
  $("bg").replaceChildren(...["grid", "light", "dark"].map((k) => new Option(T.bg + ": " + T[k], k, false, k === now)));
  playButton();
  if (!player && !frames && !$("msg").hidden) message(T.loading);
}
function playButton() { $("play").innerHTML = playing ? ICON.pause : ICON.play; $("play").setAttribute("aria-label", playing ? T.pause : T.play); }
let size = { w: 1, h: 1 };
function layout() {
  const stage = $("stage"), canvas = $("canvas");
  if (size.w <= 1) return;
  const room = Math.max(160, Math.min(440, ((context.containerDimensions || {}).maxHeight || 9999) - 190));
  const scale = Math.min(stage.clientWidth / size.w, room / size.h);
  const w = Math.max(1, Math.round(size.w * scale)), h = Math.max(1, Math.round(size.h * scale));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = w + "px"; canvas.style.height = h + "px";
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); redraw(); }
}
function redraw() { if (player) player.draw(); else if (frames) frames.draw(); }

// ---- Riveランタイム ---------------------------------------------------
async function unpack(id) {
  const bin = atob($(id).textContent.trim()), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
let rive = null;
async function loadRuntime() {
  // 最小のwasmで先に試す。CSPで禁止されたホストでは、大きなランタイムを展開する前に諦める
  await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  const [js, wasm] = await Promise.all([unpack("rt-js"), unpack("rt-wasm")]);
  const s = document.createElement("script");
  s.textContent = new TextDecoder().decode(js);
  document.head.append(s);
  if (!window.__riveFactory) throw new Error("runtime script blocked");
  rive = await window.__riveFactory({ wasmBinary: wasm });
}
const KIND = { 56: "number", 58: "trigger", 59: "boolean" };
const VM_KIND = { boolean: "boolean", number: "number", integer: "number", string: "string", enumType: "enum", trigger: "trigger", color: "color" };

class Player {
  constructor(file) { this.file = file; this.renderer = rive.makeRenderer($("canvas")); this.events = []; this.tick = 0; this.end = 0; this.state = ""; }
  scenes(name) {
    const ab = name ? this.file.artboardByName(name) : this.file.artboardByIndex(0), out = [];
    for (let i = 0; i < ab.stateMachineCount(); i++) out.push({ kind: "sm", name: ab.stateMachineByIndex(i).name });
    for (let i = 0; i < ab.animationCount(); i++) out.push({ kind: "anim", name: ab.animationByIndex(i).name });
    ab.delete();
    return out;
  }
  open(artboard, scene) {
    this.artboard = artboard; this.scene = scene; this.events = []; this.end = 0;
    this.build();
    const b = this.ab.bounds;
    size = { w: b.maxX - b.minX, h: b.maxY - b.minY };
    $("canvas").width = 1; layout();
  }
  build() {
    this.free();
    const ab = this.ab = this.artboard ? this.file.artboardByName(this.artboard) : this.file.artboardByIndex(0);
    this.sm = this.anim = this.vmi = null; this.duration = 0; this.state = ""; this.tick = 0;
    if (this.scene && this.scene.kind === "sm") this.sm = new rive.StateMachineInstance(ab.stateMachineByName(this.scene.name), ab);
    else if (this.scene) {
      const a = ab.animationByName(this.scene.name);
      this.anim = new rive.LinearAnimationInstance(a, ab);
      const from = a.workStart >= 0 && a.workStart < 4294967295 ? a.workStart : 0, to = a.workEnd < 4294967295 ? a.workEnd : a.duration;
      this.duration = (to - from) / a.fps;
    }
    try {
      const vm = this.file.defaultArtboardViewModel(ab);
      if (vm && vm.instanceCount > 0) { this.vmi = vm.instanceByIndex(0); (this.sm || ab).bindViewModelInstance(this.vmi); }
    } catch (e) { this.vmi = null; }
    this.advance(0);
  }
  free() { for (const k of ["sm", "anim", "ab"]) if (this[k] && this[k].delete) { this[k].delete(); this[k] = null; } }
  advance(sec) {
    if (this.sm) {
      this.sm.advanceAndApply(sec);
      for (let i = 0; i < this.sm.stateChangedCount(); i++) this.state = this.sm.stateChangedNameByIndex(i);
    } else { if (this.anim) { this.anim.advance(sec); this.anim.apply(1); } this.ab.advance(sec); }
  }
  controls() {
    const out = [];
    if (this.sm) for (let i = 0; i < this.sm.inputCount(); i++) {
      const p = this.sm.input(i), kind = KIND[p.type];
      if (kind) out.push({ from: "input", name: p.name, kind, value: kind === "boolean" ? p.asBool().value : kind === "number" ? p.asNumber().value : null });
    }
    if (this.vmi) for (const p of this.vmi.getProperties()) {
      const kind = VM_KIND[p.type];
      if (!kind) continue;
      const v = kind === "trigger" ? null : this.vmi[kind](p.name);
      out.push({ from: "vm", name: p.name, kind, value: v ? v.value : null, values: kind === "enum" ? v.values : undefined });
    }
    return out;
  }
  apply(e) {
    if (e.from === "pointer") return void this.sm[e.name](e.x, e.y, e.id);
    if (e.from === "vm") {
      const p = this.vmi[e.kind](e.name);
      if (e.kind === "trigger") p.trigger();
      else if (e.kind === "color") p.argb(255, (e.value >> 16) & 255, (e.value >> 8) & 255, e.value & 255);
      else p.value = e.value;
      return;
    }
    for (let i = 0; i < this.sm.inputCount(); i++) {
      const p = this.sm.input(i);
      if (p.name !== e.name) continue;
      if (e.kind === "trigger") p.asTrigger().fire(); else if (e.kind === "boolean") p.asBool().value = e.value; else p.asNumber().value = e.value;
      return;
    }
  }
  /** 途中まで戻してから操作したら、その先の記録は捨てて新しい続きにする */
  act(e) {
    this.events = this.events.filter((x) => x.tick <= this.tick);
    this.end = this.tick;
    this.events.push(Object.assign({ tick: this.tick }, e));
    this.replay(e);
    if (!playing) this.draw();
  }
  step() {
    this.advance(STEP); this.tick++;
    if (this.tick > this.end) this.end = this.tick;
    this.replayTick();
  }
  /** 操作した瞬間も再生し直すときも、同じ順序で同じ量だけ進める。違うと巻き戻した絵が元とずれる */
  replay(e) { this.apply(e); this.advance(0); }
  replayTick() { for (const e of this.events) if (e.tick === this.tick) this.replay(e); }
  seek(tick) {
    if (tick < this.tick) { this.build(); this.replayTick(); }
    while (this.tick < tick) this.step();
  }
  span() { return this.anim ? this.duration : Math.min(MAX_TIME, Math.max(5, Math.ceil(this.end * STEP))); }
  position() { const t = this.tick * STEP; return this.anim && this.duration > 0 ? (t > this.duration ? t % this.duration : t) : t; }
  draw() {
    const c = $("canvas"), r = this.renderer;
    r.clear(); r.save();
    r.align(rive.Fit.contain, rive.Alignment.center, { minX: 0, minY: 0, maxX: c.width, maxY: c.height }, this.ab.bounds);
    this.ab.draw(r); r.restore(); rive.resolveAnimationFrame();
  }
}

// ---- wasmが使えないホスト向け: サーバーが描いたコマを並べて再生する ----
class Frames {
  constructor(data) { this.images = []; this.fps = data.fps; this.controlsList = data.controls || []; this.index = 0; }
  async load(list) { this.images = await Promise.all(list.map(async (src) => { const i = new Image(); i.src = "data:image/png;base64," + src; await i.decode(); return i; })); }
  span() { return this.images.length / this.fps; }
  draw() {
    const c = $("canvas"), g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    if (this.images[this.index]) g.drawImage(this.images[this.index], 0, 0, c.width, c.height);
  }
}

let toolArgs = {}, target = null, player = null, frames = null, playing = false, last = 0, carry = 0, touched = false, visible = true, session = 0;
function setPlaying(on) { playing = on; last = 0; carry = 0; playButton(); if (on) requestAnimationFrame(loop); }
function loop(now) {
  if (!playing) return;
  requestAnimationFrame(loop);
  if (!visible || document.hidden) { last = 0; return; }
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now; carry += dt;
  if (player) {
    let moved = false;
    while (carry >= STEP) { player.step(); carry -= STEP; moved = true; }
    if (moved) player.draw();
    if (player.tick * STEP >= MAX_TIME && player.sm) { setPlaying(false); noteText(T.end); }
  } else if (frames) {
    while (carry >= 1 / frames.fps) { frames.index = (frames.index + 1) % frames.images.length; carry -= 1 / frames.fps; frames.draw(); }
  }
  status();
}
function status() {
  const span = player ? player.span() : frames ? frames.span() : 1, t = player ? player.position() : frames ? frames.index / frames.fps : 0;
  const scrub = $("scrub");
  if (Number(scrub.max) !== span) scrub.max = String(span);
  if (!scrubbing) scrub.value = String(t);
  $("time").textContent = t.toFixed(2) + " / " + span.toFixed(2) + " s";
  const state = player && player.sm && player.state ? T.state + ": " + player.state : "";
  if ($("state").textContent !== state) $("state").textContent = state;
  if (player) syncControls();
}
let scrubbing = false, wanted = null;
function seekTo(t) {
  if (frames) { frames.index = Math.min(frames.images.length - 1, Math.max(0, Math.floor(t * frames.fps))); frames.draw(); return status(); }
  if (!player) return;
  if (wanted === null) requestAnimationFrame(() => { const w = wanted; wanted = null; player.seek(Math.round(w / STEP)); player.draw(); noteText(""); status(); });
  wanted = t;
}

// ---- 入力 -------------------------------------------------------------
let fields = [];
function buildControls(list, onChange) {
  fields = [];
  const nodes = list.map((c) => {
    if (c.kind === "trigger") {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = c.name; b.onclick = () => onChange(c, null);
      return b;
    }
    const label = document.createElement("label"), el = document.createElement(c.kind === "enum" ? "select" : "input");
    label.className = "field";
    if (c.kind === "enum") el.append(...(c.values || []).map((v) => new Option(v, v)));
    else { el.type = { boolean: "checkbox", number: "number", string: "text", color: "color" }[c.kind]; if (c.kind === "number") el.step = "any"; }
    const read = () => c.kind === "boolean" ? el.checked : c.kind === "number" ? Number(el.value) : c.kind === "color" ? parseInt(el.value.slice(1), 16) : el.value;
    const write = (v) => {
      if (document.activeElement === el && c.kind !== "boolean") return;
      if (c.kind === "boolean") el.checked = !!v;
      else if (c.kind === "color") el.value = "#" + ((v || 0) & 0xffffff).toString(16).padStart(6, "0");
      else el.value = c.kind === "number" ? String(Math.round((v || 0) * 1000) / 1000) : v == null ? "" : v;
    };
    write(c.value);
    el.addEventListener(c.kind === "boolean" || c.kind === "enum" ? "change" : "input", () => { if (c.kind !== "number" || el.value !== "") onChange(c, read()); });
    fields.push({ from: c.from, name: c.name, write });
    label.append(...(c.kind === "boolean" ? [el, c.name] : [c.name, el]));
    return label;
  });
  $("inputs").replaceChildren(...nodes); $("inputs").hidden = nodes.length === 0;
}
function syncControls() {
  if (!fields.length) return;
  const now = new Map(player.controls().map((c) => [c.from + c.name, c.value]));
  for (const f of fields) f.write(now.get(f.from + f.name));
}

// ---- 会話側へ、いま見えている状態を伝える（ユーザーが触ったあとだけ）-----
let contextTimer = 0;
function share() {
  touched = true;
  clearTimeout(contextTimer);
  contextTimer = setTimeout(() => {
    if (!target) return;
    const t = player ? player.position() : frames ? frames.index / frames.fps : 0, scene = currentScene();
    const inputs = player ? player.controls().filter((c) => c.kind !== "trigger").map((c) => c.name + "=" + JSON.stringify(c.value)) : [];
    const text = "Rive preview: the user is looking at " + (target.path || "") + (scene ? ", " + (scene.kind === "sm" ? "state machine" : "animation") + " \"" + scene.name + "\"" : "") +
      ", t=" + t.toFixed(2) + "s" + (playing ? " (playing)" : " (paused)") + (player && player.state ? ", state \"" + player.state + "\"" : "") + (inputs.length ? ", " + inputs.join(", ") : "") + ".";
    request("ui/update-model-context", { content: [{ type: "text", text }] }, 5000).catch(() => {});
  }, 600);
}

// ---- 組み立て -----------------------------------------------------------
let scenes = [];
const currentScene = () => scenes[$("scene").selectedIndex] || null;
function fillScenes(list, want) {
  scenes = list;
  $("scene").replaceChildren(...list.map((s) => new Option((s.kind === "sm" ? T.sm : T.anim) + ": " + s.name)));
  const named = list.findIndex((s) => want && ((s.kind === "sm" && s.name === want.stateMachine) || (s.kind === "anim" && !want.stateMachine && s.name === want.animation)));
  $("scene").selectedIndex = named >= 0 ? named : 0;
  $("scene").hidden = list.length < 2;
  $("pickers").hidden = false;
}
function openScene() {
  noteText(scenes.length ? "" : T.empty);
  player.open($("artboard").value, currentScene());
  buildControls(player.controls(), (c, value) => { player.act({ from: c.from, name: c.name, kind: c.kind, value }); status(); share(); });
  $("transport").hidden = scenes.length === 0;
  player.draw(); status();
}
async function readFile(path) {
  const parts = [];
  let offset = 0, total = 1;
  while (offset < total) {
    const r = await callTool({ mode: "file", path, offset });
    const blob = r.content.find((c) => c.type === "resource"), info = JSON.parse(r.content.find((c) => c.type === "text").text);
    const bin = atob(blob.resource.blob), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (!bytes.length) throw new Error("empty file chunk");
    parts.push(bytes); offset += bytes.length; total = info.total;
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
const wantsMotion = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
async function showLive() {
  const bytes = await readFile(target.path), file = await rive.load(bytes);
  if (!file) throw new Error("unsupported .riv");
  player = new Player(file);
  const names = [];
  for (let i = 0; i < file.artboardCount(); i++) { const ab = file.artboardByIndex(i); names.push(ab.name); ab.delete(); }
  $("artboard").replaceChildren(...names.map((n) => new Option(n, n)));
  $("artboard").hidden = names.length < 2;
  if (target.artboard && names.includes(target.artboard)) $("artboard").value = target.artboard;
  fillScenes(player.scenes($("artboard").value), target);
  message(""); openScene();
  if (target.time > 0) { player.seek(Math.round(Math.min(target.time, MAX_TIME) / STEP)); player.draw(); status(); }
  setPlaying(scenes.length > 0 && !(target.time > 0) && wantsMotion());
}
let frameSteps = [];
async function showFrames(first) {
  const mine = ++session, scene = first ? null : currentScene();
  const args = { mode: "frames", path: target.path, artboard: target.artboard,
    stateMachine: scene ? (scene.kind === "sm" ? scene.name : undefined) : target.stateMachine,
    animation: scene ? (scene.kind === "anim" ? scene.name : undefined) : target.animation, inputs: frameSteps };
  const r = await callTool(JSON.parse(JSON.stringify(args)));
  if (mine !== session) return;
  const data = JSON.parse(r.content.find((c) => c.type === "text").text), next = new Frames(data);
  await next.load(r.content.filter((c) => c.type === "image").map((c) => c.data));
  frames = next; size = { w: next.images[0].naturalWidth, h: next.images[0].naturalHeight };
  if (first) fillScenes(data.scenes, data);
  buildControls(data.controls, (c, value) => { frameSteps = frameSteps.concat({ input: c.name, value }).slice(-20); share(); showFrames(false).catch(fail); });
  message(""); noteText(T.frames); $("transport").hidden = false; $("canvas").width = 1; layout(); status();
  if (first) setPlaying(next.images.length > 1 && wantsMotion());
}
function fail(e) { setPlaying(false); message(T.failed + ": " + (e && e.message || e)); }
function images(result) { return (result.content || []).filter((c) => c.type === "image"); }
function review(result) {
  const list = images(result), times = target && target.times;
  if (!times || list.length < 2) return;
  const src = (c) => "data:" + c.mimeType + ";base64," + c.data, strip = document.createElement("button"), a = new Image(), b = new Image();
  strip.type = "button"; strip.id = "strip"; strip.setAttribute("aria-label", T.strip); strip.title = T.strip;
  a.src = src(list[0]); a.alt = ""; b.src = src(list[1]); b.alt = "onion skin";
  strip.append(a);
  strip.onclick = (e) => { const i = Math.min(times.length - 1, Math.floor((e.offsetX / a.clientWidth) * times.length)); setPlaying(false); seekTo(times[e.detail ? Math.max(0, i) : 0]); share(); };
  $("review").replaceChildren(strip, b); $("review").hidden = false;
}
async function onResult(result) {
  const meta = (result._meta && result._meta[META]) || {};
  target = Object.assign({}, meta);
  if (!target.path) target.path = toolArgs.path || toolArgs.outPath;
  for (const k of ["artboard", "stateMachine", "animation", "time"]) if (target[k] === undefined && toolArgs[k] !== undefined) target[k] = toolArgs[k];
  if (result.isError) { const c = (result.content || []).find((x) => x.type === "text"); return message(c ? c.text : T.failed); }
  $("name").textContent = target.path ? String(target.path).split(/[\\/]/).pop() : "";
  message(T.loading); review(result);
  if (!target.path || !(host.hostCapabilities && host.hostCapabilities.serverTools)) return still(result);
  try {
    let live = true;
    try { await loadRuntime(); } catch (e) { live = false; notify("notifications/message", { level: "info", logger: "rive-preview", data: "runtime unavailable: " + e.message }); }
    if (live) await showLive(); else await showFrames(true);
  } catch (e) { if (images(result).length) still(result); else fail(e); }
}
function still(result) {
  const list = images(result);
  if (!list.length) return message(T.failed);
  const i = new Image();
  i.onload = () => { frames = { images: [i], fps: 1, index: 0, span: () => 1, draw: Frames.prototype.draw }; size = { w: i.naturalWidth, h: i.naturalHeight }; $("canvas").width = 1; layout(); message(""); noteText(T.still); };
  i.src = "data:" + list[0].mimeType + ";base64," + list[0].data;
}

$("play").onclick = () => { noteText(frames ? $("note").textContent : ""); if (!playing && player && player.sm && player.tick * STEP >= MAX_TIME) player.seek(0); setPlaying(!playing); status(); share(); };
$("scrub").addEventListener("input", (e) => { scrubbing = true; if (playing) setPlaying(false); seekTo(Number(e.target.value)); });
$("scrub").addEventListener("change", () => { scrubbing = false; share(); });
$("bg").onchange = (e) => { $("stage").dataset.bg = e.target.value; };
$("artboard").onchange = (e) => { fillScenes(player.scenes(e.target.value), null); openScene(); setPlaying(scenes.length > 0 && playing); share(); };
$("scene").onchange = () => { if (player) { openScene(); setPlaying(playing); } else { frameSteps = []; showFrames(false).catch(fail); } share(); };
const canvas = $("canvas");
for (const [type, name] of [["pointerdown", "pointerDown"], ["pointermove", "pointerMove"], ["pointerup", "pointerUp"], ["pointercancel", "pointerExit"], ["pointerleave", "pointerExit"]]) {
  canvas.addEventListener(type, (e) => {
    if (!player || !player.sm) return;
    if (type === "pointermove" && !playing) return;
    const box = canvas.getBoundingClientRect(), b = player.ab.bounds;
    player.act({ from: "pointer", name, id: 0, x: b.minX + ((e.clientX - box.left) / box.width) * (b.maxX - b.minX), y: b.minY + ((e.clientY - box.top) / box.height) * (b.maxY - b.minY) });
    if (type === "pointerdown") share();
    if (!playing) status();
  });
}
new IntersectionObserver((list) => { visible = list[list.length - 1].isIntersecting; }).observe($("stage"));

labels(); message(T.loading);
request("ui/initialize", { protocolVersion: PROTOCOL, appInfo: { name: "rive-mcp preview", version: "__VERSION__" }, appCapabilities: { availableDisplayModes: ["inline"] } })
  .then((r) => { host = r; connected = true; applyContext(r.hostContext || {}); notify("ui/notifications/initialized"); lastSize = ""; const b = $("app").getBoundingClientRect(); notify("ui/notifications/size-changed", { width: Math.ceil(b.width), height: Math.ceil(b.height) }); })
  .catch(fail);
window.__preview = { get player() { return player; }, get frames() { return frames; }, get playing() { return playing; }, seekTo, setPlaying };
})();
`;
