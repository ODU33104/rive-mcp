// rive-mcp by ODU33104. Original vector templates; see LICENSE and AGENTS.md.
import type { SceneSpec, ShapeSpec, TrackSpec, AnimationSpec, StateMachineSpec, ListenerSpec } from "./rivWriter.js";
import type { BehaviorProbe } from "./templates.js";
import { buildMascotIdle } from "./mascotTemplate.js";
export const moreTemplateIds=["button-press","favorite-heart","skeleton-shimmer","modal-pop","notification-bell","confetti-celebration","weather-sun","battery-indicator","chart-bars","logo-reveal","progress-bar","fade-slide","card-flip","accordion-expand","tab-indicator","weather-rain","speedometer","mascot-happy","mascot-blink","floating-particles","play-pause","menu-close","lock-unlock","chat-typing","audio-equalizer","radar-scan","download-complete","upload-launch","shopping-cart","toast-notification"] as const;
type Id=typeof moreTemplateIds[number];
type Point=NonNullable<ShapeSpec["points"]>[number];
export function buildMoreTemplate(id:Id,scene:SceneSpec,p:Record<string,string>,speed:number,theme:"light"|"dark"):BehaviorProbe|undefined{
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
  if(id==="progress-bar"||id==="speedometer"){
    const meter=id==="speedometer";
    if(meter){
      oval("dial",0,0,156,156,bg,{stroke:{color:outline,thickness:3}});
      for(let i=0;i<=10;i++){
        const a=(-135+i*27)*Math.PI/180;
        rect("tick"+i,Math.sin(a)*63,-Math.cos(a)*63,3,i%5===0?13:7,1.5,i>=8?accent:outline,{rotation:-135+i*27});
      }
      group("needle");
      path("needle-body","needle",0,0,[pt(-4,9,2),pt(0,-52,2),pt(4,9,2)],strong,{fill:grad(primary,strong,8,61)});
      oval("hub",0,0,17,17,primary,{stroke:{color:bg,thickness:3}});
      rect("caption",0,36,35,5,2.5,outline);
    }else{
      rect("bar-bg",0,0,172,30,15,bg,{stroke:{color:outline,thickness:2}});
      rect("track",0,0,160,18,9,outline);
      group("fill",-80,0);
      rect("fill-body",80,0,160,18,9,primary,{parent:"fill",fill:grad(primary,strong,160,18)});
      rect("fill-glint",80,-5,150,2,1,"#FFFFFF",{parent:"fill",opacity:.3});
      group("cap",-80,0);oval("handle",0,0,13,13,accent,{parent:"cap",stroke:{color:bg,thickness:2}});
      for(let i=0;i<5;i++)rect("tick"+i,-80+i*40,24,2,5,1,outline);
    }
    const levels=Array.from({length:11},(_,i)=>i*10);
    const transitions:NonNullable<StateMachineSpec["transitions"]>=[{from:"entry",to:"level0"}];
    for(const [i,n] of levels.entries()){
      anim("level"+n,60,meter?[fixed("needle","rotation",-135+270*n/100)]:[fixed("fill","scaleX",Math.max(.001,n/100)),fixed("cap","x",-80+160*n/100)]);
      if(i<10)transitions.push({from:"level"+n,to:"level"+levels[i+1],condition:{input:"progress",op:">=",value:n+5}});
      if(i>0)transitions.push({from:"level"+n,to:"level"+levels[i-1],condition:{input:"progress",op:"<",value:n-5}});
    }
    scene.stateMachine={name:"Main",inputs:[{name:"progress",type:"number",initial:0}],states:levels.map(n=>({name:"level"+n,animation:"level"+n})),transitions};
    return {target:meter?"needle":"fill",property:meter?"rotation":"scaleX",steps:[{input:"progress",value:50,advance:.5},{input:"progress",value:100,advance:.5},{input:"progress",value:0,advance:.5}],expected:meter?[0,135*Math.PI/180,-135*Math.PI/180]:[.5,1,.001],tolerance:meter?.03:.025};
  }
  if(id==="fade-slide"){
    rect("screen",0,0,164,147,18,bg,{stroke:{color:outline,thickness:2}});
    rect("toolbar",0,-50,128,12,6,outline);rect("line",0,43,118,5,2.5,outline);
    group("card");
    rect("card-shadow",0,5,138,65,14,outline,{parent:"card",opacity:.6});
    rect("card-face",0,0,138,65,14,primary,{parent:"card",fill:grad(primary,strong,138,65)});
    oval("icon",-44,0,25,25,soft,{parent:"card"});
    rect("title",13,-9,56,6,3,"#FFFFFF",{parent:"card"});rect("sub",4,7,37,4,2,"#FFFFFF",{parent:"card",opacity:.65});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:frame(f),value,...(easing?{easing}:{})}))
    });
    // Couple horizontal scale and position so fading can begin without crossing the screen edge.
    const onTracks:TrackSpec[]=[
      motion("card","x",[[0,-27],[3,-29,"ease-out"],[6,-12,"emphasized-decel"],[12,4,"smooth"],[15,-1.5,"ease-out"],[18,0,"ease-in-out"]]),
      motion("card","scaleX",[[0,.70],[3,.66,"ease-out"],[6,.91,"emphasized-decel"],[12,1.03,"smooth"],[15,.99,"ease-out"],[18,1,"ease-in-out"]]),
      motion("card","scaleY",[[0,.96],[3,.91,"ease-out"],[9,1.015,"ease-out"],[15,.99,"ease-out"],[18,1,"ease-in-out"]]),
      motion("card","opacity",[[0,0],[3,.45,"ease-out"],[6,.80,"emphasized-decel"],[12,1,"ease-out"],[18,1,"hold"]]),
      motion("card-shadow","y",[[0,4],[3,2,"ease-out"],[9,3,"ease-in"],[12,4.5,"ease-out"],[18,4,"ease-in-out"]]),
      motion("card-shadow","opacity",[[0,.6],[3,.28,"ease-out"],[9,.44,"ease-in"],[15,.65,"ease-out"],[18,.6,"ease-in-out"]]),
      motion("card-face","scaleY",[[0,1],[3,.985,"ease-out"],[12,1,"ease-out-back"],[18,1,"hold"]]),
      motion("icon","scaleX",[[0,.78],[3,.84,"ease-out"],[9,.95,"ease-out"],[15,1,"ease-out-back"],[18,1,"hold"]]),
      motion("icon","scaleY",[[0,.78],[3,.84,"ease-out"],[9,1.045,"ease-out"],[18,1,"ease-in-out"]]),
      motion("icon","opacity",[[0,0],[3,.3,"ease-out"],[9,1,"emphasized-decel"],[18,1,"hold"]]),
      motion("icon","x",[[0,-46],[3,-46,"hold"],[12,-43.5,"ease-out"],[18,-44,"ease-in-out"]]),
      motion("title","opacity",[[0,0],[3,0,"hold"],[6,.55,"ease-out"],[12,1,"emphasized-decel"],[18,1,"hold"]]),
      motion("title","x",[[0,8],[3,8,"hold"],[12,14,"ease-out"],[18,13,"ease-in-out"]]),
      motion("sub","opacity",[[0,0],[6,0,"hold"],[12,.45,"ease-out"],[15,.65,"ease-out"],[18,.65,"hold"]]),
      motion("sub","x",[[0,0],[6,0,"hold"],[15,4.8,"ease-out"],[18,4,"ease-in-out"]]),
      motion("toolbar","opacity",[[0,1],[3,.88,"ease-out"],[9,1,"ease-in-out"]])
    ];
    const offTracks:TrackSpec[]=[
      motion("card","x",[[0,0],[3,4,"ease-out"],[9,-8,"emphasized-accel"],[15,-20,"ease-in"],[18,-27,"ease-out"]]),
      motion("card","scaleX",[[0,1],[3,1.03,"ease-out"],[9,.94,"emphasized-accel"],[15,.78,"ease-in"],[18,.70,"ease-out"]]),
      motion("card","scaleY",[[0,1],[3,.95,"ease-out"],[9,.985,"ease-in"],[15,.96,"ease-out"],[18,.96,"hold"]]),
      motion("card","opacity",[[0,1],[3,.98,"ease-out"],[9,.65,"ease-in"],[15,.08,"emphasized-accel"],[18,0,"ease-out"]]),
      motion("card-shadow","y",[[0,4],[3,4.8,"ease-out"],[9,2.5,"ease-in"],[18,4,"ease-out"]]),
      motion("card-shadow","opacity",[[0,.6],[3,.65,"ease-out"],[9,.35,"ease-in"],[18,.6,"ease-out"]]),
      motion("card-face","scaleY",[[0,1],[3,.985,"ease-in"],[12,1,"ease-out"],[18,1,"hold"]]),
      motion("icon","scaleX",[[0,1],[3,1,"hold"],[12,.78,"ease-in"],[18,.78,"hold"]]),
      motion("icon","scaleY",[[0,1],[3,1,"hold"],[12,.78,"ease-in"],[18,.78,"hold"]]),
      motion("icon","opacity",[[0,1],[3,1,"hold"],[12,0,"emphasized-accel"],[18,0,"hold"]]),
      motion("icon","x",[[0,-44],[3,-43.5,"ease-out"],[12,-46,"ease-in"],[18,-46,"hold"]]),
      motion("title","opacity",[[0,1],[3,.82,"ease-in"],[9,0,"emphasized-accel"],[18,0,"hold"]]),
      motion("title","x",[[0,13],[3,14,"ease-out"],[12,8,"ease-in"],[18,8,"hold"]]),
      motion("sub","opacity",[[0,.65],[3,.35,"ease-in"],[6,0,"emphasized-accel"],[18,0,"hold"]]),
      motion("sub","x",[[0,4],[3,3,"ease-in"],[9,0,"ease-in"],[18,0,"hold"]]),
      motion("toolbar","opacity",[[0,1],[3,.90,"ease-out"],[12,1,"ease-in-out"]])
    ];
    anim("idle",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[0].value}]})));
    anim("on",18,onTracks);
    anim("off",18,offTracks);
    const mix=Math.round(25/speed);
    scene.stateMachine={name:"Main",inputs:[{name:"isOpen",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",durationMs:mix,condition:{input:"isOpen",value:true}},
        {from:"off",to:"on",durationMs:mix,condition:{input:"isOpen",value:true}},
        {from:"on",to:"off",durationMs:mix,condition:{input:"isOpen",value:false}}
      ]};
    const advance=Math.max(.45/speed,(frame(18)+3)/60);
    return {target:"card",property:"x",steps:[{input:"isOpen",value:true,advance},{input:"isOpen",value:false,advance},{input:"isOpen",value:true,advance}],expected:[0,-27,0],tolerance:0.025};
  }
  if(id==="card-flip"){
    group("card");
    rect("shadow",0,7,132,151,19,outline,{parent:"card",opacity:.55});
    rect("base",0,0,132,151,19,bg,{parent:"card",stroke:{color:outline,thickness:2}});
    group("front",0,0,"card");group("back",0,0,"card",{opacity:0});
    rect("front-top",0,-27,110,76,13,primary,{parent:"front",fill:grad(primary,strong,110,76)});
    oval("front-orb",0,-27,36,36,soft,{parent:"front"});
    rect("front-title",-20,30,70,7,3.5,strong,{parent:"front"});rect("front-sub",-30,46,49,5,2.5,outline,{parent:"front"});
    rect("back-top",0,-27,110,76,13,accent,{parent:"back"});
    line("back-check","back",0,-27,[pt(-16,0),pt(-5,12),pt(18,-14)],"#FFFFFF",6);
    for(let i=0;i<3;i++)rect("back-line"+i,-8*i,25+i*12,87-i*16,5,2.5,strong,{parent:"back"});
    const tracks=[track("card","scaleX",[[0,1],[24,.04],[48,1],[66,1],[90,1]]),track("front","opacity",[[0,1],[21,1],[24,0],[90,0]],"linear"),track("back","opacity",[[0,0],[21,0],[24,1],[90,1]],"linear")];
    return trigger("flip",tracks,[fixed("card","scaleX",1),fixed("front","opacity",1),fixed("back","opacity",0)],"card","scaleX",.04,24);
  }
  if(id==="accordion-expand"){
    rect("base",0,-45,160,35,11,bg,{stroke:{color:outline,thickness:2}});
    rect("head-line",-28,-45,70,6,3,strong);
    group("chevron",59,-45);line("chevron-mark","chevron",0,0,[pt(-6,-3),pt(0,3),pt(6,-3)],strong,3);
    group("content",0,-22);
    rect("content-bg",0,46,160,92,12,bg,{parent:"content",stroke:{color:outline,thickness:2}});
    for(let i=0;i<3;i++){oval("bullet"+i,-61,18+i*25,8,8,primary,{parent:"content"});rect("text"+i,-3+i*3,18+i*25,99-i*6,6,3,outline,{parent:"content"});}
    return boolean("isOpen",[fixed("content","scaleY",.02),fixed("content","opacity",0),fixed("chevron","rotation",0)],[fixed("content","scaleY",1),fixed("content","opacity",1),fixed("chevron","rotation",180)],"content","scaleY",.02,1);
  }
  if(id==="tab-indicator"){
    rect("tabs",0,0,170,52,17,bg,{stroke:{color:outline,thickness:2}});
    group("indicator",-41,0);
    // Separate the indicator and glyphs vertically so their paths never intersect.
    const glyphInk=theme==="dark"?"#F1F5F9":"#253047";
    rect("selected",0,17,76,6,3,primary,{parent:"indicator",fill:grad(primary,strong,76,6)});
    line("first-icon","root",-52,-5,[pt(-5,-5),pt(5,-5),pt(5,5),pt(-5,5),pt(-5,-5)],glyphInk,2.5);
    rect("first-label",-30,-5,24,5,2.5,glyphInk);
    oval("second-icon",29,-5,12,12,glyphInk,{opacity:.80});
    rect("second-label",49,-5,24,5,2.5,glyphInk,{opacity:.80});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:frame(f),value,...(easing?{easing}:{})}))
    });
    anim("idle",1,[
      motion("indicator","x",[[0,-41]]),
      motion("indicator","scaleX",[[0,1]]),
      motion("indicator","scaleY",[[0,1]]),
      motion("first-icon","opacity",[[0,1]]),
      motion("first-label","opacity",[[0,1]]),
      motion("second-icon","opacity",[[0,.80]]),
      motion("second-label","opacity",[[0,.80]]),
      motion("first-icon","scaleX",[[0,1]]),
      motion("first-icon","scaleY",[[0,1]]),
      motion("second-icon","scaleX",[[0,1]]),
      motion("second-icon","scaleY",[[0,1]]),
      motion("first-label","scaleX",[[0,1]]),
      motion("second-label","scaleX",[[0,1]]),
      motion("first-icon","y",[[0,-5]]),
      motion("first-label","y",[[0,-5]]),
      motion("second-icon","y",[[0,-5]]),
      motion("second-label","y",[[0,-5]])
    ]);
    const slide=(name:string,toSecond:boolean)=>{
      const d=toSecond?1:-1;
      const incoming=toSecond?"second":"first";
      const outgoing=toSecond?"first":"second";
      // Stretch only near the center so the indicator cannot cross the rail edge.
      anim(name,21,[
        motion("indicator","x",[[0,-41*d],[3,-43*d,"ease-out"],[6,-31*d,"ease-in"],[12,25*d,toSecond?"smooth":"emphasized-decel"],[15,44*d,"ease-out"],[18,39.5*d,"ease-out"],[21,41*d,"ease-in-out"]]),
        motion("indicator","scaleX",[[0,1],[3,.86,"ease-out"],[6,1.08,"ease-in"],[9,1.27,"ease-out"],[12,1.14,"ease-in-out"],[15,.91,"ease-out"],[18,1,"ease-out"],[21,1,"hold"]]),
        motion("indicator","scaleY",[[0,1],[3,1.08,"ease-out"],[9,.82,"ease-in-out"],[15,1.12,"ease-out"],[18,.96,"ease-out"],[21,1,"ease-in-out"]]),
        motion(outgoing+"-icon","opacity",[[0,1],[3,.94,"ease-out"],[9,.80,"emphasized-accel"],[21,.80,"hold"]]),
        motion(outgoing+"-label","opacity",[[0,1],[3,1,"hold"],[6,.94,"ease-out"],[12,.80,"emphasized-accel"],[21,.80,"hold"]]),
        motion(incoming+"-icon","opacity",[[0,.80],[9,.80,"hold"],[15,1,"emphasized-decel"],[21,1,"hold"]]),
        motion(incoming+"-label","opacity",[[0,.80],[12,.80,"hold"],[18,1,"emphasized-decel"],[21,1,"hold"]]),
        motion(outgoing+"-icon","scaleX",[[0,1],[3,.85,"ease-out"],[12,1,"ease-out-back"],[21,1,"hold"]]),
        motion(outgoing+"-icon","scaleY",[[0,1],[3,.85,"ease-out"],[12,1,"ease-out-back"],[21,1,"hold"]]),
        motion(incoming+"-icon","scaleX",[[0,1],[6,1,"hold"],[9,.88,"ease-in"],[15,1.16,"ease-out"],[21,1,"ease-in-out"]]),
        motion(incoming+"-icon","scaleY",[[0,1],[6,1,"hold"],[9,.88,"ease-in"],[15,1.16,"ease-out"],[21,1,"ease-in-out"]]),
        motion(outgoing+"-label","scaleX",[[0,1],[3,1,"hold"],[6,.88,"ease-out"],[15,1,"ease-out"],[21,1,"hold"]]),
        motion(incoming+"-label","scaleX",[[0,1],[9,1,"hold"],[12,.90,"ease-in"],[18,1.09,"ease-out"],[21,1,"ease-in-out"]]),
        motion(outgoing+"-icon","y",[[0,-5],[3,-1.8,"ease-out"],[9,-2.5,"ease-in-out"],[15,-5,"ease-out"],[21,-5,"hold"]]),
        motion(outgoing+"-label","y",[[0,-5],[3,-5,"hold"],[6,-2.8,"ease-out"],[12,-3.5,"ease-in-out"],[18,-5,"ease-out"],[21,-5,"hold"]]),
        motion(incoming+"-icon","y",[[0,-5],[6,-5,"hold"],[9,-1.5,"ease-in"],[15,-9,"ease-out"],[21,-5,"ease-in-out"]]),
        motion(incoming+"-label","y",[[0,-5],[9,-5,"hold"],[12,-2.5,"ease-in"],[18,-8,"ease-out"],[21,-5,"ease-in-out"]])
      ]);
    };
    slide("on",true);slide("off",false);
    const mix=Math.round(25/speed);
    scene.stateMachine={name:"Main",inputs:[{name:"isSecond",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",durationMs:mix,condition:{input:"isSecond",value:true}},
        {from:"off",to:"on",durationMs:mix,condition:{input:"isSecond",value:true}},
        {from:"on",to:"off",durationMs:mix,condition:{input:"isSecond",value:false}}
      ]};
    const advance=Math.max(.45/speed,(frame(21)+3)/60);
    return {target:"indicator",property:"x",steps:[{input:"isSecond",value:true,advance},{input:"isSecond",value:false,advance},{input:"isSecond",value:true,advance}],expected:[41,-41,41],tolerance:0.025};
  }
  if(id==="weather-rain"){
    group("cloud",0,-24);
    oval("cloud-left",-37,0,56,47,soft,{parent:"cloud"});
    oval("cloud-crown",-9,-17,70,70,soft,{parent:"cloud"});
    oval("cloud-right",34,-3,65,52,primary,{parent:"cloud",fill:grad(soft,primary,65,52)});
    rect("cloud-base",0,12,128,28,14,primary,{parent:"cloud",fill:grad(soft,primary,128,28)});
    const tracks:TrackSpec[]=[track("cloud","y",[[0,-24],[90,-28],[180,-24]])];
    for(let i=0;i<5;i++){
      const key="drop"+i,x=-48+i*24,offset=6+i*15;
      rect(key,x,14,5,18,2.5,i%2?accent:primary,{rotation:18,opacity:0});
      tracks.push(track(key,"y",[[0,14],[offset,14],[offset+48,74],[offset+52,74],[180,14]],"linear"),track(key,"opacity",[[0,0],[offset,0],[offset+9,.9],[offset+39,.9],[offset+52,0],[180,0]]));
    }
    anim("idle",180,tracks,"loop");return;
  }
  if(id==="mascot-happy"||id==="mascot-blink"){
    buildMascotIdle(scene,p,speed,theme);
    // Reuse the designed character, not the same animation. Return to neutral.
    animations.length=0;
    const neutral=[fixed("mascot","y",5),fixed("head","scaleX",1),fixed("head","scaleY",1),fixed("head","rotation",0),fixed("tail","rotation",0),fixed("earL","rotation",0),fixed("earR","rotation",0),fixed("eyesL","scaleY",1),fixed("eyesR","scaleY",1)];
    if(id==="mascot-blink"){
      const eyes=["eyesL","eyesR"].map(key=>track(key,"scaleY",[[0,1],[12,.075],[24,.075],[36,1],[60,1]]));
      return trigger("blink",eyes,neutral,"eyesL","scaleY",.075,18,60);
    }
    oval("happy-mouth",0,24,14,10,"#503347",{parent:"head",opacity:0});
    oval("happy-tongue",0,26,8,4,"#F5A0A2",{parent:"head",opacity:0});
    neutral.push(fixed("happy-mouth","opacity",0),fixed("happy-tongue","opacity",0));
    const tracks=[track("mascot","y",[[0,5],[12,8],[27,-14],[39,-14],[57,5],[72,5],[108,5]]),track("head","scaleX",[[0,1],[24,1.06],[44,1.06],[72,1],[108,1]]),track("head","scaleY",[[0,1],[24,1.06],[44,1.06],[72,1],[108,1]]),track("tail","rotation",[[0,0],[18,-14],[36,12],[54,-11],[72,8],[108,0]]),track("earL","rotation",[[0,0],[27,-8],[54,4],[108,0]]),track("earR","rotation",[[0,0],[27,8],[54,-4],[108,0]]),...["eyesL","eyesR"].map(key=>track(key,"scaleY",[[0,1],[18,.3],[54,.3],[78,1],[108,1]])),...["happy-mouth","happy-tongue"].map(key=>track(key,"opacity",[[0,0],[18,1],[60,1],[90,0],[108,0]]))];
    return trigger("happy",tracks,neutral,"mascot","y",-14,33,108);
  }
  if(id==="floating-particles"){
    oval("atmosphere",0,0,152,152,soft,{opacity:.12});
    const tracks:TrackSpec[]=[];
    for(let i=0;i<9;i++){
      const key="particle"+i,a=i*2.39996323,rad=25+(i%3)*22,x=Math.cos(a)*rad,y=Math.sin(a)*rad;
      const color=[primary,accent,soft][i%3];
      oval(key,x,y,5+(i%4)*2,5+(i%4)*2,color,{opacity:.65});
      const dx=Math.cos(a+.8)*13,dy=Math.sin(a+.8)*13;
      tracks.push(track(key,"x",[[0,x],[90,x+dx],[180,x],[270,x-dx],[360,x]]),track(key,"y",[[0,y],[90,y+dy],[180,y],[270,y-dy],[360,y]]),track(key,"opacity",[[0,.65],[90,.3+(i%3)*.2],[180,.85],[270,.4],[360,.65]]));
    }
    anim("idle",360,tracks,"loop");return;
  }
  if(id==="play-pause"){
    oval("button-shadow",0,7,108,108,outline,{opacity:.58});
    oval("button-face",0,0,108,108,primary,{fill:grad(primary,strong,108,108)});
    group("play");group("pause",0,0,"root",{opacity:0,scaleX:.55,scaleY:.55});
    path("triangle","play",3,0,[pt(-18,-27,5),pt(26,0,5),pt(-18,27,5)],"#FFFFFF");
    for(const x of [-12,12])rect("pause"+x,x,0,12,45,5,"#FFFFFF",{parent:"pause"});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:frame(f),value,...(easing?{easing}:{})}))
    });
    // Finish the outgoing glyph before revealing the incoming glyph.
    const onTracks:TrackSpec[]=[
      motion("button-face","scaleX",[[0,1],[3,.92,"ease-out"],[6,.97,"ease-in"],[12,1.045,"ease-out"],[18,.99,"ease-out"],[21,1,"ease-in-out"]]),
      motion("button-face","scaleY",[[0,1],[3,.90,"ease-out"],[6,.96,"ease-in"],[12,1.045,"ease-out"],[18,.99,"ease-out"],[21,1,"ease-in-out"]]),
      motion("button-shadow","y",[[0,7],[3,3,"ease-out"],[6,3,"hold"],[15,9.5,"ease-out"],[21,7,"ease-in-out"]]),
      motion("button-shadow","opacity",[[0,.58],[3,.76,"ease-out"],[6,.76,"hold"],[15,.43,"ease-out"],[21,.58,"ease-in-out"]]),
      motion("play","opacity",[[0,1],[3,.90,"ease-in"],[6,0,"ease-out"],[21,0,"hold"]]),
      motion("play","scaleX",[[0,1],[3,1.045,"ease-out"],[6,.55,"emphasized-accel"],[21,.55,"hold"]]),
      motion("play","scaleY",[[0,1],[3,.92,"ease-out"],[6,.72,"ease-in"],[21,.72,"hold"]]),
      motion("triangle","rotation",[[0,0],[3,-7,"ease-out"],[6,6,"ease-in"],[12,0,"ease-out"]]),
      motion("pause","opacity",[[0,0],[6,0,"hold"],[9,.90,"emphasized-decel"],[12,1,"ease-out"],[21,1,"hold"]]),
      motion("pause","scaleX",[[0,.55],[6,.55,"hold"],[9,.78,"ease-out"],[15,1.07,"ease-out"],[21,1,"ease-in-out"]]),
      motion("pause","scaleY",[[0,.55],[6,.55,"hold"],[9,.90,"emphasized-decel"],[15,1.035,"ease-out"],[21,1,"ease-in-out"]]),
      motion("pause-12","scaleY",[[0,.86],[6,.86,"hold"],[12,1.12,"ease-out"],[18,1,"ease-in-out"]]),
      motion("pause12","scaleY",[[0,.86],[9,.86,"hold"],[15,1.12,"ease-out"],[21,1,"ease-in-out"]]),
      motion("pause-12","x",[[0,-12],[6,-12,"hold"],[12,-14,"ease-out"],[18,-12,"ease-in-out"]]),
      motion("pause12","x",[[0,12],[9,12,"hold"],[15,14,"ease-out"],[21,12,"ease-in-out"]])
    ];
    const offTracks:TrackSpec[]=[
      motion("button-face","scaleX",[[0,1],[3,.94,"ease-out"],[9,1.035,"emphasized-decel"],[15,.99,"ease-out"],[18,1,"ease-in-out"]]),
      motion("button-face","scaleY",[[0,1],[3,.91,"ease-out"],[9,1.035,"emphasized-decel"],[15,.99,"ease-out"],[18,1,"ease-in-out"]]),
      motion("button-shadow","y",[[0,7],[3,3.5,"ease-out"],[12,9,"ease-out"],[18,7,"ease-in-out"]]),
      motion("button-shadow","opacity",[[0,.58],[3,.72,"ease-out"],[12,.46,"ease-in"],[18,.58,"ease-out"]]),
      motion("play","opacity",[[0,0],[6,0,"hold"],[9,.95,"emphasized-decel"],[12,1,"ease-out"],[18,1,"hold"]]),
      motion("play","scaleX",[[0,.55],[6,.55,"hold"],[9,.86,"ease-out"],[12,1.065,"ease-out"],[18,1,"ease-in-out"]]),
      motion("play","scaleY",[[0,.72],[6,.72,"hold"],[9,.96,"ease-out"],[12,1.035,"ease-out"],[18,1,"ease-in-out"]]),
      motion("triangle","rotation",[[0,0],[6,0,"hold"],[9,-8,"ease-out"],[12,3,"ease-out"],[18,0,"ease-in-out"]]),
      motion("pause","opacity",[[0,1],[3,.94,"ease-in"],[6,0,"ease-out"],[18,0,"hold"]]),
      motion("pause","scaleX",[[0,1],[3,1.055,"ease-out"],[6,.55,"emphasized-accel"],[18,.55,"hold"]]),
      motion("pause","scaleY",[[0,1],[3,.92,"ease-out"],[6,.55,"ease-in"],[18,.55,"hold"]]),
      motion("pause-12","scaleY",[[0,1],[3,1.08,"ease-out"],[6,.86,"ease-in"],[18,.86,"hold"]]),
      motion("pause12","scaleY",[[0,1],[3,.96,"ease-in"],[9,.86,"ease-out"],[18,.86,"hold"]]),
      motion("pause-12","x",[[0,-12],[3,-10,"ease-out"],[9,-12,"ease-in-out"]]),
      motion("pause12","x",[[0,12],[3,12,"hold"],[6,10,"ease-out"],[12,12,"ease-in-out"]])
    ];
    anim("idle",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[0].value}]})));
    anim("on",21,onTracks);
    anim("off",18,offTracks);
    anim("on-rest",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[t.keyframes.length-1].value}]})));
    // Mixing opposite glyphs would reintroduce overlap even with disjoint opacity curves.
    scene.stateMachine={name:"Main",inputs:[{name:"isPlaying",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"},{name:"on-rest",animation:"on-rest"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",condition:{input:"isPlaying",value:true}},
        {from:"on",to:"on-rest",exitTimeMs:Math.floor(frame(21)*1000/60)},
        {from:"on-rest",to:"off",condition:{input:"isPlaying",value:false}},
        {from:"off",to:"idle",exitTimeMs:Math.floor(frame(18)*1000/60)}
      ],listeners:[{target:"button-face",type:"click",actions:[{input:"isPlaying",value:"toggle"}]}]};
    const advance=Math.max(.45/speed,(frame(21)+3)/60);
    return {target:"pause",property:"scaleX",steps:[{input:"isPlaying",value:true,advance},{input:"isPlaying",value:false,advance},{input:"isPlaying",value:true,advance}],expected:[1,.55,1],tolerance:0.025};
  }
  if(id==="menu-close"){
    rect("face",0,0,110,110,26,bg,{stroke:{color:outline,thickness:2}});
    group("top",0,-20);group("bottom",0,20);
    rect("upper",0,0,64,7,3.5,strong,{parent:"top"});
    rect("middle",0,0,64,7,3.5,primary);
    rect("lower",0,0,64,7,3.5,strong,{parent:"bottom"});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:frame(f),value,...(easing?{easing}:{})}))
    });
    // Keep one full diagonal visible while the shorter arm crosses its center.
    const onY:MotionKey[]=[[0,-20],[3,-23,"ease-out"],[6,-12,"ease-in"],[9,0,"emphasized-decel"],[21,0,"hold"]];
    const onRotation:MotionKey[]=[[0,0],[3,-2,"ease-out"],[6,12,"ease-in"],[9,35,"smooth"],[12,48,"ease-out"],[18,44,"ease-in-out"],[21,45,"ease-out"]];
    const onLength:MotionKey[]=[[0,1],[3,.93,"ease-out"],[9,1,"ease-out"],[15,1.045,"ease-out"],[21,1,"ease-in-out"]];
    const onBottomY:MotionKey[]=[[0,20],[3,23,"ease-out"],[6,20,"ease-in"],[9,12,"smooth"],[12,0,"emphasized-decel"],[21,0,"hold"]];
    const onBottomRotation:MotionKey[]=[[0,0],[6,0,"hold"],[9,-12,"ease-in"],[12,-36,"smooth"],[15,-49,"ease-out"],[18,-44,"ease-out"],[21,-45,"ease-in-out"]];
    const onBottomLength:MotionKey[]=[[0,1],[3,.92,"ease-out"],[6,.72,"ease-in"],[9,.42,"ease-out"],[12,.65,"ease-in"],[15,1.045,"ease-out"],[21,1,"ease-in-out"]];
    const offY:MotionKey[]=[[0,0],[9,0,"hold"],[12,-11,"ease-in"],[15,-22.5,"emphasized-decel"],[21,-20,"ease-in-out"]];
    const offRotation:MotionKey[]=[[0,45],[3,49,"ease-out"],[6,42,"ease-in"],[9,34,"smooth"],[12,18,"ease-in"],[15,-2,"ease-out"],[21,0,"ease-in-out"]];
    const offLength:MotionKey[]=[[0,1],[3,1.02,"ease-out"],[9,1,"ease-in-out"],[15,1.035,"ease-out"],[21,1,"ease-in-out"]];
    const offBottomY:MotionKey[]=[[0,0],[3,0,"hold"],[6,5,"ease-in"],[9,14,"smooth"],[12,21,"ease-out"],[15,22.5,"ease-out"],[21,20,"ease-in-out"]];
    const offBottomRotation:MotionKey[]=[[0,-45],[3,-42,"ease-out"],[6,-32,"ease-in"],[9,-12,"smooth"],[12,0,"ease-out"],[15,2,"ease-out"],[21,0,"ease-in-out"]];
    const offBottomLength:MotionKey[]=[[0,1],[3,.92,"ease-out"],[6,.60,"ease-in"],[9,.42,"ease-out"],[12,.72,"ease-out"],[15,1.035,"ease-out"],[21,1,"ease-in-out"]];
    const onTracks:TrackSpec[]=[
      motion("top","y",onY),
      motion("bottom","y",onBottomY),
      motion("top","rotation",onRotation),
      motion("bottom","rotation",onBottomRotation),
      motion("upper","scaleX",onLength),
      motion("lower","scaleX",onBottomLength),
      motion("middle","scaleX",[[0,1],[3,.78,"ease-in"],[6,.05,"emphasized-accel"],[21,.05,"hold"]]),
      motion("middle","scaleY",[[0,1],[3,.76,"ease-out"],[6,.45,"ease-in"],[21,.45,"hold"]]),
      motion("middle","opacity",[[0,1],[3,.30,"ease-out"],[6,0,"ease-in"],[21,0,"hold"]]),
      motion("face","scaleX",[[0,1],[3,.96,"ease-out"],[9,1,"ease-in"],[15,1.025,"ease-out"],[21,1,"ease-in-out"]]),
      motion("face","scaleY",[[0,1],[3,.95,"ease-out"],[9,1,"ease-in"],[15,1.025,"ease-out"],[21,1,"ease-in-out"]])
    ];
    const offTracks:TrackSpec[]=[
      motion("top","y",offY),
      motion("bottom","y",offBottomY),
      motion("top","rotation",offRotation),
      motion("bottom","rotation",offBottomRotation),
      motion("upper","scaleX",offLength),
      motion("lower","scaleX",offBottomLength),
      motion("middle","scaleX",[[0,.05],[12,.05,"hold"],[18,1.035,"emphasized-decel"],[21,1,"ease-in-out"]]),
      motion("middle","scaleY",[[0,.45],[12,.45,"hold"],[18,1.065,"ease-out"],[21,1,"ease-in-out"]]),
      motion("middle","opacity",[[0,0],[12,0,"hold"],[15,.75,"ease-out"],[18,1,"emphasized-decel"],[21,1,"hold"]]),
      motion("face","scaleX",[[0,1],[3,.97,"ease-out"],[12,1,"ease-in"],[18,1.02,"ease-out"],[21,1,"ease-in-out"]]),
      motion("face","scaleY",[[0,1],[3,.96,"ease-out"],[12,1,"ease-in"],[18,1.02,"ease-out"],[21,1,"ease-in-out"]])
    ];
    anim("idle",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[0].value}]})));
    anim("on",21,onTracks);
    anim("off",21,offTracks);
    anim("on-rest",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[t.keyframes.length-1].value}]})));
    // Complete the geometric sequence before allowing its reverse.
    scene.stateMachine={name:"Main",inputs:[{name:"isOpen",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"},{name:"on-rest",animation:"on-rest"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",condition:{input:"isOpen",value:true}},
        {from:"on",to:"on-rest",exitTimeMs:Math.floor(frame(21)*1000/60)},
        {from:"on-rest",to:"off",condition:{input:"isOpen",value:false}},
        {from:"off",to:"idle",exitTimeMs:Math.floor(frame(21)*1000/60)}
      ],listeners:[{target:"face",type:"click",actions:[{input:"isOpen",value:"toggle"}]}]};
    const advance=Math.max(.45/speed,(frame(21)+3)/60);
    return {target:"top",property:"y",steps:[{input:"isOpen",value:true,advance},{input:"isOpen",value:false,advance},{input:"isOpen",value:true,advance}],expected:[0,-20,0],tolerance:0.025};
  }
  if(id==="lock-unlock"){
    group("shackle",16,-29);
    group("shackle-pivot",-40,20,"shackle",{rotation:-28});
    line("shackle-outline","shackle-pivot",0,0,[pt(0,0),pt(0,-37,15),pt(11,-50,9),pt(37,-50,9),pt(48,-37,15),pt(48,-5)],strong,9);
    rect("case",0,18,96,72,17,primary,{fill:grad(primary,strong,96,72)});
    group("key-symbol");
    oval("keyhole",0,10,15,15,"#FFFFFF",{parent:"key-symbol"});
    rect("keyslot",0,23,8,18,3,"#FFFFFF",{parent:"key-symbol"});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:frame(f),value,...(easing?{easing}:{})}))
    });
    // Counter the parent translation so the left leg remains anchored.
    const onTracks:TrackSpec[]=[
      motion("shackle","x",[[0,16],[3,17,"ease-out"],[12,0,"smooth"],[21,0,"hold"]]),
      motion("shackle-pivot","x",[[0,-40],[3,-41,"ease-out"],[12,-24,"smooth"],[21,-24,"hold"]]),
      motion("shackle","y",[[0,-29],[3,-33,"ease-out"],[9,-33,"hold"],[12,-30,"ease-in"],[15,-10,"emphasized-accel"],[18,-20,"ease-out"],[21,-16,"ease-out"],[24,-17,"ease-in-out"],[27,-17,"hold"]]),
      motion("shackle-pivot","rotation",[[0,-28],[3,-34,"ease-out"],[9,-12,"smooth"],[12,0,"emphasized-decel"],[27,0,"hold"]]),
      motion("case","scaleX",[[0,1],[15,1,"hold"],[18,1.10,"ease-out"],[21,.975,"ease-out"],[24,1.015,"ease-out"],[27,1,"ease-in-out"]]),
      motion("case","scaleY",[[0,1],[15,1,"hold"],[18,.88,"ease-out"],[21,1.035,"ease-out"],[24,.985,"ease-out"],[27,1,"ease-in-out"]]),
      motion("case","y",[[0,18],[15,18,"hold"],[18,21,"ease-out"],[21,17,"ease-out"],[24,18.5,"ease-out"],[27,18,"ease-in-out"]]),
      motion("key-symbol","y",[[0,0],[18,0,"hold"],[21,4,"ease-out"],[24,-1.5,"ease-out"],[27,0,"ease-in-out"]]),
      motion("keyhole","scaleX",[[0,1],[18,1,"hold"],[21,.85,"ease-out"],[24,1.04,"ease-out"],[27,1,"ease-in-out"]]),
      motion("keyslot","scaleY",[[0,1],[18,1,"hold"],[21,.87,"ease-out"],[24,1.035,"ease-out"],[27,1,"ease-in-out"]])
    ];
    // Lift before rotating to avoid dragging the free leg through the case.
    const offTracks:TrackSpec[]=[
      motion("shackle","x",[[0,0],[6,0,"hold"],[15,17.5,"smooth"],[21,16,"ease-in-out"]]),
      motion("shackle-pivot","x",[[0,-24],[6,-24,"hold"],[15,-41.5,"smooth"],[21,-40,"ease-in-out"]]),
      motion("shackle","y",[[0,-17],[3,-15.5,"ease-out"],[6,-27,"ease-out"],[9,-32,"emphasized-decel"],[15,-31,"ease-out"],[21,-29,"ease-in-out"]]),
      motion("shackle-pivot","rotation",[[0,0],[6,0,"hold"],[9,-12,"ease-in"],[15,-31,"ease-out"],[21,-28,"ease-in-out"]]),
      motion("case","scaleX",[[0,1],[3,1.065,"ease-out"],[6,1.02,"ease-in"],[9,.98,"ease-out"],[18,1,"ease-in-out"]]),
      motion("case","scaleY",[[0,1],[3,.92,"ease-out"],[6,.99,"ease-in"],[9,1.025,"ease-out"],[18,1,"ease-in-out"]]),
      motion("case","y",[[0,18],[3,20,"ease-out"],[6,18,"ease-in"],[9,17,"ease-out"],[18,18,"ease-in-out"]]),
      motion("key-symbol","y",[[0,0],[3,0,"hold"],[6,2.2,"ease-out"],[12,-1.4,"ease-out"],[18,0,"ease-in-out"]]),
      motion("keyhole","scaleX",[[0,1],[3,1,"hold"],[6,.90,"ease-out"],[12,1.045,"ease-out"],[18,1,"ease-in-out"]]),
      motion("keyslot","scaleY",[[0,1],[3,1,"hold"],[6,.90,"ease-out"],[12,1.04,"ease-out"],[21,1,"ease-in-out"]])
    ];
    anim("idle",1,onTracks.map(t=>({target:t.target,property:t.property,keyframes:[{frame:0,value:t.keyframes[0].value}]})));
    anim("on",27,onTracks);
    anim("off",21,offTracks);
    const mix=Math.round(25/speed);
    scene.stateMachine={name:"Main",inputs:[{name:"isLocked",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",durationMs:mix,condition:{input:"isLocked",value:true}},
        {from:"off",to:"on",durationMs:mix,condition:{input:"isLocked",value:true}},
        {from:"on",to:"off",durationMs:mix,condition:{input:"isLocked",value:false}}
      ],listeners:[{target:"case",type:"click",actions:[{input:"isLocked",value:"toggle"}]}]};
    const advance=Math.max(.5/speed,(frame(27)+3)/60);
    return {target:"shackle",property:"x",steps:[{input:"isLocked",value:true,advance},{input:"isLocked",value:false,advance},{input:"isLocked",value:true,advance}],expected:[0,16,0],tolerance:0.025};
  }
  if(id==="chat-typing"){
    rect("bubble-shadow",0,7,154,83,29,outline,{opacity:.5});
    path("tail","root",-45,30,[pt(-16,0,3),pt(-23,20,3),pt(15,8,7)],strong);
    rect("bubble",0,0,154,83,29,primary,{fill:grad(primary,strong,154,83)});
    const tracks:TrackSpec[]=[];
    for(let i=0;i<3;i++){
      const key="dot"+i,a=12+i*15;
      oval(key,-32+i*32,0,14,14,"#FFFFFF",{opacity:.58});
      tracks.push(track(key,"y",[[0,0],[a,0],[a+12,-11],[a+24,0],[120,0]]),track(key,"opacity",[[0,.58],[a,.58],[a+12,1],[a+24,.58],[120,.58]]));
    }
    anim("idle",120,tracks,"loop");return;
  }
  if(id==="audio-equalizer"){
    rect("panel",0,0,176,112,21,bg,{stroke:{color:outline,thickness:2}});
    const tracks:TrackSpec[]=[];
    for(let i=0;i<9;i++){
      const key="band"+i,base=.22+(i%3)*.1,peak=.65+(i%4)*.1,mid=.32+(i%4)*.12;
      group(key,-64+i*16,0);
      rect(key+"rail",0,0,10,76,5,outline,{parent:key,opacity:.42});
      group(key+"signal",0,0,key);
      rect(key+"bar",0,0,10,76,5,i%3===0?accent:primary,{parent:key+"signal",fill:grad(soft,strong,10,76)});
      tracks.push(track(key+"signal","scaleY",[[0,base],[24+i*3,peak],[72,mid],[105+i*3,.78],[156,base]]));
    }
    anim("idle",156,tracks,"loop");return;
  }
  if(id==="radar-scan"){
    oval("dial",0,0,164,164,bg,{stroke:{color:outline,thickness:2}});
    for(const size of [48,92,136])shapes.push({id:"range"+size,type:"ellipse",parent:"root",x:0,y:0,width:size,height:size,stroke:{color:outline,thickness:1.5}});
    line("vertical","root",0,0,[pt(0,-69),pt(0,69)],outline,1.2);
    line("horizontal","root",0,0,[pt(-69,0),pt(69,0)],outline,1.2);
    group("sweep");
    path("sector","sweep",0,0,[pt(0,0),...Array.from({length:13},(_,i)=>{const a=(-132+i*3.5)*Math.PI/180;return pt(Math.cos(a)*67,Math.sin(a)*67);})],primary,{opacity:.24});
    line("beam","sweep",0,0,[pt(0,0),pt(0,-67)],primary,2.5);
    const tracks=[track("sweep","rotation",[[0,0],[240,360]],"linear")];
    for(const [i,[x,y]] of [[-32,-23],[39,-15],[18,47]].entries()){
      const key="blip"+i;oval(key,x,y,8,8,accent,{opacity:.4});const a=15+i*65;
      tracks.push(track(key,"opacity",[[0,.4],[a,.4],[a+15,1],[a+43,.4],[240,.4]]));
    }
    oval("hub",0,0,8,8,strong);anim("idle",240,tracks,"loop");return;
  }
  if(id==="download-complete"){
    group("tray",0,25);line("tray-line","tray",0,0,[pt(-52,-12),pt(-52,10,9),pt(52,10,9),pt(52,-12)],strong,8);
    group("arrow",0,-24);
    line("stem","arrow",0,0,[pt(0,-30),pt(0,24)],primary,9);
    line("arrowhead","arrow",0,0,[pt(-21,7),pt(0,28),pt(21,7)],primary,9);
    group("badge",0,-12,"root",{scaleX:.05,scaleY:.05,opacity:0});
    oval("disc",0,0,56,56,strong,{parent:"badge",fill:grad(primary,strong,56,56)});
    line("check","badge",0,0,[pt(-12,0),pt(-3,9),pt(14,-11)],"#FFFFFF",5.5);
    return trigger("complete",[track("arrow","y",[[0,-24],[18,-5],[30,-5],[60,-5],[90,-24]]),track("arrow","opacity",[[0,1],[18,1],[33,0],[78,0],[90,1]]),track("badge","scaleX",[[0,.05],[30,.05],[46,1.12],[60,1],[78,1],[90,.05]]),track("badge","scaleY",[[0,.05],[30,.05],[46,1.12],[60,1],[78,1],[90,.05]]),track("badge","opacity",[[0,0],[30,0],[46,1],[78,1],[90,0]])],[fixed("arrow","y",-24),fixed("arrow","opacity",1),fixed("badge","scaleX",.05),fixed("badge","scaleY",.05),fixed("badge","opacity",0)],"arrow","y",-5,24);
  }
  if(id==="upload-launch"){
    group("ship",0,5);
    path("finL","ship",0,0,[pt(-15,8,3),pt(-34,27,5),pt(-31,43,4),pt(-8,30,3)],strong);
    path("finR","ship",0,0,[pt(15,8,3),pt(34,27,5),pt(31,43,4),pt(8,30,3)],strong);
    path("rocket","ship",0,0,[pt(0,-49,7),pt(19,-18,15),pt(19,24,8),pt(0,34,7),pt(-19,24,8),pt(-19,-18,15)],primary,{fill:grad(soft,strong,38,83)});
    oval("window",0,-11,23,23,bg,{parent:"ship",stroke:{color:strong,thickness:3}});oval("glint",-3,-15,6,6,"#FFFFFF",{parent:"ship",opacity:.75});
    group("flame",0,33,"ship",{scaleY:.08,opacity:0});
    path("exhaust","flame",0,0,[pt(-10,0,3),pt(10,0,3),pt(0,31,5)],accent);
    return trigger("launch",[track("ship","y",[[0,5],[12,9],[30,-24],[42,-24],[72,5],[90,5]]),track("flame","scaleY",[[0,.08],[12,.8],[30,1.1],[42,.72],[72,.08],[90,.08]]),track("flame","opacity",[[0,0],[12,1],[42,1],[72,0],[90,0]])],[fixed("ship","y",5),fixed("flame","scaleY",.08),fixed("flame","opacity",0)],"ship","y",-24,36);
  }
  if(id==="shopping-cart"){
    group("cart");
    line("handle","cart",-39,-27,[pt(-16,-9),pt(0,-9),pt(13,24),pt(66,24)],strong,6);
    path("basket","cart",0,0,[pt(-31,-24,5),pt(51,-24,5),pt(40,12,5),pt(-19,12,5)],primary,{fill:grad(soft,strong,82,36)});
    for(const x of [-16,8,31])line("slot"+x,"cart",x,-7,[pt(0,-8),pt(0,8)],bg,3);
    for(const x of [-17,35])oval("wheel"+x,x,26,15,15,strong,{parent:"cart"});
    group("parcel",0,-62,"root",{opacity:0});
    rect("box",0,0,29,26,5,accent,{parent:"parcel"});rect("tape",0,0,6,26,1,soft,{parent:"parcel"});
    return trigger("add",[track("parcel","y",[[0,-62],[12,-62],[30,-25],[42,-25],[90,-62]]),track("parcel","opacity",[[0,0],[12,1],[32,1],[42,0],[90,0]]),track("cart","scaleY",[[0,1],[30,1],[42,.89],[58,1.04],[90,1]]),track("cart","scaleX",[[0,1],[30,1],[42,1.06],[58,.98],[90,1]])],[fixed("parcel","y",-62),fixed("parcel","opacity",0),fixed("cart","scaleY",1),fixed("cart","scaleX",1)],"parcel","y",-25,36);
  }
  if(id==="toast-notification"){
    rect("screen",0,0,178,151,20,bg,{stroke:{color:outline,thickness:2}});
    rect("toolbar",0,-48,138,12,6,outline);rect("content1",-11,-19,116,7,3.5,outline,{opacity:.6});rect("content2",-24,-2,90,7,3.5,outline,{opacity:.6});
    group("toast",0,85);
    rect("toast-shadow",0,5,158,46,13,outline,{parent:"toast",opacity:.55});
    rect("toast-card",0,0,158,46,13,strong,{parent:"toast",fill:grad(primary,strong,158,46)});
    oval("toast-disc",-55,0,24,24,soft,{parent:"toast"});
    line("toast-check","toast",-55,0,[pt(-5,0),pt(-1,4),pt(6,-5)],strong,2.7);
    rect("toast-title",2,-6,65,6,3,"#FFFFFF",{parent:"toast"});rect("toast-sub",-3,7,54,4,2,"#FFFFFF",{parent:"toast",opacity:.7});
    return boolean("isOpen",[fixed("toast","y",85),fixed("toast","opacity",0)],[fixed("toast","y",43),fixed("toast","opacity",1)],"toast","y",85,43);
  }
  const exhaustive:never=id;throw Error("Unknown template: "+exhaustive);
}
