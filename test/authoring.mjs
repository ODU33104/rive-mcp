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

// ---- points トラック（変形） --------------------------------------------------
const { expandScene } = await import("../dist/sceneExpand.js");
const sq4 = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
const sq8 = [[-60, -60], [0, -40], [60, -60], [40, 0], [60, 60], [0, 40], [-60, 60], [-40, 0]];
const morph = (track, shape = {}, anim = {}) => ({
  artboard: { width: 200, height: 200 },
  shapes: [{ id: "m", type: "polygon", x: 100, y: 100, stroke: { color: "#FFFFFF", thickness: 3 }, ...shape }],
  animations: [{ name: "a", fps: 60, duration: 120, ...anim, tracks: [{ target: "m", property: "points", ...track }] }],
});
const loopKeys = [{ frame: 0, points: sq4 }, { frame: 60, points: sq8, easing: "ease-in-out" }, { frame: 120, pose: 0, easing: "ease-in-out" }];
const expanded = (spec) => { const copy = structuredClone(spec); expandScene(copy); return copy; };
const isAngleProp = (p) => /rotation$/i.test(p);

test("points: first and last frame match, keys stay inside the animation (stagger, echo, smooth)", () => {
  const out = expanded(morph({ keyframes: loopKeys, stagger: 20, echo: { count: 2, lag: 7 } }, { smooth: true }));
  assert.deepEqual(out.shapes.map((s) => s.id), ["m~echo2", "m~echo1", "m"]);
  assert.ok(out.shapes[0].opacity < out.shapes[1].opacity);
  for (const t of out.animations[0].tracks) {
    const k = t.keyframes;
    k.forEach((q, i) => assert.ok(q.frame >= 0 && q.frame <= 120 && (!i || q.frame >= k[i - 1].frame), `${t.target} ${t.property} frame ${q.frame}`));
    const d = k[k.length - 1].value - k[0].value;
    assert.ok(Math.abs(isAngleProp(t.property) ? d - Math.round(d / 360) * 360 : d) < 0.05, `${t.target} ${t.property} does not loop: ${d}`);
  }
  createRiv(morph({ keyframes: loopKeys, stagger: 20, echo: { count: 2, lag: 7 } }, { smooth: true }));
});

test("points: same point count moves vertices one to one, differing counts are resampled", () => {
  const moved = sq4.map(([x, y]) => [x * 2, y]);
  const same = expanded(morph({ keyframes: [{ frame: 0, points: sq4 }, { frame: 60, points: moved }] }));
  assert.equal(same.shapes[0].subpaths[0].points.length, 4);
  assert.deepEqual([...new Set(same.animations[0].tracks.map((t) => t.property))], ["x"]);
  const diff = expanded(morph({ keyframes: [{ frame: 0, points: sq4 }, { frame: 60, points: sq8 }] }));
  assert.equal(diff.shapes[0].subpaths[0].points.length, 12);
  // 元の角は頂点として残る
  for (const [x, y] of sq4) assert.ok(diff.shapes[0].subpaths[0].points.some((p) => Math.hypot(p.x - x, p.y - y) < 0.1), `corner ${x},${y}`);
});

test("points: invalid input explains the fix", () => {
  const bad = [
    [morph({ keyframes: [{ frame: 0 }] }), /first keyframe needs 'points'/],
    [morph({ keyframes: [{ frame: 60, points: sq4 }, { frame: 0, points: sq4 }] }), /ascending/],
    [morph({ keyframes: loopKeys }, { type: "ellipse", width: 10, height: 10 }), /must be a shape of type "polygon"/],
    [morph({ keyframes: loopKeys }, { points: [[0, 0], [1, 1]] }), /remove 'points' from the shape/],
    [morph({ keyframes: loopKeys, vertices: 3 }), /'vertices' must be an integer >= 8/],
    [morph({ keyframes: loopKeys, echo: { target: "x" } }), /echo\.target/],
    [morph({ keyframes: [{ frame: 0, points: [{ x: 0, y: 0, radius: 4 }, [10, 0], [0, 10]] }] }), /'radius' cannot be morphed/],
    [morph({ keyframes: [{ frame: 0, points: sq4 }, { frame: 60, subpaths: [sq4, sq4] }] }), /same number of outlines/],
  ];
  for (const [spec, re] of bad) assert.throws(() => createRiv(spec), re);
});

