// Motion engine: pure-function checks plus a real-runtime round trip (baked keys played through a state machine).
import assert from "node:assert/strict";
const deadline = setTimeout(() => { console.error("FAIL: 3 minute limit"); process.exit(1); }, 180000);
const M = await import("../dist/motion.js");
const { createRiv } = await import("../dist/rivWriter.js");
const { RiveHost } = await import("../dist/riveHost.js");
const { PAGE_SCRIPT } = await import("../dist/pageScript.js");
const { simulate, bake, bakeTrack, durationFrames, springFor, SPRING, squash, periodic, followLoop, follow, evalCurve } = M;
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  " + detail : ""}`); };

// Evaluate baked keys exactly as the runtime does: cubic bezier with x control points fixed at 1/3, 2/3.
function evalKeys(keys, fps, tau) {
  const f = tau * fps;
  if (f <= keys[0].frame) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    if (f <= keys[i].frame) {
      const a = keys[i - 1], b = keys[i], s = (f - a.frame) / (b.frame - a.frame);
      const e = b.easing;
      if (e === "linear" || !e) return a.value + (b.value - a.value) * s;
      const y1 = e[1], y2 = e[3], u = 1 - s;
      return a.value + (b.value - a.value) * (3 * u * u * s * y1 + 3 * u * s * s * y2 + s ** 3);
    }
  }
  return keys[keys.length - 1].value;
}
// Slope in units per second at key i, from its left or right interval.
function keyVel(keys, fps, i, side) {
  const j = side === "L" ? i : i + 1, a = keys[j - 1], b = keys[j], d = b.value - a.value, h = (b.frame - a.frame) / fps;
  const e = b.easing;
  if (e === "linear" || !e) return d / h;
  return side === "R" ? (3 * e[1] * d) / h : (3 * (1 - e[3]) * d) / h;
}

// (a)(b) bake accuracy and C1 continuity
const curves = {
  travel: simulate({ from: 0, steps: [{ at: 0, to: -6 }, { at: 0.06, to: 100 }], spring: SPRING.travel }),
  wobble: simulate({ from: 0, steps: [{ at: 0, to: 50 }], spring: SPRING.wobble, hold: 0.3 }),
  chain: simulate({ from: 10, steps: [{ at: 0, to: 60 }, { at: 0.3, to: 20 }], spring: SPRING.pop }),
};
for (const [name, c] of Object.entries(curves)) for (const [fps, speed] of [[60, 1], [120, 1], [60, 0.5]]) {
  const keys = bake(c, { fps, speed });
  const tol = Math.max((Math.max(...c.values) - Math.min(...c.values)) * 0.003, 1e-4);
  const T = (c.values.length - 1) / c.hz;
  let err = 0;
  for (let t = 0; t <= T; t += 1 / 960) err = Math.max(err, Math.abs(evalKeys(keys, fps, t / speed) - evalCurve(c, t).p));
  let vj = 0;
  const vmax = Math.max(...c.velocities.map(Math.abs)) * speed;
  for (let i = 1; i < keys.length - 1; i++) vj = Math.max(vj, Math.abs(keyVel(keys, fps, i, "L") - keyVel(keys, fps, i, "R")));
  check(`bake ${name} fps${fps} speed${speed}`, err <= tol * 1.0001 && vj <= 0.02 * vmax, `keys=${keys.length} err=${err.toFixed(4)} tol=${tol.toFixed(4)} velJump=${vj.toFixed(3)} (vmax ${vmax.toFixed(1)})`);
}

// (c) springFor overshoot / settle
for (const os of [0, 0.06, 0.14, 0.3]) {
  const settle = 0.4, c = simulate({ from: 0, steps: [{ at: 0, to: 1 }], spring: springFor({ overshoot: os, settle }), hz: 1920 });
  const peak = Math.max(...c.values) - 1;
  let last = 0; c.values.forEach((x, i) => { if (Math.abs(x - 1) > 0.02) last = i / c.hz; });
  const okOs = os === 0 ? peak < 1e-3 : Math.abs(peak - os) <= 0.1 * os;
  check(`springFor os=${os}`, okOs && Math.abs(last - settle) <= 0.1 * settle, `overshoot=${peak.toFixed(4)} settle=${last.toFixed(3)}s`);
}

// (d) squash
{
  const c = curves.travel;
  for (const smooth of [undefined, SPRING.soft]) {
    const { along, across } = squash(c, { stretch: 0.004, max: 0.4, smooth });
    let dev = 0; along.values.forEach((a, i) => { dev = Math.max(dev, Math.abs(a * across.values[i] - 1)); });
    check(`squash volume ${smooth ? "smoothed" : "raw"}`, dev < 1e-9 && Math.max(...along.values) > 1.05, `max|a*b-1|=${dev.toExponential(1)} peakAlong=${Math.max(...along.values).toFixed(3)}`);
  }
  const still = simulate({ from: 5, steps: [], spring: SPRING.calm, hold: 0.5 });
  const sq = squash(still, { stretch: 0.01, smooth: SPRING.soft });
  check("squash at rest is exactly 1", sq.along.values.every(v => v === 1) && sq.across.values.every(v => v === 1));
}

