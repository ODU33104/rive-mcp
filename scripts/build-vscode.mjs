// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// VS Code 拡張（vscode/）が使う本体の部品を vscode/build に集める。npm run build のあとに動かす。
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { previewHtml } from "../dist/previewApp.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const ext = join(root, "vscode"), out = join(ext, "build");
const copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); };

rmSync(out, { recursive: true, force: true });
const queue = ["rivLint.js"], done = new Set();
while (queue.length) {
  const name = queue.pop();
  if (done.has(name)) continue;
  done.add(name);
  copy(join(root, "dist", name), join(out, "dist", name));
  for (const [, next] of readFileSync(join(root, "dist", name), "utf8").matchAll(/^import .* from "\.\/([^"]+)";$/gm)) queue.push(next);
}
copy(join(root, "vendor/rive-defs/defs.json"), join(out, "vendor/rive-defs/defs.json"));
writeFileSync(join(out, "preview.html"), previewHtml(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version));
for (const name of ["LICENSE", "NOTICE.md"]) copyFileSync(join(root, name), join(ext, name));
console.log(`vscode/build: ${done.size} modules, preview.html`);
