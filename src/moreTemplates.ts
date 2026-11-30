// rive-mcp by ODU33104. Original vector templates; see LICENSE and AGENTS.md.
import type { SceneSpec, ShapeSpec, TrackSpec, AnimationSpec, StateMachineSpec, ListenerSpec } from "./rivWriter.js";
import type { BehaviorProbe } from "./templates.js";
export const moreTemplateIds=["button-press","favorite-heart","skeleton-shimmer","modal-pop","notification-bell","confetti-celebration","weather-sun","battery-indicator","chart-bars","logo-reveal"] as const;
type Id=typeof moreTemplateIds[number];
type Point=NonNullable<ShapeSpec["points"]>[number];
export function buildMoreTemplate(id:Id,scene:SceneSpec,p:Record<string,string>,speed:number):BehaviorProbe|undefined{
  const {primary,primaryStrong:strong,primarySoft:soft,accent,outline,bg}=p;
  const shapes=scene.shapes!,groups=scene.groups!,animations=scene.animations!;
  const group=(id:string,x=0,y=0,parent="root",extra:Partial<NonNullable<SceneSpec["groups"]>[number]>={})=>groups.push({id,parent,x,y,...extra});
  const shape=(id:string,type:"ellipse"|"rect",x:number,y:number,width:number,height:number,color:string,extra:Partial<ShapeSpec>={})=>shapes.push({id,type,parent:"root",x,y,width,height,fill:{color},...extra});
  const rect=(id:string,x:number,y:number,w:number,h:number,r:number,color:string,extra:Partial<ShapeSpec>={})=>shape(id,"rect",x,y,w,h,color,{cornerRadius:r,...extra});
  const oval=(id:string,x:number,y:number,w:number,h:number,color:string,extra:Partial<ShapeSpec>={})=>shape(id,"ellipse",x,y,w,h,color,extra);
  const pt=(x:number,y:number,radius=0):Point=>({x,y,...(radius?{radius}:{})});
  const path=(id:string,parent:string,x:number,y:number,points:Point[],color:string,extra:Partial<ShapeSpec>={})=>shapes.push({id,type:"polygon",parent,x,y,points,fill:{color},...extra});
  const line=(id:string,parent:string,x:number,y:number,points:Point[],color:string,thickness:number)=>shapes.push({id,type:"polygon",parent,x,y,points,closed:false,stroke:{color,thickness,cap:"round",join:"round"}});
  const grad=(a:string,b:string,w:number,h:number):ShapeSpec["fill"]=>({gradient:{type:"linear",start:{x:-w/2,y:-h/2},end:{x:w/2,y:h/2},stops:[{color:a,position:0},{color:b,position:1}]}});
  const frame=(n:number)=>n===0?0:Math.max(1,Math.round(n/speed));
  const track=(target:string,property:TrackSpec["property"],keys:Array<[number,number]>,easing:"linear"|"ease-in-out"|"ease-out"="ease-in-out"):TrackSpec=>({target,property,keyframes:keys.map(([f,value],i)=>({frame:frame(f),value,...(i<keys.length-1?{easing}:{})}))});
  const anim=(name:string,duration:number,tracks:TrackSpec[],loop:AnimationSpec["loop"]="oneShot")=>animations.push({name,fps:60,duration:frame(duration),tracks,loop});
  const fixed=(target:string,property:TrackSpec["property"],v:number)=>track(target,property,[[0,v],[60,v]],"linear");
  const boolean=(input:string,off:TrackSpec[],on:TrackSpec[],target:string,property:BehaviorProbe["property"],a:number,b:number,listeners?:ListenerSpec[]):BehaviorProbe=>{
    anim("off",60,off);anim("on",60,on);
    scene.stateMachine={name:"Main",inputs:[{name:input,type:"bool",initial:false}],states:[{name:"off",animation:"off"},{name:"on",animation:"on"}],transitions:[{from:"entry",to:"off"},{from:"off",to:"on",durationMs:Math.round(180/speed),condition:{input,value:true}},{from:"on",to:"off",durationMs:Math.round(180/speed),condition:{input,value:false}}],listeners};
    return {target,property,steps:[{input,value:true,advance:.4/speed},{input,value:false,advance:.4/speed},{input,value:true,advance:.4/speed}],expected:[b,a,b],tolerance:0.025};
  };
  const trigger=(name:string,tracks:TrackSpec[],idle:TrackSpec[],target:string,property:BehaviorProbe["property"],expected:number,at=30,duration=90):BehaviorProbe=>{
    anim(name,duration,tracks);anim("idle",60,idle);
    scene.stateMachine={name:"Main",inputs:[{name:"play",type:"trigger"}],states:[{name:"idle",animation:"idle"},{name:"active",animation:name}],transitions:[{from:"entry",to:"idle"},{from:"idle",to:"active",condition:{input:"play"}},{from:"active",to:"idle",exitTimeMs:Math.round(frame(duration)*1000/60)}]};
    return {target,property,steps:[{input:"play",advance:frame(at)/60}],expected:[expected],tolerance:property==="x"?.5:.12};
  };
  if(id==="button-press"){
    group("button");
    rect("shadow",0,7,144,60,20,outline,{opacity:.7,parent:"button"});
    rect("face",0,0,144,58,20,primary,{parent:"button",fill:grad(primary,strong,144,58)});
    rect("shine",0,-20,106,3,1.5,"#FFFFFF",{parent:"button",opacity:.26});
    line("arrow","button",35,0,[pt(-7,-9),pt(2,0),pt(-7,9)],"#FFFFFF",4);
    rect("label-long",-16,-5,53,5,2.5,"#FFFFFF",{parent:"button",opacity:.9});
    rect("label-short",-26,7,33,4,2,"#FFFFFF",{parent:"button",opacity:.6});
    return boolean("pressed",[fixed("button","scaleX",1),fixed("button","scaleY",1),fixed("button","y",0)],[fixed("button","scaleX",.94),fixed("button","scaleY",.94),fixed("button","y",4)],"button","scaleX",1,.94,[{target:"face",type:"down",actions:[{input:"pressed",value:true}]},{target:"face",type:"up",actions:[{input:"pressed",value:false}]},{target:"face",type:"exit",actions:[{input:"pressed",value:false}]}]);
  }
  if(id==="favorite-heart"){
    group("heart");
    const points=[pt(0,-23,8),pt(22,-39,16),pt(47,-20,17),pt(37,9,10),pt(0,40,8),pt(-37,9,10),pt(-47,-20,17),pt(-22,-39,16)];
    path("heart-hit","heart",0,0,points,soft,{stroke:{color:strong,thickness:3}});
    path("heart-selected","heart",0,0,points,primary,{fill:grad(primary,strong,94,80),opacity:0});
    path("heart-light","heart",-19,-20,[pt(-8,0,3),pt(-2,-8,4),pt(6,-6,4)],"#FFFFFF",{opacity:0});
    return boolean("liked",[fixed("heart","scaleX",.85),fixed("heart","scaleY",.85),fixed("heart-selected","opacity",0),fixed("heart-light","opacity",0)],[fixed("heart","scaleX",1.1),fixed("heart","scaleY",1.1),fixed("heart-selected","opacity",1),fixed("heart-light","opacity",.75)],"heart","scaleX",.85,1.1,[{target:"heart-hit",type:"click",actions:[{input:"liked",value:"toggle"}]}]);
  }
  if(id==="skeleton-shimmer"){
    rect("card",0,0,172,126,18,bg,{stroke:{color:outline,thickness:2}});
    const slots=[["avatar",-57,-29,32,32,16],["heading",19,-39,88,12,6],["sub",7,-18,63,9,4],["line1",0,12,133,10,5],["line2",-16,33,101,10,5]];
    const tracks:TrackSpec[]=[];
    for(const [i,v] of slots.entries()){
      const [name,x,y,w,h,r]=v as [string,number,number,number,number,number];
      rect(name,x,y,w,h,r,outline);
      rect(name+"Glow",x,y,w,h,r,soft,{opacity:0,fill:grad(soft,primary,w,h)});
      const a=8+i*10;tracks.push(track(name+"Glow","opacity",[[0,0],[a,0],[a+16,.8],[a+32,0],[120,0]]));
    }
    anim("idle",120,tracks,"loop");return;
  }
  if(id==="modal-pop"){
    rect("backdrop",0,0,180,150,18,outline,{opacity:.52});
    rect("backline1",-27,-45,94,8,4,soft,{opacity:.4});rect("backline2",22,47,92,8,4,soft,{opacity:.4});
    group("dialog");
    rect("dialog-shadow",0,8,146,108,18,outline,{parent:"dialog",opacity:.8});
    rect("dialog-panel",0,0,146,108,18,bg,{parent:"dialog",stroke:{color:outline,thickness:2}});
    oval("icon",-45,-28,24,24,primary,{parent:"dialog"});
    line("tick","dialog",-45,-28,[pt(-5,0),pt(-1,4),pt(6,-5)],"#FFFFFF",2.7);
    rect("heading",14,-29,65,8,4,strong,{parent:"dialog"});
    rect("line1",0,-3,109,5,2.5,outline,{parent:"dialog"});rect("line2",-13,10,83,5,2.5,outline,{parent:"dialog"});
    rect("cancel",-31,33,49,18,7,outline,{parent:"dialog"});rect("ok",30,33,50,18,7,primary,{parent:"dialog"});
    return boolean("isOpen",[fixed("dialog","scaleX",.3),fixed("dialog","scaleY",.3),fixed("dialog","opacity",0),fixed("dialog","y",16)],[fixed("dialog","scaleX",1),fixed("dialog","scaleY",1),fixed("dialog","opacity",1),fixed("dialog","y",0)],"dialog","scaleX",.3,1);
  }
  if(id==="notification-bell"){
    group("bell",0,-42);oval("halo",0,0,132,132,soft,{opacity:.62});
    oval("clapper",0,81,22,19,strong,{parent:"bell"});
    path("bell-shell","bell",0,0,[pt(0,0,14),pt(29,13,18),pt(32,48,11),pt(45,68,8),pt(-45,68,8),pt(-32,48,11),pt(-29,13,18)],primary,{fill:grad(primary,strong,90,68)});
    rect("rim",0,69,92,9,4.5,strong,{parent:"bell"});
    oval("cap",0,1,14,12,strong,{parent:"bell"});
    oval("notice",36,-32,23,23,accent,{stroke:{color:bg,thickness:3}});
    const tracks=[track("bell","x",[[0,0],[12,-7],[24,7],[36,7],[48,-4],[60,2],[90,0]]),track("bell","rotation",[[0,0],[12,-12],[24,11],[36,8],[48,-6],[60,3],[90,0]])];
    return trigger("ring",tracks,[fixed("bell","x",0),fixed("bell","rotation",0)],"bell","x",7);
  }
  if(id==="confetti-celebration"){
    group("medal");oval("halo",0,0,92,92,soft,{parent:"medal"});oval("medal-disc",0,0,65,65,strong,{parent:"medal",fill:grad(primary,strong,65,65)});
    line("medal-check","medal",0,0,[pt(-15,0),pt(-4,12),pt(17,-15)],"#FFFFFF",6);
    const tracks=[track("medal","scaleX",[[0,.65],[18,1.13],[30,1.13],[50,1],[90,1]]),track("medal","scaleY",[[0,.65],[18,1.13],[30,1.13],[50,1],[90,1]])];
    const idle=[fixed("medal","scaleX",.65),fixed("medal","scaleY",.65)];
    for(let i=0;i<12;i++){
      const a=(i*30-90)*Math.PI/180,rad=62+(i%3)*10,x=Math.cos(a)*rad,y=Math.sin(a)*rad;
      const key="paper"+i;
      rect(key,0,0,5+(i%2)*3,10,2,[primary,accent,"#FFD18C","#F29AB1"][i%4],{opacity:0,rotation:i*29});
      tracks.push(track(key,"x",[[0,0],[30,x],[72,x*1.14],[90,x*1.14]]),track(key,"y",[[0,0],[30,y],[72,y+23],[90,y+23]]),track(key,"rotation",[[0,i*29],[72,i*29+170],[90,i*29+170]]),track(key,"opacity",[[0,0],[12,1],[45,1],[72,0],[90,0]]));
      idle.push(fixed(key,"opacity",0),fixed(key,"x",0),fixed(key,"y",0));
    }
    return trigger("celebrate",tracks,idle,"medal","scaleX",1.13,24);
  }
  if(id==="weather-sun"){
    group("rays");oval("glow",0,0,150,150,soft,{opacity:.45});
    for(let i=0;i<12;i++){const a=i*Math.PI/6;rect("ray"+i,Math.cos(a)*62,Math.sin(a)*62,17,6,3,primary,{parent:"rays",rotation:i*30});}
    oval("sun-disc",0,0,90,90,primary,{fill:grad("#FFE2A0",strong,90,90)});
    oval("sun-glint",-14,-18,40,22,"#FFFFFF",{opacity:.29,rotation:-32});
    anim("idle",240,[track("rays","rotation",[[0,0],[240,360]],"linear"),track("glow","scaleX",[[0,.92],[120,1.05],[240,.92]]),track("glow","scaleY",[[0,.92],[120,1.05],[240,.92]])],"loop");return;
  }
  if(id==="battery-indicator"){
    rect("case",0,0,142,69,15,bg,{stroke:{color:strong,thickness:4}});
    rect("terminal",77,0,10,26,4,strong);
    const slots=5;
    for(let i=0;i<slots;i++){rect("slot"+i,-48+i*24,0,19,43,5,outline);rect("charge"+i,-48+i*24,0,19,43,5,primary,{fill:grad(primary,strong,19,43),opacity:0});}
    group("meter",-48,48);oval("meter-point",0,0,8,8,accent,{parent:"meter"});rect("meter-track",0,48,104,3,1.5,outline,{z:0});
    const states=Array.from({length:6},(_,i)=>({name:"level"+i,animation:"level"+i}));
    const transitions:NonNullable<StateMachineSpec["transitions"]>=[{from:"entry",to:"level0"}];
    for(let n=0;n<=slots;n++){
      anim("level"+n,60,[fixed("meter","x",-48+n*19.2),...Array.from({length:slots},(_,i)=>fixed("charge"+i,"opacity",i<n?1:0))]);
      if(n<slots)transitions.push({from:"level"+n,to:"level"+(n+1),condition:{input:"progress",op:">=",value:n*20+10}});
      if(n>0)transitions.push({from:"level"+n,to:"level"+(n-1),condition:{input:"progress",op:"<",value:n*20-10}});
    }
    scene.stateMachine={name:"Main",inputs:[{name:"progress",type:"number",initial:0}],states,transitions};
    return {target:"meter",property:"x",steps:[{input:"progress",value:50,advance:.5},{input:"progress",value:100,advance:.5},{input:"progress",value:0,advance:.5}],expected:[9.6,48,-48]};
  }
  if(id==="chart-bars"){
    rect("card",0,0,175,142,17,bg,{stroke:{color:outline,thickness:2}});
    for(let i=0;i<3;i++)rect("grid"+i,0,-33+i*31,139,1.2,.6,outline,{opacity:.5});
    rect("baseline",0,46,139,2,1,outline);
    const tracks:TrackSpec[]=[],idle:TrackSpec[]=[];
    for(const [i,h] of [31,57,43,76].entries()){
      const key="bar"+i;group(key,-51+i*34,45);
      rect(key+"fill",0,-h/2,23,h,6,i===3?accent:primary,{parent:key,fill:grad(i===3?accent:primary,strong,23,h)});
      tracks.push(track(key,"scaleY",[[0,.04],[12+i*6,.04],[38+i*6,1],[90,1]]));
      idle.push(fixed(key,"scaleY",.04));
    }
    return trigger("grow",tracks,idle,"bar0","scaleY",1,48);
  }
  if(id==="logo-reveal"){
    group("symbol");const points=[pt(0,-49,10),pt(44,-24,11),pt(44,24,11),pt(0,49,10),pt(-44,24,11),pt(-44,-24,11)];
    path("mark","symbol",0,0,points,primary,{fill:grad(primary,strong,88,98)});
    path("ribbonA","symbol",0,0,[pt(-22,12,4),pt(-4,-24,5),pt(15,-24,4),pt(-5,12,4)],"#FFFFFF");
    path("ribbonB","symbol",0,0,[pt(-5,12,4),pt(15,-24,4),pt(25,-5,4),pt(5,30,4)],soft);
    rect("wordmark",-8,65,70,5,2.5,strong);rect("tagline",0,77,43,3,1.5,outline);
    const tracks=[track("symbol","scaleX",[[0,.3],[24,1.08],[36,1.08],[58,1],[90,1]]),track("symbol","scaleY",[[0,.3],[24,1.08],[36,1.08],[58,1],[90,1]]),track("symbol","rotation",[[0,-24],[30,3],[58,0],[90,0]]),track("symbol","opacity",[[0,.2],[30,1],[90,1]]),track("wordmark","opacity",[[0,0],[30,0],[58,1],[90,1]]),track("tagline","opacity",[[0,0],[45,0],[72,1],[90,1]])];
    return trigger("reveal",tracks,[fixed("symbol","scaleX",.3),fixed("symbol","scaleY",.3),fixed("symbol","rotation",-24),fixed("symbol","opacity",.2),fixed("wordmark","opacity",0),fixed("tagline","opacity",0)],"symbol","scaleX",1.08);
  }
  const exhaustive:never=id;throw Error("Unknown template: "+exhaustive);
}
