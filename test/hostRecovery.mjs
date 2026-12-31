// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// A file that crashes the runtime must not make the next, healthy file fail in the same server.
import { readFileSync } from "node:fs";
import { PAGE_SCRIPT } from "../dist/pageScript.js";
import { RiveHost } from "../dist/riveHost.js";
import { brokenFiles, healthy, unseenFiles } from "../benchmark/cases.mjs";

const host = new RiveHost(PAGE_SCRIPT);
const play = (bytes) => host.playStateMachine(Buffer.from(bytes), { steps: [{ advance: 0.1, capture: true }], width: 64 }).then(() => null, (e) => e.message.split("\n")[0]);
const good = healthy.filter((p) => p.startsWith("samples/ref/")).map((p) => [p, readFileSync(p)]);
const alone = new Map();
for (const [path, bytes] of good) alone.set(path, await play(bytes));
let crashed = 0, bad = 0, i = 0;
for (const c of [...brokenFiles(), ...unseenFiles()]) {
  if (!(await play(c.bytes))) continue;
  crashed++;
  const [path, bytes] = good[i++ % good.length];
  const now = await play(bytes);
  if (now !== alone.get(path)) { bad++; console.log(`FAIL ${path} after ${c.id}: ${now}`); }
}
// calls that overlap a crash still get their own answer
const crash = brokenFiles().find((c) => c.kind === "lost-animation");
const mixed = await Promise.all([play(good[0][1]), play(crash.bytes), play(good[1][1])]);
console.log("overlapping calls:", mixed);
const after = await play(good[0][1]);
if (after !== alone.get(good[0][0])) { bad++; console.log("FAIL after overlapping calls:", after); }
await host.close();
if (!crashed) { bad++; console.log("FAIL no case crashed the runtime, so nothing was tested"); }
console.log(bad ? `hostRecovery: ${bad} failed` : `hostRecovery: OK (${crashed} files failed to play, the healthy file after each of them still played)`);
process.exit(bad ? 1 : 0);
