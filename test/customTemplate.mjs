// Custom template registration: unit cases (no Studio, no UI browser) plus quickCreate through the headless runtime.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const work=join(root,"local","custom-template-test");
rmSync(work,{recursive:true,force:true});mkdirSync(work,{recursive:true});
process.env.RIVE_MCP_TEMPLATES_DIR=join(work,"templates");
const ct=await import("../dist/customTemplates.js");
const { quickCreate }=await import("../dist/quickCreate.js");
const { RiveHost }=await import("../dist/riveHost.js");
const { PAGE_SCRIPT }=await import("../dist/pageScript.js");
const { templateIds }=await import("../dist/templates.js");

const tracks=prop=>({target:"dot",property:prop,keyframes:[{frame:0,value:.5,easing:"ease-in-out"},{frame:30,value:1.4,easing:"ease-in-out"},{frame:60,value:.5}]});
const scene={
  artboard:{name:"Card",width:200,height:200},
  groups:[{id:"root",x:100,y:100}],
  shapes:[
    {id:"bg",type:"rect",parent:"root",x:0,y:0,width:120,height:120,cornerRadius:16,fill:{color:"#3B82F6"}},
    {id:"dot",type:"ellipse",parent:"root",x:0,y:0,width:40,height:40,fill:{color:"#FFFFFF"}},
  ],
  animations:[{name:"pulse",duration:60,fps:60,loop:"loop",tracks:[tracks("scaleX"),tracks("scaleY")]}],
  stateMachine:{name:"Main",inputs:[{name:"hover",type:"bool",initial:false}],states:[{name:"pulse",animation:"pulse"}],transitions:[{from:"entry",to:"pulse"}]},
};
const tiny=i=>({artboard:{name:"T"+i,width:64,height:64},shapes:[{id:"s",type:"rect",x:32,y:32,width:10,height:10,fill:{color:"#FF0000"}}]});
const host=new RiveHost(PAGE_SCRIPT);
try{
  // ---- unit cases ----
  for(const bad of ["Bad_ID","my-","my-UPPER","../my-x","my-a/b","my--x","success-check","my-"+"a".repeat(38),"CON"])
    assert.throws(()=>ct.registerCustomTemplate({id:bad,scene}),`id ${bad}`);
  assert.throws(()=>ct.registerCustomTemplate({id:"success-check",scene}),/built-in/);
  assert.equal(existsSync(process.env.RIVE_MCP_TEMPLATES_DIR),false,"directory is created only by a successful registration");
  assert.ok(ct.isCustomId("my-card")&&!ct.isCustomId("card")&&ct.CUSTOM_ID_RE.test("my-a-1"));

  const first=ct.registerCustomTemplate({id:"my-card",label:"Card",scene});
  assert.equal(first.id,"my-card");assert.ok(existsSync(first.path));
  assert.ok(first.path.startsWith(ct.customTemplatesDir()));
  assert.deepEqual(readdirSync(ct.customTemplatesDir()),["my-card.json"],"no temp file left behind");
  assert.throws(()=>ct.registerCustomTemplate({id:"my-card",scene}),/already exists/);
  ct.registerCustomTemplate({id:"my-card",label:"Card v2",scene,overwrite:true});
  assert.equal(ct.loadCustomTemplate("my-card").label,"Card v2");
  assert.deepEqual(ct.loadCustomTemplate("my-card").scene,scene);

  for(const key of ["imports","images","audio","fonts","pngPath","audioPath","bytes","script","scripts"]){
    assert.throws(()=>ct.assertPortableScene({...scene,[key]:[]}),new RegExp(key),"top-level "+key);
    assert.throws(()=>ct.assertPortableScene({...scene,shapes:[{...scene.shapes[0],[key]:"x"}]}),new RegExp(key),"nested "+key);
  }
  assert.throws(()=>ct.assertPortableScene(JSON.parse('{"artboard":{"width":1,"height":1},"__proto__":{"x":1}}')),/__proto__/);
  assert.throws(()=>ct.assertPortableScene({a:{constructor:1}}),/constructor/);
  assert.throws(()=>ct.assertPortableScene({a:{prototype:1}}),/prototype/);
  ct.assertPortableScene({...scene,constraints:[{id:"c",type:"followPath",target:"dot",path:"bg"}]});// `path` names a shape id and stays allowed
  assert.throws(()=>ct.registerCustomTemplate({id:"my-big",scene:{...tiny(0),note:"x".repeat(300*1024)}}),/256 KB/);
  assert.equal(existsSync(join(ct.customTemplatesDir(),"my-big.json")),false);
  assert.throws(()=>ct.loadCustomTemplate("../../outside"),/Invalid custom template id/);
  assert.throws(()=>ct.loadCustomTemplate("my-missing"),/Registered: my-card/);

  writeFileSync(join(ct.customTemplatesDir(),"my-broken.json"),"{ not json");
  writeFileSync(join(ct.customTemplatesDir(),"my-evil.json"),JSON.stringify({format:"rive-mcp-template",version:1,id:"my-evil",label:"x",scene:{...tiny(1),fonts:[]}}));
  writeFileSync(join(ct.customTemplatesDir(),"my-extra.json"),JSON.stringify({format:"rive-mcp-template",version:1,id:"my-extra",label:"x",scene:tiny(2),probe:{}}));
  writeFileSync(join(ct.customTemplatesDir(),"my-mismatch.json"),JSON.stringify({format:"rive-mcp-template",version:1,id:"my-other",label:"x",scene:tiny(3)}));
  writeFileSync(join(ct.customTemplatesDir(),"NotAnId.json"),"{}");
  const listing=ct.listCustomTemplates();
  assert.deepEqual(listing.templates.map(t=>t.id),["my-card"]);
  assert.deepEqual(listing.invalid.map(i=>i.file).sort(),["NotAnId.json","my-broken.json","my-evil.json","my-extra.json","my-mismatch.json"]);
  assert.ok(listing.invalid.every(i=>i.reason));
  for(const f of ["my-broken","my-evil","my-extra","my-mismatch"])assert.throws(()=>ct.loadCustomTemplate(f));
  const rows=ct.customGalleryRows();
  assert.deepEqual(rows.rows.map(r=>[r.id,r.category,r.fixed,r.input,r.inputType,r.artboard,r.stateMachine,r.animation,r.inputStep]),[["my-card","custom",true,"hover","bool","Card","Main","pulse",null]]);
  const resolved=ct.resolveTemplateScene("my-card");
  assert.equal(resolved.custom,true);assert.equal(resolved.artboard,"Card");assert.equal(resolved.animation.name,"pulse");
  assert.equal(ct.resolveTemplateScene("success-check").artboard,"Main");
  for(const f of readdirSync(ct.customTemplatesDir()))if(f!=="my-card.json")rmSync(join(ct.customTemplatesDir(),f));

  // count limit (50) in its own directory
  const keep=process.env.RIVE_MCP_TEMPLATES_DIR;
  process.env.RIVE_MCP_TEMPLATES_DIR=join(work,"many");
  for(let i=0;i<50;i++)ct.registerCustomTemplate({id:"my-n"+i,scene:tiny(i)});
  assert.throws(()=>ct.registerCustomTemplate({id:"my-n50",scene:tiny(50)}),/At most 50/);
  ct.registerCustomTemplate({id:"my-n0",scene:tiny(9),overwrite:true});// replacing does not need a free slot
  process.env.RIVE_MCP_TEMPLATES_DIR=keep;

  // ---- quickCreate through the real runtime ----
  const direct=await quickCreate(host,{scene,previewOnly:true});
  assert.equal(direct.report.source,"scene");
  const regSecond=await quickCreate(host,{scene,register:{id:"my-second",label:"Second"},previewOnly:true});
  assert.equal(regSecond.report.registered.id,"my-second");assert.equal(ct.loadCustomTemplate("my-second").label,"Second");
  assert.equal(regSecond.report.output.sha256,direct.report.output.sha256);
  const byId=await quickCreate(host,{template:"my-card",previewOnly:true});
  assert.equal(byId.report.source,"custom-template");assert.equal(byId.report.template,"my-card");
  assert.equal(byId.report.output.sha256,direct.report.output.sha256,"stored scene yields the same bytes as the direct scene path");
  assert.deepEqual(byId.report.renderEvidence,direct.report.renderEvidence);
  assert.deepEqual(byId.report.quality,direct.report.quality);
  assert.equal(byId.report.quality.runtime,"passed");
  const outPath=join(work,"card.riv");
  const written=await quickCreate(host,{template:"my-card",outPath});
  assert.equal(readFileSync(outPath).subarray(0,4).toString(),"RIVE");assert.equal(written.report.output.sha256,direct.report.output.sha256);
  await assert.rejects(()=>quickCreate(host,{template:"my-card",outPath}),/exists/);
  // rejections
  await assert.rejects(()=>quickCreate(host,{template:"my-card",color:"#FF0000",previewOnly:true}),/own styling/);
  await assert.rejects(()=>quickCreate(host,{template:"my-card",speed:2,previewOnly:true}),/own styling/);
  await assert.rejects(()=>quickCreate(host,{template:"my-nope",previewOnly:true}),/Registered: .*my-card/);
  await assert.rejects(()=>quickCreate(host,{scene,register:{id:"my-card"},previewOnly:true}),/already exists/);
  await quickCreate(host,{scene,register:{id:"my-card",label:"Card v3",overwrite:true},previewOnly:true});
  assert.equal(ct.loadCustomTemplate("my-card").label,"Card v3");
  await assert.rejects(()=>quickCreate(host,{scene,register:{id:"success-check"},previewOnly:true}),/built-in|regex|Invalid/i);
  await assert.rejects(()=>quickCreate(host,{template:"loading-spinner",register:{id:"my-x"},previewOnly:true}),/only valid together with scene/);
  await assert.rejects(()=>quickCreate(host,{scene:{...scene,fonts:[]},register:{id:"my-font"},previewOnly:true}),/fonts/);
  await assert.rejects(()=>quickCreate(host,{scene:{...scene,shapes:[{...scene.shapes[0],pngPath:"C:/x.png"}]},register:{id:"my-png"},previewOnly:true}),/pngPath/);
  // a scene that fails validation is never stored
  await assert.rejects(()=>quickCreate(host,{scene:{artboard:{name:"E",width:100,height:100},shapes:[{id:"s",type:"rect",x:0,y:0,width:10,height:10,fill:{color:"#000000"},parent:"missing"}]},register:{id:"my-invalid"},previewOnly:true}));
  assert.equal(existsSync(join(ct.customTemplatesDir(),"my-invalid.json")),false);
  assert.equal(existsSync(join(ct.customTemplatesDir(),"my-font.json")),false);
  // built-ins still work and are not custom
  const builtIn=await quickCreate(host,{template:"loading-spinner",previewOnly:true});
  assert.equal(builtIn.report.source,"template");
  assert.equal(new Set(templateIds).size,templateIds.length);
}finally{await host.close();}

