// Types added by newer rive-runtime releases: they must be readable, and signed
// integers (zigzag on the wire) must survive a write/read/write cycle.
import { strict as assert } from "node:assert";
import { writeRiv } from "../dist/rivWriter.js";
import { readRiv, writeRawRiv, loadDefs, zigzagEncode, zigzagDecode } from "../dist/rivBinary.js";

for (const n of [0, 1, -1, 63, -64, 2147483647, -2147483648]) assert.equal(zigzagDecode(zigzagEncode(n)), n, "zigzag " + n);
assert.equal(zigzagEncode(-1), 1);
assert.equal(zigzagEncode(1), 2);

const types = loadDefs().types;
for (const n of ["LayerMask", "BitmapCache", "AngularGradient", "KeyFrameInt", "GridTrack", "TextStyleGlobal", "ScriptedTransition"]) {
  assert.ok(types[n]?.typeKey > 0, "definition missing: " + n);
}

const bytes = writeRiv([
  { type: "Backboard", props: {} },
  { type: "Artboard", props: { name: "A", width: 100, height: 100 } },
  { type: "GridItemPlacement", props: { parentId: 0, gridColumn: -2, gridRow: 3 } },
  { type: "KeyFrameInt", props: { frame: 5, value: -7 } },
]);
const dump = readRiv(bytes);
assert.equal(dump.error, undefined);
const byType = (t) => dump.objects.find((o) => o.typeName === t);
assert.equal(byType("GridItemPlacement").properties.gridColumn, -2);
assert.equal(byType("GridItemPlacement").properties.gridRow, 3);
assert.equal(byType("KeyFrameInt").properties.value, -7);
assert.deepEqual(writeRawRiv(dump), bytes, "lossless roundtrip");

console.log("newTypes: ok");

// Every name the feature detection relies on must exist in the definitions.
const { newerFeature, propertyFeatures, previewGaps } = await import("../dist/featureSupport.js");
const { preflightRiv } = await import("../dist/rivPreflight.js");
const { lintRiv } = await import("../dist/rivLint.js");
const allProps = new Set(Object.values(types).flatMap((t) => Object.keys(t.properties ?? {})));
for (const n of ["position", "additiveAmount", "blendModeValue"]) assert.ok(allProps.has(n), "property missing: " + n);

const obj = (typeName, properties = {}) => ({ typeName, typeKey: 0, properties });
assert.equal(newerFeature(obj("LayerMask")), "Layer Masks");
assert.equal(newerFeature(obj("TextInput")), "Text Input");
assert.equal(newerFeature(obj("GridTrack")), "Newer additions");
assert.equal(newerFeature(obj("Shape")), null);
assert.deepEqual(propertyFeatures(obj("Stroke")), []);
assert.deepEqual(propertyFeatures(obj("Stroke", { position: 1 })), []);
assert.deepEqual(propertyFeatures(obj("Stroke", { position: 0 })), ["Inner and Outer Strokes"]);
assert.deepEqual(propertyFeatures(obj("Fill", { blendModeValue: 12, additiveAmount: 0 })), []);
assert.deepEqual(propertyFeatures(obj("Fill", { blendModeValue: 12 })), ["Additive Blending"]);
assert.deepEqual(previewGaps([obj("Fill", { blendModeValue: 12 })]), []);
assert.deepEqual(previewGaps([obj("Fill", { blendModeValue: 12, additiveAmount: 128 })]), ["Additive Blending is drawn at full strength"]);
assert.deepEqual(previewGaps([obj("LayerMask")]), ["Layer Masks are not drawn"]);
assert.deepEqual(previewGaps([obj("Feather")]), ["shapes with Vector Feathering may not be drawn at all"]);

const masked = writeRiv([
  { type: "Backboard", props: {} },
  { type: "Artboard", props: { name: "A", width: 100, height: 100 } },
  { type: "LayerMask", props: { parentId: 0 } },
]);
const report = JSON.stringify(await preflightRiv(Buffer.from(masked), ["web"], false, async () => ({ artboardCount: 1 }), { web: "2.49.0" }));
assert.ok(report.includes("Runtime version 2.49.0 is below minimum version 2.50.0"), "preflight rejects Layer Masks below 2.50.0");
assert.ok(lintRiv(masked).some((f) => f.rule === "preview-unsupported"), "lint warns about the preview");

console.log("featureSupport: ok");

// Out-of-range values must be rejected instead of wrapping into another number.
for (const bad of [2147483648, -2147483649, 4294967296, -1.9, NaN, Infinity]) assert.throws(() => zigzagEncode(bad), /out of range/);
const flagged = writeRiv([
  { type: "Backboard", props: {} },
  { type: "Artboard", props: { name: "A", width: 100, height: 100 } },
  { type: "GridItemPlacement", props: { parentId: 0, gridColumn: true } },
]);
assert.equal(readRiv(flagged).objects.find((o) => o.typeName === "GridItemPlacement").properties.gridColumn, 1);
assert.equal(newerFeature(obj("constructor")), null);

