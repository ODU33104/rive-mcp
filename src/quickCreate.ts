// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { safePath } from "./pathGuard.js";
import { z } from "zod";
import { resolve, extname } from "node:path";
import { buildTemplate, customizationSchema, templateIds, type TemplateId, type Customization } from "./templates.js";
import type { SceneSpec } from "./rivWriter.js";
import { prepareScene } from "./prepareScene.js";
import { createValidated, snapshotOutput, commitOutput, digest } from "./createService.js";
import type { RiveHost } from "./riveHost.js";
import { assertSceneLimits } from "./sceneLimits.js";
import { CUSTOM_ID_RE, CUSTOM_ID_MAX, assertPortableScene, assertRegistrable, loadCustomTemplate, registerCustomTemplate } from "./customTemplates.js";
export { assertSceneLimits };

export const quickCreateSchema=customizationSchema.extend({
  template:z.union([z.enum(templateIds),z.string().regex(CUSTOM_ID_RE).max(CUSTOM_ID_MAX)]).optional().describe("Built-in template ID, or a registered custom template ID (my-*); mutually exclusive with scene"),
  scene:z.object({}).passthrough().optional().describe("Local SceneSpec as accepted by riv_create; mutually exclusive with template"),
  compose:z.array(customizationSchema.extend({template:z.enum(templateIds),name:z.string().min(1).max(64).optional()}).strict()).min(2).max(4).optional().describe("2-4 built-in templates, each with its own customization, written as separate artboards of one .riv; mutually exclusive with template and scene"),
  register:z.object({id:z.string().regex(CUSTOM_ID_RE).max(CUSTOM_ID_MAX),label:z.string().min(1).max(80).optional(),overwrite:z.boolean().default(false)}).strict().optional().describe("Only with scene: after validation succeeds, save the scene as a custom template with this my-* id (no text, fonts, images, audio or file imports)"),
  outPath:z.string().min(1).optional(),
  overwrite:z.boolean().default(false),
  previewOnly:z.boolean().default(false),
  quality:z.enum(["standard","strict"]).default("standard"),
}).strict();
export type QuickCreateInput=z.input<typeof quickCreateSchema>;
// Each template becomes its own artboard. Shape/group/animation IDs are scoped per artboard in .riv,
// so identical IDs across templates cannot collide; only artboard names must be unique.
// The behavior probe covers the first artboard only; the others get render sampling.
export function composeTemplates(items:Array<{template:TemplateId;name?:string}&Customization>){
  const used=new Set<string>();
  const names=items.map(it=>{
    const base=it.name??it.template;
    let n=base,i=2;
    while(used.has(n))n=base+"-"+i++;
    used.add(n);
    return n;
  });
  const builds=items.map(({template,name:_n,...c})=>buildTemplate(template,c));
  const artboards=builds.map((b,i)=>{
    const {artboard,...rest}=b.scene;
    return {...rest,name:names[i],width:artboard!.width,height:artboard!.height};
  });
  return {scene:{artboards} as SceneSpec,names,probe:builds[0].probe};
}
export async function quickCreate(host:Pick<RiveHost,"inspect"|"renderFrames"|"playStateMachine">,input:QuickCreateInput){
  const start=Date.now();
  const {template,scene,compose,register,outPath,overwrite,previewOnly,quality,...customization}=quickCreateSchema.parse(input);
  if([template,scene,compose].filter(v=>v!==undefined).length!==1)throw Error("Provide exactly one of template, scene or compose");
  if(register&&!scene)throw Error("register is only valid together with scene");
  const customId=template!==undefined&&!(templateIds as readonly string[]).includes(template)?template:undefined;
  if((scene||compose||customId)&&(customization.color!==undefined||customization.mood!==undefined||customization.theme!=="dark"||customization.speed!==1||customization.scale!==1||customization.width!==256||customization.height!==256))throw Error("Scene must define its own styling and dimensions; template customization is not applicable");
  if(!previewOnly&&!outPath) throw new Error("outPath is required unless previewOnly=true");
  const path=outPath&&!previewOnly?safePath(outPath):null;
  if(path&&extname(path).toLowerCase()!==".riv") throw new Error("Output extension must be .riv");
  const before=path?snapshotOutput(path):null;
  if(before!==null&&!overwrite) throw new Error("Output exists; overwrite defaults to false");
  const built=template&&!customId?buildTemplate(template as TemplateId,customization):undefined;
  if(register)assertRegistrable(register.id,register.overwrite);
  const stored=customId?loadCustomTemplate(customId):undefined;
  const composed=compose?composeTemplates(compose):undefined;
  if(scene)assertSceneLimits(scene);
  if(stored)assertSceneLimits(stored.scene as Record<string,any>);
  if(register||stored)assertPortableScene(scene??stored!.scene);
  const direct=register||stored?(scene??stored!.scene) as SceneSpec:undefined;
  const result=await createValidated(host,built?.scene??composed?.scene??direct??prepareScene(scene!),{strict:quality==="strict",probe:built?.probe??composed?.probe,allArtboards:!built});
  const registered=register?registerCustomTemplate({id:register.id,label:register.label,scene,overwrite:register.overwrite}):null;
  if(path) commitOutput(path,result.bytes,overwrite,before);
  return { report:{status:"success",template:template??null,source:built?"template":composed?"composition":stored?"custom-template":"scene",registered,artboards:composed?.names??null,parameters:built?.parameters??null,output:{path,bytes:result.bytes.length,sha256:digest(result.bytes)},quality:result.quality,metrics:result.metrics,contract:result.info,behaviorEvidence:result.behaviorEvidence,sampledAnimation:result.sampledAnimation,renderEvidence:result.renderEvidence,motion:result.motion,reviewChecklist:result.reviewChecklist,warnings:result.warnings,elapsedMs:Date.now()-start},filmstrip:result.filmstrip,onion:result.onion,behaviorFrames:result.behaviorFrames };
}
