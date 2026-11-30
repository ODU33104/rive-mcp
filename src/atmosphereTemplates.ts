// rive-mcp by ODU33104. Original editable vector compositions; see LICENSE and AGENTS.md.
import type { SceneSpec,ShapeSpec,TrackSpec,GroupSpec } from "./rivWriter.js";
export const atmosphereIds=["robot-companion","jellyfish-drift","sleeping-cat","butterfly-flight","moonlit-landscape","ocean-waves","aurora-ribbons","orbiting-planets","falling-leaves","bokeh-lights"] as const;
type Id=typeof atmosphereIds[number];
type Point=NonNullable<ShapeSpec["points"]>[number];
export function buildAtmosphere(id:Id,scene:SceneSpec,p:Record<string,string>,speed:number){
 const {primary,primaryStrong:strong,primarySoft:soft,accent,outline,bg}=p;
 const shapes=scene.shapes!, groups=scene.groups!, tracks:TrackSpec[]=[];
 const g=(id:string,x=0,y=0,parent="root",extra:Partial<GroupSpec>={})=>groups.push({id,parent,x,y,...extra});
 const ell=(id:string,x:number,y:number,width:number,height:number,color:string,extra:Partial<ShapeSpec>={})=>shapes.push({id,type:"ellipse",parent:"root",x,y,width,height,fill:{color},...extra});
 const rect=(id:string,x:number,y:number,width:number,height:number,cornerRadius:number,color:string,extra:Partial<ShapeSpec>={})=>shapes.push({id,type:"rect",parent:"root",x,y,width,height,cornerRadius,fill:{color},...extra});
 const pt=(x:number,y:number,radius=0):Point=>({x,y,...(radius?{radius}:{})});
 const cv=(x:number,y:number,rotation:number,distance:number):Point=>({x,y,cubic:{rotation,distance}});
 const path=(id:string,parent:string,x:number,y:number,points:Point[],color:string,extra:Partial<ShapeSpec>={})=>shapes.push({id,type:"polygon",parent,x,y,points,fill:{color},...extra});
 const line=(id:string,parent:string,x:number,y:number,points:Point[],color:string,thickness:number)=>shapes.push({id,type:"polygon",parent,x,y,points,closed:false,stroke:{color,thickness,cap:"round",join:"round"}});
 const grad=(a:string,b:string,w:number,h:number):ShapeSpec["fill"]=>({gradient:{type:"linear",start:{x:-w/2,y:-h/2},end:{x:w/2,y:h/2},stops:[{color:a,position:0},{color:b,position:1}]}});
 const frame=(n:number)=>n===0?0:Math.max(1,Math.round(n/speed));
 const tr=(target:string,property:TrackSpec["property"],keys:Array<[number,number]>,easing:"linear"|"ease-in-out"="ease-in-out")=>tracks.push({target,property,keyframes:keys.map(([f,value],i)=>({frame:frame(f),value,...(i<keys.length-1?{easing}:{})}))});
 const pulse=(target:string,property:TrackSpec["property"],a:number,b:number,d:number)=>tr(target,property,[[0,a],[d/2,b],[d,a]]);
 const loop=(duration:number)=>scene.animations!.push({name:"idle",duration:frame(duration),fps:60,loop:"loop",tracks});
 const ink="#243149",cream="#FFF1D7";
 if(id==="robot-companion"){
  ell("shadow",0,78,91,13,outline,{opacity:.34});
  g("robot",0,0);g("head",0,-28,"robot");g("antenna",0,-37,"head");g("armL",-45,19,"robot");g("armR",45,19,"robot");
  for(const [side,x] of [["L",-45],["R",45]] as const){rect("arm"+side+"shell",0,11,18,43,9,strong,{parent:"arm"+side,stroke:{color:ink,thickness:2}});ell("hand"+side,0,30,20,17,soft,{parent:"arm"+side});}
  rect("body",0,27,71,66,22,primary,{parent:"robot",fill:grad(soft,strong,71,66),stroke:{color:ink,thickness:2}});
  rect("chest",0,24,41,29,10,ink,{parent:"robot"});ell("core",0,24,17,17,accent,{parent:"robot"});
  for(const x of [-22,22])rect("foot"+x,x,59,30,15,7,strong,{parent:"robot",stroke:{color:ink,thickness:2}});
  rect("head-case",0,0,107,75,28,primary,{parent:"head",fill:grad(soft,strong,107,75),stroke:{color:ink,thickness:3}});
  rect("visor",0,3,85,48,19,ink,{parent:"head"});rect("visor-glint",0,-14,57,3,1.5,soft,{parent:"head",opacity:.45});
  for(const x of [-22,22]){g("eye"+x,x,2,"head");rect("eye-light"+x,0,0,12,20,6,"#C7F9F1",{parent:"eye"+x});ell("eye-glow"+x,0,-3,4,6,"#FFFFFF",{parent:"eye"+x});}
  line("smile","head",0,14,[pt(-7,0),pt(0,4,3),pt(7,0)],"#C7F9F1",2.5);
  line("antenna-stem","antenna",0,0,[pt(0,1),pt(0,-18)],ink,4);ell("antenna-light",0,-21,13,13,accent,{parent:"antenna",stroke:{color:ink,thickness:2}});
  pulse("robot","y",0,-6,240);pulse("head","rotation",-3,3,240);pulse("antenna","rotation",-6,7,240);pulse("armL","rotation",7,-8,240);pulse("armR","rotation",-7,8,240);pulse("shadow","scaleX",1,.83,240);pulse("core","opacity",.65,1,240);
  for(const x of [-22,22])tr("eye"+x,"scaleY",[[0,1],[92,1],[99,.08],[108,1],[240,1]]);
  loop(240);return;
 }
 if(id==="jellyfish-drift"){
  g("jelly");g("bell",0,-24,"jelly");
  // Long, individually animated tentacles with soft organic curves.
  for(let i=0;i<7;i++){const x=-43+i*14,key="tentacle"+i;g(key,x,1,"jelly");line(key+"curve",key,0,0,[cv(0,0,90,7),cv(i%2?9:-9,20,90,8),cv(i%2?-6:6,42,90,8),cv(0,61+(i%3)*8,90,8)],i%2?accent:soft,4+(i%3));tr(key,"rotation",[[0,-5+i],[60,9-i],[120,-9+i],[180,5-i],[240,-5+i]]);}
  path("bell-edge","bell",0,0,[cv(-64,22,-90,12),cv(-41,-28,-35,24),cv(0,-43,0,27),cv(41,-28,35,24),cv(64,22,90,12),cv(31,30,180,16),cv(0,27,180,14),cv(-31,30,180,16)],strong,{fill:grad(soft,strong,128,78),stroke:{color:outline,thickness:2}});
  path("inner-bell","bell",0,0,[cv(-48,20,-90,8),cv(-27,-16,-30,15),cv(0,-27,0,18),cv(27,-16,30,15),cv(48,20,90,8),cv(0,24,180,20)],primary,{opacity:.58});
  ell("highlight",-23,-18,43,13,"#FFFFFF",{parent:"bell",rotation:-25,opacity:.42});
  for(let i=0;i<5;i++)ell("rim-dot"+i,-36+i*18,21,5,5,cream,{parent:"bell",opacity:.7});
  for(const x of [-15,15])ell("eye"+x,x,4,5,8,ink,{parent:"bell"});
  line("smile","bell",0,13,[pt(-4,0),pt(0,3,2),pt(4,0)],ink,2);
  pulse("jelly","y",0,-12,240);pulse("bell","scaleX",1,1.09,240);pulse("bell","scaleY",1,.9,240);loop(240);return;
 }
 if(id==="sleeping-cat"){
  ell("ground",0,66,166,19,outline,{opacity:.26});
  g("cat",0,15);g("torso",16,15,"cat");g("head",-43,-14,"cat");g("tail",48,22,"cat");
  path("tail-outer","tail",0,0,[cv(-11,-9,0,13),cv(32,-13,65,17),cv(39,13,130,16),cv(17,28,180,16),cv(-9,21,-110,12)],strong,{stroke:{color:ink,thickness:2}});
  path("tail-tip","tail",0,0,[cv(18,-12,0,8),cv(32,-8,65,12),cv(37,7,100,9),cv(25,10,180,7)],soft);
  ell("body",0,0,111,73,primary,{parent:"torso",fill:grad(soft,strong,111,73),stroke:{color:ink,thickness:2}});
  ell("belly",-8,16,69,36,cream,{parent:"torso",opacity:.84});
  for(let i=0;i<3;i++)line("stripe"+i,"torso",18+i*14,-24,[cv(-4,-5,65,4),cv(2,8,75,4)],strong,4);
  for(const x of [-18,18]){path("ear"+x,"head",x,-20,[pt(-19,7,3),pt(-11,-29,5),pt(18,5,5)],strong,{stroke:{color:ink,thickness:2}});path("ear-inner"+x,"head",x,-20,[pt(-12,4,3),pt(-9,-17,3),pt(10,4,3)],"#E8A5AB");}
  ell("head-shell",0,0,78,66,primary,{parent:"head",fill:grad(soft,strong,78,66),stroke:{color:ink,thickness:2}});
  ell("muzzle",0,15,46,25,cream,{parent:"head"});
  for(const x of [-19,19])line("closed-eye"+x,"head",x,2,[cv(-8,0,30,4),cv(0,4,0,4),cv(8,0,-30,4)],ink,3);
  path("nose","head",0,12,[pt(-5,-2,2),pt(5,-2,2),pt(0,4,2)],ink);
  for(const side of [-1,1])for(let i=0;i<2;i++)line("whisker"+side+"-"+i,"head",side*28,12+i*6,[pt(0,0),pt(side*10,i?3:-3)],ink,1.2);
  ell("paw",-24,40,43,19,soft,{parent:"cat",stroke:{color:ink,thickness:2}});
  for(let i=0;i<3;i++){const key="dream"+i;g(key,37+i*13,-43-i*10);line(key+"z",key,0,0,[pt(-4,-4),pt(4,-4),pt(-4,4),pt(4,4)],accent,2.7);pulse(key,"y",-43-i*10,-57-i*10,300);pulse(key,"opacity",.25+i*.15,.8,300);}
  pulse("torso","scaleY",1,1.075,300);pulse("head","y",-14,-17,300);pulse("tail","rotation",0,6,300);loop(300);return;
 }
 if(id==="butterfly-flight"){
  g("fly",0,0);g("left",-4,0,"fly");g("right",4,0,"fly");
  for(const side of [-1,1]){const key=side<0?"left":"right";const xx=(v:number)=>side*v;
   path(key+"upper",key,0,0,[cv(0,0,-90,12),cv(xx(22),-47,side<0?180:0,18),cv(xx(73),-58,side<0?90:-90,22),cv(xx(64),-13,side<0?35:145,19),cv(xx(29),8,side<0?0:180,12)],primary,{fill:grad(soft,strong,73,69),stroke:{color:ink,thickness:2}});
   path(key+"lower",key,0,0,[cv(0,0,90,8),cv(xx(54),10,side<0?135:45,17),cv(xx(49),48,side<0?0:180,18),cv(xx(13),40,-90,13)],accent,{fill:grad(accent,strong,54,48),stroke:{color:ink,thickness:2}});
   ell(key+"spot",xx(47),-31,23,34,cream,{parent:key,rotation:side*28,opacity:.78});ell(key+"dot",xx(33),28,15,19,soft,{parent:key,opacity:.8});
   line(key+"vein",key,0,0,[pt(0,0),cv(xx(27),-20,side<0?145:-35,8),pt(xx(55),-42)],strong,2);
   tr(key,"scaleX",[[0,1],[30,.35],[60,1],[90,.42],[120,1],[150,.35],[180,1],[210,.42],[240,1]]);
  }
  ell("body",0,1,10,60,ink,{parent:"fly"});ell("head",0,-30,15,15,strong,{parent:"fly"});
  for(const side of [-1,1])line("antenna"+side,"fly",side*3,-34,[pt(0,0),cv(side*9,-13,side<0?-120:-60,5),pt(side*17,-15)],ink,2);
  pulse("fly","y",0,-12,240);pulse("fly","rotation",-7,7,240);loop(240);return;
 }
 // Backgrounds deliberately leave a transparent margin at default scale; fill
 // the host container by changing fit or scale, not by assuming a fixed aspect.
 const panel=(a:string,b:string)=>rect("backdrop",0,0,224,224,21,a,{fill:grad(a,b,224,224)});
 if(id==="moonlit-landscape"){
  panel("#1B2348","#435D89");ell("moon-halo",42,-62,67,67,soft,{opacity:.16});ell("moon",42,-62,43,43,cream);
  for(let i=0;i<12;i++){const x=-95+(i*47)%185,y=-92+(i*29)%62,key="star"+i;ell(key,x,y,2+i%3,2+i%3,"#E0E8FF",{opacity:.72});pulse(key,"opacity",.45+(i%3)*.15,.95,360);}
  path("mountain-far","root",0,0,[pt(-105,29),pt(-55,-47,4),pt(-24,-17),pt(23,-62,4),pt(105,22),pt(105,93),pt(-105,93)],"#455D85");
  path("snow","root",0,0,[pt(-3,-33),pt(23,-62,4),pt(51,-33),pt(33,-38),pt(22,-29),pt(12,-40)],"#ADC4DD");
  path("mountain-near","root",0,0,[pt(-105,43),pt(-63,-7,5),pt(-16,33),pt(43,-12,5),pt(105,45),pt(105,102),pt(-105,102)],"#263D5B");
  for(let i=0;i<7;i++){const x=-90+i*29,y=65+(i%3)*9;path("pine"+i,"root",x,y,[pt(0,-22),pt(8,-5),pt(4,-5),pt(12,12),pt(-12,12),pt(-4,-5),pt(-8,-5)],"#192C47");}
  g("mist",0,84);for(let i=0;i<3;i++)ell("mist"+i,-52+i*52,0,56,5,soft,{parent:"mist",opacity:.17});pulse("mist","x",-8,8,360);pulse("moon-halo","scaleX",1,1.15,360);pulse("moon-halo","scaleY",1,1.15,360);loop(360);return;
 }
 if(id==="ocean-waves"){
  panel("#132C4A","#3D738E");ell("sun",49,-55,51,51,"#FFD5A0",{opacity:.92});
  for(let i=0;i<3;i++){const y=7+i*29,key="wave"+i;g(key,0,y);
   path(key+"water",key,0,0,[cv(-101,3,0,17),cv(-67,-14,0,20),cv(-23,3,0,19),cv(24,-14,0,19),cv(67,3,0,18),cv(101,-10,0,12),pt(101,83-i*29),pt(-101,83-i*29)],[soft,primary,strong][i],{fill:grad([soft,primary,strong][i],["#4C91A9","#286B89","#194B71"][i],202,76)});
   line(key+"crest",key,0,0,[cv(-88,-1,-20,12),cv(-67,-14,0,12),cv(-39,-4,20,10)],cream,2);
   pulse(key,"y",y,y-(i+1)*2,300);pulse(key,"scaleX",1,.94,300);
  }
  for(let i=0;i<4;i++){const key="reflection"+i;rect(key,49,19+i*9,26-i*4,2,1,cream,{opacity:.35});pulse(key,"scaleX",.7,1.3,300);}loop(300);return;
 }
 if(id==="aurora-ribbons"){
  panel("#15223F","#26375D");
  for(let i=0;i<4;i++){const key="ribbon"+i,y=-45+i*28;g(key,0,y);
   const points=[cv(-97,12,-30,21),cv(-47,-25,0,26),cv(7,9,10,25),cv(61,-21,0,24),cv(97,-11,25,13),cv(96,12,160,15),cv(60,-2,180,24),cv(7,30,190,25),cv(-47,-5,180,24),cv(-96,33,150,16)];
   path(key+"glow",key,0,0,points,[primary,accent,soft,primary][i],{fill:grad([soft,accent,primary,soft][i],[strong,primary,accent,strong][i],194,58),opacity:.52-i*.075});
   pulse(key,"rotation",-3+i,4-i,360);pulse(key,"scaleY",.85,1.12,360);pulse(key,"x",-3,3,360);
  }
  for(let i=0;i<16;i++){const key="star"+i;ell(key,-94+i*37%188,-92+i*59%184,2+i%3,2+i%3,"#EDF5FF",{opacity:.7});pulse(key,"opacity",.3+(i%3)*.1,.9,360);}
  loop(360);return;
 }
 if(id==="orbiting-planets"){
  panel("#20243F","#333B63");for(let i=0;i<20;i++)ell("star"+i,-96+i*47%192,-96+i*29%192,2+i%3,2+i%3,"#C8D6FF",{opacity:.48});
  for(const size of [74,124,174])shapes.push({id:"orbit"+size,type:"ellipse",parent:"root",x:0,y:0,width:size,height:size,stroke:{color:soft,thickness:1.1},opacity:.32});
  ell("sun-halo",0,0,53,53,accent,{opacity:.2});ell("sun",0,0,35,35,"#FFBC76",{fill:grad("#FFF1C2","#DD835B",35,35)});
  for(let i=0;i<3;i++){const key="orbiting"+i,r=37+i*25;g(key,0,0);g(key+"planet",r,0,key);const size=13+i*6;ell(key+"body",0,0,size,size,[primary,accent,soft][i],{parent:key+"planet",fill:grad(soft,strong,size,size)});
   if(i===2)shapes.push({id:key+"ring",type:"ellipse",parent:key+"planet",x:0,y:0,width:36,height:11,rotation:-20,stroke:{color:cream,thickness:2},opacity:.8});
   tr(key,"rotation",[[0,i*103],[360,i*103+360*(3-i)]],"linear");
  }
  pulse("sun-halo","scaleX",1,1.15,360);pulse("sun-halo","scaleY",1,1.15,360);loop(360);return;
 }
 if(id==="falling-leaves"){
  panel("#293B45","#576B60");for(let i=0;i<5;i++)ell("blur"+i,-77+i*38,-54+i*23%87,38+i*4,38+i*4,soft,{opacity:.12});
  for(let i=0;i<9;i++){const key="leaf"+i,x=-76+i*19,y=-76+(i*31)%145;g(key,x,y);
   path(key+"blade",key,0,0,[cv(0,-17,45,8),cv(13,-1,90,9),cv(0,17,225,8),cv(-11,0,-90,9)],i%3===0?"#E3A66A":i%3===1?accent:primary,{fill:grad(soft,strong,26,34),stroke:{color:strong,thickness:1}});
   line(key+"vein",key,0,0,[pt(0,-12),pt(0,16)],cream,1);line(key+"veinL",key,0,0,[pt(-6,-4),pt(0,2),pt(7,-3)],cream,.8);
   const a=i*37%360;tr(key,"rotation",[[0,a],[90,a+38],[180,a-26],[270,a+25],[360,a]]);
   tr(key,"x",[[0,x],[90,x+10],[180,x],[270,x-10],[360,x]]);tr(key,"y",[[0,y],[180,y+12],[360,y]]);pulse(key,"scaleX",1,.55,360);
  }loop(360);return;
 }
 if(id==="bokeh-lights"){
  panel("#23213F","#3A315A");
  for(let i=0;i<15;i++){const key="light"+i,x=-73+i*53%146,y=-74+i*37%148,size=11+i*7%30,color=[soft,primary,accent,"#F2B5D1"][i%4];g(key,x,y);
   ell(key+"outer",0,0,size*1.5,size*1.5,color,{parent:key,opacity:.11});ell(key+"middle",0,0,size,size,color,{parent:key,opacity:.23});ell(key+"inner",-size*.08,-size*.08,size*.5,size*.5,color,{parent:key,opacity:.55});
   tr(key,"x",[[0,x],[90,x+6],[180,x],[270,x-6],[360,x]]);pulse(key,"y",y,y-9,360);pulse(key,"scaleX",.85,1.12,360);pulse(key,"scaleY",.85,1.12,360);pulse(key,"opacity",.4+(i%3)*.14,1,360);
  }loop(360);return;
 }
 const exhaustive:never=id;throw Error("Unknown atmosphere template "+exhaustive);
}
