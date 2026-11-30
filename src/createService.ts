// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, linkSync, renameSync, rmSync, lstatSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { createHash } from "node:crypto";
import { createRiv, type SceneSpec } from "./rivWriter.js";
import { computeMetrics, composeFilmstrip, composeOnionSkin, encodePng, motionReport, CRITIQUE_CHECKLIST } from "./critique.js";
import type { RiveHost } from "./riveHost.js";
import type { BehaviorProbe } from "./templates.js";

export const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
export function snapshotOutput(path:string):string|null {
  try {
    const st=lstatSync(path);
    if(!st.isFile() || st.isSymbolicLink()) throw new Error("Output must be a regular file");
    return digest(readFileSync(path));
  } catch(e) {
    if((e as NodeJS.ErrnoException).code==="ENOENT") return null;
    throw e;
  }
}
// No-overwrite publication is atomic via a hard link, not a check-then-rename.
export function commitOutput(path:string, bytes:Uint8Array, overwrite:boolean, before:string|null) {
  if(extname(path).toLowerCase()!==".riv") throw new Error("Output extension must be .riv");
  if(before!==null && !overwrite) throw new Error("Output exists; choose another path or explicitly allow overwrite");
  mkdirSync(dirname(path),{recursive:true});
  const dir=mkdtempSync(join(dirname(path),".rive-create-"));
  const temp=join(dir,"candidate.riv");
  try{
    writeFileSync(temp,bytes,{flag:"wx"});
    if(before===null) linkSync(temp,path);
    else {
      if(snapshotOutput(path)!==before) throw new Error("Output changed during generation");
      renameSync(temp,path);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

export async function createValidated(host:Pick<RiveHost,"inspect"|"renderFrames"|"playStateMachine">, scene:SceneSpec, options:{strict?:boolean;probe?:BehaviorProbe}={}){
  const built=createRiv(scene);
  const bytes=Buffer.from(built.bytes);
  const metrics=computeMetrics(bytes);
  const errors=metrics.lint.filter(f=>f.severity==="error");
  const warnings=metrics.lint.filter(f=>f.severity==="warning");
  if(errors.length) throw new Error("Structural validation failed: "+errors.map(f=>f.rule).join(", "));
  if(options.strict && (warnings.length || built.warnings.length)) throw new Error("Strict quality warnings: "+[...warnings.map(f=>f.rule),...built.warnings].join(", "));
  const info=await host.inspect(bytes);
  const ab=info.artboards[0];
  if(!ab || !(ab.width>0 && ab.height>0)) throw new Error("Runtime returned no valid artboard");
  const animation=ab.animations[0];
  const count=options.strict?6:3;
  const duration=animation?.durationSeconds ?? 1;
  const previewWidth=Math.max(1,Math.floor(200*Math.min(1,ab.width/ab.height)));
  const render=await host.renderFrames(bytes,{artboard:ab.name,animation:animation?.name,width:previewWidth,frameCount:count,fps:(count-1)/Math.max(duration,0.01),format:"rgba"});
  const rgba=render.frames.map(f=>Buffer.from(f,"base64"));
  if(render.width<1 || render.height<1 || rgba.length!==count || rgba.some(f=>f.length!==render.width*render.height*4)) throw new Error("Invalid render frames");
  if(!rgba.some(f=>f.some((v,i)=>i%4===3 && v!==0))) throw new Error("All sampled frames are transparent");
  let behavior:"passed"|"skipped"="skipped";
  let behaviorEvidence: {target:string;property:string;expected:number[];actual:number[];tolerance:number}|null=null;
  let behaviorFrames:string[]=[];
  // Looped templates must produce visibly different intermediate samples.
  // Exact endpoint equality is not asserted across arbitrary runtime versions.
  const loopMotion=animation?.loop==="loop" ? (rgba.some(f=>!f.equals(rgba[0]))?"passed":"failed") : "skipped";
  if(loopMotion==="failed") throw new Error("Loop animation produced identical sampled frames");
  if(options.probe){
    const p=options.probe;
    const play=await host.playStateMachine(bytes,{artboard:ab.name,stateMachine:"Main",watchProperties:[{target:p.target,property:p.property}],width:previewWidth,steps:p.steps.map(step=>({...step,capture:true}))});
    const actual=play.report.slice(1).map(r=>(r.properties as Array<{target:string;property:string;value:number}>|undefined)?.find(v=>v.target===p.target&&v.property===p.property)?.value);
    const tolerance=p.tolerance??(p.property==="scaleX"||p.property==="scaleY"?0.17:0.5);
    if(actual.length!==p.expected.length || actual.some((v,i)=>typeof v!=="number"||!Number.isFinite(v)||Math.abs(v-p.expected[i])>tolerance)) throw new Error("Behavior probe failed: "+JSON.stringify({expected:p.expected,actual}));
    behavior="passed";
    behaviorEvidence={target:p.target,property:p.property,expected:p.expected,actual:actual as number[],tolerance};
    behaviorFrames=play.frames;
  }
  const strip=composeFilmstrip(rgba,render.width,render.height);
  const onion=composeOnionSkin(rgba,render.width,render.height);
  const image=(v:typeof strip)=>Buffer.from(encodePng(v.rgba,v.width,v.height)).toString("base64");
  return {bytes,info,metrics,warnings:built.warnings,filmstrip:image(strip),onion:image(onion),behaviorFrames,behaviorEvidence,sampledAnimation:animation?.name??null,motion:motionReport(bytes),reviewChecklist:CRITIQUE_CHECKLIST,quality:{runtime:"passed",render:"passed",lintErrors:errors.length,lintWarnings:warnings.length,behavior,loopMotion,visualReview:"not_evaluated"}};
}
