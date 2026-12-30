// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// Bounded, per-session, in-memory thumbnails from the actual bundled runtime.
import { templateIds } from "./templates.js";
import { resolveTemplateScene } from "./customTemplates.js";
import { createRiv } from "./rivWriter.js";
import { RiveHost } from "./riveHost.js";
import { PAGE_SCRIPT } from "./pageScript.js";
export function createThumbnailQueue(){
  const cache=new Map<string,Buffer>();
  const pending=new Map<string,Promise<Buffer>>();
  const queue:Array<{key:string;resolved:ReturnType<typeof resolveTemplateScene>;resolve:(b:Buffer)=>void;reject:(e:unknown)=>void}>=[];
  let running=false,closed=false;
  async function pump(){
    if(running||closed)return;
    running=true;
    const host=new RiveHost(PAGE_SCRIPT);
    try{
      while(queue.length&&!closed){
        const job=queue.shift()!;
        try{
          const {scene,artboard,animation}=job.resolved;
          const bytes=Buffer.from(createRiv(scene).bytes);
          const duration=animation?animation.duration/(animation.fps??60):0;
          const result=await host.renderFrames(bytes,{artboard,animation:animation?.name,width:96,startTime:duration*.35,frameCount:1,format:"png"});
          const png=Buffer.from(result.frames[0]??"","base64");
          if(png.length<32||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")throw Error("Invalid thumbnail");
          if(closed)throw Error("Thumbnail session closed");
          cache.set(job.key,png);job.resolve(png);
        }catch(e){job.reject(e);}finally{pending.delete(job.key);}
      }
    }finally{
      try{await host.close();}catch{/* best effort */}
      running=false;
      if(queue.length&&!closed)void pump();
    }
  }
  function get(id:string):Promise<Buffer>{
    if(closed)return Promise.reject(Error("Thumbnail session closed"));
    if((templateIds as readonly string[]).includes(id)){const hit=cache.get(id);if(hit)return Promise.resolve(hit);}
    let resolved:ReturnType<typeof resolveTemplateScene>;
    try{resolved=resolveTemplateScene(id);}
    catch(e){return Promise.reject(e);}
    const key=resolved.key;
    const cached=cache.get(key);if(cached)return Promise.resolve(cached);
    const existing=pending.get(key);if(existing)return existing;
    const promise=new Promise<Buffer>((resolve,reject)=>queue.push({key,resolved,resolve,reject}));
    pending.set(key,promise);void pump();return promise;
  }
  function close(){
    closed=true;cache.clear();
    for(const job of queue.splice(0)){pending.delete(job.key);job.reject(Error("Thumbnail session closed"));}
  }
  return {get,close};
}