// (e) loop seams
const loopFn = ph => 20 * Math.sin(2 * Math.PI * ph) + 6 * Math.sin(4 * Math.PI * ph);
const loopC = periodic(1.2, loopFn);
const fl = followLoop(loopC, SPRING.wobble, { gain: 0.8, offset: 3 });
for (const [name, c] of [["periodic", loopC], ["followLoop", fl]]) {
  const N = c.values.length - 1, vmax = Math.max(...c.velocities.map(Math.abs));
  check(`${name} seam`, Math.abs(c.values[N] - c.values[0]) < 1e-6 && Math.abs(c.velocities[N] - c.velocities[0]) < 0.001 * vmax,
    `dValue=${Math.abs(c.values[N] - c.values[0]).toExponential(1)} dVel=${Math.abs(c.velocities[N] - c.velocities[0]).toExponential(1)}`);
}
assert.throws(() => periodic(1, ph => ph), /must match/);
const fo = follow(curves.travel, SPRING.soft, { delay: 0.05 });
check("follow settles on leader end value", Math.abs(fo.values[fo.values.length - 1] - 100) < 0.2, `end=${fo.values[fo.values.length - 1].toFixed(3)}`);

// ---- runtime: bake -> riv -> state machine playback -----------------------------------------------------
function sceneFor(animTracks, duration, fps, loop) {
  return {
    artboard: { name: "Main", width: 256, height: 256 },
    groups: [{ id: "root", x: 128, y: 128 }, { id: "g", parent: "root", x: 0, y: 0 }],
    shapes: [{ id: "box", type: "rect", parent: "g", x: 0, y: 0, width: 20, height: 20, fill: { color: "#FF0000" } }],
    animations: [{ name: "a", fps, duration, loop, tracks: animTracks }],
    stateMachine: { name: "Main", inputs: [{ name: "go", type: "trigger" }], states: [{ name: "a", animation: "a" }], transitions: [{ from: "entry", to: "a" }] },
  };
}
async function sample(host, scene, seconds) {
  const r = createRiv(scene);
  const bytes = Buffer.from(r instanceof Uint8Array ? r : (r.bytes ?? r.data ?? r));
  const n = Math.round(seconds * 240);
  const res = await host.playStateMachine(bytes, { stateMachine: "Main", width: 64, height: 64,
    watchProperties: [{ target: "g", property: "x" }], steps: Array.from({ length: n }, () => ({ advance: 1 / 240 })) });
  return res.report.map(e => (e.properties ?? []).find(p => p.target === "g" && p.property === "x")?.value);
}
const host = new RiveHost(PAGE_SCRIPT);
try {
  const c = curves.travel, T = (c.values.length - 1) / c.hz;
  for (const [fps, speed] of [[60, 1], [60, 0.5], [120, 1], [120, 0.5]]) {
    const track = bakeTrack("g", "x", c, { fps, speed });
    const scene = sceneFor([track], durationFrames([c], { fps, speed }), fps, "oneShot");
    const xs = await sample(host, scene, T / speed + 0.1);
    let err = 0;
    xs.forEach((x, i) => { err = Math.max(err, Math.abs(x - evalCurve(c, (i / 240) * speed).p)); });
    check(`runtime travel fps${fps} speed${speed}`, err <= 1.0, `maxErr=${err.toFixed(3)} keys=${track.keyframes.length} samples=${xs.length}`);
  }
  // loop: two laps, compare with the ideal curve; the seam is at 1.2 s
  const fps = 60, track = bakeTrack("g", "x", loopC, { fps });
  const scene = sceneFor([track], durationFrames([loopC], { fps }), fps, "loop");
  const xs = await sample(host, scene, 2.4);
  const P = 1.2, vmax = Math.max(...loopC.velocities.map(Math.abs));
  const ideal = t => loopFn((((t / P) % 1) + 1) % 1);
  const idealV = t => evalCurve(loopC, ((t % P) + P) % P).v;
  let jump = 0, vjump = 0, all = 0;
  const s0 = Math.round(P * 240);
  xs.forEach((x, i) => { all = Math.max(all, Math.abs(x - ideal(i / 240))); });
  for (let i = s0 - 3; i <= s0 + 3; i++) {
    jump = Math.max(jump, Math.abs(xs[i] - ideal(i / 240)));
    const vObs = (xs[i + 1] - xs[i - 1]) * 120;
    vjump = Math.max(vjump, Math.abs(vObs - idealV(i / 240)));
  }
  check("runtime loop seam", jump <= 0.2 && vjump <= 0.05 * vmax && all <= 0.5, `valueStep=${jump.toFixed(3)} velStep=${vjump.toFixed(2)} (limit ${(0.05 * vmax).toFixed(1)}) maxErrAll=${all.toFixed(3)} keys=${track.keyframes.length}`);
} finally { await host.close(); }

clearTimeout(deadline);
const bad = results.filter(r => !r).length;
console.log(bad ? `FAIL (${bad})` : "Motion engine PASS");
process.exit(bad ? 1 : 0);
