// riv_optimize が参照を壊さないことを全ひな形で確かめる
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { chromium } from "playwright-core";
import { testBrowser } from "./browserPath.mjs";
import { templateIds } from "../dist/templates.js";
import { readRiv, writeRawRiv } from "../dist/rivBinary.js";
import { lintRiv } from "../dist/rivLint.js";
import { preflightRiv } from "../dist/rivPreflight.js";

setTimeout(() => { console.error("timeout"); process.exit(2); }, process.env.FULL ? 500000 : 60000).unref();

// 生成だけで数十秒かかる大きいキャラクターは FULL=1 のときだけ（既定は1分以内に収める）
const HEAVY = new Set(["bee", "bunny", "ghost", "penguin", "dino", "slime", "panda", "octopus", "hedgehog"].map((n) => `${n}-buddy`));
const ids = process.env.FULL ? [...templateIds] : templateIds.filter((id) => !HEAVY.has(id));
const queue = [...ids].sort((a, b) => b.endsWith("-buddy") - a.endsWith("-buddy"));
const startedAt = Date.now();
const lap = (label) => console.log(label, `${Math.round((Date.now() - startedAt) / 1000)}s`);
const built = [];
await Promise.all(
  Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL("./optimizeRefsWorker.mjs", import.meta.url));
    const next = () => {
      const id = queue.shift();
      if (id === undefined) return void worker.terminate().then(done);
      worker.postMessage(id);
    };
    worker.on("error", fail);
    worker.on("message", (result) => { built.push(result); next(); });
    next();
  }))
);
lap("built");
assert.equal(built.length, ids.length);
assert.deepEqual(built.filter((b) => b.problems.length).map((b) => `${b.id}: ${b.problems[0]}`), [], "templates with dangling references after optimize");

// 検査そのものが壊れた参照を見つけること
const sample = built.find((b) => b.sample).sample;
for (const bad of [9999, 0]) {
  const dump = readRiv(sample);
  const transition = dump.objects.find((o) => o.typeName === "StateTransition" && o.properties.interpolatorId !== undefined);
  transition.raw.find((r) => r.key === 350).value = bad;
  const bytes = writeRawRiv(dump);
  const rules = lintRiv(bytes).map((f) => f.rule).filter((r) => /reference/.test(r));
  assert.deepEqual(rules, [bad ? "broken-reference" : "wrong-reference-type"]);
  const report = await preflightRiv(Buffer.from(bytes), ["web"], false, async () => ({ artboardCount: 1 }));
  assert.equal(report.targets[0].verdict, "unsupported");
}

// 公式の高レベルランタイムで、状態機械を指定して読み込めること
const browser = await chromium.launch({ headless: true, executablePath: testBrowser() });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const dist = new URL("../node_modules/@rive-app/canvas/", import.meta.url);
  const cases = built.filter((b) => b.sm).flatMap((b) => b.variants.map((_, n) => ({ id: b.id, sm: b.sm, url: `/case/${b.id}/${n}` })));
  const files = new Map(built.flatMap((b) => b.variants.map((v, n) => [`/case/${b.id}/${n}`, Buffer.from(v)])));
  await context.route("http://rive-load.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<canvas></canvas>" });
    if (files.has(path)) return route.fulfill({ contentType: "application/octet-stream", body: files.get(path) });
    return route.fulfill({
      contentType: path.endsWith("wasm") ? "application/wasm" : "text/javascript",
      body: readFileSync(new URL(path.slice(1), dist)),
    });
  });
  await page.goto("http://rive-load.test/");
  await page.addScriptTag({ url: "/rive.js" });
  assert.ok(cases.length > 0);
  lap("loading");
  const failed = await page.evaluate(async (list) => {
    rive.RuntimeLoader.setWasmUrl("/rive.wasm");
    const bad = [];
    for (const c of list) {
      const buffer = await (await fetch(c.url)).arrayBuffer();
      const ok = await new Promise((done) => {
        const r = new rive.Rive({
          buffer,
          canvas: document.createElement("canvas"),
          stateMachines: c.sm,
          autoplay: false,
          onLoad: () => { r.cleanup(); done(true); },
          onLoadError: () => done(false),
        });
        setTimeout(() => done(false), 5000);
      });
      if (!ok) bad.push(c.id);
    }
    return bad;
  }, cases);
  assert.deepEqual(failed, [], "official runtime rejected these after optimize");
  await context.close();
  console.log(`optimize reference tests passed (${built.length} templates, ${cases.length} state machine loads)`);
} finally {
  await browser.close();
}
