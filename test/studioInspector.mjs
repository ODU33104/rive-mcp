// インスペクタ: グラデーションの色 / アニメが動かす値の印 / グループのスケール / 欄名の日本語 /
// 取り消し後の選択 / 読み直し後の再生位置 を実ブラウザで検証する
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { chromium } from "playwright-core";
import { testBrowser } from "./browserPath.mjs";
import { startStudio, stopStudio } from "../dist/studio.js";
import { createRiv } from "../dist/rivWriter.js";

const OUT = process.env.STUDIO_SHOTS || "local/studio-inspector";
mkdirSync(OUT, { recursive: true });
const scene = {
  artboard: { name: "Insp", width: 200, height: 200 },
  backgroundColor: "#202020",
  groups: [{ id: "grp", x: 0, y: 0 }],
  shapes: [
    { id: "sky", type: "rect", x: 100, y: 40, width: 120, height: 40,
      fill: { gradient: { type: "linear", stops: [{ color: "#ff0000", position: 0 }, { color: "#800000ff", position: 1 }] } } },
    { id: "orb", type: "ellipse", parent: "grp", x: 20, y: 150, width: 30, height: 30, fill: { color: "#00ff00" } },
    { id: "ring", type: "ellipse", x: 200, y: 110, width: 30, height: 30, stroke: { color: "#0000ff", thickness: 3 } },
  ],
  animations: [{ name: "intro", duration: 60, loop: "oneShot", tracks: [
    { target: "orb", property: "x", keyframes: [{ frame: 0, value: 20 }, { frame: 60, value: 180 }] },
    { target: "sky", property: "opacity", keyframes: [{ frame: 0, value: 0.2 }, { frame: 60, value: 1 }] },
  ] }],
  stateMachine: { name: "main", inputs: [], states: [{ name: "a", animation: "intro" }], transitions: [{ from: "entry", to: "a" }] },
};
const rivPath = `${OUT}/insp.riv`, scenePath = `${OUT}/insp.scene.json`;
writeFileSync(rivPath, createRiv(scene).bytes);
writeFileSync(scenePath, JSON.stringify(scene, null, 2));
const h = startStudio({ rivPath, scenePath, port: 8993 });
await h.ready;
const exe = testBrowser();
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"], ...(exe ? { executablePath: exe } : {}) });
const errors = [];
let failed = 0;
const check = async (label, fn) => {
  try { await fn(); console.log("[PASS] " + label); }
  catch (e) { failed++; console.log("[FAIL] " + label + " — " + String(e.message).split("\n").slice(0, 6).join(" | ")); }
};
const saved = () => JSON.parse(readFileSync(scenePath, "utf8"));
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "ja-JP" });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(h.url);
  await page.waitForFunction(() => document.getElementById("status")?.textContent === "ready");
  await page.waitForTimeout(2500);
  const select = (kind, id) => page.evaluate(([kind, id]) => {
    const ab = abSpec();
    selectScene(kind, (kind === "group" ? ab.groups : ab.shapes).find((o) => o.id === id));
  }, [kind, id]);
  const insp = () => page.locator("#inspector");
  // orb の画面上の x（アートボード座標）
  const orbX = () => page.evaluate(() => {
    const c = document.getElementById("cv"), y = Math.round(c.height * 0.75);
    const d = c.getContext("2d").getImageData(0, y, c.width, 1).data;
    const xs = [];
    for (let x = 0; x < c.width; x++) if (d[x * 4 + 1] > 200 && d[x * 4] < 60) xs.push(x);
    return xs.length ? ((xs[0] + xs[xs.length - 1]) / 2) * (200 / c.width) : -1;
  });
  const reloaded = async (change) => {
    const n = await page.evaluate(() => bootSeqForTest());
    await change();
    await page.waitForFunction((n) => bootSeqForTest() > n && document.getElementById("status")?.textContent === "ready", n, { timeout: 8000 });
    await page.waitForTimeout(150);
  };
  await page.evaluate(() => { window.bootSeqForTest = () => bootSeq; });

  await check("31 gradient stops are shown and editable (alpha kept)", async () => {
    await select("shape", "sky");
    const rows = insp().locator(".gstop");
    assert.equal(await rows.count(), 2, "stop rows");
    await page.screenshot({ path: `${OUT}/gradient-design.png` });
    assert.equal(await rows.nth(1).locator("input[type=color]").inputValue(), "#0000ff");
    await reloaded(async () => {
      await rows.nth(1).locator("input[type=color]").evaluate((el) => { el.value = "#00ffff"; el.dispatchEvent(new Event("input")); });
    });
    assert.equal(saved().shapes[0].fill.gradient.stops[1].color, "#8000ffff");
    const pos = insp().locator(".gstop").nth(1).locator("input[type=number]");
    await reloaded(async () => { await pos.fill("0.5"); await pos.press("Tab"); });
    assert.equal(saved().shapes[0].fill.gradient.stops[1].position, 0.5);
    assert.equal(saved().shapes[0].fill.color, undefined, "no solid fill added");
  });
  await check("30 animated fields are marked and lead to the key", async () => {
    await select("shape", "sky");
    assert.equal(await insp().locator("label.driven").count(), 1);
    assert.match(await insp().locator("label.driven").textContent(), /不透明度/);
    assert.match(await insp().locator(".drivenNote").textContent(), /intro · 不透明度/);
    await page.screenshot({ path: `${OUT}/driven-note.png` });
    await insp().locator(".drivenFix").click();
    await page.waitForTimeout(1500);
    assert.deepEqual(await page.evaluate(() => [editMode, mode, scrubAnim, paused, keySel.tr.property, keySel.k.frame]),
      ["animate", "anim", "intro", true, "opacity", 0]);
    const value = insp().locator(".prop", { has: page.locator("label", { hasText: /^値$/ }) }).locator("input");
    assert.equal(await value.inputValue(), "0.2");
    await page.screenshot({ path: `${OUT}/driven-key.png` });
    await reloaded(async () => { await value.fill("0.6"); await value.press("Tab"); });
    assert.equal(saved().animations[0].tracks[1].keyframes[0].value, 0.6);
    await page.click("#modeDesign");
    await page.evaluate(() => $("backSM").click());
    await page.waitForTimeout(1500);
  });
  await check("32 group has scale X/Y", async () => {
    await select("group", "grp");
    const row = insp().locator(".prop2", { has: page.locator(".prowLabel", { hasText: "スケール" }) });
    assert.equal(await row.locator("input").count(), 2);
    await page.screenshot({ path: `${OUT}/group-scale.png` });
    await reloaded(async () => { await row.locator("input").first().fill("0.5"); await row.locator("input").first().press("Tab"); });
    assert.equal(saved().groups[0].scaleX, 0.5);
  });
  await check("35 field names are translated", async () => {
    await select("shape", "sky");
    const text = (await insp().locator("label").allTextContents()).join("|");
    assert.doesNotMatch(text, /rotation|opacity|cornerRadius|fill|stroke|thickness/);
    assert.match(text, /回転/);
    assert.match(text, /角丸/);
  });
  await check("33 undo and redo keep the selection", async () => {
    await select("shape", "orb");
    const w = insp().locator(".prop2", { has: page.locator(".prowLabel", { hasText: "サイズ" }) }).locator("input").first();
    await reloaded(async () => { await w.fill("40"); await w.press("Tab"); });
    await page.evaluate(() => document.activeElement.blur());
    await reloaded(() => page.keyboard.press("Control+z"));
    assert.deepEqual(await page.evaluate(() => [sel && sel.obj.id, sel && sel.obj.width]), ["orb", 30]);
    assert.match(await insp().textContent(), /orb/);
    await reloaded(() => page.keyboard.press("Control+y"));
    assert.deepEqual(await page.evaluate(() => [sel && sel.obj.id, sel && sel.obj.width]), ["orb", 40]);
  });
  await check("34 state machine does not replay the intro after an edit", async () => {
    await page.waitForTimeout(1800);
    const before = await orbX();
    await reloaded(() => page.evaluate(() => { pushHistory(); abSpec().shapes[0].y = 41; scheduleRebuild(0); }));
    const after = await orbX();
    assert.ok(before > 80, "intro finished before the edit: " + before);
    assert.ok(Math.abs(after - before) < 3, `x before ${before} after ${after}`);
  });
  await check("34 paused stays paused at the same moment", async () => {
    await page.click("#pauseBtn");
    const before = await orbX();
    await reloaded(() => page.evaluate(() => { pushHistory(); abSpec().shapes[0].y = 42; scheduleRebuild(0); }));
    assert.equal(await page.evaluate(() => paused), true);
    assert.ok(Math.abs((await orbX()) - before) < 3, `x before ${before} after ${await orbX()}`);
    await page.click("#pauseBtn");
  });
  await check("34 animation scrub position survives an edit", async () => {
    await page.evaluate(() => $("playAnim").click());
    await page.waitForTimeout(1200);
    await page.click("#pauseBtn");
    await page.evaluate(() => seekTo(0.5));
    await page.waitForTimeout(200);
    const before = await orbX();
    await reloaded(() => page.evaluate(() => { pushHistory(); abSpec().shapes[0].y = 43; scheduleRebuild(0); }));
    const after = await orbX();
    assert.ok(Math.abs(after - before) < 3, `x before ${before} after ${after}`);
  });
  await check("29 a load that finishes while hidden still draws once shown", async () => {
    await page.evaluate(() => $("backSM").click());
    await page.waitForTimeout(800);
    await reloaded(async () => {
      await page.evaluate(() => { document.body.style.display = "none"; boot($("artboardSel").value, $("smSel").value); });
    });
    await page.evaluate(() => { document.body.style.display = ""; });
    await page.waitForTimeout(800);
    const size = await page.evaluate(() => [cv.width, cv.height]);
    assert.ok(size[0] > 0 && size[1] > 0, "canvas " + size);
    await page.screenshot({ path: `${OUT}/after-hidden.png` });
    const box = await page.locator("#cv").boundingBox();
    await page.evaluate(() => { sel = null; renderInspector(); });
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.2);
    assert.equal(await page.evaluate(() => sel && sel.obj.id), "sky");
  });
  await check("selecting a stroke-only shape does not add a fill", async () => {
    const before = await page.evaluate(() => JSON.stringify(sceneSpec));
    await page.evaluate(() => selectScene("shape", abSpec().shapes.find((o) => o.id === "ring")));
    assert.equal(await page.evaluate(() => JSON.stringify(sceneSpec)), before);
    assert.equal(await page.locator("button.addFill").count(), 1);
    await page.screenshot({ path: `${OUT}/no-fill.png` });
    await reloaded(() => page.evaluate(() => document.querySelector("button.addFill").click()));
    assert.equal(saved().shapes.find((o) => o.id === "ring").fill.color, "#ffffff");
  });
  await check("a large scene can still be rebuilt from the screen", async () => {
    // 整形すると本文の上限（16MB）を超え、詰めれば収まる大きさ
    await reloaded(() => page.evaluate(() => {
      sceneSpec.pad = new Array(2500000).fill(0);
      abSpec().groups.find((o) => o.id === "grp").opacity = 0.5;
      scheduleRebuild(0);
    }));
    const saved = readFileSync(scenePath, "utf8");
    assert.equal(JSON.parse(saved).groups.find((o) => o.id === "grp").opacity, 0.5);
    assert.ok(saved.includes("\n  "), "scene file stays indented");
  });
  assert.deepEqual(errors, [], "page errors");
} finally {
  await browser.close();
  stopStudio();
}
if (failed) { console.log(failed + " failed"); process.exit(1); }
console.log("studio inspector test passed");
process.exit(0);
