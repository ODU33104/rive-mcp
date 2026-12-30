// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { existsSync, accessSync, constants, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { RiveHost } from "./riveHost.js";
import { PAGE_SCRIPT } from "./pageScript.js";
import { templateIds, buildTemplate } from "./templates.js";
import { createRiv } from "./rivWriter.js";

export interface DoctorOptions { mode?:"basic"|"full"; checkStudio?:boolean; checkRender?:boolean; checkNetwork?:boolean; studioPort?:number; }
type Check={id:string;status:"passed"|"warning"|"failed"|"skipped";message:string;fix?:string};
const root=join(dirname(fileURLToPath(import.meta.url)),"..");
export async function doctor(opts:DoctorOptions={}){
  const checks:Check[]=[];
  const add=(id:string,status:Check["status"],message:string,fix?:string)=>checks.push({id,status,message,...(fix?{fix}:{})});
  const major=Number(process.versions.node.split(".")[0]);
  add("node",major>=20?"passed":"failed","Node "+process.versions.node,"Install a supported Node.js version (20+).");
  add("platform",["win32","linux","darwin"].includes(process.platform)?"passed":"warning",process.platform+"/"+process.arch);
  const paths=["assets/canvas_advanced.mjs","assets/rive.wasm","vendor/rive-defs/defs.json","samples/vehicles.riv"];
  for(const path of paths) add(path,existsSync(join(root,path))?"passed":"failed",existsSync(join(root,path))?"Present":"Missing","Reinstall rive-mcp-server or rebuild from source.");
  try{accessSync(process.cwd(),constants.W_OK);add("workdir","passed","Working directory is writable");}catch{add("workdir","failed","Working directory is not writable","Choose a writable working directory.");}
  const configured=process.env.RIVE_MCP_CHROME;
  if(configured) add("chrome-config",existsSync(configured)?"passed":"warning",existsSync(configured)?"Configured executable exists":"Configured executable not found","Correct or unset RIVE_MCP_CHROME.");
  else add("chrome-config","skipped","No explicit browser path; automatic detection is used");
  if(opts.checkStudio!==false){
    const port=opts.studioPort??8787;
    if(!Number.isInteger(port)||port<1||port>65535) throw new Error("Invalid Studio port");
    const available=await new Promise<boolean>(resolve=>{const s=createServer();s.once("error",()=>resolve(false));s.listen(port,"127.0.0.1",()=>s.close(()=>resolve(true)));});
    add("studio-port",available?"passed":"warning",available?"Loopback port available":"Loopback port unavailable (possibly an existing Studio)","Select another Studio port or close the existing Studio.");
  }
  if(opts.mode==="full"){
    try { for(const id of templateIds) createRiv(buildTemplate(id).scene); add("templates","passed",templateIds.length+" templates serialized"); }
    catch {add("templates","failed","Template serialization failed","Reinstall or report the failure.");}
  }else add("templates","skipped","Use full mode to serialize templates");
  if(opts.checkRender!==false && opts.mode==="full"){
    const host=new RiveHost(PAGE_SCRIPT);
    try{
      const sample=readFileSync(join(root,"samples/vehicles.riv"));
      const info=await host.inspect(sample);
      const result=await host.renderFrames(sample,{width:128,frameCount:1,format:"png"});
      if(!info.artboardCount||!result.frames[0]) throw new Error("Empty render");
      add("runtime","passed","Bundled runtime and sample rendering succeeded");
    }catch{add("runtime","failed","Browser, runtime initialization or sample render failed","Install Chrome/Edge or run npx playwright-core install chromium; check bundled assets.");}
    finally{await host.close();}
  }else add("runtime","skipped","Use full mode with rendering enabled");
  add("mcp-registration","skipped","Client registration cannot be inferred from the server");
  add("network","skipped",opts.checkNetwork?"Network probes are not implemented in this phase":"No external requests made by Doctor");
  const status=checks.some(c=>c.status==="failed")?"failed":checks.some(c=>c.status==="warning")?"warning":"passed";
  return {status,checks,exitCode:status==="failed"?2:status==="warning"?1:0};
}
