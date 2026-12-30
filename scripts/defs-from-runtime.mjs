// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// 公式ランタイムの生成ヘッダー(MIT)から、定義に無い型と項目を vendor/rive-defs/raw に足す。
// 既存の定義は消さない・書き換えない。使い方: node scripts/defs-from-runtime.mjs <commit sha> [--write] [--schema=<json>]
// --schema は公式 CLI の `schema <型> --json` をまとめた配列。ヘッダーに読み取り処理が無い
// 項目（ビット欄の別名など）の型をここから補う。gh CLI が必要。
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const run = promisify(execFile);
const [sha] = process.argv.slice(2);
if (!/^[0-9a-f]{7,40}$/.test(sha ?? "")) throw new Error("commit sha を指定する");
const write = process.argv.includes("--write");
const schemaPath = process.argv.find((a) => a.startsWith("--schema="))?.slice("--schema=".length);
const REPO = "repos/rive-app/rive-runtime";
const ROOT = "include/rive/generated/";
const RAW = "vendor/rive-defs/raw";

// 数百回の取得のうち 1 回の接続失敗で全部やり直しにしない
const gh = async (path, raw) => {
  for (let n = 1; ; n++) {
    try {
      return (await run("gh", ["api", path, ...(raw ? ["-H", "Accept: application/vnd.github.raw"] : [])], { maxBuffer: 1 << 26 })).stdout;
    } catch (e) {
      if (n >= 4) throw e;
      await new Promise((r) => setTimeout(r, n * 2000));
    }
  }
};

const tree = JSON.parse(await gh(`${REPO}/git/trees/${sha}?recursive=1`));
if (tree.truncated) throw new Error("tree が切り詰められた");
const headers = tree.tree.filter((e) => e.path.startsWith(ROOT) && e.path.endsWith("_base.hpp"));

const CORE = { Double: "double", Uint: "uint", Int: "int", Bool: "bool", String: "String", Color: "Color", Bytes: "Bytes", Id: "Id", Callback: "callback", FractionalIndex: "FractionalIndex" };
const parsed = [];
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < headers.length) {
    const h = headers[next++];
    const src = await gh(`${REPO}/git/blobs/${h.sha}`, true);
    const cls = src.match(/class (\w+)Base\s*:\s*public\s+(\w+)/) ?? src.match(/class (\w+)Base\b/);
    const typeKey = src.match(/uint16_t typeKey = (\d+);/);
    if (!cls || !typeKey) continue;
    const keys = [...src.matchAll(/uint16_t (\w+)PropertyKey = (\d+);/g)].map((m) => ({ name: m[1], key: Number(m[2]) }));
    for (const k of keys) {
      // 次の項目の読み取りを拾わないよう、この case から最初の return までだけを見る
      const block = src.match(new RegExp(`case ${k.name}PropertyKey:([\\s\\S]*?)return`));
      const d = block?.[1].match(/Core(\w+?)Type::(?:runtimeDeserialize|deserialize)\b/);
      if (d) k.type = CORE[d[1]];
    }
    parsed.push({ cls: cls[1], parent: cls[2] ?? null, typeKey: Number(typeKey[1]), keys, file: h.path.slice(ROOT.length).replace(/_base\.hpp$/, ".json") });
  }
}));

const files = [];
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (e.endsWith(".json")) files.push(p);
  }
})(RAW);
const ours = new Map();
const knownKeys = new Map();
for (const f of files) {
  const j = JSON.parse(readFileSync(f, "utf8"));
  if (j.key?.int != null) ours.set(j.key.int, { file: f, json: j });
  for (const p of Object.values(j.properties ?? {})) {
    for (const k of [p.key, ...(p.key?.alternates ?? [])]) if (k?.int != null) knownKeys.set(k.int, p.type);
  }
}
const schemaTypes = new Map();
if (schemaPath) for (const t of JSON.parse(readFileSync(schemaPath, "utf8"))) for (const p of t.properties) schemaTypes.set(p.key, p.type);

const byClass = new Map(parsed.map((p) => [p.cls, p]));
const relFile = (p) => (ours.has(p.typeKey) ? relative(RAW, ours.get(p.typeKey).file).replaceAll("\\", "/") : p.file);
// 同じ項目番号でも読み取りの形（整数/文字列/小数/色）が違えばストリームがずれるので一覧にする
const wire = (t) => (/^(list<|string$|bytes$)/i.test(t) ? "string" : /^double$/i.test(t) ? "double" : /^color$/i.test(t) ? "color" : /^int$/i.test(t) ? "int" : "uint");

const newTypes = [], addedProps = [], untyped = [], conflicts = [], writes = [];
for (const h of parsed.sort((a, b) => a.typeKey - b.typeKey)) {
  const existing = ours.get(h.typeKey);
  const add = {};
  for (const k of h.keys) {
    const have = knownKeys.get(k.key);
    if (have !== undefined) {
      if (k.type && wire(k.type) !== wire(have)) conflicts.push(`${h.cls}.${k.name}(${k.key}) ours=${have} upstream=${k.type}`);
      continue;
    }
    const type = k.type ?? schemaTypes.get(k.key);
    if (!type) { untyped.push(`${h.cls}.${k.name}(${k.key})`); continue; }
    add[k.name] = { type, key: { int: k.key, string: k.name.toLowerCase() } };
  }
  if (!existing) {
    const parent = h.parent && byClass.get(h.parent);
    const json = { name: h.cls, key: { int: h.typeKey, string: h.cls.toLowerCase() }, ...(parent ? { extends: relFile(parent) } : {}), properties: add };
    newTypes.push(`${h.cls}(${h.typeKey})`);
    if (write) {
      const path = join(RAW, h.file);
      if (existsSync(path)) throw new Error(`${path} は別の型で使われている`);
      writes.push([path, json]);
    }
    continue;
  }
  const names = Object.keys(add);
  if (!names.length) continue;
  addedProps.push(`${h.cls}: ${names.join(", ")}`);
  if (write) {
    existing.json.properties ??= {};
    for (const n of names) {
      if (existing.json.properties[n]) throw new Error(`${h.cls}.${n} は別の番号で定義済み`);
      existing.json.properties[n] = add[n];
    }
    writes.push([existing.file, existing.json]);
  }
}
console.log(`headers=${parsed.length} newTypes=${newTypes.length}`);
console.log(newTypes.join(" "));
console.log(`typesWithNewProps=${addedProps.length}`);
console.log(addedProps.join("\n"));
console.log(`untyped=${untyped.length} ${untyped.join(" ")}`);
console.log(`wireConflicts=${conflicts.length}\n${conflicts.join("\n")}`);
// 読み取りの形が食い違う定義は読み位置を壊すので、1 件でもあれば何も書かない
if (write && conflicts.length) throw new Error("wireConflicts があるので書き込まない");
for (const [path, json] of writes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(json, null, 2) + "\n");
}
