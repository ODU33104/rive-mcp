// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { z } from "zod";
import { generateTokens } from "./designTokens.js";
import type { SceneSpec, ShapeSpec, TrackSpec, AnimationSpec } from "./rivWriter.js";

export const templateIds = ["success-check", "toggle-switch", "loading-spinner", "progress-ring", "mascot-idle"] as const;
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
  { id: "mascot-idle", category: "character", color: "#EC4899", input: null },
] as const;
export interface BehaviorProbe {
  target: string;
  property: "x" | "scaleX";
  steps: Array<{ input: string; value?: boolean | number; advance: number }>;
  expected: number[];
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
  } else {
    group("mascot");
    shape("body","ellipse",0,10,86,76,primary,{parent:"mascot"});
    shape("earL","ellipse",-28,-30,24,40,primaryStrong,{parent:"mascot",rotation:-18});
    shape("earR","ellipse",28,-30,24,40,primaryStrong,{parent:"mascot",rotation:18});
    shape("eyeL","ellipse",-16,0,9,13,bg,{parent:"mascot"});
    shape("eyeR","ellipse",16,0,9,13,bg,{parent:"mascot"});
    shape("nose","ellipse",0,13,9,7,accent,{parent:"mascot"});
    shape("belly","ellipse",0,30,32,16,primarySoft,{parent:"mascot"});
    anim("idle",120,[track("mascot","y",[[0,0],[60,-8],[120,0]]),track("mascot","scaleY",[[0,1],[60,1.06],[120,1]]),track("eyeL","scaleY",[[0,1],[84,1],[90,0.1],[96,1],[120,1]]),track("eyeR","scaleY",[[0,1],[84,1],[90,0.1],[96,1],[120,1]])],"loop");
  }
  return {scene, meta, parameters:p, tokens, probe};
}
