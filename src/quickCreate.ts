// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { z } from "zod";
import { resolve, extname } from "node:path";
import { buildTemplate, customizationSchema, templateIds } from "./templates.js";
import { prepareScene } from "./prepareScene.js";
import { createValidated, snapshotOutput, commitOutput, digest } from "./createService.js";
import type { RiveHost } from "./riveHost.js";

export const quickCreateSchema=customizationSchema.extend({
  template:z.enum(templateIds).optional().describe("Built-in template ID; mutually exclusive with scene"),
  scene:z.object({}).passthrough().optional().describe("Local SceneSpec as accepted by riv_create; mutually exclusive with template"),
  outPath:z.string().min(1).optional(),
  overwrite:z.boolean().default(false),
  previewOnly:z.boolean().default(false),
  quality:z.enum(["standard","strict"]).default("standard"),
}).strict();
export type QuickCreateInput=z.input<typeof quickCreateSchema>;
export async function quickCreate(host:Pick<RiveHost,"inspect"|"renderFrames"|"playStateMachine">,input:QuickCreateInput){
  const start=Date.now();
  const {template,scene,outPath,overwrite,previewOnly,quality,...customization}=quickCreateSchema.parse(input);
  if((template===undefined)===(scene===undefined))throw Error("Provide exactly one of template or scene");
  if(scene&&(customization.color!==undefined||customization.mood!==undefined||customization.theme!=="dark"||customization.speed!==1||customization.scale!==1||customization.width!==256||customization.height!==256))throw Error("Scene must define its own styling and dimensions; template customization is not applicable");
  if(!previewOnly&&!outPath) throw new Error("outPath is required unless previewOnly=true");
  const path=outPath&&!previewOnly?resolve(outPath):null;
  if(path&&extname(path).toLowerCase()!==".riv") throw new Error("Output extension must be .riv");
  const before=path?snapshotOutput(path):null;
  if(before!==null&&!overwrite) throw new Error("Output exists; overwrite defaults to false");
  const built=template?buildTemplate(template,customization):undefined;
  if(scene){
    if(JSON.stringify(scene).length>2_000_000)throw Error("Scene JSON exceeds 2 MB");
    const boards=Array.isArray(scene.artboards)?scene.artboards:[scene.artboard];
    if(!boards.length||boards.length>8||boards.some(b=>!b||typeof b!=="object"||!Number.isFinite(b.width)||!Number.isFinite(b.height)||b.width<1||b.height<1||b.width>4096||b.height>4096))throw Error("Scene requires 1–8 artboards with finite dimensions 1–4096");
    const animations=Array.isArray(scene.artboards)?scene.artboards.flatMap(b=>b.animations??[]):Array.isArray(scene.animations)?scene.animations:[];
    if(animations.length>64)throw Error("Scene supports at most 64 sampled animations");
  }
  const result=await createValidated(host,built?.scene??prepareScene(scene!),{strict:quality==="strict",probe:built?.probe,allArtboards:!built});
  if(path) commitOutput(path,result.bytes,overwrite,before);
  return { report:{status:"success",template:template??null,source:built?"template":"scene",parameters:built?.parameters??null,output:{path,bytes:result.bytes.length,sha256:digest(result.bytes)},quality:result.quality,metrics:result.metrics,contract:result.info,behaviorEvidence:result.behaviorEvidence,sampledAnimation:result.sampledAnimation,renderEvidence:result.renderEvidence,motion:result.motion,reviewChecklist:result.reviewChecklist,warnings:result.warnings,elapsedMs:Date.now()-start},filmstrip:result.filmstrip,onion:result.onion,behaviorFrames:result.behaviorFrames };
}
