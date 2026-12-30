// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// The existing Studio guard authenticates BEFORE this handler. No host writes.
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { buildTemplate, customizationSchema, templateRegistry, templateIds, type TemplateId } from "./templates.js";
import { CUSTOM_ID_RE, CUSTOM_ID_MAX, customGalleryRows, resolveTemplateScene } from "./customTemplates.js";
import type { SceneSpec } from "./rivWriter.js";
import { createRiv } from "./rivWriter.js";
import { lintRiv } from "./rivLint.js";
import { createValidated } from "./createService.js";
import { RiveHost } from "./riveHost.js";
import { PAGE_SCRIPT } from "./pageScript.js";
import { GALLERY_HTML } from "./studioGalleryHtml.js";
import { createThumbnailQueue } from "./templateThumbnails.js";
const templateIdSchema=z.union([z.enum(templateIds),z.string().regex(CUSTOM_ID_RE).max(CUSTOM_ID_MAX)]);
const inputSchema=customizationSchema.extend({template:templateIdSchema}).strict();
const isBuiltIn=(id:string)=>(templateIds as readonly string[]).includes(id);
// A custom template is a fixed scene: every customization must be the default.
const hasCustomization=(c:{color?:string;mood?:string;theme:string;speed:number;scale:number;width:number;height:number})=>c.color!==undefined||c.mood!==undefined||c.theme!=="dark"||c.speed!==1||c.scale!==1||c.width!==256||c.height!==256;
const sceneFor=(template:string,custom:Parameters<typeof buildTemplate>[1])=>{
  if(isBuiltIn(template)){const b=buildTemplate(template as TemplateId,custom);return {scene:b.scene as SceneSpec,probe:b.probe,fixed:false};}
  return {scene:resolveTemplateScene(template).scene,probe:undefined,fixed:true};
};
export function handleTemplateGallery(openProject?:(id:string,scene:SceneSpec,bytes:Uint8Array)=>Promise<{url:string;temporary:boolean}>){
  let busy=false;
  const thumbnails=createThumbnailQueue();
  const handle=(req:IncomingMessage,res:ServerResponse,url:URL):boolean=>{
    const path=url.pathname;
    if(!["/templates","/api/templates","/api/templates/preview","/api/templates/create","/api/templates/thumbnail","/api/templates/open"].includes(path))return false;
    const send=(status:number,type:string,body:string|Uint8Array)=>{
      if(res.destroyed||res.writableEnded)return;
      res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);
    };
    const json=(status:number,body:unknown)=>send(status,"application/json; charset=utf-8",JSON.stringify(body));
    if(path==="/api/templates/thumbnail"){
      if(req.method!=="GET"){json(405,{error:"method_not_allowed"});return true;}
      const parsed=templateIdSchema.safeParse(url.searchParams.get("id"));
      if(!parsed.success){json(400,{error:"unknown_template"});return true;}
      if(!isBuiltIn(parsed.data)){try{resolveTemplateScene(parsed.data);}catch{json(400,{error:"unknown_template"});return true;}}
      void thumbnails.get(parsed.data).then(png=>send(200,"image/png",png),()=>json(503,{error:"thumbnail_unavailable"}));
      return true;
    }
    if(path==="/templates"||path==="/api/templates"){
      if(req.method!=="GET"){json(405,{error:"method_not_allowed"});return true;}
      if(path==="/templates")send(200,"text/html; charset=utf-8",GALLERY_HTML);
      else{
        const custom=customGalleryRows();
        json(200,{canOpenProject:!!openProject,templates:[...templateRegistry.map(row=>({...row,animation:buildTemplate(row.id).scene.animations?.[0]?.name??null,inputStep:row.input==="progress"?(row.id==="battery-indicator"?20:10):null})),...custom.rows],invalidCustom:custom.invalid});
      }
      return true;
    }
    if(req.method!=="POST"){json(405,{error:"method_not_allowed"});return true;}
    if(!/^application\/json(?:;|$)/i.test(req.headers["content-type"]??"")){json(415,{error:"json_required"});return true;}
    let size=0,rejected=false;const chunks:Buffer[]=[];
    req.on("data",(c:Buffer)=>{
      if(rejected)return;
      size+=c.length;
      if(size>4096){rejected=true;chunks.length=0;json(413,{error:"body_too_large"});return;}
      chunks.push(c);
    });
    req.on("error",()=>{rejected=true;});
    req.on("end",()=>{
      if(rejected||res.destroyed)return;
      let params:z.output<typeof inputSchema>;
      try{params=inputSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));}
      catch{json(400,{error:"invalid_parameters"});return;}
      const {template,...custom}=params;
      if(!isBuiltIn(template)&&hasCustomization(custom)){json(400,{error:"invalid_parameters"});return;}
      if(path.endsWith("/preview")){
        try{
          const {bytes,warnings}=createRiv(sceneFor(template,custom).scene);
          if(lintRiv(bytes).some(f=>f.severity==="error"))throw Error("lint");
          res.setHeader("X-Rive-Validation","structural");
          res.setHeader("X-Rive-Writer-Warnings",String(warnings.length));
          send(200,"application/octet-stream",bytes);
        }catch{json(422,{error:"preview_failed"});}
        return;
      }
      if(path.endsWith("/open")&&!openProject){json(403,{error:"project_open_unavailable"});return;}
      if(busy){json(429,{error:"validation_busy"});return;}
      busy=true;
      void(async()=>{
        const host=new RiveHost(PAGE_SCRIPT);
        try{
          const built=sceneFor(template,custom);
          const result=await createValidated(host,built.scene,{probe:built.probe,...(built.fixed?{allArtboards:true}:{})});
          if(res.destroyed||res.writableEnded)return;
          if(path.endsWith("/open")){
            const project=await openProject!(template,built.scene,result.bytes);
            json(200,project);return;
          }
          res.setHeader("Content-Disposition",'attachment; filename="'+template+'.riv"');
          res.setHeader("X-Rive-Validation","runtime");
          res.setHeader("X-Rive-Behavior",result.quality.behavior);
          res.setHeader("X-Rive-Lint-Warnings",String(result.quality.lintWarnings));
          send(200,"application/octet-stream",result.bytes);
        }catch{json(422,{error:"validation_failed"});}
        finally{try{await host.close();}finally{busy=false;}}
      })();
    });
    return true;
  };
  return Object.assign(handle,{close:thumbnails.close});
}
