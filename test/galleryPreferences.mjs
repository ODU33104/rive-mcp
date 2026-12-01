import assert from "node:assert/strict";
import { importGalleryPreferences } from "../dist/galleryPreferences.js";

const known = ["mascot-idle", "moonlit-landscape"];
const valid = { template: "mascot-idle", color: "#3A80EF", theme: "light", mood: "elegant", speed: 1.5, scale: 1, width: 256, height: 256 };
const file = (body) => JSON.stringify({ format: "rive-mcp-gallery-settings", version: 1, ...body });
const existing = { favorites: ["moonlit-landscape"], presets: Object.create(null) };
existing.presets["moonlit-landscape"] = { ...valid, template: "moonlit-landscape", color: "#101010" };

// 1. valid import adds a preset, normalizes color, and unions favorites
{
  const r = importGalleryPreferences(file({ favorites: ["mascot-idle"], presets: { "mascot-idle": valid } }), known, existing);
  assert.equal(r.error, "");
  assert.equal(r.added, 1);
  assert.equal(r.presets["mascot-idle"].color, "#3a80ef");
  assert.deepEqual(r.favorites.sort(), ["mascot-idle", "moonlit-landscape"]);
}

// 2. existing local preset is never overwritten and the conflict is reported
{
  const r = importGalleryPreferences(file({ presets: { "moonlit-landscape": { ...valid, template: "moonlit-landscape" } } }), known, existing);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.conflicts, ["moonlit-landscape"]);
  assert.equal(r.presets["moonlit-landscape"].color, "#101010");
}

// 3. format, version, size and JSON errors reject the whole file
assert.equal(importGalleryPreferences("{", known, existing).error, "parse");
assert.equal(importGalleryPreferences(JSON.stringify({ format: "other", version: 1 }), known, existing).error, "format");
assert.equal(importGalleryPreferences(JSON.stringify({ format: "rive-mcp-gallery-settings", version: 2 }), known, existing).error, "format");
assert.equal(importGalleryPreferences("x".repeat(262145), known, existing).error, "size");
assert.equal(importGalleryPreferences(123, known, existing).error, "size");

// 4. invalid values are counted, not imported
{
  const bad = [
    { ...valid, speed: NaN },
    { ...valid, speed: 1e999 },
    { ...valid, speed: "1" },
    { ...valid, width: 64.5 },
    { ...valid, color: "red" },
    { ...valid, theme: "neon" },
    { ...valid, mood: "angry" },
    { ...valid, template: "other" },
  ];
  for (const p of bad) {
    const r = importGalleryPreferences(file({ presets: { "mascot-idle": p } }), known, { favorites: [], presets: Object.create(null) });
    assert.equal(r.added, 0, JSON.stringify(p));
    assert.equal(r.invalid, 1, JSON.stringify(p));
  }
}

// 5. prototype-pollution keys and unknown IDs are rejected and do not touch Object.prototype
{
  const raw = '{"format":"rive-mcp-gallery-settings","version":1,"presets":{"__proto__":{"template":"__proto__"},"unknown-id":' + JSON.stringify(valid) + '}}';
  const r = importGalleryPreferences(raw, known, { favorites: [], presets: Object.create(null) });
  assert.equal(r.added, 0);
  assert.equal(r.invalid, 1);
  assert.equal(r.unknown, 1);
  assert.equal(({}).template, undefined);
  assert.equal(Object.getPrototypeOf(r.presets), null);
}

// 6. favorites: only strings that are known IDs are kept
{
  const r = importGalleryPreferences(file({ favorites: ["mascot-idle", 7, "gone"] }), known, { favorites: [], presets: Object.create(null) });
  assert.deepEqual(r.favorites, ["mascot-idle"]);
  assert.equal(r.invalid, 1);
  assert.equal(r.unknown, 1);
}

// duplicate keys are rejected instead of letting JSON.parse keep the last one
{
  const dup = '{"format":"rive-mcp-gallery-settings","version":1,"favorites":["mascot-idle"],"favorites":[]}';
  assert.equal(importGalleryPreferences(dup, known, existing).error, "duplicate");
  const dupInPreset = file({ presets: { "mascot-idle": valid } }).replace('"mascot-idle":', '"mascot-idle":{},"mascot-idle":');
  assert.equal(importGalleryPreferences(dupInPreset, known, existing).error, "duplicate");
  const quotedColon = file({ favorites: ['a:"b"', "mascot-idle"] });
  assert.equal(importGalleryPreferences(quotedColon, known, existing).error, "");
}

// a broken existing preset does not block a valid imported one, which replaces it
{
  const broken = { favorites: [], presets: Object.create(null) };
  broken.presets["mascot-idle"] = { template: "mascot-idle", color: "not-a-color" };
  const r = importGalleryPreferences(file({ presets: { "mascot-idle": valid } }), known, broken);
  assert.equal(r.error, "");
  assert.equal(r.added, 1);
  assert.equal(r.skipped, 0);
  assert.equal(r.presets["mascot-idle"].color, "#3a80ef");
}

console.log("galleryPreferences: all assertions passed");
