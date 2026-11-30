import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RiveHost } from "../dist/riveHost.js";
import { PAGE_SCRIPT } from "../dist/pageScript.js";
import { templateIds, buildTemplate } from "../dist/templates.js";
import { quickCreate } from "../dist/quickCreate.js";
import { doctor } from "../dist/doctor.js";
import { createRiv } from "../dist/rivWriter.js";
const host=new RiveHost(PAGE_SCRIPT);
const dir=mkdtempSync(join(tmpdir(),"rive-first-"));
try {
  assert.equal(templateIds.length,10);
  assert.equal(new Set(templateIds).size,10);
  for(const template of templateIds){
    for(const options of [{},{color:"#F97316",theme:"light",speed:3,scale:.5,width:320,height:160},{speed:.25,scale:1.2}]){
      const scene=buildTemplate(template,options).scene;
      const a=createRiv(scene).bytes;
      const b=createRiv(buildTemplate(template,options).scene).bytes;
      assert.deepEqual(a,b,"deterministic "+template);
      const result=await quickCreate(host,{template,...options,previewOnly:true});
      assert.equal(result.report.quality.runtime,"passed");
      assert.equal(result.report.quality.visualReview,"not_evaluated");
      assert.ok(result.filmstrip.length>0);
      if (["success-check","toggle-switch","progress-ring","checkbox","radio-button","error-cross"].includes(template)) {
        assert.equal(result.report.quality.behavior,"passed");
        assert.ok(result.behaviorFrames.length>0);
        assert.equal(result.report.behaviorEvidence.actual.length,result.report.behaviorEvidence.expected.length);
      } else assert.equal(result.report.quality.loopMotion,"passed");
      console.log("PASS "+template+" "+JSON.stringify(options));
    }
  }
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
  const diag=await doctor({mode:"basic",checkStudio:false});
  assert.equal(diag.checks.find(c=>c.id==="runtime").status,"skipped");
  assert.equal(diag.checks.find(c=>c.id==="network").status,"skipped");
  console.log("First Experience tests passed");
} finally {await host.close();rmSync(dir,{recursive:true,force:true});}
