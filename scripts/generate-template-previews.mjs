// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// Generate actual official-runtime evidence, not hand-authored illustrations.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { RiveHost } from "../dist/riveHost.js";
import { PAGE_SCRIPT } from "../dist/pageScript.js";
import { templateIds, buildTemplate } from "../dist/templates.js";
import { quickCreate } from "../dist/quickCreate.js";
import { encodeApng } from "../dist/apng.js";
import assert from "node:assert/strict";
const root=resolve(process.argv[2]??"test/tmp/template-gallery");
if(existsSync(root))throw new Error("Use a new output directory: "+root);
mkdirSync(root,{recursive:true});
const host=new RiveHost(PAGE_SCRIPT);
const rows=[];
try{
  for(const id of templateIds){
    const dir=join(root,id);mkdirSync(dir);
    const path=join(dir,id+".riv");
    const built=buildTemplate(id);
    const result=await quickCreate(host,{template:id,outPath:path});
    const write=(name,b64)=>writeFileSync(join(dir,name),Buffer.from(b64,"base64"),{flag:"wx"});
    write("filmstrip.png",result.filmstrip);
    write("onion.png",result.onion);
    const raw=readFileSync(path); // render the exact validated and saved bytes
    const animation=result.report.contract.artboards[0].animations[0];
    const fps=24, duration=animation.durationSeconds??1;
    let frames, preview;
    if(built.probe){
      const input=built.meta.input;
      const steps=[{advance:0,capture:true}];
      const events=[];
      const hold=(seconds,value,fire=false)=>{
        const count=Math.max(1,Math.round(seconds*fps));
        if(fire)events.push({frame:steps.length,input,...(value===undefined?{}:{value})});
        for(let i=0;i<count;i++)steps.push({advance:1/fps,capture:true,...(i===0&&fire?{input,...(value===undefined?{}:{value})}:{})});
      };
      hold(0.25);
      if(input==="progress"){
        for(const value of [10,20,30,40,50,60,70,80,90,100,0])hold(value===0?0.65:0.25,value,true);
      }else if(input==="play"){
        hold(Math.max(1.25,duration+0.2),undefined,true);hold(0.35);
      }else{
        hold(0.65,true,true);hold(0.65,false,true);hold(0.3);
      }
      const play=await host.playStateMachine(raw,{stateMachine:"Main",width:256,steps});
      frames=play.frames.map(f=>Buffer.from(f,"base64"));
      preview={stateMachine:"Main",fps,events};
      assert.equal(frames.length,steps.length,"state-machine capture count: "+id);
    }else{
      const render=await host.renderFrames(raw,{animation:animation.name,width:256,frameCount:Math.max(2,Math.ceil(duration*fps)),fps,format:"png"});
      frames=render.frames.map(f=>Buffer.from(f,"base64"));
      preview={animation:animation.name,fps};
    }
    if(id==="mascot-idle"){
      writeFileSync(join(dir,"still.png"),frames[0],{flag:"wx"});
      if(process.env.CI==="true")console.log("MASCOT_RENDER_PNG_BASE64="+frames[0].toString("base64"));
    }
    assert.ok(frames.length>=2);
    assert.ok(frames.some(f=>!f.equals(frames[0])),"preview must contain real frame changes: "+id);
    writeFileSync(join(dir,"animation.png"),encodeApng(frames,{delayMs:1000/fps}),{flag:"wx"});
    // Keep the property-assertion snapshots separate from the visual demo.
    for(const [i,frame] of result.behaviorFrames.entries()) write("input-"+String(i+1).padStart(2,"0")+".png",frame);
    const report={...result.report,output:{...result.report.output,path:id+"/"+id+".riv"},behaviorSteps:built.probe?.steps??[],preview};
    writeFileSync(join(dir,"report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
    rows.push({id,meta:built.meta,report,frames:result.behaviorFrames.length});
    console.log("Rendered "+id+" ("+result.report.output.bytes+" bytes)");
  }
  const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rive MCP template evidence</title><style>body{background:#171923;color:#e5e7eb;font:16px system-ui;max-width:1100px;margin:32px auto;padding:0 20px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}article{background:#242734;padding:16px;border-radius:12px;overflow:hidden}img{max-width:100%;object-fit:contain}a{color:#a5b4fc}.preview{width:100%;height:180px}.frames{display:flex;flex-wrap:wrap;gap:4px}.frames img{width:60px}.strip{width:100%}small{color:#cbd5e1}</style><h1>rive-mcp template evidence</h1><p>Actual bundled Rive WASM renders. Animated previews replay a timeline or drive the actual state-machine inputs at 24 fps. Input snapshots separately record the property-assertion steps. Visual quality has not been reviewed.</p><main>'+rows.map(row=>{
    const id=row.id,base=id+"/";
    return '<article><h2>'+id+'</h2><small>'+row.meta.category+' / '+(row.meta.input??'loop')+'</small><img class="preview" src="'+base+'animation.png" alt="Animation preview"><img class="strip" src="'+base+'filmstrip.png" alt="Timeline samples"><div class="frames">'+Array.from({length:row.frames},(_,i)=>'<img src="'+base+'input-'+String(i+1).padStart(2,"0")+'.png" alt="Input step '+(i+1)+'">').join("")+'</div><p><a href="'+base+id+'.riv" download>Rive file</a> · <a href="'+base+'report.json">Quality evidence</a></p></article>';
  }).join("")+'</main></html>';
  writeFileSync(join(root,"index.html"),html,{flag:"wx"});
  writeFileSync(join(root,"manifest.json"),JSON.stringify(rows.map(({id,meta,report})=>({id,meta,quality:report.quality,output:report.output})),null,2)+"\n",{flag:"wx"});
  assert.equal(rows.length,templateIds.length);
}finally{await host.close();}
