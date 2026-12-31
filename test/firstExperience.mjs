import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RiveHost } from "../dist/riveHost.js";
import { PAGE_SCRIPT } from "../dist/pageScript.js";
import { templateIds, buildTemplate } from "../dist/templates.js";
import { quickCreate } from "../dist/quickCreate.js";
import { doctor } from "../dist/doctor.js";
import { createRiv } from "../dist/rivWriter.js";
import { readRiv } from "../dist/rivBinary.js";
const host=new RiveHost(PAGE_SCRIPT);
// Windows の短い名前や macOS の /var リンクを解いた実体のパスで比べる
const dir=mkdtempSync(join(realpathSync.native(tmpdir()),"rive-first-"));
process.env.RIVE_MCP_ROOTS=dir; // output goes to a temp folder, which the path guard refuses by default
try {
  assert.ok(templateIds.length>=61,"a built-in template disappeared");
  assert.equal(new Set(templateIds).size,templateIds.length);
  const configs=[{}, {theme:"light"}, {color:"#6A5ACD"}, {speed:.25}, {speed:3}, {scale:.5}, {scale:2}, {width:64,height:64}, {width:2048,height:2048}, {color:"#F97316",theme:"light",speed:3,scale:.5,width:320,height:160}];
  const selected=process.env.RIVE_TEST_MATRIX==="smoke"?[configs[0],configs[3],configs[9]]:configs;
  // RIVE_TEST_SHARD="1/4" runs every 4th case (template x options) so the matrix can be split across processes; the checks after the matrix run in shard 1 only.
  const [shard,shards]=(process.env.RIVE_TEST_SHARD||"1/1").split("/").map(Number);
  assert.ok(shards>=1&&shard>=1&&shard<=shards,"RIVE_TEST_SHARD must be like 1/4");
  const inShard=(t,c)=>(t*selected.length+c)%shards===shard-1;
  let expected=0;
  let generated=0;
  for(const [t,template] of templateIds.entries()){
    for(const [c,options] of selected.entries()){
      if(!inShard(t,c))continue;
      expected++;
      const scene=buildTemplate(template,options).scene;
      const a=createRiv(scene).bytes;
      const b=createRiv(buildTemplate(template,options).scene).bytes;
      assert.deepEqual(a,b,"deterministic "+template);
      const result=await quickCreate(host,{template,...options,previewOnly:true});
      assert.equal(result.report.quality.runtime,"passed");
      assert.equal(result.report.quality.visualReview,"not_evaluated");
      assert.ok(result.filmstrip.length>0);
      if (buildTemplate(template,options).probe) {
        assert.equal(result.report.quality.behavior,"passed");
        assert.ok(result.behaviorFrames.length>0);
        assert.equal(result.report.behaviorEvidence.actual.length,result.report.behaviorEvidence.expected.length);
      } else assert.equal(result.report.quality.loopMotion,"passed");
      generated++;
      console.log("PASS "+template+" "+JSON.stringify(options));
    }
  }
  assert.equal(generated,expected);
  if(shards===1)assert.equal(generated,templateIds.length*selected.length);
  console.log("TEMPLATE_MATRIX_PASS="+generated);
  if(shard===1){
  const mascot=buildTemplate("mascot-idle").scene;
  assert.ok(mascot.shapes.length>=30,"mascot authored detail");
  assert.ok(mascot.animations[0].tracks.length>=10,"secondary motion tracks");
  for(const track of mascot.animations[0].tracks)assert.equal(track.keyframes[0].value,track.keyframes.at(-1).value,"loop closure: "+track.target+"."+track.property);
  const strict=await quickCreate(host,{template:"loading-spinner",quality:"strict",previewOnly:true});
  assert.equal(strict.report.quality.lintErrors,0);
  assert.equal(strict.report.quality.lintWarnings,0);
  const path=join(dir,"success.riv");
  const first=await quickCreate(host,{template:"loading-spinner",outPath:path});
  assert.equal(first.report.output.path,path);
  const before=readFileSync(path);
  await assert.rejects(()=>quickCreate(host,{template:"loading-spinner",outPath:path}),/exists/);
  assert.deepEqual(readFileSync(path),before);
  const brokenHost={inspect:async()=>{throw new Error("Injected runtime failure");}};
  await assert.rejects(()=>quickCreate(brokenHost,{template:"loading-spinner",outPath:path,overwrite:true}),/Injected/);
  assert.deepEqual(readFileSync(path),before);
  const unused=join(dir,"preview.riv");
  await quickCreate(host,{template:"loading-spinner",outPath:unused,previewOnly:true});
  assert.equal(existsSync(unused),false);
  await assert.rejects(()=>quickCreate(host,{template:"loading-spinner",speed:0,previewOnly:true}));
  await assert.rejects(()=>quickCreate(host,{template:"unknown",previewOnly:true}));
  const customScene={artboards:[
    {name:"First",width:96,height:96,shapes:[{id:"dot",type:"ellipse",x:48,y:48,width:22,height:22,fill:{color:"#3288FF"}}],animations:[{name:"move",duration:60,loop:"loop",tracks:[{target:"dot",property:"x",keyframes:[{frame:0,value:48},{frame:30,value:63,easing:"ease-in-out"},{frame:60,value:48,easing:"ease-in-out"}]}]},{name:"grow",duration:60,tracks:[{target:"dot",property:"scaleX",keyframes:[{frame:0,value:1},{frame:60,value:1.3,easing:"ease-out"}]}]}]},
    {name:"Second",width:128,height:80,shapes:[{id:"box",type:"rect",x:64,y:40,width:54,height:26,fill:{color:"#AA55DD"}}]}
  ]};
  const scenePath=join(dir,"custom.riv");
  const sceneBefore=JSON.stringify(customScene);
  const custom=await quickCreate(host,{scene:customScene,outPath:scenePath});
  assert.equal(custom.report.source,"scene");
  assert.equal(custom.report.renderEvidence.length,3);
  assert.deepEqual(custom.report.renderEvidence.map(x=>x.animation),["move","grow",null]);
  assert.equal(custom.report.quality.behavior,"skipped");
  assert.equal(JSON.stringify(customScene),sceneBefore);
  const customBytes=readFileSync(scenePath);
  await assert.rejects(()=>quickCreate(host,{template:"loading-spinner",scene:customScene,previewOnly:true}),/exactly one/);
  await assert.rejects(()=>quickCreate(host,{previewOnly:true}),/exactly one/);
  await assert.rejects(()=>quickCreate(host,{scene:customScene,color:"#123456",previewOnly:true}),/own styling/);
  const bad=structuredClone(customScene);bad.artboards[1].shapes=[];
  await assert.rejects(()=>quickCreate(host,{scene:bad,outPath:scenePath,overwrite:true}),/transparent|validation/i);
  assert.deepEqual(readFileSync(scenePath),customBytes);
  await assert.rejects(()=>quickCreate(host,{scene:{artboard:{name:"X",width:100000,height:100}},previewOnly:true}),/dimensions/);
  console.log("CUSTOM_SCENE_PASS multi-artboard, all timelines, preview restrictions and no-write on failure");
  const composePath=join(dir,"composed.riv");
  const composed=await quickCreate(host,{compose:[{template:"loading-spinner"},{template:"toggle-switch",width:320,height:160},{template:"loading-spinner",color:"#F97316"}],outPath:composePath});
  assert.deepEqual(composed.report.artboards,["loading-spinner","toggle-switch","loading-spinner-2"]);
  const composedDump=readRiv(readFileSync(composePath));
  assert.equal(composedDump.error,undefined);
  assert.deepEqual(composedDump.objects.filter(o=>o.typeName==="Artboard").map(o=>o.properties.name),["loading-spinner","toggle-switch","loading-spinner-2"]);
  assert.deepEqual(composed.report.contract.artboards.map(b=>b.name),composed.report.artboards);
  assert.equal(composed.report.renderEvidence.filter(e=>e.artboard==="toggle-switch").length>=1,true);
  await assert.rejects(()=>quickCreate(host,{compose:[{template:"loading-spinner"}],previewOnly:true}));
  await assert.rejects(()=>quickCreate(host,{template:"loading-spinner",compose:[{template:"loading-spinner"},{template:"checkbox"}],previewOnly:true}),/exactly one/);
  await assert.rejects(()=>quickCreate(host,{compose:[{template:"loading-spinner"},{template:"checkbox"}],color:"#123456",previewOnly:true}),/own styling/);
  await assert.rejects(()=>quickCreate(host,{compose:[{template:"loading-spinner"},{template:"checkbox"}],outPath:composePath}),/exists/);
  console.log("COMPOSE_PASS artboard count and names round-trip via readRiv");
  // Behavior of a non-first artboard: the toggle's knob must travel when isOn is set (checked on the .riv itself).
  const toggleRun=await host.playStateMachine(readFileSync(composePath),{artboard:"toggle-switch",stateMachine:"Main",watchProperties:[{target:"knob",property:"x"}],steps:[{advance:0.1,capture:true},{input:"isOn",value:true,advance:0.6,capture:true}]});
  const knobX=toggleRun.report.map(r=>r.properties?.find(p=>p.target==="knob"&&p.property==="x")?.value);
  assert.ok(Math.abs(knobX[0]+27)<0.5&&Math.abs(knobX[knobX.length-1]-27)<0.5,"toggle knob must move on the composed artboard: "+JSON.stringify(knobX));
  console.log("COMPOSE_STATE_PASS non-first artboard responds to its input");
  const diag=await doctor({mode:"basic",checkStudio:false});
  assert.equal(diag.checks.find(c=>c.id==="runtime").status,"skipped");
  assert.equal(diag.checks.find(c=>c.id==="network").status,"skipped");
  }
  console.log("First Experience tests passed");
} finally {await host.close();rmSync(dir,{recursive:true,force:true});}
