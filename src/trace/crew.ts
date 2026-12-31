// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 変換の重い計算を CPU の数だけ手分けする。スレッドが使えない環境では、同じ計算をこの場で行う。
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Source } from "./edge.js";
import { FrameStage } from "./regions.js";
import { tracePiece, type PieceInput, type PieceOutput } from "./piece.js";

type Stage = Pick<FrameStage, "findFlat" | "histogram" | "label" | "collect" | "motion" | "outlines">;
type Step = keyof Stage;
export interface CrewStart { width: number; height: number; frames: Uint8Array[]; own: number[]; source: Source }
export interface Order { step: Step | "piece"; args: unknown[] }

/** 1 人ぶんの仕事。スレッドの中でも、この場でも同じものを使う */
export function handler(start: CrewStart): (order: Order) => unknown {
  const stage = new FrameStage(start.width, start.height, start.frames, start.own, start.source);
  return ({ step, args }) => (step === "piece" ? tracePiece(args[0] as PieceInput) : (stage[step] as (...a: unknown[]) => unknown)(...args));
}

export class Crew {
  private constructor(readonly own: number[][], private ask: Array<(order: Order) => Promise<unknown>>, private workers: Worker[]) {}

  /** frames は SharedArrayBuffer の上に置いておくと、コピーせずに分け合える */
  static async open(width: number, height: number, frames: Uint8Array[], source: Source, threads = Math.min(8, availableParallelism() - 1)): Promise<Crew> {
    const n = Math.max(1, Math.min(threads, frames.length)), own = Array.from({ length: n }, (_, k) => frames.map((_, t) => t).filter((t) => t % n === k));
    const inline = (): Crew => { const all = frames.map((_, t) => t), run = handler({ width, height, frames, own: all, source }); return new Crew([all], [async (o) => run(o)], []); };
    if (n === 1) return inline();
    const workers: Worker[] = [];
    try {
      for (const mine of own) workers.push(new Worker(new URL("./crewWorker.js", import.meta.url), { workerData: { width, height, frames, own: mine, source } satisfies CrewStart }));
      await Promise.all(workers.map((w) => new Promise<void>((ok, no) => { w.once("message", () => ok()); w.once("error", no); w.once("exit", () => no(new Error("worker exited"))); })));
    } catch {
      await Promise.all(workers.map((w) => w.terminate()));
      return inline();
    }
    return new Crew(own, workers.map((w) => (order) => new Promise((ok, no) => {
      const done = (): void => { w.off("message", got); w.off("error", failed); w.off("exit", gone); };
      const got = (m: { value?: unknown; error?: string }): void => { done(); if (m.error) no(new Error(m.error)); else ok(m.value); };
      const failed = (e: unknown): void => { done(); no(e); };
      const gone = (): void => { done(); no(new Error("a tracing thread stopped (out of memory?)")); };
      w.on("message", got); w.on("error", failed); w.on("exit", gone);
      w.postMessage(order);
    })), workers);
  }

  /** 全員に同じ段を頼む。args は受け持ちごとに作る */
  async all<S extends Step>(step: S, args: (own: number[]) => Parameters<Stage[S]>): Promise<Array<ReturnType<Stage[S]>>> {
    return Promise.all(this.ask.map((ask, k) => ask({ step, args: args(this.own[k]) }))) as Promise<Array<ReturnType<Stage[S]>>>;
  }

  /** 部品を大きい順に、手の空いた人へ渡す */
  async pieces(list: PieceInput[]): Promise<PieceOutput[][]> {
    const out: PieceOutput[][] = [], cost = (p: PieceInput): number => p.lines.reduce((a, l) => a + l.length, 0), queue = list.map((_, i) => i).sort((a, b) => cost(list[b]) - cost(list[a]));
    await Promise.all(this.ask.map(async (ask) => { for (let i = queue.shift(); i !== undefined; i = queue.shift()) out[i] = (await ask({ step: "piece", args: [list[i]] })) as PieceOutput[]; }));
    return out;
  }

  async close(): Promise<void> { await Promise.all(this.workers.map((w) => w.terminate())); }
}
