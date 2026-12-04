// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { z } from "zod";
import { generateTokens } from "./designTokens.js";
import type { SceneSpec, ShapeSpec, TrackSpec, AnimationSpec } from "./rivWriter.js";
import { buildMascotIdle } from "./mascotTemplate.js";
import { buildMoreTemplate, moreTemplateIds } from "./moreTemplates.js";
import { buildAtmosphere, atmosphereIds } from "./atmosphereTemplates.js";
import { buildCharTemplate, charIds, charRegistry } from "./charTemplates.js";

export const templateIds = ["success-check", "toggle-switch", "loading-spinner", "progress-ring", "mascot-idle", "checkbox", "radio-button", "loading-dots", "error-cross", "warning-pulse", ...moreTemplateIds, ...atmosphereIds, ...charIds] as const;
export type TemplateId = typeof templateIds[number];
export const customizationSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  mood: z.enum(["calm","playful","elegant","tech","warm","natural"]).optional(),
  theme: z.enum(["light","dark"]).default("dark"),
  speed: z.number().finite().min(0.25).max(3).default(1),
  scale: z.number().finite().min(0.5).max(2).default(1),
  width: z.number().int().min(64).max(2048).default(256),
  height: z.number().int().min(64).max(2048).default(256),
}).strict();
export type Customization = z.input<typeof customizationSchema>;
export const templateRegistry = [
  { id: "success-check", category: "feedback", color: "#22C55E", input: "play" },
  { id: "toggle-switch", category: "ui", color: "#6366F1", input: "isOn" },
  { id: "loading-spinner", category: "loading", color: "#3B82F6", input: null },
  { id: "progress-ring", category: "loading", color: "#14B8A6", input: "progress" },
  { id: "mascot-idle", category: "character", color: "#F59A62", input: null },
  { id: "checkbox", category: "ui", color: "#6366F1", input: "checked" },
  { id: "radio-button", category: "ui", color: "#3B82F6", input: "selected" },
  { id: "loading-dots", category: "loading", color: "#3B82F6", input: null },
  { id: "error-cross", category: "feedback", color: "#EF4444", input: "play" },
  { id: "warning-pulse", category: "feedback", color: "#F59E0B", input: null },
  { id: "button-press", category: "ui", color: "#6D76E8", input: "pressed" },
  { id: "favorite-heart", category: "ui", color: "#E9608A", input: "liked" },
  { id: "skeleton-shimmer", category: "loading", color: "#7285B0", input: null },
  { id: "modal-pop", category: "transition", color: "#7B82E6", input: "isOpen" },
  { id: "notification-bell", category: "feedback", color: "#E9AD53", input: "play" },
  { id: "confetti-celebration", category: "feedback", color: "#9276E9", input: "play" },
  { id: "weather-sun", category: "widgets", color: "#E9AD53", input: null },
  { id: "battery-indicator", category: "widgets", color: "#36B98C", input: "progress" },
  { id: "chart-bars", category: "widgets", color: "#6089E4", input: "play" },
  { id: "logo-reveal", category: "character", color: "#7B76E9", input: "play" },
  { id: "progress-bar", category: "loading", color: "#37B6A0", input: "progress" },
  { id: "fade-slide", category: "transition", color: "#6B80E1", input: "isOpen" },
  { id: "card-flip", category: "transition", color: "#8D77D9", input: "play" },
  { id: "accordion-expand", category: "transition", color: "#6C8ED7", input: "isOpen" },
  { id: "tab-indicator", category: "transition", color: "#6981E5", input: "isSecond" },
  { id: "weather-rain", category: "widgets", color: "#6794CC", input: null },
  { id: "speedometer", category: "widgets", color: "#49B7A5", input: "progress" },
  { id: "mascot-happy", category: "character", color: "#F59A62", input: "play" },
  { id: "mascot-blink", category: "character", color: "#F59A62", input: "play" },
  { id: "floating-particles", category: "character", color: "#8A80DC", input: null },
  { id: "play-pause", category: "ui", color: "#7785EC", input: "isPlaying" },
  { id: "menu-close", category: "ui", color: "#8397DC", input: "isOpen" },
  { id: "lock-unlock", category: "ui", color: "#51B7A2", input: "isLocked" },
  { id: "chat-typing", category: "loading", color: "#7796E9", input: null },
  { id: "audio-equalizer", category: "widgets", color: "#A585E7", input: null },
  { id: "radar-scan", category: "widgets", color: "#45B6A0", input: null },
  { id: "download-complete", category: "feedback", color: "#4BBB9B", input: "play" },
  { id: "upload-launch", category: "feedback", color: "#778CE4", input: "play" },
  { id: "shopping-cart", category: "feedback", color: "#E4A45C", input: "play" },
  { id: "toast-notification", category: "transition", color: "#7596E8", input: "isOpen" },
  { id: "robot-companion", category: "character", color: "#728DE8", input: null },
  { id: "jellyfish-drift", category: "character", color: "#A78BDE", input: null },
  { id: "sleeping-cat", category: "character", color: "#D99A6C", input: null },
  { id: "butterfly-flight", category: "character", color: "#DE90BA", input: null },
  { id: "moonlit-landscape", category: "background", color: "#657AC5", input: null },
  { id: "ocean-waves", category: "background", color: "#369DAF", input: null },
  { id: "aurora-ribbons", category: "background", color: "#4EB6AE", input: null },
  { id: "orbiting-planets", category: "background", color: "#8B80DB", input: null },
  { id: "falling-leaves", category: "background", color: "#D1A061", input: null },
  { id: "bokeh-lights", category: "background", color: "#9B83DB", input: null },
  ...charRegistry,
] as const;
export interface BehaviorProbe {
  target: string;
  property: "x" | "y" | "rotation" | "scaleX" | "scaleY";
  steps: Array<{ input: string; value?: boolean | number; advance: number }>;
  expected: number[];
  tolerance?: number;
}
export function buildTemplate(id: TemplateId, raw: Customization = {}) {
  const meta = templateRegistry.find(t => t.id === id);
  if (!meta) throw new Error("Unknown template: " + id);
  const p = customizationSchema.parse(raw);
  const tokens = generateTokens({seed:p.color ?? meta.color, mood:p.mood, scheme:p.theme});
  const palette = tokens.palette as Record<string,string>;
  const { primary, primaryStrong, primarySoft, accent, outline, bg } = palette;
  // Leave headroom for authored motion. Scale affects content, not artboard dimensions.
  const fit = Math.min(p.width, p.height) / 256 * p.scale;
  const scene: SceneSpec = { artboard:{name:"Main",width:p.width,height:p.height},
    groups:[{id:"root",x:p.width/2,y:p.height/2,scaleX:fit,scaleY:fit}],
    shapes:[], animations:[] };
  const shapes = scene.shapes!;
  const anims = scene.animations!;
  let probe: BehaviorProbe | undefined;
  const shape = (id:string,type:"rect"|"ellipse",x:number,y:number,w:number,h:number,color:string,extra:Partial<ShapeSpec>={}) =>
    shapes.push({id,type,parent:"root",x,y,width:w,height:h,fill:{color},...extra});
  const group = (id:string,x=0,y=0) => scene.groups!.push({id,parent:"root",x,y});
  const frames = (n:number) => Math.max(1,Math.round(n/p.speed));
  const track = (target:string, property:TrackSpec["property"], keys:Array<[number,number]>, easing:"linear"|"ease-in-out"|"ease-out"="ease-in-out"):TrackSpec => ({
    target,property,keyframes:keys.map(([frame,value],i)=>({frame:frame===0?0:frames(frame),value,...(i<keys.length-1?{easing}:{})}))
  });
  const anim = (name:string,duration:number,tracks:TrackSpec[],loop:AnimationSpec["loop"]="oneShot") => anims.push({name,fps:60,duration:frames(duration),tracks,loop});
  const constant = (name:string,target:string,property:TrackSpec["property"],value:number) => anim(name,60,[track(target,property,[[0,value],[60,value]],"linear")]);
  if(id==="success-check"){
    group("badge");
    shape("halo","ellipse",0,0,124,124,primarySoft,{parent:"badge"});
    shape("disc","ellipse",0,0,96,96,primaryStrong,{parent:"badge"});
    shapes.push({id:"check",type:"polygon",parent:"badge",x:0,y:0,closed:false,points:[{x:-23,y:0},{x:-7,y:17},{x:24,y:-19}],stroke:{color:"#FFFFFF",thickness:9,cap:"round",join:"round"}});
    anim("success",60,["scaleX","scaleY"].map(prop=>track("badge",prop as TrackSpec["property"],[[0,0.7],[18,1.12],[36,0.96],[60,1]],"ease-out")));
    anim("idle",60,["scaleX","scaleY"].map(prop=>track("badge",prop as TrackSpec["property"],[[0,0.7],[60,0.7]],"linear")));
    scene.stateMachine={name:"Main",inputs:[{name:"play",type:"trigger"}],states:[{name:"idle",animation:"idle"},{name:"success",animation:"success"}],transitions:[{from:"entry",to:"idle"},{from:"idle",to:"success",condition:{input:"play"}},{from:"success",to:"idle",exitTimeMs:Math.round(frames(60)*1000/60)}]};
    probe={target:"badge",property:"scaleX",steps:[{input:"play",advance:frames(30)/60}],expected:[1.02]};
    // Sample near the authored peak; the probe checks that the trigger causes visible motion.
  } else if(id==="toggle-switch"){
    shape("track","rect",0,0,112,58,outline,{cornerRadius:29});
    group("knob",-27,0);
    shape("knob-disc","ellipse",0,0,46,46,primary,{parent:"knob"});
    constant("off","knob","x",-27);constant("on","knob","x",27);
    scene.stateMachine={name:"Main",inputs:[{name:"isOn",type:"bool",initial:false}],states:[{name:"off",animation:"off"},{name:"on",animation:"on"}],transitions:[{from:"entry",to:"off"},{from:"off",to:"on",durationMs:Math.round(180/p.speed),condition:{input:"isOn",value:true}},{from:"on",to:"off",durationMs:Math.round(180/p.speed),condition:{input:"isOn",value:false}}],listeners:[{target:"track",type:"click",actions:[{input:"isOn",value:"toggle"}]}]};
    probe={target:"knob",property:"x",steps:[{input:"isOn",value:true,advance:0.4/p.speed},{input:"isOn",value:false,advance:0.4/p.speed}],expected:[27,-27]};
  } else if(id==="loading-spinner"){
    group("rotor");
    shapes.push({id:"ring",parent:"root",type:"ellipse",x:0,y:0,width:104,height:104,stroke:{color:outline,thickness:8}});
    shapes.push({id:"arc",parent:"rotor",type:"ellipse",x:0,y:0,width:104,height:104,stroke:{color:primary,thickness:8,cap:"round",trim:{start:0,end:0.28}}});
    anim("spin",72,[track("rotor","rotation",[[0,0],[72,360]],"linear")],"loop");
  } else if(id==="progress-ring"){
    shapes.push({id:"ring",parent:"root",type:"ellipse",x:0,y:0,width:104,height:104,stroke:{color:outline,thickness:10}});
    shapes.push({id:"progress",parent:"root",type:"ellipse",x:0,y:0,width:104,height:104,rotation:-90,stroke:{color:primary,thickness:10,cap:"round",trim:{start:0,end:0}}});
    // The runtime's two-animation blend1d does not interpolate the observed
    // midpoint linearly (50 produced x=17.333 instead of 0). Use explicit
    // nearest-10% steps, including clamp behavior, until continuous blending
    // is independently proven. Do not relax the midpoint assertion.
    group("marker",-52,0);
    shape("marker-rail","rect",0,72,104,3,outline,{cornerRadius:1.5});
    shape("marker-dot","ellipse",0,72,10,10,accent,{parent:"marker"});
    const levels=Array.from({length:11},(_,i)=>i*10);
    const states=levels.map(n=>({name:"level"+n,animation:"level"+n}));
    const transitions: NonNullable<import("./rivWriter.js").StateMachineSpec["transitions"]>=[{from:"entry",to:"level0"}];
    for(const [i,n] of levels.entries()){
      const x=-52+104*n/100;
      anim("level"+n,60,[track("progress","trimEnd",[[0,n/100],[60,n/100]],"linear"),track("marker","x",[[0,x],[60,x]],"linear")]);
      if(i<levels.length-1) transitions.push({from:"level"+n,to:"level"+levels[i+1],condition:{input:"progress",op:">=",value:n+5}});
      if(i>0) transitions.push({from:"level"+n,to:"level"+levels[i-1],condition:{input:"progress",op:"<",value:n-5}});
    }
    scene.stateMachine={name:"Main",inputs:[{name:"progress",type:"number",initial:0}],states,transitions};
    probe={target:"marker",property:"x",steps:[{input:"progress",value:50,advance:0.5},{input:"progress",value:100,advance:0.5},{input:"progress",value:0,advance:0.5},{input:"progress",value:4,advance:0.5},{input:"progress",value:5,advance:0.5},{input:"progress",value:150,advance:0.5},{input:"progress",value:-10,advance:0.5}],expected:[0,52,-52,-52,-41.6,52,-52]};
  } else if(id==="checkbox" || id==="radio-button"){
    const checkbox=id==="checkbox";
    const input=checkbox?"checked":"selected";
    if(checkbox){
      shape("control","rect",0,0,92,92,primarySoft,{cornerRadius:19,stroke:{color:primary,thickness:4}});
    }else{
      shapes.push({id:"control",parent:"root",type:"ellipse",x:0,y:0,width:92,height:92,fill:{color:primarySoft},stroke:{color:primary,thickness:5}});
    }
    scene.groups!.push({id:"mark",parent:"root",x:0,y:0,scaleX:0.05,scaleY:0.05});
    if(checkbox){
      shape("selected-disc","rect",0,0,82,82,primaryStrong,{parent:"mark",cornerRadius:15});
      shapes.push({id:"check",parent:"mark",type:"polygon",x:0,y:0,closed:false,points:[{x:-22,y:0},{x:-7,y:15},{x:23,y:-19}],stroke:{color:"#FFFFFF",thickness:8,cap:"round",join:"round"}});
    }else shape("selected-disc","ellipse",0,0,50,50,primaryStrong,{parent:"mark"});
    const markState=(name:string,value:number)=>anim(name,60,[
      track("mark","scaleX",[[0,value],[60,value]],"linear"),
      track("mark","scaleY",[[0,value],[60,value]],"linear"),
      track("mark","opacity",[[0,value===1?1:0],[60,value===1?1:0]],"linear"),
    ]);
    markState("off",0.05);markState("on",1);
    scene.stateMachine={name:"Main",inputs:[{name:input,type:"bool",initial:false}],
      states:[{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[{from:"entry",to:"off"},{from:"off",to:"on",durationMs:Math.round(180/p.speed),condition:{input,value:true}},{from:"on",to:"off",durationMs:Math.round(180/p.speed),condition:{input,value:false}}],
      listeners:[{target:"control",type:"click",actions:[{input,value:checkbox?"toggle":true}]}]};
    probe={target:"mark",property:"scaleX",steps:[{input,value:true,advance:0.4/p.speed},{input,value:false,advance:0.4/p.speed},{input,value:true,advance:0.4/p.speed}],expected:[1,0.05,1]};
  } else if(id==="loading-dots"){
    const tracks:TrackSpec[]=[];
    for(let i=0;i<3;i++){
      const name="dot"+i;
      shape(name,"ellipse",(i-1)*36,0,22,22,i===1?accent:primary);
      const start=8+i*12;
      tracks.push(track(name,"y",[[0,0],[start,0],[start+12,-17],[start+24,0],[72,0]]));
      tracks.push(track(name,"scaleY",[[0,1],[start,1],[start+12,1.12],[start+24,1],[72,1]]));
    }
    anim("bounce",72,tracks,"loop");
  } else if(id==="error-cross"){
    group("error-badge");
    shape("halo","ellipse",0,0,124,124,primarySoft,{parent:"error-badge"});
    shape("disc","ellipse",0,0,94,94,primaryStrong,{parent:"error-badge"});
    for(const [i,sign] of [-1,1].entries()){
      shapes.push({id:"cross"+i,parent:"error-badge",type:"polygon",x:0,y:0,closed:false,points:[{x:-18,y:-18*sign},{x:18,y:18*sign}],stroke:{color:"#FFFFFF",thickness:9,cap:"round"}});
    }
    anim("error",60,[track("error-badge","x",[[0,0],[12,-9],[24,-9],[34,9],[44,-5],[52,2],[60,0]])]);
    constant("idle","error-badge","x",0);
    scene.stateMachine={name:"Main",inputs:[{name:"play",type:"trigger"}],states:[{name:"idle",animation:"idle"},{name:"error",animation:"error"}],
      transitions:[{from:"entry",to:"idle"},{from:"idle",to:"error",condition:{input:"play"}},{from:"error",to:"idle",exitTimeMs:Math.round(frames(60)*1000/60)}]};
    probe={target:"error-badge",property:"x",steps:[{input:"play",advance:frames(18)/60}],expected:[-9]};
  } else if(id==="warning-pulse"){
    group("pulse");
    shape("halo","ellipse",0,0,106,106,primarySoft,{parent:"pulse",opacity:0.65});
    shapes.push({id:"sign",parent:"root",type:"polygon",x:0,y:0,points:[{x:0,y:-43,radius:9},{x:48,y:38,radius:9},{x:-48,y:38,radius:9}],fill:{color:primaryStrong}});
    shape("bang","rect",0,-3,8,32,"#FFFFFF",{cornerRadius:4});
    shape("bang-dot","ellipse",0,21,9,9,"#FFFFFF");
    anim("pulse",120,[track("pulse","scaleX",[[0,0.92],[60,1.15],[120,0.92]]),track("pulse","scaleY",[[0,0.92],[60,1.15],[120,0.92]]),track("halo","opacity",[[0,0.65],[60,0.18],[120,0.65]])],"loop");
  } else if(id==="mascot-idle"){
    buildMascotIdle(scene,palette,p.speed,p.theme);
  } else if ((charIds as readonly string[]).includes(id)) { buildCharTemplate(id as typeof charIds[number],scene,palette,p.speed,p.theme); } else if ((atmosphereIds as readonly string[]).includes(id)) { buildAtmosphere(id as typeof atmosphereIds[number],scene,palette,p.speed); } else { probe=buildMoreTemplate(id as typeof moreTemplateIds[number],scene,palette,p.speed,p.theme); }
  return {scene, meta, parameters:p, tokens, probe};
}