// ---- 間引き ------------------------------------------------------------------
test("simplify: drops only keys that do not change the motion, and is off for hand-written tracks by default", () => {
  const keyframes = [0, 10, 20, 30, 40].map((frame) => ({ frame, value: frame <= 20 ? frame * 2 + (frame === 10 ? 0.1 : 0) : 40 }));
  const spec = (simplify) => ({
    artboard: { width: 100, height: 100 },
    shapes: [{ id: "a", type: "ellipse", width: 10, height: 10, fill: { color: "#FFFFFF" } }],
    animations: [{ name: "a", duration: 40, tracks: [{ target: "a", property: "x", keyframes: structuredClone(keyframes), ...(simplify === undefined ? {} : { simplify }) }] }],
  });
  const frames = (s) => expanded(s).animations[0].tracks[0].keyframes.map((k) => k.frame);
  assert.deepEqual(frames(spec()), [0, 10, 20, 30, 40]);
  assert.deepEqual(frames(spec(true)), [0, 20, 40]);
  assert.deepEqual(frames(spec({ x: 0.01 })), [0, 10, 20, 40]);
  assert.deepEqual(frames({ ...spec(), simplify: true }), [0, 20, 40]);
  assert.ok(createRiv(spec(true)).bytes.length < createRiv(spec()).bytes.length);
  assert.throws(() => createRiv(spec(-1)), /simplify must be/);
});

// ---- dots / generators -------------------------------------------------------
test("dots: one polygon of tiny round-capped segments, seeded", () => {
  const spec = (seed) => ({ artboard: { width: 100, height: 100 }, shapes: [{ id: "d", type: "dots", size: 3, color: "#FFFFFF", scatter: { count: 50, width: 80, height: 80, seed } }] });
  const out = expanded(spec(1));
  assert.equal(out.shapes[0].subpaths.length, 50);
  assert.equal(out.shapes[0].stroke.cap, "round");
  assert.equal(sha(spec(1)), sha(spec(1)));
  assert.notEqual(sha(spec(1)), sha(spec(2)));
  assert.deepEqual(createRiv(spec(1)).warnings, []);
  assert.throws(() => createRiv({ artboard: { width: 10, height: 10 }, shapes: [{ id: "d", type: "dots" }] }), /give "points"/);
});

const board = (generators) => ({ artboard: { width: 300, height: 300 }, generators });
const all = [
  { type: "orbit", id: "o", count: 5, shape: "fish" },
  { type: "branches", id: "b", depth: 3 },
  { type: "strands", id: "s", count: 4, colors: ["#FFFFFF", "#FF0000"] },
  { type: "rise", id: "r", count: 6, cycles: 2, style: "bubble" },
];

test("generators: deterministic per seed and seamless at the loop point", () => {
  assert.equal(sha(board(all)), sha(board(all)));
  assert.notEqual(sha(board(all)), sha(board(all.map((g) => ({ ...g, seed: 9 })))));
  assert.deepEqual(createRiv(board(all)).warnings, []);
  const out = expanded(board(all));
  assert.equal(out.animations[0].duration, 240);
  for (const t of out.animations[0].tracks) {
    const k = t.keyframes;
    const d = k[k.length - 1].value - k[0].value;
    assert.ok(Math.abs(/rotation$/i.test(t.property) ? d - Math.round(d / 360) * 360 : d) < 0.05, `${t.target} ${t.property}: ${d}`);
    assert.ok(k.every((q, i) => q.frame >= 0 && q.frame <= 240 && (!i || q.frame > k[i - 1].frame)), `${t.target} ${t.property} frames`);
  }
});

test("generators: invalid options explain the fix", () => {
  const bad = [
    [{ type: "swarm", id: "a" }, /type must be one of orbit, branches, strands, rise/],
    [{ type: "orbit" }, /needs an "id"/],
    [{ type: "orbit", id: "a", cout: 3 }, /unknown option cout/],
    [{ type: "orbit", id: "a", turns: 1.5 }, /turns must be an integer/],
    [{ type: "rise", id: "a", style: "star" }, /style must be/],
  ];
  for (const [g, re] of bad) assert.throws(() => createRiv(board([g])), re);
});

console.log(`authoring: ${n} tests passed`);
