// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import { parentPort, workerData } from "node:worker_threads";
import { handler, type CrewStart, type Order } from "./crew.js";

const run = handler(workerData as CrewStart), port = parentPort!;
port.on("message", (order: Order) => {
  try { port.postMessage({ value: run(order) }); } catch (e) { port.postMessage({ error: e instanceof Error ? e.message : String(e) }); }
});
port.postMessage("ready");