// Local ids and keyframes must follow a delete.
const { editRiv } = await import("../dist/rivEdit.js");
const linked = writeRiv([
  { type: "Backboard", props: {} },
  { type: "Artboard", props: { name: "A", width: 100, height: 100 } },
  { type: "Shape", props: { name: "first", parentId: 0 } },
  { type: "Shape", props: { name: "source", parentId: 0 } },
  { type: "LayerMask", props: { parentId: 0, sourceId: 2 } },
  { type: "LinearAnimation", props: { name: "a" } },
  { type: "KeyedObject", props: { objectId: 1 } },
  { type: "KeyedProperty", props: { propertyKey: 129 } },
  { type: "KeyFrameInt", props: { frame: 0, value: 3 } },
]);
const firstIndex = readRiv(linked).objects.find((o) => o.properties.name === "first").index;
const after = readRiv(editRiv(Buffer.from(linked), [{ op: "delete", index: firstIndex }]).bytes).objects;
assert.equal(after.find((o) => o.typeName === "LayerMask").properties.sourceId, 1);
assert.equal(after.filter((o) => o.typeName === "KeyFrameInt").length, 0);

// Text runs, modifier ranges and forced mesh edges also point at local ids.
const texted = writeRiv([
  { type: "Backboard", props: {} },
  { type: "Artboard", props: { name: "A", width: 100, height: 100 } },
  { type: "Shape", props: { name: "first", parentId: 0 } }, // 1
  { type: "Text", props: { parentId: 0 } }, // 2
  { type: "TextStylePaint", props: { parentId: 2 } }, // 3
  { type: "TextValueRun", props: { parentId: 2, styleId: 3, text: "hi" } }, // 4
  { type: "TextModifierGroup", props: { parentId: 2 } }, // 5
  { type: "TextModifierRange", props: { parentId: 5, runId: 4 } }, // 6
  { type: "ForcedEdge", props: { parentId: 0, fromId: 3, toId: 4 } }, // 7
]);
const textObjects = readRiv(texted).objects;
const shapeIndex = textObjects.find((o) => o.typeName === "Shape").index;
const shifted = readRiv(editRiv(Buffer.from(texted), [{ op: "delete", index: shapeIndex }]).bytes).objects;
const props = (t) => shifted.find((o) => o.typeName === t).properties;
assert.equal(props("TextValueRun").styleId, 2);
assert.equal(props("TextModifierRange").runId, 3);
assert.deepEqual([props("ForcedEdge").fromId, props("ForcedEdge").toId], [2, 3]);

// The preview limitation is a property of this renderer, so strict creation must not fail on it.
const { createValidated } = await import("../dist/createService.js");
const stop = new Error("reached the runtime");
const feathered = { artboard: { name: "A", width: 100, height: 100 }, shapes: [{ type: "ellipse", x: 50, y: 50, width: 60, height: 60, fill: { color: "#336699", feather: { strength: 12 } } }] };
assert.ok(lintRiv((await import("../dist/rivWriter.js")).createRiv(feathered).bytes).some((f) => f.rule === "preview-unsupported"));
await assert.rejects(createValidated({ inspect: async () => { throw stop; } }, feathered, { strict: true }), (e) => e === stop);

// Every tool that returns a picture of a .riv has to say what the preview left out.
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
const { mkdirSync, rmSync, writeFileSync } = await import("node:fs");
const { resolve } = await import("node:path");
const dir = resolve("local/new-types-test");
mkdirSync(dir, { recursive: true });
const client = new Client({ name: "new-types", version: "1.0.0" });
try {
  const plain = writeRiv([{ type: "Backboard", props: {} }, { type: "Artboard", props: { name: "A", width: 100, height: 100 } }]);
  // The masked file sorts last among more than 20 so a batch cannot stop early.
  const names = Array.from({ length: 22 }, (_, i) => `f${String(i).padStart(2, "0")}.riv`);
  names.forEach((n, i) => writeFileSync(resolve(dir, n), i === 21 ? masked : plain));
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve("dist/index.js")] }));
  const noted = async (name, args) =>
    JSON.stringify((await client.callTool({ name, arguments: args })).content.filter((c) => c.type === "text")).includes("Preview limitation");
  const last = resolve(dir, names[21]);
  assert.ok(await noted("riv_render_frame", { path: last }), "render_frame");
  assert.ok(await noted("riv_critique", { path: last }), "critique");
  assert.ok(await noted("riv_edit", { path: last, outPath: resolve(dir, "edited.riv"), edits: [{ op: "set", type: "Artboard", name: "A", set: { width: 101 } }] }), "edit");
  assert.ok(await noted("riv_optimize", { path: last, outPath: resolve(dir, "optimized.riv") }), "optimize");
  assert.ok(await noted("riv_batch_render", { jobs: names.map((n) => ({ rivPath: resolve(dir, n), outDir: resolve(dir, "out"), format: "png" })) }), "batch");
  assert.ok(!(await noted("riv_render_frame", { path: resolve(dir, names[0]) })), "no note for a plain file");
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log("review regressions: ok");

