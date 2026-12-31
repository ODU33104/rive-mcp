// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original editable vector characters; see LICENSE and AGENTS.md.
import type { SceneSpec } from "./rivWriter.js";
import { buildChar as bee } from "./chars/bee.js";
import { buildChar as bunny } from "./chars/bunny.js";
import { buildChar as owl } from "./chars/owl.js";
import { buildChar as ghost } from "./chars/ghost.js";
import { buildChar as penguin } from "./chars/penguin.js";
import { buildChar as dino } from "./chars/dino.js";
import { buildChar as slime } from "./chars/slime.js";
import { buildChar as panda } from "./chars/panda.js";
import { buildChar as octopus } from "./chars/octopus.js";
import { buildChar as hedgehog } from "./chars/hedgehog.js";
import { buildChar as frog } from "./chars/frog.js";
import { buildChar as hamster } from "./chars/hamster.js";
import { buildChar as fish } from "./chars/fish.js";
import { buildChar as shiba } from "./chars/shiba.js";
import { buildChar as chick } from "./chars/chick.js";
import { buildChar as otter } from "./chars/otter.js";
import { buildChar as koala } from "./chars/koala.js";
import { buildChar as seal } from "./chars/seal.js";
import { buildChar as redpanda } from "./chars/redpanda.js";
import { buildChar as sheep } from "./chars/sheep.js";

export const charIds = ["bee-buddy", "bunny-buddy", "owl-buddy", "ghost-buddy", "penguin-buddy", "dino-buddy", "slime-buddy", "panda-buddy", "octopus-buddy", "hedgehog-buddy", "frog-buddy", "hamster-buddy", "fish-buddy", "shiba-buddy", "chick-buddy", "otter-buddy", "koala-buddy", "seal-buddy", "redpanda-buddy", "sheep-buddy"] as const;
export type CharId = typeof charIds[number];
export const charRegistry = [
  { id: "bee-buddy", category: "character", color: "#F2B134", input: null },
  { id: "bunny-buddy", category: "character", color: "#E9A7C0", input: null },
  { id: "owl-buddy", category: "character", color: "#9B7B5B", input: null },
  { id: "ghost-buddy", category: "character", color: "#8E9AE8", input: null },
  { id: "penguin-buddy", category: "character", color: "#4F7CC8", input: null },
  { id: "dino-buddy", category: "character", color: "#5CB87A", input: null },
  { id: "slime-buddy", category: "character", color: "#4CC9A6", input: null },
  { id: "panda-buddy", category: "character", color: "#6B7280", input: null },
  { id: "octopus-buddy", category: "character", color: "#F29B88", input: null },
  { id: "hedgehog-buddy", category: "character", color: "#B9855A", input: null },
  { id: "frog-buddy", category: "character", color: "#6DBE6A", input: null },
  { id: "hamster-buddy", category: "character", color: "#F2A65A", input: null },
  { id: "fish-buddy", category: "character", color: "#F08A5D", input: null },
  { id: "shiba-buddy", category: "character", color: "#E8A35C", input: null },
  { id: "chick-buddy", category: "character", color: "#F5C542", input: null },
  { id: "otter-buddy", category: "character", color: "#A9795A", input: null },
  { id: "koala-buddy", category: "character", color: "#8E9BB3", input: null },
  { id: "seal-buddy", category: "character", color: "#8FB3D9", input: null },
  { id: "redpanda-buddy", category: "character", color: "#D9693C", input: null },
  { id: "sheep-buddy", category: "character", color: "#E3B7A0", input: null },
] as const;

const builders: Record<CharId, (scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark") => void> = {
  "bee-buddy": bee, "bunny-buddy": bunny, "owl-buddy": owl, "ghost-buddy": ghost,
  "penguin-buddy": penguin, "dino-buddy": dino, "slime-buddy": slime, "panda-buddy": panda, "octopus-buddy": octopus, "hedgehog-buddy": hedgehog, "frog-buddy": frog, "hamster-buddy": hamster,
  "fish-buddy": fish, "shiba-buddy": shiba, "chick-buddy": chick, "otter-buddy": otter, "koala-buddy": koala, "seal-buddy": seal, "redpanda-buddy": redpanda, "sheep-buddy": sheep,
};

// Characters self-check their size against a 256x256 artboard (e.g. height >= 55%).
// Build on a canonical scene, then move the result under the caller's root group,
// so scale / width / height customization stays the caller's responsibility.
export function buildCharTemplate(id: CharId, scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark") {
  const canon: SceneSpec = {
    artboard: { name: "Main", width: 256, height: 256 },
    groups: [{ id: "root", x: 128, y: 128, scaleX: 1, scaleY: 1 }],
    shapes: [], animations: [],
  };
  builders[id](canon, pal, speed, theme);
  for (const g of canon.groups ?? []) if (g.id !== "root") scene.groups!.push(g);
  scene.shapes!.push(...(canon.shapes ?? []));
  scene.animations!.push(...(canon.animations ?? []));
  for (const k of Object.keys(canon) as Array<keyof SceneSpec>) {
    if (k === "artboard" || k === "groups" || k === "shapes" || k === "animations") continue;
    (scene as any)[k] = (canon as any)[k];
  }
}
