import assert from "node:assert/strict";
import { spawn,execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { existsSync,readFileSync } from "node:fs";
import { dirname } from "node:path";
const bin=fileURLToPath(new URL("../dist/index.js",import.meta.url));
const sample=fileURLToPath(new URL("../samples/vehicles.riv",import.meta.url));
const before=readFileSync(sample);
assert.match(execFileSync(process.execPath,[bin,"studio","--help"],{encoding:"utf8"}),/Usage/);
assert.throws(()=>execFileSync(process.execPath,[bin,"studio","--port","0"],{stdio:"pipe"}));
const server=createServer();await new Promise(r=>server.listen(0,"127.0.0.1",r));const port=server.address().port;await new Promise(r=>server.close(r));
const child=spawn(process.execPath,[bin,"studio","--port",String(port)],{stdio:["ignore","pipe","pipe"]});
let logs="",errors="",workspace;
child.stderr.on("data",x=>errors+=x);
const exit=new Promise(resolve=>child.once("exit",(code,signal)=>resolve({code,signal})));
try{
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("CLI startup timed out "+errors)),15000);
    child.stdout.on("data",x=>{logs+=x;const m=/Studio: (http:\/\/127\.0\.0\.1:\d+\/#([a-f0-9]{64}))/.exec(logs);if(m){clearTimeout(timer);resolve(m[1]);}});
    child.once("exit",()=>{clearTimeout(timer);reject(Error("CLI exited "+errors));});
  });
  const u=new URL(url),headers={Authorization:"Bearer "+u.hash.slice(1)};
  assert.equal((await fetch(u.origin+"/templates")).status,401);
  const state=await (await fetch(u.origin+"/state",{headers})).json();
  workspace=dirname(state.rivPath);assert.ok(existsSync(state.rivPath));assert.notEqual(state.rivPath,sample);
  assert.deepEqual(readFileSync(sample),before);
  assert.equal((await fetch(u.origin+"/templates",{headers})).status,200);
  child.kill("SIGTERM");await exit;
  assert.equal(existsSync(workspace),false);
  console.log("Studio CLI: startup, authenticated gallery and temporary workspace cleanup PASS");
}finally{if(child.exitCode===null&&child.signalCode===null){child.kill("SIGTERM");await exit;}}
