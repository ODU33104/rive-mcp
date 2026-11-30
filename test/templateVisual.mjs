// Same-runtime repeatability and sampled default-artboard bounds. Not aesthetic approval.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync,writeFileSync } from "node:fs";
import { join } from "node:path";
import { RiveHost } from "../dist/riveHost.js";
import { PAGE_SCRIPT } from "../dist/pageScript.js";
import { templateIds,buildTemplate } from "../dist/templates.js";
import { createRiv } from "../dist/rivWriter.js";
const host=new RiveHost(PAGE_SCRIPT);
const evidence=[];
try{
  for(const id of templateIds){
    const built=buildTemplate(id),bytes=Buffer.from(createRiv(built.scene).bytes);
    const a=built.scene.animations[0];
    const opts={animation:a.name,width:256,frameCount:7,fps:6/(a.duration/(a.fps??60)),format:"rgba"};
    const first=await host.renderFrames(bytes,opts);
    const second=await host.renderFrames(bytes,opts);
    assert.equal(first.frames.length,7);
    assert.deepEqual(second.frames,first.frames,"same-runtime render repeatability "+id);
    const bounds=[];
    for(const raw of first.frames){
      const b=Buffer.from(raw,"base64"),w=first.width,h=first.height;
      let x0=w,y0=h,x1=-1,y1=-1,count=0;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        if(b[(y*w+x)*4+3]<16)continue;
        count++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      }
      // Some authored states intentionally hide an asset; report empty samples.
      if(!count){bounds.push(null);continue;}
      assert.ok(x0>0&&y0>0&&x1<w-1&&y1<h-1,"default sample touches artboard edge "+id);
      bounds.push({x0,y0,x1,y1,count});
    }
    assert.ok(bounds.some(Boolean),"all default samples blank "+id);
    evidence.push({id,animation:a.name,frameHashes:first.frames.map(f=>createHash("sha256").update(Buffer.from(f,"base64")).digest("hex")),bounds});
    console.log("VISUAL_SAMPLE_PASS "+id);
  }
  const dir="test/tmp/template-visual";mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,"sampled-visual-evidence.json"),JSON.stringify({platform:process.platform,node:process.version,kind:"same-runtime repeatability; not golden image or visual approval",templates:evidence},null,2));
  console.log("VISUAL_SAMPLE_COUNT="+evidence.length);
}finally{await host.close();}
