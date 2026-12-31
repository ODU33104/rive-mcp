// Pack and install the exact candidate outside the repository. Never publish.
import assert from "node:assert/strict";
import { execFileSync,spawnSync } from "node:child_process";
import { mkdtempSync,readFileSync,existsSync,realpathSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
import { testBrowser } from "./browserPath.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const dir=mkdtempSync(join(realpathSync.native(tmpdir()),"rive-package-smoke-"));
process.env.RIVE_MCP_ROOTS=dir; // output goes to a temp folder, which the path guard refuses by default
const npm=process.env.npm_execpath;
if(!npm)throw Error("Run via npm run test:package-smoke");
const run=(args,opts={})=>execFileSync(process.execPath,[npm,...args],{encoding:"utf8",timeout:180000,...opts});
try{
  const [pack]=JSON.parse(run(["pack","--json","--pack-destination",dir],{cwd:root}));
  assert.ok(pack.filename.endsWith(".tgz"));
  const prefix=join(dir,"clean");
  run(["install","--prefix",prefix,"--ignore-scripts","--no-audit","--no-fund",join(dir,pack.filename)],{cwd:dir,stdio:"pipe"});
  const installed=join(prefix,"node_modules","rive-mcp-server");
  for(const p of ["dist/index.js","dist/templates.js","dist/moreTemplates.js","dist/studioGalleryHtml.js","assets/rive.wasm","assets/canvas_advanced.mjs","assets/rive-canvas.js","assets/rive-canvas.wasm","assets/inter.ttf","vendor/rive-defs/defs.json","samples/vehicles.riv"])assert.ok(existsSync(join(installed,p)),p);
  const env={...process.env,RIVE_MCP_CHROME:testBrowser()};
  const bin=join(installed,"dist","index.js");
  const doctor=spawnSync(process.execPath,[bin,"doctor","--json"],{cwd:dir,env,encoding:"utf8",timeout:90000});
  assert.ok(doctor.status===0||doctor.status===1,doctor.stderr+" "+doctor.stdout);
  const report=JSON.parse(doctor.stdout);
  assert.equal(report.checks.find(c=>c.id==="runtime").status,"passed");
  const mod=async name=>import(pathToFileURL(join(installed,"dist",name+".js")).href);
  assert.equal(report.checks.find(c=>c.id==="templates").message,(await mod("templates")).templateIds.length+" templates serialized");
  const {RiveHost}=await mod("riveHost");const {PAGE_SCRIPT}=await mod("pageScript");const {quickCreate}=await mod("quickCreate");
  process.env.RIVE_MCP_CHROME=env.RIVE_MCP_CHROME;
  const host=new RiveHost(PAGE_SCRIPT);
  try{
    const path=join(dir,"installed-output.riv");
    const result=await quickCreate(host,{template:"mascot-happy",outPath:path});
    assert.equal(result.report.quality.behavior,"passed");
    assert.equal(readFileSync(path).subarray(0,4).toString(),"RIVE");
  }finally{await host.close();}
  console.log("PACKAGE_SMOKE_PASS "+process.platform+" Node "+process.version+" "+pack.size+" bytes");
}finally{rmSync(dir,{recursive:true,force:true});}
