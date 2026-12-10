// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { z } from "zod";
import { generateTokens } from "./designTokens.js";
import type { SceneSpec, ShapeSpec, TrackSpec, AnimationSpec } from "./rivWriter.js";
import { buildMascotIdle } from "./mascotTemplate.js";
import { buildMoreTemplate, moreTemplateIds } from "./moreTemplates.js";
import { buildAtmosphere, atmosphereIds } from "./atmosphereTemplates.js";
import { uiBuilders } from "./ui/index.js";
import type { BehaviorProbe, UiBuilder } from "./ui/types.js";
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
export type { BehaviorProbe } from "./ui/types.js";
export const uiOverrides: Record<string, UiBuilder> = { ...uiBuilders };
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
  const ui = uiOverrides[id];
  if (ui) { probe = ui({id,scene,palette,speed:p.speed,theme:p.theme,width:p.width,height:p.height,frames}) ?? undefined; } else if(id==="success-check"){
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
    shape("track-active","rect",0,0,108,54,primaryStrong,{cornerRadius:27,opacity:0,z:.25});
    shape("knob-shadow","ellipse",-27,2,44,42,"#101522",{opacity:.22,z:.5});
    shape("knob-glint","ellipse",-6,-9,8,8,"#FFFFFF",{parent:"knob",opacity:.90,z:4});
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:f===0?0:frames(f),value,...(easing?{easing}:{})}))
    });
    anim("idle",1,[
      motion("knob","x",[[0,-27]]),
      motion("knob","scaleX",[[0,1]]),
      motion("knob","scaleY",[[0,1]]),
      motion("track-active","opacity",[[0,0]]),
      motion("knob-shadow","x",[[0,-27]]),
      motion("knob-shadow","y",[[0,2]]),
      motion("knob-shadow","opacity",[[0,.22]]),
      motion("knob-glint","x",[[0,-6]]),
      motion("knob-glint","y",[[0,-9]]),
      motion("knob-glint","opacity",[[0,.90]])
    ]);
    // Compress at the edges so anticipation and rebound remain inside the rail.
    anim("on",24,[
      motion("knob","x",[[0,-27],[3,-29,"ease-out"],[6,-23,"ease-in"],[12,19,"smooth"],[15,30,"ease-out"],[18,26,"ease-out"],[24,27,"ease-in-out"]]),
      motion("knob","scaleX",[[0,1],[3,.86,"ease-out"],[6,.97,"ease-in"],[9,1.15,"ease-out"],[15,.91,"ease-out"],[18,1.035,"ease-out"],[24,1,"ease-in-out"]]),
      motion("knob","scaleY",[[0,1],[3,.94,"ease-out"],[9,.87,"ease-in-out"],[15,1.025,"ease-out"],[18,.985,"ease-out"],[24,1,"ease-in-out"]]),
      motion("track-active","opacity",[[0,0],[3,.04,"ease-out"],[6,.12,"ease-in"],[12,.72,"smooth"],[18,1,"emphasized-decel"],[24,1,"hold"]]),
      motion("knob-shadow","x",[[0,-27],[3,-28.5,"ease-out"],[6,-26,"ease-in"],[12,12.5,"smooth"],[15,24,"ease-out"],[18,28,"ease-out"],[24,27,"ease-in-out"]]),
      motion("knob-shadow","y",[[0,2],[3,2,"hold"],[6,2.5,"ease-out"],[12,3.5,"ease-out"],[15,4,"ease-out"],[18,4.5,"ease-out"],[24,2,"ease-in-out"]]),
      motion("knob-shadow","opacity",[[0,.22],[6,.24,"ease-out"],[12,.32,"ease-out"],[15,.35,"ease-out"],[18,.32,"ease-in-out"],[24,.22,"ease-out"]]),
      motion("knob-glint","x",[[0,-6],[6,-6,"hold"],[12,-11,"ease-out"],[18,-3,"ease-out"],[24,-6,"ease-in-out"]]),
      motion("knob-glint","y",[[0,-9],[6,-9,"hold"],[12,-11,"ease-out"],[18,-7,"ease-out"],[24,-9,"ease-in-out"]]),
      motion("knob-glint","opacity",[[0,.90],[6,.76,"ease-in"],[15,1,"emphasized-decel"],[24,.90,"ease-in-out"]])
    ]);
    anim("off",21,[
      motion("knob","x",[[0,27],[3,29,"ease-out"],[6,22,"ease-in"],[12,-30,"emphasized-decel"],[15,-25.5,"ease-out"],[21,-27,"ease-in-out"]]),
      motion("knob","scaleX",[[0,1],[3,.87,"ease-out"],[6,1.12,"ease-in-out"],[12,.91,"ease-out"],[15,1.035,"ease-out"],[21,1,"ease-in-out"]]),
      motion("knob","scaleY",[[0,1],[3,.95,"ease-out"],[6,.89,"ease-in"],[12,1.025,"ease-out"],[15,.985,"ease-out"],[21,1,"ease-in-out"]]),
      motion("track-active","opacity",[[0,1],[3,.94,"ease-out"],[6,.76,"ease-in"],[12,.20,"emphasized-accel"],[18,0,"ease-out"],[21,0,"hold"]]),
      motion("knob-shadow","x",[[0,27],[3,28.5,"ease-out"],[6,25,"ease-in"],[12,-23.5,"emphasized-decel"],[15,-28,"ease-out"],[21,-27,"ease-in-out"]]),
      motion("knob-shadow","y",[[0,2],[3,2,"hold"],[6,2.5,"ease-out"],[12,4,"ease-out"],[15,4.5,"ease-out"],[21,2,"ease-in-out"]]),
      motion("knob-shadow","opacity",[[0,.22],[3,.22,"hold"],[9,.30,"ease-out"],[12,.35,"ease-out"],[15,.32,"ease-in-out"],[21,.22,"ease-out"]]),
      motion("knob-glint","x",[[0,-6],[3,-6,"hold"],[9,-1,"ease-out"],[15,-9,"ease-out"],[21,-6,"ease-in-out"]]),
      motion("knob-glint","y",[[0,-9],[3,-9,"hold"],[9,-11,"ease-out"],[15,-7,"ease-out"],[21,-9,"ease-in-out"]]),
      motion("knob-glint","opacity",[[0,.90],[6,.74,"ease-in"],[12,1,"ease-out"],[21,.90,"ease-in-out"]])
    ]);
    const mix=Math.round(25/p.speed);
    scene.stateMachine={name:"Main",inputs:[{name:"isOn",type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",durationMs:mix,condition:{input:"isOn",value:true}},
        {from:"off",to:"on",durationMs:mix,condition:{input:"isOn",value:true}},
        {from:"on",to:"off",durationMs:mix,condition:{input:"isOn",value:false}}
      ],listeners:[{target:"track",type:"click",actions:[{input:"isOn",value:"toggle"}]}]};
    const advance=Math.max(.45/p.speed,(frames(24)+3)/60);
    probe={target:"knob",property:"x",steps:[{input:"isOn",value:true,advance},{input:"isOn",value:false,advance}],expected:[27,-27]};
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
    scene.groups!.push({id:"mark",parent:"root",x:0,y:0,scaleX:0.05,scaleY:0.05,opacity:0});
    if(checkbox){
      shape("selected-disc","rect",0,0,82,82,primaryStrong,{parent:"mark",cornerRadius:15,z:1});
      shapes.push({id:"check",parent:"mark",type:"polygon",x:0,y:0,z:2,opacity:0,closed:false,points:[{x:-22,y:0},{x:-7,y:15},{x:23,y:-19}],stroke:{color:"#FFFFFF",thickness:8,cap:"round",join:"round",trim:{start:0,end:0}}});
    }else{
      shapes.push({id:"selection-ripple",parent:"root",type:"ellipse",x:0,y:0,width:56,height:56,scaleX:.75,scaleY:.75,opacity:0,z:1,stroke:{color:palette.text,thickness:4,cap:"round"}});
      shape("selected-disc","ellipse",0,0,50,50,primaryStrong,{parent:"mark",z:2});
    }
    type MotionKey=[number,number,TrackSpec["keyframes"][number]["easing"]?];
    const motion=(target:string,property:TrackSpec["property"],keys:MotionKey[]):TrackSpec=>({
      target,property,keyframes:keys.map(([f,value,easing])=>({frame:f===0?0:frames(f),value,...(easing?{easing}:{})}))
    });
    const idleTracks:TrackSpec[]=[
      motion("control","scaleX",[[0,1]]),
      motion("control","scaleY",[[0,1]]),
      motion("mark","scaleX",[[0,.05]]),
      motion("mark","scaleY",[[0,.05]]),
      motion("mark","opacity",[[0,0]]),
      motion("selected-disc","scaleX",[[0,1]]),
      motion("selected-disc","scaleY",[[0,1]])
    ];
    // The outer control must react before its selected surface reaches full size.
    const onTracks:TrackSpec[]=[
      motion("control","scaleX",[[0,1],[3,.925,"ease-out"],[6,.99,"ease-in"],[12,1.025,"ease-out"],[18,.995,"ease-out"],[21,1,"ease-in-out"]]),
      motion("control","scaleY",[[0,1],[3,.925,"ease-out"],[6,.99,"ease-in"],[12,1.025,"ease-out"],[18,.995,"ease-out"],[21,1,"ease-in-out"]]),
      motion("mark","scaleX",checkbox?[[0,.05],[3,.32,"ease-in"],[6,.76,"emphasized-decel"],[12,1.035,"ease-out"],[15,.975,"ease-out"],[21,1,"ease-out-back"]]:[[0,.05],[3,.12,"ease-in"],[6,.60,"emphasized-decel"],[12,1.15,"ease-out"],[18,.965,"ease-out"],[21,1,"ease-out"]]),
      motion("mark","scaleY",checkbox?[[0,.05],[3,.28,"ease-in"],[6,.72,"emphasized-decel"],[12,1.035,"ease-out"],[15,.975,"ease-out"],[21,1,"ease-out-back"]]:[[0,.05],[3,.12,"ease-in"],[6,.58,"emphasized-decel"],[12,1.15,"ease-out"],[18,.965,"ease-out"],[21,1,"ease-out"]]),
      motion("mark","opacity",checkbox?[[0,0],[3,.70,"ease-out"],[6,1,"emphasized-decel"]]:[[0,0],[3,.65,"ease-out"],[9,1,"emphasized-decel"]]),
      motion("selected-disc","scaleX",[[0,1],[3,.90,"ease-in"],[9,.98,"ease-out"],[12,1,"ease-out"],[21,1,"hold"]]),
      motion("selected-disc","scaleY",[[0,1],[3,.90,"ease-in"],[9,.98,"ease-out"],[12,1,"ease-out"],[21,1,"hold"]])
    ];
    const offTracks:TrackSpec[]=[
      motion("control","scaleX",[[0,1],[3,.97,"ease-out"],[9,1.035,"ease-out"],[15,.995,"ease-out"],[18,1,"ease-in-out"]]),
      motion("control","scaleY",[[0,1],[3,.97,"ease-out"],[9,1.035,"ease-out"],[15,.995,"ease-out"],[18,1,"ease-in-out"]]),
      motion("mark","scaleX",[[0,1],[3,checkbox?1.025:1.09,"ease-out"],[6,.88,"ease-in"],[12,.25,"emphasized-accel"],[15,.05,"ease-out"],[18,.05,"hold"]]),
      motion("mark","scaleY",[[0,1],[3,checkbox?1.025:1.09,"ease-out"],[6,.88,"ease-in"],[12,.25,"emphasized-accel"],[15,.05,"ease-out"],[18,.05,"hold"]]),
      motion("mark","opacity",[[0,1],[3,1,"hold"],[6,.92,"ease-in"],[12,.22,"emphasized-accel"],[15,0,"ease-out"],[18,0,"hold"]]),
      motion("selected-disc","scaleX",[[0,1],[3,.94,"ease-in"],[9,.90,"ease-in"],[15,1,"ease-out"],[18,1,"hold"]]),
      motion("selected-disc","scaleY",[[0,1],[3,.94,"ease-in"],[9,.90,"ease-in"],[15,1,"ease-out"],[18,1,"hold"]])
    ];
    if(checkbox){
      // Separate the confirmation gesture from the selected surface.
      idleTracks.push(
        motion("check","trimEnd",[[0,0]]),
        motion("check","opacity",[[0,0]])
      );
      onTracks.push(
        motion("check","trimEnd",[[0,0],[3,.24,"ease-out"],[6,.48,"ease-out"],[12,1,"ease-out"],[21,1,"hold"]]),
        motion("check","opacity",[[0,0],[3,.90,"ease-out"],[6,1,"ease-out"],[21,1,"hold"]])
      );
      offTracks.push(
        motion("check","trimEnd",[[0,1],[3,.82,"ease-in"],[9,0,"emphasized-accel"],[15,0,"hold"]]),
        motion("check","opacity",[[0,1],[3,1,"hold"],[9,.65,"ease-in"],[12,0,"ease-out"],[15,0,"hold"]])
      );
    }else{
      // Keep the ripple concentric and inside the control, including its scaled stroke.
      const discColor=(keys:Array<[number,string,TrackSpec["keyframes"][number]["easing"]?]>):TrackSpec=>({
        target:"selected-disc",property:"fillColor",keyframes:keys.map(([f,color,easing])=>({frame:f===0?0:frames(f),color,...(easing?{easing}:{})}))
      });
      idleTracks.push(
        motion("selection-ripple","scaleX",[[0,.75]]),
        motion("selection-ripple","scaleY",[[0,.75]]),
        motion("selection-ripple","width",[[0,56]]),
        motion("selection-ripple","height",[[0,56]]),
        motion("selection-ripple","opacity",[[0,0]]),
        discColor([[0,primaryStrong]])
      );
      onTracks.push(
        motion("selection-ripple","scaleX",[[0,.75],[3,.75,"hold"],[9,1.16,"emphasized-decel"],[15,1.32,"ease-out"],[18,1.32,"hold"],[21,.75,"hold"]]),
        motion("selection-ripple","scaleY",[[0,.75],[3,.75,"hold"],[9,1.16,"emphasized-decel"],[15,1.32,"ease-out"],[18,1.32,"hold"],[21,.75,"hold"]]),
        motion("selection-ripple","width",[[0,56],[6,56,"hold"],[15,60,"ease-out"],[18,60,"hold"],[21,56,"hold"]]),
        motion("selection-ripple","height",[[0,56],[6,56,"hold"],[15,60,"ease-out"],[18,60,"hold"],[21,56,"hold"]]),
        motion("selection-ripple","opacity",[[0,0],[3,0,"hold"],[6,.86,"ease-out"],[12,.64,"ease-in"],[18,0,"ease-in-out"],[21,0,"hold"]]),
        discColor([[0,primaryStrong],[6,primary,"ease-out"],[12,primary,"hold"],[21,primaryStrong,"ease-in-out"]])
      );
      offTracks.push(
        motion("selection-ripple","scaleX",[[0,.75],[3,.98,"ease-in"],[6,1.20,"ease-in-out"],[12,.75,"emphasized-accel"],[15,.75,"hold"]]),
        motion("selection-ripple","scaleY",[[0,.75],[3,.98,"ease-in"],[6,1.20,"ease-in-out"],[12,.75,"emphasized-accel"],[15,.75,"hold"]]),
        motion("selection-ripple","width",[[0,56],[3,60,"ease-in"],[12,56,"ease-in"],[15,56,"hold"]]),
        motion("selection-ripple","height",[[0,56],[3,60,"ease-in"],[12,56,"ease-in"],[15,56,"hold"]]),
        motion("selection-ripple","opacity",[[0,0],[3,.28,"ease-in"],[6,.42,"ease-in-out"],[12,0,"ease-out"],[15,0,"hold"]]),
        discColor([[0,primaryStrong],[3,primaryStrong,"hold"],[9,primary,"ease-in"],[15,primaryStrong,"ease-in-out"]])
      );
    }
    anim("idle",1,idleTracks);
    anim("on",21,onTracks);
    anim("off",18,offTracks);
    const mix=Math.round(25/p.speed);
    scene.stateMachine={name:"Main",inputs:[{name:input,type:"bool",initial:false}],
      states:[{name:"idle",animation:"idle"},{name:"off",animation:"off"},{name:"on",animation:"on"}],
      transitions:[
        {from:"entry",to:"idle"},
        {from:"idle",to:"on",durationMs:mix,condition:{input,value:true}},
        {from:"off",to:"on",durationMs:mix,condition:{input,value:true}},
        {from:"on",to:"off",durationMs:mix,condition:{input,value:false}}
      ],
      listeners:[{target:"control",type:"click",actions:[{input,value:checkbox?"toggle":true}]}]};
    const advance=Math.max(.45/p.speed,(frames(21)+3)/60);
    probe={target:"mark",property:"scaleX",steps:[{input,value:true,advance},{input,value:false,advance},{input,value:true,advance}],expected:[1,0.05,1]};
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