// ---- MCP surface: tool count unchanged, id reaches quick_create through the real server ----
const child=spawn(process.execPath,[join(root,"dist","index.js")],{env:{...process.env},stdio:["pipe","pipe","inherit"],cwd:root});
let buf="";const waiting=new Map();
child.stdout.on("data",d=>{buf+=d;let i;while((i=buf.indexOf("\n"))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line)continue;try{const m=JSON.parse(line);waiting.get(m.id)?.(m);}catch{}}});
let n=0;const rpc=(method,params)=>new Promise((res,rej)=>{const id=++n;const t=setTimeout(()=>rej(Error("rpc timeout "+method)),120000);waiting.set(id,m=>{clearTimeout(t);res(m);});child.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n");});
try{
  await rpc("initialize",{protocolVersion:"2024-11-05",capabilities:{},clientInfo:{name:"custom-template-test",version:"0"}});
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})+"\n");
  const tools=(await rpc("tools/list",{})).result.tools;
  const registered=readFileSync(new URL("../src/index.ts",import.meta.url),"utf8").split("\nregisterTool(").length-1;
  assert.equal(tools.length,registered,"every registered tool is listed");
  const quick=tools.find(t=>t.name==="riv_quick_create");
  assert.match(quick.description,/register/);assert.match(quick.description,/no text/i);
  const reply=await rpc("tools/call",{name:"riv_quick_create",arguments:{template:"my-card",previewOnly:true}});
  assert.ok(!reply.result.isError,JSON.stringify(reply.result.content?.[0]?.text).slice(0,300));
  assert.equal(JSON.parse(reply.result.content[0].text).source,"custom-template");
}finally{child.kill();}
rmSync(work,{recursive:true,force:true});
console.log("Custom templates: id/path/forbidden-key/size/count rules, atomic registration, corrupt files listed as invalid, quickCreate by id equals the direct scene bytes, MCP tool count unchanged PASS");
