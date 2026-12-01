import assert from "node:assert/strict";
import { spawn,execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { existsSync,readFileSync,rmSync } from "node:fs";
import { dirname } from "node:path";
const bin=fileURLToPath(new URL("../dist/index.js",import.meta.url));
const sample=fileURLToPath(new URL("../samples/vehicles.riv",import.meta.url));
const before=readFileSync(sample);
assert.match(execFileSync(process.execPath,[bin,"studio","--help"],{encoding:"utf8"}),/Usage/);
assert.throws(()=>execFileSync(process.execPath,[bin,"studio","--port","0"],{stdio:"pipe"}));
async function freePort(){const server=createServer();await new Promise(r=>server.listen(0,"127.0.0.1",r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}
// Starts the CLI and resolves with its private URL once it is listening.
async function startCli(port){
  const child=spawn(process.execPath,[bin,"studio","--port",String(port)],{stdio:["ignore","pipe","pipe"]});
  let logs="",errors="";
  child.stderr.on("data",x=>errors+=x);
  const exit=new Promise(resolve=>child.once("exit",(code,signal)=>resolve({code,signal})));
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("CLI startup timed out "+errors)),15000);
    child.stdout.on("data",x=>{logs+=x;const m=/Studio: (http:\/\/127\.0\.0\.1:\d+\/#([a-f0-9]{64}))/.exec(logs);if(m){clearTimeout(timer);resolve(m[1]);}});
    child.once("exit",()=>{clearTimeout(timer);reject(Error("CLI exited "+errors));});
  });
  return {child,exit,url};
}
const running=[];
try{
  const first=await startCli(await freePort());running.push(first);
  const u=new URL(first.url),headers={Authorization:"Bearer "+u.hash.slice(1)};
  assert.equal((await fetch(u.origin+"/templates")).status,401);
  const state=await (await fetch(u.origin+"/state",{headers})).json();
  const workspace=dirname(state.rivPath);
  assert.ok(existsSync(state.rivPath));assert.notEqual(state.rivPath,sample);
  assert.deepEqual(readFileSync(sample),before);
  assert.equal((await fetch(u.origin+"/templates",{headers})).status,200);
  first.child.kill("SIGTERM");await first.exit;
  // On Windows a child's SIGTERM is a hard kill, so the workspace may remain here.
  // The next start must reclaim it because its owner process has exited.
  const second=await startCli(await freePort());running.push(second);
  const su=new URL(second.url),sHeaders={Authorization:"Bearer "+su.hash.slice(1)};
  const secondState=await (await fetch(su.origin+"/state",{headers:sHeaders})).json();
  assert.equal(existsSync(workspace),false,"stale workspace of a stopped Studio is removed on the next start");
  second.child.kill("SIGTERM");await second.exit;
  rmSync(dirname(secondState.rivPath),{recursive:true,force:true});
  console.log("Studio CLI: startup, authenticated gallery and stale workspace reclaim PASS");
}finally{
  for(const r of running){if(r.child.exitCode===null&&r.child.signalCode===null){r.child.kill("SIGTERM");await r.exit;}}
}
