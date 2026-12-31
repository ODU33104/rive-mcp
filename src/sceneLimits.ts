// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// Scene size limits shared by quickCreate (scene input) and stored custom templates.
export function assertSceneLimits(scene:Record<string,any>):void{
  if(JSON.stringify(scene).length>2_000_000)throw Error("Scene JSON exceeds 2 MB");
  const boards=Array.isArray(scene.artboards)?scene.artboards:[scene.artboard];
  if(!boards.length||boards.length>8||boards.some((b:any)=>!b||typeof b!=="object"||!Number.isFinite(b.width)||!Number.isFinite(b.height)||b.width<1||b.height<1||b.width>4096||b.height>4096))throw Error("Scene requires 1–8 artboards with finite dimensions 1–4096");
  const animations=Array.isArray(scene.artboards)?scene.artboards.flatMap((b:any)=>b.animations??[]):Array.isArray(scene.animations)?scene.animations:[];
  if(animations.length>64)throw Error("Scene supports at most 64 sampled animations");
}
