import { quickCreateBatch } from "../dist/quickCreate.js";
import { templateIds } from "../dist/templates.js";
import { generateCode } from "../dist/codegen.js";
import { readFileSync as readDist } from "node:fs";
// 診断系（lint のまとめ・誤検知・riv_perf・critique・optimize・play・quick_create・codegen）の回帰テスト
import { strict as assert } from "node:assert";
import { createRiv } from "../dist/rivWriter.js";
import { lintRiv, groupFindings } from "../dist/rivLint.js";
import { loadScene, vertexKeyedShapes, objectLabel, slimPlayReport } from "../dist/rivScene.js";
import { measurePerf } from "../dist/rivPerf.js";
import { motionReport, computeMetrics, summarizeMetrics } from "../dist/critique.js";
import { summarizeOptimize } from "../dist/rivOptimize.js";
import { RiveHost } from "../dist/riveHost.js";
import { PAGE_SCRIPT } from "../dist/pageScript.js";

const kill = setTimeout(() => {
  console.error("diagnostics test timed out");
  process.exit(2);
}, 180_000);
let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log("  ok", name);
  } catch (e) {
    failures++;
    console.error("  FAIL", name, "-", e.message);
  }
};

const rect = (id, x, extra = {}) => ({ id, type: "rect", x, y: 50, width: 20, height: 20, fill: { color: "#ff0000" }, ...extra });
const make = (spec) => createRiv({ artboard: { name: "A", width: 400, height: 300 }, ...spec }).bytes;
const ring = Array.from({ length: 220 }, (_, i) => {
  const a = (i / 220) * Math.PI * 2;
  return { x: Math.cos(a) * 40, y: Math.sin(a) * 40 };
});

console.log("lint: false positives and grouping");
const fade = (target, from, interp) => ({
  target,
  property: "opacity",
  keyframes: [{ frame: 0, value: 0 }, { frame: from, value: 0 }, { frame: from + 20, value: 1, easing: interp }],
});
const ids = ["b", "c", "d"];
const shapes = ids.map((id, i) => rect(id, 50 + i * 40, { opacity: 0 }));

await check("fades that start at different frames are not reported as unstaggered", () => {
  const bytes = make({ shapes, animations: [{ name: "in", duration: 90, loop: "oneShot", tracks: ids.map((id, i) => fade(id, 5 + i * 8, "linear")) }] });
  assert.ok(!lintRiv(bytes).some((f) => f.rule === "motion-no-stagger"));
});
await check("instant (hold) appearances are not fades", () => {
  const bytes = make({ shapes, animations: [{ name: "pop", duration: 90, loop: "loop", tracks: ids.map((id) => fade(id, 10, "hold")) }] });
  assert.ok(!lintRiv(bytes).some((f) => f.rule === "motion-no-stagger"));
});
await check("simultaneous fades are still reported", () => {
  const bytes = make({ shapes, animations: [{ name: "in", duration: 90, loop: "oneShot", tracks: ids.map((id) => fade(id, 10, "linear")) }] });
  assert.ok(lintRiv(bytes).some((f) => f.rule === "motion-no-stagger"));
});
await check("a sampled smooth path keyed linearly is not robotic", () => {
  const keyframes = Array.from({ length: 13 }, (_, i) => ({ frame: i * 10, value: 100 + Math.sin((i / 12) * Math.PI * 2) * 80, easing: "linear" }));
  const bytes = make({ shapes: [rect("m", 100)], animations: [{ name: "swim", duration: 120, tracks: [{ target: "m", property: "x", keyframes }] }] });
  assert.ok(!lintRiv(bytes).some((f) => f.rule === "motion-robotic"));
});
const robotic = (duration, points, loop) => lintRiv(make({ shapes: [rect("m", 100)], animations: [{ name: "a", duration, ...(loop ? { loop } : {}), tracks: ["x", "y"].map((property) => ({ target: "m", property, keyframes: points.map(([frame, value]) => ({ frame, value, easing: "linear" })) })) }] })).some((f) => f.rule === "motion-robotic");
await check("linear back-and-forth is robotic with 3 keys and with many", () => {
  assert.ok(robotic(60, [[0, 100], [30, 200], [60, 100]]));
  assert.ok(robotic(120, [[0, 100], [20, 200], [40, 100], [60, 200], [80, 100], [100, 200], [120, 100]]));
});
await check("linear moves separated by stops are robotic", () => {
  assert.ok(robotic(120, [[0, 100], [20, 200], [60, 200], [80, 100], [120, 100]]));
});
await check("constant speed split over several keys is not robotic", () => {
  assert.ok(!robotic(120, [[0, 0], [30, 50], [60, 100], [90, 150], [120, 200]], "oneShot"));
});
await check("a curve thinned to uneven keys is not robotic", () => {
  assert.ok(!robotic(150, [[0, 109.6], [24, 105.4], [36, 104.5], [42, 104.6], [54, 105.7], [84, 111.1], [96, 112.5], [108, 113.2], [126, 112.7], [150, 109.6]]));
});
await check("findings are grouped with a count and scene names", () => {
  const names = ["lamp", "door", "roof", "wall", "path", "gate", "tree"];
  const bytes = make({
    shapes: names.map((n, i) => rect(n, 20 + i * 30)),
    animations: [{ name: "grow", duration: 30, tracks: names.map((n) => ({ target: n, property: "scaleX", keyframes: [{ frame: 0, value: 1, easing: "ease" }, { frame: 30, value: 2 }] })) }],
  });
  const all = lintRiv(bytes).filter((f) => f.rule === "motion-lopsided-scale");
  assert.equal(all.length, 7);
  assert.ok(all[0].message.includes('"lamp"') && !all[0].message.includes("object#"), all[0].message);
  const [g] = groupFindings(lintRiv(bytes)).filter((f) => f.rule === "motion-lopsided-scale");
  assert.equal(g.count, 7);
  assert.equal(g.targets.length, 6);
  assert.ok(g.targets.includes("lamp"));
});

