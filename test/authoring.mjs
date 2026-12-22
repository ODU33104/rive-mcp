// 場面 JSON の便利な書き方（smooth / stroke.gradient / 警告 / points トラックなど）の検査。node test/authoring.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRiv } from "../dist/rivWriter.js";
import { templateIds, buildTemplate } from "../dist/templates.js";

const sha = (spec) => createHash("sha256").update(createRiv(structuredClone(spec)).bytes).digest("hex");
const base = (shapes, extra = {}) => ({ artboard: { width: 200, height: 200 }, shapes, ...extra });
const poly = (extra) => ({ id: "s", type: "polygon", x: 100, y: 100, fill: { color: "#fff" }, ...extra });
let n = 0;
const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL " + name); throw e; } };

// ---- 既存の書き方の出力は変えない ----
test("既存の場面はバイト列不変", () => {
  const scene = base([
    poly({ points: [{ x: 0, y: -40, cubic: { rotation: 0, distance: 20 } }, { x: 35, y: 20 }, { x: -35, y: 20, radius: 4 }], stroke: { color: "#f00", thickness: 2 } }),
    { id: "r", type: "rect", x: 20, y: 20, width: 10, height: 10, fill: { gradient: { stops: [{ color: "#000" }, { color: "#fff" }] } } },
  ], { animations: [{ name: "a", duration: 30, tracks: [{ target: "s#p0_0", property: "distance", keyframes: [{ frame: 0, value: 20 }, { frame: 30, value: 30, easing: "ease-in-out" }] }] }] });
  // 変更前のビルド（aa89e8d）で出した値
  assert.equal(sha(scene).slice(0, 16), "6e9ab9de5205324c");
});

// ---- smooth ----
const square = [[0, -40], [40, 0], [0, 40], [-40, 0]];
test("smooth は手書きの cubic と同じ出力", () => {
  const d = Math.round((Math.hypot(40, 40) / 3) * 100) / 100;
  const manual = [[0, -40, 0], [40, 0, 90], [0, 40, 180], [-40, 0, -90]].map(([x, y, rotation]) => ({ x, y, cubic: { rotation, distance: d } }));
  assert.equal(sha(base([poly({ smooth: true, points: square })])), sha(base([poly({ points: manual })])));
});
test("corner の点と smooth:false の subpath は直線のまま", () => {
  const straight = square.map(([x, y]) => ({ x, y }));
  assert.equal(sha(base([poly({ smooth: true, points: straight.map((p) => ({ ...p, corner: true })) })])), sha(base([poly({ points: straight })])));
  assert.equal(sha(base([poly({ smooth: true, subpaths: [{ smooth: false, points: square }] })])), sha(base([poly({ subpaths: [{ points: straight }] })])));
});
test("smooth の不正入力", () => {
  assert.throws(() => createRiv(base([poly({ smooth: true, points: [[0, 0], [10, 10]] })])), /at least 3 points/);
  assert.throws(() => createRiv(base([poly({ smooth: true, points: [[0, 0], [10], [5, 5]] })])), /\[x, y\]/);
  assert.throws(() => createRiv(base([{ id: "e", type: "ellipse", x: 0, y: 0, smooth: true }])), /only applies to type "polygon"/);
});

// ---- stroke.gradient / 警告 / 線のトラック / 頂点種 ----
const line = (stroke) => base([poly({ fill: undefined, closed: false, points: [{ x: -50, y: 0 }, { x: 50, y: 0 }], stroke })]);
const grad = { type: "linear", start: { x: -50, y: 0 }, end: { x: 50, y: 0 }, stops: [{ color: "#ff0000" }, { color: "#0000ff" }] };
test("stroke.gradient は単色と別の出力になり、color を省ける", () => {
  assert.notEqual(sha(line({ thickness: 4, gradient: grad })), sha(line({ thickness: 4, color: "#888888" })));
  assert.notEqual(sha(line({ thickness: 4, gradient: { ...grad, type: "radial" } })), sha(line({ thickness: 4, gradient: grad })));
  assert.throws(() => createRiv(base(line({ thickness: 4, gradient: grad }).shapes, { animations: [{ name: "a", duration: 2, tracks: [{ target: "s", property: "strokeColor", keyframes: [{ frame: 0, color: "#fff" }] }] }] })), /gradient strokes/);
});
test("strokeColor / strokeThickness トラック", () => {
  const scene = base(line({ thickness: 4, color: "#fff" }).shapes, { animations: [{ name: "a", duration: 30, tracks: [
    { target: "s", property: "strokeColor", keyframes: [{ frame: 0, color: "#ff0000" }, { frame: 30, color: "#00ff00" }] },
    { target: "s", property: "strokeThickness", keyframes: [{ frame: 0, value: 2 }, { frame: 30, value: 12 }] },
  ] }] });
  assert.deepEqual(createRiv(scene).warnings, []);
});
test("知らないキーは警告（エラーにしない）", () => {
  const w = createRiv(base([poly({ points: square.map(([x, y]) => ({ x, y })), stroke: { color: "#fff", thickness: 1, gradiant: grad } })], { backgroundColour: "#000" })).warnings.join("\n");
  assert.match(w, /shapes\[0\]\.stroke\.gradiant is not a known key.*'gradient'/);
  assert.match(w, /backgroundColour.*'backgroundColor'/);
});
// テンプレートは警告なし
for (const id of templateIds) assert.deepEqual(createRiv(buildTemplate(id).scene).warnings.filter((w) => /known key/.test(w)), [], id);
test("in/out が同じ値の頂点にもトラックを張れる", () => {
  const scene = (property) => base([poly({ points: [{ x: 0, y: -40, cubic: { rotation: 0, inDistance: 20, outDistance: 20 } }, { x: 35, y: 20 }, { x: -35, y: 20 }] })],
    { animations: [{ name: "a", duration: 30, tracks: [{ target: "s#p0_0", property, keyframes: [{ frame: 0, value: 20 }, { frame: 30, value: 40 }] }] }] });
  for (const p of ["inDistance", "outDistance", "inRotation", "outRotation", "distance"]) createRiv(scene(p));
});

console.log(`authoring: ${n} tests passed`);