// riv_create must write the visual effects as objects the runtime reads, in the places it expects them.
const { createRiv } = await import("../dist/rivWriter.js");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64");
const effects = createRiv({
  backgroundColor: "#000000",
  bitmapCache: { resolution: 2 },
  shapes: [
    { id: "a", type: "rect", x: 50, y: 50, width: 40, height: 40, blendMode: "additive", additiveAmount: 0.5,
      fill: { image: { bytes: png } }, stroke: { color: "#FFFFFF", thickness: 2, position: "inside", dash: { pattern: [4] } }, mask: { source: "m", mode: "luminance" } },
    { id: "b", type: "rect", x: 90, y: 50, width: 40, height: 40, fill: { image: { bytes: png } } },
    { id: "m", type: "ellipse", x: 50, y: 50, width: 40, height: 40, fill: { gradient: { type: "angular", stops: [{ color: "#FFFFFF" }, { color: "#000000" }] } } },
  ],
});
assert.deepEqual(effects.warnings, []);
const made = readRiv(effects.bytes).objects;
const all = (t) => made.filter((o) => o.typeName === t);
const boardAt = made.findIndex((o) => o.typeName === "Artboard");
const local = (id) => made[boardAt + id];
assert.equal(all("ImageAsset").length, 1, "the same PNG is embedded once");
assert.equal(all("PaintImage").length, 2);
for (const p of all("PaintImage")) assert.ok(["Fill", "Stroke"].includes(local(p.properties.parentId).typeName), "PaintImage sits directly under its paint");
assert.equal(all("Stroke")[0].properties.position, 0);
assert.equal(all("Dash").length, 2, "an odd dash pattern is doubled");
assert.equal(all("AngularGradient").length, 1);
assert.equal(all("BitmapCache")[0].properties.resolution, 2);
const [mask] = all("LayerMask");
assert.equal(local(mask.properties.sourceId).properties.name, "m");
assert.equal(mask.properties.maskFlags, 6);
assert.ok(all("Shape").some((f) => f.properties.blendModeValue === 12 && f.properties.additiveAmount === 128));
assert.throws(() => createRiv({ shapes: [{ id: "a", type: "rect", x: 0, y: 0, width: 1, height: 1, mask: { source: "nope" } }] }), /nope/);

console.log("visual effects: ok");

// Duplicate ids must not shift asset numbers or make the mask check loop.
const png2 = Buffer.from(png);
png2[png2.length - 1] ^= 1;
const twin = createRiv({ artboards: ["A", "B"].map((name) => ({ name, width: 100, height: 100,
  images: [{ id: "i", bytes: png, x: 0, y: 0 }],
  shapes: name === "B" ? [{ id: "s", type: "rect", x: 1, y: 1, width: 1, height: 1, fill: { image: { bytes: png2 } } }] : [] })) });
const twinObjects = readRiv(twin.bytes).objects;
assert.deepEqual(twinObjects.filter((o) => o.typeName === "Image").map((o) => o.properties.assetId ?? 0), [0, 1]);
assert.equal(twinObjects.find((o) => o.typeName === "PaintImage").properties.imageAssetId, 2);

const rect = (id, extra) => ({ id, type: "rect", x: 0, y: 0, width: 10, height: 10, ...extra });
const make = (shapes, groups) => () => createRiv({ groups, shapes });
assert.doesNotThrow(make([rect("g", { parent: "g" }), rect("y", { mask: { source: "g" } })], [{ id: "g", x: 0, y: 0 }]));
assert.throws(make([rect("s", { parent: "g", mask: { source: "g" } })], [{ id: "g", x: 0, y: 0 }]), /must not/);
assert.throws(make([rect("p", { mask: { source: "q" } }), rect("q", { mask: { source: "p" } })]), /must not/);
for (const bad of [{ mask: { source: "m", mode: "constructor" } }, { stroke: { thickness: 1, position: "Inside" } },
  { stroke: { thickness: 1, dash: { pattern: [Infinity] } } }, { stroke: { thickness: 1, dash: { pattern: [1e-9] } } },
  { fill: { image: { bytes: png, wrap: "tile" } } }]) {
  assert.throws(make([rect("a", bad), rect("m")]), Error, JSON.stringify(bad));
}
assert.throws(() => createRiv({ bitmapCache: { resolution: 0 }, shapes: [rect("a")] }), /resolution/);

console.log("visual effects input checks: ok");

// Looping group parents must end with an error or a file, never hang.
try {
  createRiv({ groups: [{ id: "g1", parent: "g2", x: 0, y: 0 }, { id: "g2", parent: "g1", x: 0, y: 0 }], shapes: [rect("a", { mask: { source: "g1" } })] });
} catch (error) {
  assert.ok(error instanceof Error);
}
console.log("visual effects parent loop: ok");
