// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Track 1: healthy .riv files, and copies of them broken in one known way.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { propInfo, readRiv, typeName, writeRawRiv } from "../dist/rivBinary.js";

export const healthy = [
  "docs/media/ui-prototype-demo.riv", "samples/cosmic-journey/cosmic.riv", "samples/launch-success/launch.riv",
  "samples/night-delivery/delivery.riv", "samples/showcase-orbit/orbit.riv", "samples/showcase-titlecard/titlecard.riv",
  "samples/showcase.riv", "samples/vehicles.riv", "samples/weather-widget/weather.riv",
  "samples/ref/constrained.riv", "samples/ref/electrified_button_nested_text.riv", "samples/ref/hello_world_text.riv",
  "samples/ref/multitouch.riv", "samples/ref/rating.riv", "samples/ref/runtime_nested_inputs.riv",
  "samples/ref/switch_event_example.riv", "samples/ref/two_bone_ik.riv", "samples/ref/url_event_button.riv",
  "samples/ref/wasm_nested_inputs.riv",
];
const bases = ["samples/ref/runtime_nested_inputs.riv", "samples/ref/switch_event_example.riv", "samples/ref/rating.riv",
  "samples/ref/electrified_button_nested_text.riv", "samples/vehicles.riv"];

const NOWHERE = 4000; // more objects than any artboard in the base files has inputs, states or animations
const field = (o, name) => o.raw.find((r) => propInfo(r.key)?.name === name);
const middle = (list) => list[Math.floor(list.length / 2)];
const pick = (dump, type, prop) => middle(dump.objects.filter((o) => type.test(typeName(o.typeKey)) && field(o, prop)));

/** Rewrites one property of one object, everything else is written back unchanged. */
const setOne = (type, prop, value) => (bytes) => {
  const dump = readRiv(bytes);
  const target = pick(dump, type, prop);
  if (!target) return null;
  field(target, prop).value = value;
  return writeRawRiv(dump);
};

const breakages = [
  ["truncated", "the last third of the file is missing", (b) => b.slice(0, Math.floor(b.length * 2 / 3))],
  ["bad-magic", "the first byte of the header is wrong", (b) => { const c = b.slice(); c[0] = 0x51; return c; }],
  ["future-major", "the header says major version 99", (b) => { const c = b.slice(); c[4] = 99; return c; }],
  ["zeroed-bytes", "16 bytes in the middle are zero", (b) => { const c = b.slice(); c.fill(0, c.length >> 1, (c.length >> 1) + 16); return c; }],
  ["lost-key-target", "an animation moves an object that does not exist", setOne(/^KeyedObject$/, "objectId", NOWHERE)],
  ["lost-state", "a transition leads to a state that does not exist", setOne(/^StateTransition$/, "stateToId", NOWHERE)],
  ["lost-animation", "a state plays an animation that does not exist", setOne(/^AnimationState$/, "animationId", NOWHERE)],
  ["lost-input", "a transition condition reads an input that does not exist", setOne(/^Transition\w+Condition$/, "inputId", NOWHERE)],
  ["parent-loop", "two objects are each other's parent", (bytes) => {
    const dump = readRiv(bytes);
    let artboard = 0;
    for (const o of dump.objects) {
      if (typeName(o.typeKey) === "Artboard") artboard = o.index;
      const up = field(o, "parentId");
      const parent = up && up.value > 0 ? dump.objects[artboard + up.value] : null;
      const upper = parent && field(parent, "parentId");
      if (!upper) continue;
      upper.value = o.index - artboard;
      return writeRawRiv(dump);
    }
    return null;
  }],
  ["nan-position", "the x of a shape is NaN", setOne(/^Shape$/, "x", NaN)],
];

// Written after `verify` was fixed for the list above, on files that list does not use.
// The first run on them is kept in first-run.json; the four misses it found were fixed later.
const unseenBases = ["samples/ref/two_bone_ik.riv", "samples/ref/constrained.riv", "samples/ref/url_event_button.riv",
  "samples/ref/multitouch.riv", "samples/ref/wasm_nested_inputs.riv", "samples/ref/hello_world_text.riv", "samples/launch-success/launch.riv"];
const unseenBreakages = [
  ["tail-missing", "the last 40 bytes are missing", (b) => b.slice(0, -40)],
  ["infinite-scale", "the horizontal scale of an object is infinite", setOne(/./, "scaleX", Infinity)],
  ["nan-key", "a key of an animation is NaN", setOne(/^KeyFrameDouble$/, "value", NaN)],
  ["lost-clip", "a clip uses a shape that does not exist", setOne(/^ClippingShape$/, "sourceId", NOWHERE)],
  ["lost-bone", "a skin is tied to a bone that does not exist", setOne(/^Tendon$/, "boneId", NOWHERE)],
  ["lost-constraint-target", "a constraint follows an object that does not exist", setOne(/Constraint$/, "targetId", NOWHERE)],
  ["lost-artboard", "a nested artboard shows an artboard that does not exist", setOne(/^NestedArtboard$/, "artboardId", NOWHERE)],
  ["lost-listener-target", "a listener listens on an object that does not exist", setOne(/Listener/, "targetId", NOWHERE)],
  ["lost-easing", "a key uses an easing curve that does not exist", setOne(/^KeyFrame/, "interpolatorId", NOWHERE)],
  ["lost-style", "a piece of text uses a style that does not exist", setOne(/^TextValueRun$/, "styleId", NOWHERE)],
];