console.log("heavy shapes");
const heavy = make({
  groups: [{ id: "hero", x: 200, y: 150 }],
  shapes: Array.from({ length: 5 }, (_, i) => ({ id: `scale${i}`, type: "polygon", x: 0, y: i, points: ring, parent: "hero", fill: { color: "#336699" } })),
  animations: [
    { name: "lean", duration: 1, tracks: [{ target: "hero", property: "x", keyframes: [{ frame: 0, value: 260 }] }] },
    {
      name: "wave",
      duration: 60,
      tracks: [{ target: "scale0#p0_0", property: "x", keyframes: [{ frame: 0, value: 40 }, { frame: 60, value: 60 }] }],
    },
  ],
  stateMachine: {
    name: "SM",
    inputs: [{ name: "mouseX", type: "number", initial: 50 }],
    layers: [
      { states: [{ name: "w", animation: "wave" }], transitions: [{ from: "entry", to: "w" }] },
      { states: [{ name: "l", blendDirect: { animations: [{ animation: "lean", input: "mouseX" }] } }], transitions: [{ from: "entry", to: "l" }] },
    ],
  },
});
await check("blendDirect over a vertex-heavy group is warned with the input and group name", () => {
  const f = lintRiv(heavy).find((x) => x.rule === "blend-heavy-target");
  assert.ok(f, "not reported");
  assert.equal(f.severity, "warning");
  assert.ok(f.message.includes('"mouseX"') && f.message.includes('"hero"') && f.message.includes("1100"), f.message);
});
await check("vertex-keyed shapes are listed by name", () => {
  const [ab] = loadScene(heavy);
  assert.deepEqual(vertexKeyedShapes(ab, new Set(["wave"])), [{ name: "scale0", vertices: 220 }]);
  assert.deepEqual(vertexKeyedShapes(ab, new Set(["lean"])), []);
  assert.ok(objectLabel(ab, 9999).startsWith("object#"));
});

console.log("play / optimize output");
await check("blend states get a name and unchanged inputs are omitted", () => {
  const [ab] = loadScene(heavy);
  const inputs = [{ name: "mouseX", type: "number", value: 50 }];
  const r = slimPlayReport(
    [
      { step: "init", statesChanged: ["wave", "unknown"], inputs, properties: {} },
      { step: 0, statesChanged: [], inputs, properties: {} },
      { step: 1, statesChanged: [], inputs: [{ ...inputs[0], value: 70 }] },
    ],
    ab.stateMachines[0]
  );
  assert.deepEqual(r[0].statesChanged, ["wave", "blend(lean)"]);
  assert.equal(r[0].inputs.length, 1);
  assert.ok(!("inputs" in r[1]) && !("properties" in r[1]));
  assert.equal(r[2].inputs[0].value, 70);
});
await check("optimize summary caps the lists and keeps totals", () => {
  const thinned = Array.from({ length: 30 }, (_, i) => ({ animation: "a", objectId: i, property: "x", before: 10 + i, after: 2 }));
  const s = summarizeOptimize({ before: {}, after: {}, removed: [{ index: 1, typeName: "T", reason: "empty-track" }], thinned, dryRun: true }, 5);
  assert.equal(s.thinnedTracks, 30);
  assert.equal(s.thinned.length, 5);
  assert.equal(s.thinned[0].objectId, 29);
  assert.equal(s.removedByReason["empty-track"], 1);
});

