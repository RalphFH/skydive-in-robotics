'use strict';
// Exercise the experiment timeline without a browser or screen capture.
const assert = require('node:assert/strict');
global.window = global;
require('../web/src/trial-log.js');

const arm = (angle = 0, width = 80) => ({ jointsDeg: [angle, 0, 0], gripperMm: width });
const initial = { ...arm(), sceneId: 'block' };

{
  // An idle run is still evidence. Passive motion never starts a command.
  const log = createTrialLog(initial, { depth: 'off' });
  log.state(200, arm(1));
  const out = log.finish(240000, 'sharing-ended', arm(1));
  assert.equal(out.durationMs, 240000);
  assert.equal(out.commandCount, 0);
  for (const key of ['firstCommandMs', 'firstDepthMs', 'firstMotionMs']) assert.equal(out[key], null);
}

{
  const log = createTrialLog(initial, { depth: 'z' });
  const probe = (ms, zMm, kind = 'hover') =>
    log.event(ms, 'depth-sample', { kind, zMm, camera: 'main' });
  probe(1, null);
  for (let ms = 2; ms < 90; ms++) probe(ms, 300 + ms);
  probe(90, 405, 'pin');
  log.event(95, 'frame', { frame: 'tool' });
  log.command(100, () => initial, { gripperMm: 50 });
  log.state(101, arm(0.00002, 79.99));
  log.state(106, arm(0, 79.5));
  log.command(110, () => arm(0, 79.5), { gripperMm: 0 });
  const out = log.finish(1200, 'reset', arm(0, 0));
  assert.equal(out.firstDepthMs, 2);
  assert.equal(out.firstCommandMs, 100);
  assert.equal(out.firstMotionMs, 106);
  assert.equal(out.commandCount, 2);
  assert.equal(out.reason, 'reset');
  assert.deepEqual(out.events.filter(e => e.type === 'depth-sample').map(e => e.ms), [1, 2, 89, 90]);
  assert.deepEqual(out.events.filter(e => e.type === 'first-motion').map(e => e.ms), [106]);
  assert.equal(out.final.gripperMm, 0);
}

{
  const log = createTrialLog(initial, { depth: 'off' });
  log.command(0, () => initial, { gripperMm: 80 });
  const out = log.finish(500, 'manual', initial);
  assert.equal(out.firstCommandMs, 0);
  assert.equal(out.firstMotionMs, null);
}

{
  const dual = (l, r) => ({ left: arm(l), right: arm(r), sceneId: 'lift_pot' });
  const log = createTrialLog(dual(0, 0), { arms: 2 });
  log.command(50, () => dual(0, 0), { left: {} });
  log.state(75, dual(0, 1));
  log.command(80, () => dual(0, 1), { left: {}, right: {} });
  log.state(100, dual(0, 1));
  log.state(120, dual(0, 1.1));
  const out = log.finish(200, 'scene-change', dual(0, 1.1));
  assert.equal(out.firstMotionMs, 120);
  assert.equal(out.commandCount, 2);
}
console.log('PASS idle, depth coalescing, timestamps, stationary commands and dual-arm feedback');
