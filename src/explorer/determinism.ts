// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
import type { Action, ExecutionTrace, ExplorationBackend } from "./types.js";
import { stateSignature, stableJson } from "../stateSpace/signature.js";

export interface DeterminismResult {
  attempts: number;
  uniqueTraceSignatures: string[];
  deterministic: boolean;
  firstDivergentAttempt?: number;
}

function traceSignature(trace: ExecutionTrace): string {
  return stableJson({
    initial: stateSignature(trace.initial),
    steps: trace.steps.map((step) => ({
      action: step.action,
      observation: step.observation ? stateSignature(step.observation) : undefined,
      error: step.error,
    })),
  });
}

export async function checkSequenceDeterminism(
  backendFactory: () => ExplorationBackend,
  sequence: readonly Action[],
  attempts = 3
): Promise<DeterminismResult> {
  if (!Number.isInteger(attempts) || attempts < 1) throw new Error("attempts must be a positive integer");
  const signatures: string[] = [];
  for (let attempt = 0; attempt < attempts; attempt++) {
    const trace = await backendFactory().execute(sequence);
    signatures.push(traceSignature(trace));
  }
  const uniqueTraceSignatures = [...new Set(signatures)];
  const first = signatures[0];
  const firstDivergentAttempt = signatures.findIndex((signature) => signature !== first);
  return {
    attempts,
    uniqueTraceSignatures,
    deterministic: uniqueTraceSignatures.length === 1,
    firstDivergentAttempt: firstDivergentAttempt >= 0 ? firstDivergentAttempt : undefined,
  };
}
