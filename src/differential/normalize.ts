// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
import { readFileSync } from "node:fs";
import { revisionHash } from "../evidence/hash.js";
import type {
  Diagnostic,
  ExecutionResult,
  InspectResult,
  Scenario,
  VerifyResult,
} from "../execution/types.js";
import type {
  BackendObservationV1,
  NormalizedCheckpoint,
  ObservationCheckpointStatus,
} from "./types.js";
import { normalizePngPixels } from "./png.js";
import { normalizeBackendIdentity } from "./types.js";

export interface NormalizeObservationInput {
  artifactHash: string;
  executionArtifactHash?: string;
  scenario: Scenario;
  verify: VerifyResult;
  inspect: InspectResult;
  execution: ExecutionResult;
}

function diagnosticCodes(diagnostics: Diagnostic[]): string[] {
  return [...new Set(diagnostics.map((item) => item.code))].sort();
}

function unsupportedFromDiagnostics(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((item) => item.code.includes("UNSUPPORTED"));
}

function resultStatus(ok: boolean, diagnostics: Diagnostic[]): ObservationCheckpointStatus {
  if (unsupportedFromDiagnostics(diagnostics)) return "unsupported";
  return ok ? "pass" : "fail";
}

function comparableInspectSummary(summary: InspectResult["summary"]): unknown {
  return {
    artboardCount: summary.artboardCount ?? null,
    artboardNames: (summary.artboards ?? []).map((artboard) => artboard.name ?? null),
  };
}

function inspectEvidenceSummary(summary: InspectResult["summary"]): unknown {
  return {
    artboardCount: summary.artboardCount ?? null,
    artboards: (summary.artboards ?? []).map((artboard) => ({
      name: artboard.name ?? null,
      animationCount: artboard.animationCount ?? null,
      stateMachineCount: artboard.stateMachineCount ?? null,
    })),
  };
}

function stableCheckpoint(checkpoint: Omit<NormalizedCheckpoint, "valueHash"> & { value?: unknown }): NormalizedCheckpoint {
  const { value, ...rest } = checkpoint;
  return {
    ...rest,
    valueHash: value === undefined ? undefined : revisionHash(value),
    summary: value,
  };
}

export function normalizeObservation(input: NormalizeObservationInput): BackendObservationV1 {
  const checkpoints: NormalizedCheckpoint[] = [];

  checkpoints.push(stableCheckpoint({
    id: "verify",
    kind: "verify",
    status: resultStatus(input.verify.ok, input.verify.diagnostics),
    diagnosticCodes: diagnosticCodes(input.verify.diagnostics),
    value: {
      ok: input.verify.ok,
      diagnosticCodes: diagnosticCodes(input.verify.diagnostics),
    },
  }));

  const inspectStatus = resultStatus(input.inspect.ok, input.inspect.diagnostics);
  const inspectComparable = {
    ok: input.inspect.ok,
    summary: comparableInspectSummary(input.inspect.summary),
  };
  checkpoints.push({
    id: "inspect",
    kind: "inspect",
    status: inspectStatus,
    diagnosticCodes: diagnosticCodes(input.inspect.diagnostics),
    valueHash: revisionHash(inspectComparable),
    summary: {
      comparable: inspectComparable,
      evidence: inspectEvidenceSummary(input.inspect.summary),
      diagnosticCodes: diagnosticCodes(input.inspect.diagnostics),
    },
  });

  for (let index = 0; index < input.scenario.steps.length; index++) {
    const outcome = input.execution.eventSequence.find((item) => item.index === index);
    checkpoints.push(stableCheckpoint({
      id: `step:${index}`,
      kind: "step",
      status: outcome?.status === "unsupported"
        ? "unsupported"
        : outcome?.status === "failed"
          ? "fail"
          : outcome?.status === "applied"
            ? "pass"
            : "missing",
      diagnosticCodes: [],
      value: {
        step: input.scenario.steps[index],
        status: outcome?.status ?? "missing",
      },
    }));
  }

  if (input.scenario.capture?.screenshot !== false) {
    const screenshot = input.execution.artifacts.find((artifact) => artifact.kind === "screenshot");
    if (!screenshot) {
      checkpoints.push({
        id: "capture:screenshot",
        kind: "capture",
        status: input.execution.unsupported.some((item) => item.includes("screenshot"))
          ? "unsupported"
          : "missing",
        diagnosticCodes: [],
      });
    } else {
      const artifactEvidence = {
        sha256: screenshot.sha256,
        bytes: screenshot.bytes,
        mediaType: screenshot.mediaType ?? null,
      };
      try {
        if (screenshot.mediaType && screenshot.mediaType !== "image/png") {
          throw new Error(`unsupported screenshot media type ${screenshot.mediaType}`);
        }
        const pixels = normalizePngPixels(readFileSync(screenshot.path));
        checkpoints.push({
          id: "capture:screenshot",
          kind: "capture",
          status: "pass",
          diagnosticCodes: [],
          valueHash: revisionHash(pixels),
          summary: {
            artifact: artifactEvidence,
            compareBasis: "decoded-rgba",
            pixels,
          },
        });
      } catch (error) {
        checkpoints.push({
          id: "capture:screenshot",
          kind: "capture",
          status: "unsupported",
          diagnosticCodes: ["DIFFERENTIAL_SCREENSHOT_NORMALIZATION_UNSUPPORTED"],
          summary: {
            artifact: artifactEvidence,
            compareBasis: "unsupported",
            reason: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
  }

  if (input.scenario.capture?.dataSnapshot) {
    const snapshots = input.execution.dataSnapshots.map((item) => ({
      sha256: item.sha256,
      valueHash: revisionHash(item.value),
    }));
    checkpoints.push(stableCheckpoint({
      id: "capture:data",
      kind: "capture",
      status: snapshots.length > 0
        ? "pass"
        : input.execution.unsupported.some((item) => item.includes("data snapshot") || item.includes("dataSnapshot"))
          ? "unsupported"
          : "missing",
      diagnosticCodes: [],
      value: snapshots.length > 0 ? snapshots : undefined,
    }));
  }

  checkpoints.push(stableCheckpoint({
    id: "result",
    kind: "result",
    status: resultStatus(input.execution.ok, input.execution.diagnostics),
    diagnosticCodes: diagnosticCodes(input.execution.diagnostics),
    value: {
      ok: input.execution.ok,
      diagnosticCodes: diagnosticCodes(input.execution.diagnostics),
    },
  }));

  const withoutKey: Omit<BackendObservationV1, "deterministicKey"> = {
    schemaVersion: "rive-mcp.differential-observation/v1",
    artifactHash: input.artifactHash,
    executionArtifactHash: input.executionArtifactHash,
    scenarioHash: revisionHash(input.scenario),
    backend: normalizeBackendIdentity(input.execution.backend),
    checkpoints,
    unsupported: [...input.execution.unsupported].sort(),
  };

  const deterministicProjection = {
    ...withoutKey,
    checkpoints: checkpoints.map(({ summary: _summary, ...checkpoint }) => checkpoint),
  };

  return {
    ...withoutKey,
    deterministicKey: revisionHash(deterministicProjection),
  };
}
