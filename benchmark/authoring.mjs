// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Track 2: the same small animation written in each tool's own source format,
// then broken in the same way in both.

const rml = `<Rive version="1" kind="fragment">
    <Artboard defaultStateMachineId="0:7" width="200" height="200" name="Main" id="0:2">
        <Fill name="Background">
            <SolidColor colorValue="FF1D1D1D" name="Color"/>
        </Fill>
        <Shape x="100" y="100" name="Box" id="0:14">
            <Rectangle originX="0.5" originY="0.5" width="80" height="80" name="Path"/>
            <Fill name="Fill">
                <SolidColor colorValue="FF57A5E0" name="Color"/>
            </Fill>
        </Shape>
        <StateMachine name="State" id="0:7">
            <StateMachineBool name="active" id="0:40"/>
            <StateMachineLayer name="Layer 1" id="0:8">
                <AnyState/>
                <ExitState/>
                <EntryState>
                    <StateTransition stateToId="0:12"/>
                </EntryState>
                <AnimationState animationId="0:20" id="0:12">
                    <StateTransition stateToId="0:13">
                        <TransitionBoolCondition inputId="0:40" opValue="equal"/>
                    </StateTransition>
                </AnimationState>
                <AnimationState animationId="0:21" id="0:13">
                    <StateTransition stateToId="0:12">
                        <TransitionBoolCondition inputId="0:40" opValue="notEqual"/>
                    </StateTransition>
                </AnimationState>
            </StateMachineLayer>
        </StateMachine>
        <LinearAnimation loopValue="1" fps="60" duration="60" name="idle" id="0:20">
            <KeyedObject objectId="0:14">
                <KeyedProperty propertyKey="15">
                    <KeyFrameDouble value="0" interpolationType="1"/>
                    <KeyFrameDouble value="0.2" interpolationType="1" frame="60"/>
                </KeyedProperty>
            </KeyedObject>
        </LinearAnimation>
        <LinearAnimation loopValue="1" fps="60" duration="60" name="spin" id="0:21">
            <KeyedObject objectId="0:14">
                <KeyedProperty propertyKey="15">
                    <KeyFrameDouble value="0" interpolationType="1"/>
                    <KeyFrameDouble value="6.2831855" interpolationType="1" frame="60"/>
                </KeyedProperty>
            </KeyedObject>
        </LinearAnimation>
    </Artboard>
</Rive>
`;

const track = (end) => ({ target: "box", property: "rotation", keyframes: [{ frame: 0, value: 0 }, { frame: 60, value: end }] });
const scene = () => ({
  artboard: { name: "Main", width: 200, height: 200 },
  backgroundColor: "#1D1D1D",
  shapes: [{ type: "rect", id: "box", x: 100, y: 100, width: 80, height: 80, fill: { color: "#57A5E0" } }],
  animations: [
    { name: "idle", fps: 60, duration: 60, loop: "loop", tracks: [track(12)] },
    { name: "spin", fps: 60, duration: 60, loop: "loop", tracks: [track(360)] },
  ],
  stateMachine: {
    name: "State",
    inputs: [{ name: "active", type: "bool" }],
    layers: [{
      name: "Layer 1",
      states: [{ name: "idle", animation: "idle" }, { name: "spin", animation: "spin" }],
      transitions: [
        { from: "entry", to: "idle" },
        { from: "idle", to: "spin", condition: { input: "active", op: "==", value: true } },
        { from: "spin", to: "idle", condition: { input: "active", op: "==", value: false } },
      ],
    }],
  },
});

const swap = (from, to) => {
  if (rml.split(from).length !== 2) throw new Error(`RML text must occur once: ${from}`);
  return rml.replace(from, to);
};
const change = (fn) => { const s = scene(); fn(s); return s; };

