// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { safePath } from "./pathGuard.js";
import { z } from "zod";
import { resolve, extname, join } from "node:path";
import { mkdirSync } from "node:fs";
import { encodePng } from "./critique.js";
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
  batch:z.array(z.enum(templateIds)).min(1).max(16).optional().describe("Build several built-in templates in one call, one file each (into outDir), sharing the customization options. Returns a single contact sheet (one mid-animation frame per template, in list order); mutually exclusive with template, scene and compose"),
  outDir:z.string().min(1).optional().describe("Only with batch: folder for the generated <template> files (required unless previewOnly)"),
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
  const {template,scene,compose,register,outPath,overwrite,previewOnly,quality,batch,outDir,...customization}=quickCreateSchema.parse(input);
  if(batch||outDir)throw Error("batch and outDir are used together and only by quickCreateBatch");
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
  return { report:{status:"success",template:template??null,source:built?"template":composed?"composition":stored?"custom-template":"scene",registered,artboards:composed?.names??null,parameters:built?.parameters??null,output:{path,bytes:result.bytes.length,sha256:digest(result.bytes)},quality:result.quality,metrics:result.metrics,contract:result.info,behaviorEvidence:result.behaviorEvidence,sampledAnimation:result.sampledAnimation,renderEvidence:result.renderEvidence,motion:result.motion,reviewChecklist:result.reviewChecklist,warnings:result.warnings,elapsedMs:Date.now()-start},filmstrip:result.filmstrip,onion:result.onion,behaviorFrames:result.behaviorFrames,bytes:result.bytes };
}

type BatchHost=Parameters<typeof quickCreate>[0];
const SHEET_CELL=200,SHEET_GAP=4;
/** テンプレートを順に作り、各1コマを並べた1枚の一覧画像にする。1件の失敗は他を止めない */
export async function quickCreateBatch(host:BatchHost,input:QuickCreateInput){
  const {batch,outDir,template,scene,compose,register,outPath,...common}=quickCreateSchema.parse(input);
  if(!batch)throw Error("batch is required (outDir is only used with batch)");
  if(template!==undefined||scene||compose||register||outPath)throw Error("batch cannot be combined with template, scene, compose, register or outPath (use outDir)");
  if(!common.previewOnly&&!outDir)throw Error("outDir is required unless previewOnly=true");
  const dir=outDir&&!common.previewOnly?safePath(outDir):null;
  if(dir)mkdirSync(dir,{recursive:true});
  const used=new Set<string>();
  const items:Array<Record<string,unknown>>=[];
  const cells:Array<{rgba:Uint8Array;width:number;height:number}|null>=[];
  for(const [i,id] of batch.entries()){
    let name:string=id;
    for(let n=2;used.has(name);n++)name=`${id}-${n}`;
    used.add(name);
    try{
      const r=await quickCreate(host,{...common,template:id,...(dir?{outPath:join(dir,`${name}.riv`)}:{})});
      const q=r.report.quality;
      items.push({cell:i+1,template:id,path:r.report.output.path,bytes:r.report.output.bytes,lintErrors:q.lintErrors,lintWarnings:q.lintWarnings,behavior:q.behavior});
      const anim=r.report.contract.artboards[0]?.animations.find(a=>a.name===r.report.sampledAnimation);
      const frame=await host.renderFrames(r.bytes,{animation:anim?.name,startTime:(anim?.durationSeconds??1)/2,frameCount:1,fps:30,width:SHEET_CELL,format:"rgba"});
      cells.push({rgba:new Uint8Array(Buffer.from(frame.frames[0],"base64")),width:frame.width,height:frame.height});
    }catch(e){
      items.push({cell:i+1,template:id,error:e instanceof Error?e.message:String(e)});
      cells.push(null);
    }
  }
  const columns=Math.ceil(Math.sqrt(cells.length)),rows=Math.ceil(cells.length/columns);
  const cellH=Math.max(0,...cells.map(c=>c?.height??0))||SHEET_CELL;
  const width=columns*SHEET_CELL+(columns-1)*SHEET_GAP,height=rows*cellH+(rows-1)*SHEET_GAP;
  const sheet=new Uint8Array(width*height*4).fill(255);
  cells.forEach((c,i)=>{
    if(!c)return;
    const x0=(i%columns)*(SHEET_CELL+SHEET_GAP),y0=Math.floor(i/columns)*(cellH+SHEET_GAP);
    const row=Math.min(c.width,SHEET_CELL)*4;
    for(let y=0;y<c.height;y++)sheet.set(c.rgba.subarray(y*c.width*4,y*c.width*4+row),((y0+y)*width+x0)*4);
  });
  return {
    report:{created:items.filter(i=>!i.error).length,failed:items.filter(i=>i.error).length,sheet:`${columns} columns, cells numbered left to right, top to bottom`,items},
    sheet:Buffer.from(encodePng(sheet,width,height)).toString("base64"),
  };
}
