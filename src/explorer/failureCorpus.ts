// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Action, JsonValue, StateObservation } from "./types.js";
import type { Invariant } from "./invariants.js";
import { stableJson } from "../stateSpace/signature.js";

export interface FailureRecord {
  schemaVersion: 1;
  failureId: string;
  origin: "real" | "synthetic-regression" | "imported";
  artifactHash: string;
  artifact?: { path?: string; project?: string };
  tool: { name: string; version?: string };
  runtime?: { name: string; version?: string };
  scenario: {
    seed?: string | number;
    strategy: string;
    maxDepth?: number;
    maxSequences?: number;
  };
  inputSequence: Action[];
  minimalReproduction: {
    sequence: Action[];
    minimality: "locally-minimized";
    reproductionAttempts: number;
    reproductionSuccesses: number;
    reproductionSuccessRate: number;
  };
  expectedInvariant: Invariant;
  observedResult: {
    stepIndex: number;
    observation?: StateObservation;
    message: string;
  };
  evidence?: {
    screenshots?: string[];
    data?: JsonValue;
    events?: JsonValue;
  };
  knownAffectedVersions?: string[];
  fixedVersion?: string;
  discoveredAt: string;
}

export type FailureRecordInput = Omit<FailureRecord, "schemaVersion" | "failureId"> & { failureId?: string };

export function failureIdFor(input: Pick<FailureRecordInput, "artifactHash" | "expectedInvariant" | "minimalReproduction">): string {
  const identity = stableJson({
    artifactHash: input.artifactHash,
    invariantId: input.expectedInvariant.id,
    minimalSequence: input.minimalReproduction.sequence,
  });
  return `fail_${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

export function makeFailureRecord(input: FailureRecordInput): FailureRecord {
  return {
    schemaVersion: 1,
    ...input,
    failureId: input.failureId ?? failureIdFor(input),
  };
}

export class JsonFailureCorpus {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }

  save(record: FailureRecord): string {
    mkdirSync(this.root, { recursive: true });
    const path = join(this.root, `${record.failureId}.json`);
    writeFileSync(path, JSON.stringify(record, null, 2) + "\n", "utf8");
    return path;
  }
}
