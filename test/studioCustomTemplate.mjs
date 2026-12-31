// Registered custom templates in the Studio gallery: HTTP rules plus a real browser.
import assert from "node:assert/strict";
import { mkdtempSync,copyFileSync,readFileSync,writeFileSync,mkdirSync,rmSync,readdirSync,existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join,dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { chromium } from "playwright-core";
import { testBrowser } from "./browserPath.mjs";
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const work=join(root,"local","studio-custom-template-test");
rmSync(work,{recursive:true,force:true});mkdirSync(work,{recursive:true});
process.env.RIVE_MCP_TEMPLATES_DIR=join(work,"templates");
const { startStudio,stopStudio }=await import("../dist/studio.js");
const { templateIds }=await import("../dist/templates.js");
const { quickCreate }=await import("../dist/quickCreate.js");
const { RiveHost }=await import("../dist/riveHost.js");
const { PAGE_SCRIPT }=await import("../dist/pageScript.js");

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
const host=new RiveHost(PAGE_SCRIPT);
try{await quickCreate(host,{scene,register:{id:"my-card",label:"Card"},previewOnly:true});}finally{await host.close();}
mkdirSync(process.env.RIVE_MCP_TEMPLATES_DIR,{recursive:true});
writeFileSync(join(process.env.RIVE_MCP_TEMPLATES_DIR,"my-broken.json"),"{ nope");

const dir=mkdtempSync(join(tmpdir(),"rive-gallery-custom-"));
const path=join(dir,"active.riv");copyFileSync(new URL("../samples/vehicles.riv",import.meta.url),path);
const before=readFileSync(path);
const server=createServer();await new Promise(r=>server.listen(0,"127.0.0.1",r));const port=server.address().port;await new Promise(r=>server.close(r));
const studio=startStudio({rivPath:path,port});
let browser;
try{
  await studio.ready;
  const origin="http://127.0.0.1:"+port;
  const auth={Authorization:studio.authHeader};
  const req=(route,opts={})=>fetch(origin+route,opts);
  const post=(route,body,headers=auth)=>req(route,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)});
  // ---- HTTP ----
  assert.equal((await req("/api/templates/thumbnail?id=my-card")).status,401);
  const manifest=await (await req("/api/templates",{headers:auth})).json();
  assert.deepEqual(manifest.templates.slice(0,templateIds.length).map(t=>t.id),templateIds,"built-ins first and unchanged");
  const row=manifest.templates.find(t=>t.id==="my-card");
  assert.deepEqual(manifest.templates.slice(templateIds.length).map(t=>t.id),["my-card"]);
  assert.deepEqual({category:row.category,fixed:row.fixed,input:row.input,color:row.color,animation:row.animation,inputStep:row.inputStep,artboard:row.artboard,stateMachine:row.stateMachine},{category:"custom",fixed:true,input:"hover",color:"#7C8AA5",animation:"pulse",inputStep:null,artboard:"Card",stateMachine:"Main"});
  assert.ok(manifest.templates.slice(0,templateIds.length).every(t=>!t.fixed));
  assert.deepEqual(manifest.invalidCustom.map(i=>i.file),["my-broken.json"]);
  const thumb=await req("/api/templates/thumbnail?id=my-card",{headers:auth});
  assert.equal(thumb.status,200);assert.equal(Buffer.from(await thumb.arrayBuffer()).subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.equal((await req("/api/templates/thumbnail?id=my-nope",{headers:auth})).status,400);
  assert.equal((await req("/api/templates/thumbnail?id=my-broken",{headers:auth})).status,400);
  assert.equal((await req("/api/templates/thumbnail?id=../../escape",{headers:auth})).status,400);
  const preview=await post("/api/templates/preview",{template:"my-card"});
  assert.equal(preview.status,200);assert.equal(preview.headers.get("X-Rive-Validation"),"structural");assert.equal(Buffer.from(await preview.arrayBuffer()).subarray(0,4).toString(),"RIVE");
  for(const extra of [{color:"#FF0000"},{mood:"calm"},{theme:"light"},{speed:2},{scale:1.5},{width:512},{height:512}]){
    for(const route of ["preview","create","open"])assert.equal((await post("/api/templates/"+route,{template:"my-card",...extra})).status,400,route+" "+JSON.stringify(extra));
  }
  assert.equal((await post("/api/templates/preview",{template:"my-nope"})).status,422);
  assert.equal((await post("/api/templates/create",{template:"my-nope"})).status,422);
  assert.equal((await post("/api/templates/preview",{template:"my-card",scene:{}})).status,400,"a scene is never accepted over HTTP");
  const created=await post("/api/templates/create",{template:"my-card"});
  assert.equal(created.status,200);assert.equal(created.headers.get("X-Rive-Validation"),"runtime");
  assert.equal(Buffer.from(await created.arrayBuffer()).subarray(0,4).toString(),"RIVE");
  // ---- real browser ----
  browser=await chromium.launch({headless:true,executablePath:testBrowser(),args:["--no-sandbox"]});
  const editor=await browser.newPage({acceptDownloads:true});
  const errors=[];editor.on("pageerror",e=>errors.push(e.message));
  await editor.goto(studio.url);await editor.waitForURL(origin+"/");
  const opening=editor.context().waitForEvent("page");
  await editor.locator("#templatesBtn").click();
  const page=await opening;page.on("pageerror",e=>errors.push(e.message));await page.waitForURL(origin+"/templates");
  await page.waitForFunction(()=>!document.querySelector("#download").disabled);
  assert.equal(await page.locator("#controls").isVisible(),true,"built-in keeps its controls");
  await page.locator("#filter").selectOption("custom");
  assert.equal(await page.locator("#items [data-template]").count(),1);
  assert.equal(await page.locator("#items [data-template]").getAttribute("data-template"),"my-card");
  await page.waitForFunction(()=>{const img=document.querySelector('[data-template="my-card"] img');return img&&img.complete&&img.naturalWidth===96;});
  await page.locator('[data-template="my-card"]').click();
  await page.waitForFunction(()=>!document.querySelector("#download").disabled);
  assert.equal(await page.locator("#controls").isVisible(),false,"customization controls hidden for a fixed scene");
  assert.equal(await page.locator("#reset").isVisible(),false);
  assert.equal(await page.locator("#settingsRow").isVisible(),false);
  assert.equal(await page.locator("#name").textContent(),"my-card");
  assert.equal(await page.locator("#inputBox input").count(),1,"state machine input is offered");
  const canvas=page.locator("#preview");const a=await canvas.screenshot();await page.waitForTimeout(450);const b=await canvas.screenshot();
  assert.ok(!a.equals(b),"custom canvas must animate");
  const downloading=page.waitForEvent("download");await page.locator("#download").click();const download=await downloading;
  assert.equal(download.suggestedFilename(),"my-card.riv");
  assert.equal(readFileSync(await download.path()).subarray(0,4).toString(),"RIVE");
  await page.waitForFunction(()=>!document.querySelector("#openProject").disabled);
  await page.locator("#openProject").click();
  await page.locator("#openProjectLink").waitFor({state:"visible"}).catch(async e=>{throw Error("project link stayed hidden, status: "+await page.locator("#status").textContent(),{cause:e});});
  const childUrl=new URL(await page.locator("#openProjectLink").getAttribute("href"));
  const childState=await (await fetch(childUrl.origin+"/state",{headers:{Authorization:"Bearer "+childUrl.hash.slice(1)}})).json();
  assert.ok(childState.rivPath&&existsSync(childState.rivPath));
  await page.locator("#filter").selectOption("all");
  await page.locator('[data-template="toggle-switch"]').click();
  await page.waitForFunction(()=>!document.querySelector("#download").disabled);
  assert.equal(await page.locator("#controls").isVisible(),true,"controls return for a built-in");
  assert.equal(await page.locator("#settingsRow").isVisible(),true);
  assert.deepEqual(readFileSync(path),before);
  assert.deepEqual(errors,[]);
  console.log("Studio custom templates: manifest rows, fixed-scene HTTP rules, thumbnail, create, open, hidden controls and animated preview in a real browser PASS");
}finally{if(browser)await browser.close();stopStudio();rmSync(dir,{recursive:true,force:true});rmSync(work,{recursive:true,force:true});}
