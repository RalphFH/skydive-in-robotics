'use strict';
// Exercise the experiment timeline without a browser or screen capture.
const assert = require('node:assert/strict');
global.window = global;
require('../web/src/trial-log.js');

const arm = (angle = 0, width = 80) => ({ jointsDeg: [angle, 0, 0], gripperMm: width });
const initial = { ...arm(), sceneId: 'block' };
const armedAt = new Date('2026-12-17T23:59:59.950Z');

{
  // An idle run is still evidence. Passive motion never starts a command.
  const log = createTrialLog(initial, { depth: 'off' }, armedAt);
  log.state(200, arm(1));
  const out = log.finish(240000, 'sharing-ended', arm(1));
  assert.equal(out.version, 2);
  assert.equal(out.timeOrigin, 'armed');
  assert.equal(out.armedAt, armedAt.toISOString());
  assert.equal(out.startedAt, null);
  assert.equal(out.waitMs, 240000);
  assert.equal(out.durationMs, 0);
  assert.equal(out.commandCount, 0);
  for (const key of ['firstCommandMs', 'firstDepthMs', 'firstMotionMs']) assert.equal(out[key], null);
}

{
  // Sampling alone should retain the waiting timeline, without starting control.
  const log = createTrialLog(initial, { depth: 'z' });
  log.event(30, 'depth-sample', { kind: 'pin', zMm: 249 });
  const out = log.finish(2000, 'manual', initial);
  assert.equal(out.firstDepthMs, 30);
  assert.equal(out.events[0].ms, 30);
  assert.equal(out.waitMs, 2000);
  assert.equal(out.firstCommandMs, null);
  assert.equal(out.durationMs, 0);
}

{
  const log = createTrialLog(initial, { depth: 'z', frame: 'world' }, armedAt);
  const probe = (ms, zMm, kind = 'hover') =>
    log.event(ms, 'depth-sample', { kind, zMm, camera: 'main' });
  probe(1, null);
  for (let ms = 2; ms < 90; ms++) probe(ms, 300 + ms);
  probe(90, 405, 'pin');
  log.event(95, 'frame', { frame: 'tool' });
  const before = { ...initial, ...arm(1) };
  const settings = { depth: 'z', frame: 'tool' };
  log.command(100, () => before, { gripperMm: 50 }, settings);
  log.state(101, arm(1.00002, 79.99));
  log.state(106, arm(1, 79.5));
  log.command(110, () => arm(1, 79.5), { gripperMm: 0 }, { depth: 'off' });
  const out = log.finish(1200, 'reset', arm(0, 0));
  assert.equal(out.timeOrigin, 'first-command');
  assert.equal(out.armedAt, armedAt.toISOString());
  assert.equal(out.startedAt, '2026-12-18T00:00:00.050Z');
  assert.equal(out.waitMs, 100);
  assert.equal(out.durationMs, 1100);
  assert.deepEqual(out.initial, before);
  assert.deepEqual(out.settings, settings);
  assert.equal(out.firstDepthMs, -98);
  assert.equal(out.firstCommandMs, 0);
  assert.equal(out.firstMotionMs, 6);
  assert.equal(out.commandCount, 2);
  assert.equal(out.reason, 'reset');
  assert.deepEqual(out.events.filter(e => e.type === 'depth-sample').map(e => e.ms), [-99, -98, -11, -10]);
  assert.deepEqual(out.events.filter(e => e.type === 'frame').map(e => e.ms), [-5]);
  assert.deepEqual(out.events.filter(e => e.type === 'command').map(e => e.ms), [0, 10]);
  assert.deepEqual(out.events.filter(e => e.type === 'first-motion').map(e => e.ms), [6]);
  assert.equal(out.final.gripperMm, 0);
}

{
  const log = createTrialLog(initial, { depth: 'off' }, armedAt);
  log.command(0, () => initial, { gripperMm: 80 });
  const out = log.finish(500, 'manual', initial);
  assert.equal(out.waitMs, 0);
  assert.equal(out.durationMs, 500);
  assert.equal(out.startedAt, armedAt.toISOString());
  assert.equal(out.firstDepthMs, null);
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
  assert.equal(out.waitMs, 50);
  assert.equal(out.durationMs, 150);
  assert.equal(out.firstCommandMs, 0);
  assert.equal(out.firstMotionMs, 70);
  assert.deepEqual(out.settings, { arms: 2 });
  assert.deepEqual(out.events.filter(e => e.type === 'command').map(e => e.ms), [0, 30]);
  assert.equal(out.commandCount, 2);
}
console.log('PASS waiting, signed depth times, first-command origin, stationary commands and dual-arm feedback');
