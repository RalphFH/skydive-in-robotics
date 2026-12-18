'use strict';
// Run the real command paths and MuJoCo without opening a window or recording video.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
global.location = { search: '' };
global.THREE = require('../web/vendor/three.min.js');
require('../web/vendor/mujoco.js');
require('../web/assets/panda-assets.js');
require('../web/src/kinematics.js');
require('../web/src/robot-shapes.js');
require('../web/src/physics.js');
require('../web/src/tasks.js');
require('../web/src/simulation.js');
require('../web/dual/tasks.js');
require('../web/dual/ur5e.js');
require('../web/dual/physics.js');
require('../web/dual/simulation.js');

const noop = () => {};
let frame;
global.requestAnimationFrame = (callback) => (frame = callback);
global.addEventListener = noop;
global.SkyViewport = () => ({
  objects: () => [], update: noop, resetView: noop, changeScene: noop, draw: noop,
});
global.createDualView = () => ({
  scene: new THREE.Scene(), update: noop, home: noop, draw: noop, invalidate: noop,
});

const events = [];
const recorder = {
  active: false,
  command: (read, target) => events.push({ type: 'command', before: read(), target }),
  state: (state) => events.push({ type: 'state', state }),
  interrupt: (reason) => events.push({ type: reason }),
};
function expectEvents(...types) {
  assert.deepEqual(events.map((e) => e.type), types);
  return events.splice(0);
}

(async () => {
  const mj = await loadPhysicsEngine();
  const { api, manual } = createSimulation(mj, noop);
  global.SkydiveRecorder = recorder;
  api.setGripper(80);
  recorder.active = true;
  assert.throws(() => api.step({ gripper: -100 }), RangeError);
  assert.throws(() => manual.setGripper(-1), RangeError);
  assert.throws(() => api.selectScene('invalid'), RangeError);
  expectEvents();
  api.setControls({ joint: true });
  expectEvents('state');

  const before = api.getState();
  const ee = [4, 0, 0, 0, 0, 0];
  const after = api.step({ ee, frame: 'tool', gripper: -15 });
  const [command, feedback] = expectEvents('command', 'state');
  assert.deepEqual(command.before, before);
  assert.deepEqual(feedback.state, after);
  assert(after.gripperMm < before.gripperMm - 10);
  assert.equal(command.target.gripperMm, before.gripperMm - 15);
  assert.equal(command.target.jointsDeg.length, 7);
  assert.deepEqual(command.target.delta, { eeMmDeg: ee, frame: 'tool', gripperMm: -15 });
  assert.notEqual(command.target.delta.eeMmDeg, ee);
  api.jogJoint(1, 0.5);
  const [jog] = expectEvents('command', 'state');
  assert.deepEqual(jog.target.delta.jointsDeg, [0.5, 0, 0, 0, 0, 0, 0]);

  // Unlike step(), the manual controls only produce feedback on the next frame.
  manual.moveEE(ee, 'world');
  manual.setGripper(0);
  const [drag, jaw] = expectEvents('command', 'command');
  assert.equal(drag.target.delta.frame, 'world');
  assert.deepEqual(jaw.target, { gripperMm: 0 });
  frame(performance.now() + 100);
  const [live] = expectEvents('state');
  assert(live.state.gripperMm < jaw.before.gripperMm);
  api.reset();
  expectEvents('reset', 'state');
  api.selectScene('block');
  expectEvents('scene-change', 'state');

  const dual = createDualSimulation(mj, noop, assert.fail);
  expectEvents('state');
  assert.throws(() => dual.step({ left: { gripper: -5 }, right: { gripper: 100 } }), RangeError);
  expectEvents();
  const start = dual.getState();
  const result = dual.step({ left: { gripper: -20 }, right: { ee } });
  const [pair, moved] = expectEvents('command', 'state');
  assert.deepEqual(pair.before, start);
  assert.deepEqual(moved.state, result);
  assert.equal(pair.target.left.gripperMm, start.left.gripperMm - 20);
  assert.equal(pair.target.right.jointsDeg.length, 6);
  assert.deepEqual(pair.target.right.delta, { eeMmDeg: ee, frame: 'world' });
  assert(result.right.tcp.positionMm[0] > start.right.tcp.positionMm[0] + 3);
  dual.reset();
  expectEvents('reset', 'state');
  dual.selectScene('stack_blocks_two');
  expectEvents('scene-change', 'state');
  dual.selectScene('stack_blocks_two', 42);
  expectEvents('scene-change', 'state');

  // A recorder failure must not swallow an otherwise valid control action.
  const failure = new Error('simulated recorder failure');
  const errors = [];
  const logError = console.error;
  recorder.command = () => { throw failure; };
  try {
    console.error = (error) => errors.push(error);
    assert(api.setGripper(40).gripperMm < 50);
    assert(dual.step({ left: { gripper: -40 } }).left.gripperMm < 50);
  } finally {
    console.error = logError;
  }
  assert.deepEqual(errors, [failure, failure]);
  expectEvents('state', 'state');
  console.log('PASS single and dual recording events, live control, rejection and scene boundaries');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
