// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// Bounded, per-session, in-memory thumbnails from the actual bundled runtime.
import { buildTemplate,type TemplateId } from "./templates.js";
import { createRiv } from "./rivWriter.js";
import { RiveHost } from "./riveHost.js";
import { PAGE_SCRIPT } from "./pageScript.js";
export function createThumbnailQueue(){
  const cache=new Map<TemplateId,Buffer>();
  const pending=new Map<TemplateId,Promise<Buffer>>();
  const queue:Array<{id:TemplateId;resolve:(b:Buffer)=>void;reject:(e:unknown)=>void}>=[];
  let running=false,closed=false;
  async function pump(){
    if(running||closed)return;
    running=true;
    const host=new RiveHost(PAGE_SCRIPT);
    try{
      while(queue.length&&!closed){
        const job=queue.shift()!;
        try{
          const built=buildTemplate(job.id);
          const bytes=Buffer.from(createRiv(built.scene).bytes);
          const animation=built.scene.animations![0];
          const duration=animation.duration/(animation.fps??60);
          const result=await host.renderFrames(bytes,{artboard:"Main",animation:animation.name,width:96,startTime:duration*.35,frameCount:1,format:"png"});
          const png=Buffer.from(result.frames[0]??"","base64");
          if(png.length<32||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")throw Error("Invalid thumbnail");
          if(closed)throw Error("Thumbnail session closed");
          cache.set(job.id,png);job.resolve(png);
        }catch(e){job.reject(e);}finally{pending.delete(job.id);}
      }
    }finally{
      try{await host.close();}catch{/* best effort */}
      running=false;
      if(queue.length&&!closed)void pump();
    }
  }
  function get(id:TemplateId):Promise<Buffer>{
    if(closed)return Promise.reject(Error("Thumbnail session closed"));
    const cached=cache.get(id);if(cached)return Promise.resolve(cached);
    const existing=pending.get(id);if(existing)return existing;
    const promise=new Promise<Buffer>((resolve,reject)=>queue.push({id,resolve,reject}));
    pending.set(id,promise);void pump();return promise;
  }
  function close(){
    closed=true;cache.clear();
    for(const job of queue.splice(0)){pending.delete(job.id);job.reject(Error("Thumbnail session closed"));}
  }
  return {get,close};
}
