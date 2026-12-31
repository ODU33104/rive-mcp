// タイムライン: 選択キーフレームの矢印キー移動（rivのみモード・シーンJSONモード）を実ブラウザで検証する
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { testBrowser } from "./browserPath.mjs";
import { startStudio, stopStudio } from "../dist/studio.js";
import { createRiv } from "../dist/rivWriter.js";

mkdirSync("local", { recursive: true });
const scene = {
  artboard: { name: "Nudge", width: 200, height: 200 },
  backgroundColor: "#222222",
  shapes: [{ id: "orb", type: "ellipse", x: 100, y: 100, width: 40, height: 40, fill: { color: "#00d9ff" } }],
  animations: [{ name: "move", duration: 60, loop: "loop", tracks: [{ target: "orb", property: "x", keyframes: [
    { frame: 0, value: 50 }, { frame: 20, value: 100 }, { frame: 60, value: 150 }] }] }],
};
const exe = testBrowser();
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"], ...(exe ? { executablePath: exe } : {}) });
const errors = [];
async function open(opts) {
  const h = startStudio(opts); await h.ready;
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(h.url); await page.waitForTimeout(2500);
  await page.evaluate(() => { document.getElementById("animSel").value = "move"; });
  await page.click("#modeAnimate");
  await page.click("#playAnim");
  await page.waitForTimeout(2000);
  return { h, page };
}
const framesOf = (page) => page.evaluate(() => {
  const trs = rivAnimData ? rivAnimData.tracks : abSpec().animations.find((a) => a.name === scrubAnim).tracks;
  return trs[0].keyframes.map((k) => k.frame);
});
const selectFirstTwo = (page, riv) => page.evaluate((riv) => {
  const trs = rivAnimData ? rivAnimData.tracks : abSpec().animations.find((a) => a.name === scrubAnim).tracks;
  const tr = trs[0];
  setSingleKeySel({ ...(riv ? { riv: true } : {}), tr, k: tr.keyframes[1] });
  toggleKeySel({ ...(riv ? { riv: true } : {}), tr, k: tr.keyframes[2] });
}, riv);
async function run(label, opts, riv) {
  const { h, page } = await open(opts);
  try {
    assert.deepEqual(await framesOf(page), [0, 20, 60], label + " initial");
    await selectFirstTwo(page, riv);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(600);
    assert.deepEqual(await framesOf(page), [0, 19, 59], label + " left 1f");
    await page.keyboard.press("Shift+ArrowRight");
    await page.waitForTimeout(600);
    // 末尾 60 を超えない: 剛体移動なので 1f だけ進んで止まる
    assert.deepEqual(await framesOf(page), [0, 20, 60], label + " clamp at end keeps spacing");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.waitForTimeout(600);
    assert.deepEqual(await framesOf(page), [0, 10, 50], label + " shift left 10f");
    // 選択解除後は矢印キーでキーフレームは動かない
    await page.evaluate(() => { clearKeySel(); });
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(300);
    assert.deepEqual(await framesOf(page), [0, 10, 50], label + " no selection no nudge");
    if (riv) { // サーバー側（.riv）にも反映されている
      const anim = await (await fetch(new URL(h.url).origin + "/anim?artboard=Nudge&animation=move", { headers: { Authorization: h.authHeader } })).json();
      assert.deepEqual(anim.tracks[0].keyframes.map((k) => k.frame), [0, 10, 50], label + " persisted");
    }
    console.log("ok", label);
  } finally { await page.close(); stopStudio(h); }
}
try {
  writeFileSync("local/nudge.riv", Buffer.from(createRiv(scene).bytes));
  writeFileSync("local/nudge.json", JSON.stringify(scene));
  await run("riv-only", { rivPath: "local/nudge.riv", port: 8797 }, true);
  writeFileSync("local/nudge2.riv", Buffer.from(createRiv(scene).bytes));
  await run("scene", { rivPath: "local/nudge2.riv", scenePath: "local/nudge.json", port: 8798 }, false);
  assert.deepEqual(errors, [], "no page errors");
  console.log("studioKeyNudge: all passed");
} finally { await browser.close(); }
process.exit(0);
