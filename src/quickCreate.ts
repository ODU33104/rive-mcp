// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { z } from "zod";
import { resolve, extname } from "node:path";
import { buildTemplate, customizationSchema, templateIds } from "./templates.js";
import { createValidated, snapshotOutput, commitOutput, digest } from "./createService.js";
import type { RiveHost } from "./riveHost.js";

export const quickCreateSchema=customizationSchema.extend({
  template:z.enum(templateIds),
  outPath:z.string().min(1).optional(),
  overwrite:z.boolean().default(false),
  previewOnly:z.boolean().default(false),
  quality:z.enum(["standard","strict"]).default("standard"),
}).strict();
export type QuickCreateInput=z.input<typeof quickCreateSchema>;
export async function quickCreate(host:Pick<RiveHost,"inspect"|"renderFrames"|"playStateMachine">,input:QuickCreateInput){
  const start=Date.now();
  const {template,outPath,overwrite,previewOnly,quality,...customization}=quickCreateSchema.parse(input);
  if(!previewOnly&&!outPath) throw new Error("outPath is required unless previewOnly=true");
  const path=outPath&&!previewOnly?resolve(outPath):null;
  if(path&&extname(path).toLowerCase()!==".riv") throw new Error("Output extension must be .riv");
  const before=path?snapshotOutput(path):null;
  if(before!==null&&!overwrite) throw new Error("Output exists; overwrite defaults to false");
  const built=buildTemplate(template,customization);
  const result=await createValidated(host,built.scene,{strict:quality==="strict",probe:built.probe});
  if(path) commitOutput(path,result.bytes,overwrite,before);
  return { report:{status:"success",template,parameters:built.parameters,output:{path,bytes:result.bytes.length,sha256:digest(result.bytes)},quality:result.quality,metrics:result.metrics,contract:result.info,behaviorEvidence:result.behaviorEvidence,sampledAnimation:result.sampledAnimation,motion:result.motion,reviewChecklist:result.reviewChecklist,warnings:result.warnings,elapsedMs:Date.now()-start},filmstrip:result.filmstrip,onion:result.onion,behaviorFrames:result.behaviorFrames };
}