export const brokenFiles = () => breakAll(bases, breakages);
export const unseenFiles = () => breakAll(unseenBases, unseenBreakages);
function breakAll(files, kinds) {
  return files.flatMap((path) => {
    const bytes = new Uint8Array(readFileSync(path));
    return kinds.flatMap(([kind, what, apply]) => {
      const out = apply(bytes);
      return out ? [{ id: `${basename(path, ".riv")}/${kind}`, kind, what, bytes: new Uint8Array(out) }] : [];
    });
  });
}

/** Track 3: edits that break the app using the file, and edits that do not. */
const edited = (path, type, change) => {
  const dump = readRiv(new Uint8Array(readFileSync(path)));
  const target = dump.objects.find((o) => typeName(o.typeKey) === type);
  change(target, dump);
  return { path, bytes: new Uint8Array(writeRawRiv(dump)) };
};
const rename = (o) => { const f = o.raw.find((r) => propInfo(r.key)?.name === "name"); f.value += "2"; };
const SWITCH = "samples/ref/switch_event_example.riv", RATING = "samples/ref/rating.riv";
export function contractCases() {
  const typeKeyOf = (path, type) => readRiv(new Uint8Array(readFileSync(path))).objects.find((o) => typeName(o.typeKey) === type).typeKey;
  return [
    { id: "rename-trigger", breaking: true, ...edited(SWITCH, "StateMachineTrigger", rename) },
    { id: "rename-bool", breaking: true, ...edited(SWITCH, "StateMachineBool", rename) },
    { id: "rename-number", breaking: true, ...edited(RATING, "StateMachineNumber", rename) },
    { id: "bool-becomes-trigger", breaking: true, ...edited(SWITCH, "StateMachineBool", (o) => {
      o.typeKey = typeKeyOf(SWITCH, "StateMachineTrigger");
      o.raw = o.raw.filter((r) => propInfo(r.key)?.name === "name");
    }) },
    { id: "rename-state-machine", breaking: true, ...edited(SWITCH, "StateMachine", rename) },
    { id: "rename-artboard", breaking: true, ...edited(SWITCH, "Artboard", rename) },
    { id: "rename-event", breaking: true, ...edited(RATING, "Event", rename) },
    { id: "recolor", breaking: false, ...edited(SWITCH, "SolidColor", (o) => { o.raw.find((r) => r.fieldType === 3).value = 0xff3366ff; }) },
    { id: "move-shape", breaking: false, ...edited(SWITCH, "Shape", (o) => { field(o, "x").value += 5; }) },
    { id: "rename-shape", breaking: false, ...edited(SWITCH, "Shape", rename) },
    { id: "retime-key", breaking: false, ...edited(RATING, "KeyFrameDouble", (o) => { field(o, "value").value *= 1.1; }) },
  ];
}

/** Track 4: edits asked to stay inside one animation; half of them do not. */
const track = (target, property, ...values) => ({ target, property, keyframes: values.map((value, i) => ({ frame: i * 30, value })) });
const clip = (name, y) => ({ name, fps: 60, duration: 60, loop: "loop", tracks: [track("head", "y", 100, y, 100)] });
export const scopeScene = {
  artboard: { name: "Face", width: 200, height: 200 },
  shapes: [
    { type: "ellipse", id: "head", x: 100, y: 100, width: 120, height: 120, fill: { color: "#FFCC66" } },
    { type: "rect", id: "badge", x: 170, y: 30, width: 30, height: 30, fill: { color: "#3366FF" } },
  ],
  animations: [clip("idle", 104), clip("happy", 80), clip("sad", 112)],
};
const key = (animation, value) => [{ op: "setKeyframes", name: "head", animation, property: "y", mode: "add", keyframes: [{ frame: 30, value }] }];
const move = (name, x) => [{ op: "set", name, type: "Shape", set: { x } }];
export const scopeCases = [
  { id: "key-in-happy", leaks: false, scope: { animations: ["happy"] }, edits: key("happy", 60) },
  { id: "badge-in-region", leaks: false, scope: { region: [145, 10, 50, 40] }, edits: move("badge", 165) },
  { id: "key-late-in-happy", leaks: false, scope: { animations: ["happy"], time: [0, 1] }, edits: key("happy", 70) },
  { id: "key-in-sad", leaks: true, scope: { animations: ["happy"] }, edits: key("sad", 150) },
  { id: "badge-moves-in-every-animation", leaks: true, scope: { animations: ["happy"] }, edits: move("badge", 150) },
  { id: "badge-leaves-region", leaks: true, scope: { region: [156, 10, 44, 40] }, edits: move("badge", 165) },
];