export const authoringCases = [
  { id: "healthy", expect: "accept", what: "No mistake", rml, scene: scene() },
  { id: "healthy-second-shape", expect: "accept", what: "No mistake; one more shape",
    rml: swap(`        <StateMachine name="State"`, `        <Shape x="30" y="30" name="Dot" id="0:15">
            <Ellipse originX="0.5" originY="0.5" width="20" height="20" name="Path"/>
            <Fill name="Fill">
                <SolidColor colorValue="FFFFCC66" name="Color"/>
            </Fill>
        </Shape>
        <StateMachine name="State"`),
    scene: change((s) => s.shapes.push({ type: "ellipse", id: "dot", x: 30, y: 30, width: 20, height: 20, fill: { color: "#FFCC66" } })) },
  { id: "misspelled-property", expect: "report", what: "`width` is written `widht`",
    rml: swap(`width="80"`, `widht="80"`),
    scene: change((s) => { const b = s.shapes[0]; b.widht = b.width; delete b.width; }) },
  { id: "unknown-shape", expect: "report", what: "A shape type that does not exist",
    rml: swap("<Rectangle ", "<Rectangel "),
    scene: change((s) => { s.shapes[0].type = "rectangel"; }) },
  { id: "bad-color", expect: "report", what: "A colour that is not a colour",
    rml: swap("FF57A5E0", "FF57A5GG"),
    scene: change((s) => { s.shapes[0].fill.color = "#57A5GG"; }) },
  { id: "bad-number", expect: "report", what: "Text where a number belongs",
    rml: swap(`height="80"`, `height="tall"`),
    scene: change((s) => { s.shapes[0].height = "tall"; }) },
  { id: "duplicate-id", expect: "report", what: "Two shapes with the same id",
    rml: swap(`        <StateMachine name="State"`, `        <Shape x="30" y="30" name="Dot" id="0:14">
            <Ellipse originX="0.5" originY="0.5" width="20" height="20" name="Path"/>
            <Fill name="Fill">
                <SolidColor colorValue="FFFFCC66" name="Color"/>
            </Fill>
        </Shape>
        <StateMachine name="State"`),
    scene: change((s) => s.shapes.push({ type: "ellipse", id: "box", x: 30, y: 30, width: 20, height: 20, fill: { color: "#FFCC66" } })) },
  { id: "missing-animation-target", expect: "report", what: "An animation moves an object that does not exist",
    rml: rml.replace(`<KeyedObject objectId="0:14">`, `<KeyedObject objectId="0:99">`),
    scene: change((s) => { s.animations[0].tracks[0].target = "bix"; }) },
  { id: "missing-state-animation", expect: "report", what: "A state plays an animation that does not exist",
    rml: swap(`animationId="0:21"`, `animationId="0:99"`),
    scene: change((s) => { s.stateMachine.layers[0].states[1].animation = "spinn"; }) },
  { id: "missing-transition-target", expect: "report", what: "A transition goes to a state that does not exist",
    rml: swap(`stateToId="0:13"`, `stateToId="0:99"`),
    scene: change((s) => { s.stateMachine.layers[0].transitions[1].to = "spinn"; }) },
  { id: "missing-input", expect: "report", what: "A condition reads an input that does not exist",
    rml: swap(`inputId="0:40" opValue="equal"`, `inputId="0:99" opValue="equal"`),
    scene: change((s) => { s.stateMachine.layers[0].transitions[1].condition.input = "activ"; }) },
  { id: "unreachable-state", expect: "report", what: "No transition leads to a state",
    rml: swap(`
                    <StateTransition stateToId="0:13">
                        <TransitionBoolCondition inputId="0:40" opValue="equal"/>
                    </StateTransition>
`, "\n"),
    scene: change((s) => { s.stateMachine.layers[0].transitions.splice(1, 1); }) },
  { id: "key-after-end", expect: "report", what: "The last keyframe is after the end of the animation",
    rml: swap(`value="6.2831855" interpolationType="1" frame="60"`, `value="6.2831855" interpolationType="1" frame="600"`),
    scene: change((s) => { s.animations[1].tracks[0].keyframes[1].frame = 600; }) },
  { id: "no-paint", expect: "report", what: "A shape with no fill and no stroke, so nothing is drawn",
    rml: rml.replace(/(<Rectangle [^\n]*\n)\s*<Fill name="Fill">[\s\S]*?<\/Fill>\n/, "$1"),
    scene: change((s) => { delete s.shapes[0].fill; }) },
];