console.log("critique");
await check("a wrapping loop is not reported as a net move", () => {
  const bytes = make({
    shapes: [rect("fish", 200)],
    animations: [{ name: "swim", duration: 240, loop: "loop", tracks: [{ target: "fish", property: "x", keyframes: [{ frame: 0, value: 200 }, { frame: 100, value: 420 }, { frame: 101, value: -40 }, { frame: 200, value: 100 }] }] }],
  });
  const report = motionReport(bytes);
  assert.ok(report.includes("travels right and wraps") && !report.includes("moves left"), report);
});
await check("critique metrics keep only lint counts and top rules", () => {
  const s = summarizeMetrics(computeMetrics(heavy));
  assert.equal(s.lint.warnings >= 1, true);
  assert.ok(s.lint.top.length <= 3 && !JSON.stringify(s).includes("blendDirect、"));
});

const host = new RiveHost(PAGE_SCRIPT);
console.log("riv_perf");
await check("perf reports fps, per-frame counts, rebuilt shapes and advice", async () => {
  const r = await measurePerf(host, Buffer.from(heavy), { seconds: 1 });
  assert.ok(r.fps > 0 && r.frames > 0, JSON.stringify(r));
  assert.ok(r.perFrame.curves + r.perFrame.fill > 0, JSON.stringify(r.perFrame));
  assert.equal(r.rebuiltByVertexKeys.top[0].name, "scale0");
  assert.equal(r.movedByBlendInput[0].input, "mouseX");
  assert.ok(r.advice.some((a) => a.includes("mouseX")));
  assert.match(r.note, /estimate/);
});
await check("perf leaves the page usable and unwrapped", async () => {
  const page = await host.getPage();
  assert.equal(await page.evaluate(() => Path2D.prototype.bezierCurveTo.toString().includes("native code")), true);
});

console.log("quick_create batch / worker code");
await check("batch builds each template and returns one sheet", async () => {
  const r = await quickCreateBatch(host, { batch: templateIds.slice(0, 3), previewOnly: true });
  assert.equal(r.report.created, 3, JSON.stringify(r.report));
  assert.deepEqual(r.report.items.map((i) => i.cell), [1, 2, 3]);
  assert.equal(Buffer.from(r.sheet, "base64").subarray(1, 4).toString(), "PNG");
  await assert.rejects(quickCreateBatch(host, { batch: [templateIds[0]] }), /outDir/);
});
await check("generated worker code loads and draws in a real Worker", async () => {
  const riv = Buffer.from(heavy);
  const info = await host.inspect(riv);
  assert.throws(() => generateCode("react", "x", info, { worker: true }));
  const code = generateCode("js", "scene.bin", info, { worker: true });
  const [, main, workerSrc] = code.split(/\/\/ ===== [a-z-]+\.js =====/);
  assert.ok(main && workerSrc);
  const dist = new URL("../node_modules/@rive-app/canvas/", import.meta.url);
  const context = await (await host.getPage()).context().browser().newContext();
  const files = {
    "/": ["text/html", '<canvas id="canvas" style="width:200px;height:150px"></canvas>'],
    "/main.js": ["text/javascript", main.replace('const worker = new Worker("rive-worker.js");', 'const worker = new Worker("rive-worker.js"); window.got = new Promise((ok) => worker.addEventListener("message", (e) => ok(e.data)));')],
    "/rive-worker.js": ["text/javascript", workerSrc],
    "/rive.js": ["text/javascript", readDist(new URL("rive.js", dist))],
    "/rive.wasm": ["application/wasm", readDist(new URL("rive.wasm", dist))],
    "/scene.bin": ["application/octet-stream", riv],
  };
  try {
    await context.route("http://rive-worker.test/**", (route) => {
      const hit = files[new URL(route.request().url()).pathname];
      return hit ? route.fulfill({ contentType: hit[0], body: hit[1] }) : route.fulfill({ status: 404 });
    });
    const page = await context.newPage();
    await page.goto("http://rive-worker.test/");
    await page.addScriptTag({ url: "/main.js", type: "module" });
    await page.waitForFunction(() => window.got, null, { timeout: 15000 });
    const msg = await page.evaluate(() => Promise.race([window.got, new Promise((r) => setTimeout(() => r({ type: "timeout" }), 15000))]));
    assert.equal(msg.type, "ready", JSON.stringify(msg));
  } finally {
    await context.close();
  }
});

await host.close?.();
clearTimeout(kill);
console.log(failures ? `FAILED (${failures})` : "diagnostics tests passed");
process.exit(failures ? 1 : 0);
