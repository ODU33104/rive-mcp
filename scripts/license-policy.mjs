// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Keeps the two-line SPDX header on project source files and the AI-assistant
// rule files in sync with AGENTS.md. This is housekeeping, not enforcement:
// the license terms live in LICENSE.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const normal = (s) => s.replace(/\r\n/g, "\n");
const header = "// Copyright (c) 2026 ODU33104\n// SPDX-License-Identifier: FSL-1.1-MIT\n";

function splitPrefix(s) {
  let i = s.startsWith("\uFEFF") ? 1 : 0;
  if (s.startsWith("#!", i)) {
    const end = s.indexOf("\n", i);
    i = end < 0 ? s.length : end + 1;
  }
  return [s.slice(0, i), s.slice(i)];
}

function hasHeader(s) {
  return normal(splitPrefix(s)[1]).startsWith(header);
}

function withHeader(s) {
  if (hasHeader(s)) return s;
  const [prefix, body] = splitPrefix(s);
  const eol = s.includes("\r\n") ? "\r\n" : "\n";
  return prefix + header.replace(/\n/g, eol) + body;
}

function write(p, s) {
  const full = join(root, p);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, s, "utf8");
}

function walk(dir, accepts) {
  if (!existsSync(join(root, dir))) return [];
  const paths = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const p = dir + "/" + entry.name;
    if (entry.isDirectory()) paths.push(...walk(p, accepts));
    else if (entry.isFile() && accepts(p)) paths.push(p);
  }
  return paths.sort();
}

// Project-owned production source and maintenance scripts. vendor/, assets/,
// samples/, fixtures and node_modules keep their own notices.
function sourceFiles() {
  return [...walk("src", (p) => p.endsWith(".ts")), ...walk("scripts", (p) => p.endsWith(".mjs")),
    ...walk("vscode", (p) => p.endsWith(".js") && !p.replaceAll("\\", "/").startsWith("vscode/build/"))];
}

function expectedRules() {
  const body = normal(read("AGENTS.md"));
  const generated = "<!-- Generated from AGENTS.md by npm run license:fix. Edit AGENTS.md instead. -->\n";
  const plain = generated + body;
  return {
    "CLAUDE.md": plain,
    "GEMINI.md": plain,
    "src/AGENTS.md": plain,
    "src/chars/AGENTS.md": plain,
    "src/ui/AGENTS.md": plain,
    "scripts/AGENTS.md": plain,
    "plugin/AGENTS.md": plain,
    "skills/AGENTS.md": plain,
    ".github/copilot-instructions.md": plain,
    ".cursor/rules/rive-mcp-license.mdc": "---\ndescription: rive-mcp license and contributor notes\nalwaysApply: true\n---\n" + plain,
    ".windsurf/rules/rive-mcp-license.md": "---\ntrigger: always_on\n---\n" + plain,
    ".github/instructions/rive-mcp-license.instructions.md": '---\napplyTo: "**"\n---\n' + plain,
  };
}

function verify(makeChanges = false) {
  const errors = [];
  for (const [p, wanted] of Object.entries(expectedRules())) {
    if (existsSync(join(root, p)) && normal(read(p)) === wanted) continue;
    if (makeChanges) write(p, wanted);
    else errors.push(p + ": missing or out of sync with AGENTS.md");
  }
  for (const p of sourceFiles()) {
    const s = read(p);
    if (hasHeader(s)) continue;
    if (!makeChanges) { errors.push(p + ": missing SPDX header"); continue; }
    // A foreign copyright/SPDX header needs a human look before we add ours.
    const existing = s.slice(0, 2048).split(/\r?\n/).filter((line) =>
      /^\s*(?:\/\/|\/\*|\*)\s*(?:copyright|SPDX-License-Identifier)\b/i.test(line));
    if (existing.some((line) => !/ODU33104|FSL-1\.1-MIT/i.test(line))) {
      errors.push(p + ": unknown copyright/SPDX header; review manually");
      continue;
    }
    write(p, withHeader(s));
  }
  const pkg = JSON.parse(read("package.json"));
  if (pkg.license !== "FSL-1.1-MIT") errors.push("package.json license must be FSL-1.1-MIT");
  for (const p of ["LICENSE", "NOTICE.md", "AGENTS.md", "CONTRIBUTING.md"]) {
    if (!existsSync(join(root, p))) errors.push(p + ": missing");
  }
  if (errors.length) throw new Error(errors.join("\n"));
  console.error("License check OK: " + sourceFiles().length + " source/script files, " +
    Object.keys(expectedRules()).length + " synchronized AI rule files.");
}

try {
  const mode = process.argv[2] ?? "--check";
  if (mode === "--check") verify();
  else if (mode === "--fix") verify(true);
  else throw new Error("Usage: node scripts/license-policy.mjs [--check|--fix]");
} catch (error) {
  console.error("License check: " + error.message);
  process.exitCode = 1;
}
