'use strict';
// Real MuJoCo and the single-arm command loop, without a browser or a recorder.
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
require('../web/src/props.js');
require('../web/src/kitchen.js');
require('../web/src/task-success.js');
require('../web/src/simulation.js');

const noop = () => {};
let frame, now = 0;
global.requestAnimationFrame = callback => (frame = callback);
global.addEventListener = noop;
function wait(ms) {
  for (let elapsed = 0; elapsed < ms; elapsed += 20) frame(now += 20);
}

// Fixed moves in mm. Approach and transfer both move horizontally first, then down.
const trials = {
  block:     { item: 'block', target: 'pad',    approach: [-28, -85, -194], transfer: [130, 235, -90], top: 4 },
  can:       { item: 'can',   target: 'basket', approach: [12, 55, -150],   transfer: [-65, -260, -85], top: 9 },
  ring:      { item: 'ring',  target: 'peg',    approach: [-43, 90, -206],  transfer: [155, -205, -82], top: 12 },
  spatial03: { item: 'bowl',  target: 'plate',  approach: [0, 0, -190],     transfer: [78, 205, -88], top: 6 },
  spatial06: { item: 'bowl',  target: 'plate',  approach: [-50, -95, -149], transfer: [152, 255, -129], top: 6 },
};

// Keep the production colliders, masses and base-frame origins, including one distractor.
function taskObjects(config) {
  const scene = new THREE.Scene(), props = [];
  const { item, target } = trials[config.id];
  const build = config.id.startsWith('spatial') ? buildKitchen : buildTaskProps;
  const empty = () => new THREE.Group();
  build({
    T: THREE, scene, surface: noop, paint: noop, ceramic: noop, cookies: empty,
    box: empty, cylinder: empty, torus: empty, mesh: empty, label: () => new THREE.Mesh(),
    group(parent, ...xyz) {
      const node = new THREE.Group();
      if (xyz.length) node.position.set(...xyz);
      parent.add(node);
      return node;
    },
    rigid(node, id, mass, shapes, friction = 0.65) {
      if (id !== item && id !== target && !(config.id === 'spatial06' && id === 'cup') &&
          !(config.id === 'spatial03' && id === 'spare')) return;
      scene.attach(node);
      props.push({ node, id, mass, shapes, friction,
        pos: node.position.toArray(), quat: node.quaternion.toArray() });
    },
  }, config);
  return props;
}
global.SkyViewport = initial => {
  let props = taskObjects(initial);
  return {
    objects: () => props, update: noop, resetView: noop, draw: noop,
    changeScene(config) { props = taskObjects(config); },
  };
};

(async () => {
  const mj = await loadPhysicsEngine();
  Object.defineProperty(performance, 'now', { value: () => now });
  const outcomes = [];
  const { api, view, manual, endAttempt, readGrasp, freshStart } =
    createSimulation(mj, noop, noop, reason => outcomes.push({ reason, now }));
  assert.equal('readGrasp' in api || 'grasp' in api.getState(), false);
  const position = id => view.objects().find(p => p.id === id).node.position;
  const move = (x, y, z) => api.moveEE([x, y, z, 0, 0, 0]);

  function pick([x, y, down]) {
    if (x || y) move(x, y, 0);
    move(0, 0, down);
    api.setGripper(0);
    move(0, 0, 100);
  }

  function drop(object, approach, expected) {
    const before = outcomes.length;
    api.reset();
    pick(approach);
    // Move from the home TCP (448, 0) via the pick to (300, -600), past the -520 mm edge.
    move(-148 - approach[0], -600 - approach[1], 0);
    wait(400);
    const body = position(object);
    assert.ok(body.y < -0.59 && body.z > 0.09, object + ' held beyond edge');
    assert.equal(outcomes.length, before, 'leaving the workspace while held is recoverable');
    manual.setGripper(80);
    wait(2000);
    assert.ok(body.z < -0.7, object + ' reached the floor');
    api.reset();
    wait(400);
    assert.deepEqual(outcomes.slice(before).map(o => o.reason), expected, object + ' fall and reset');
  }

  for (const [id, trial] of Object.entries(trials)) {
    const before = outcomes.length;
    api.selectScene(id);
    assert.equal(freshStart(), true);
    assert.equal(readGrasp(), null);
    // Only the assertions read the painted poses. Motion never uses object feedback.
    const item = position(trial.item), target = position(trial.target);
    wait(2400);
    assert.equal(outcomes.length, before, id + ' waiting at the start');
    if (id === 'spatial06')
      assert.ok(Math.abs(item.z - position('cup').z - 0.041) < 0.001, 'Bowl must start on the ramekin');

    function pickAndRelease() {
      const [dx, dy, lower] = trial.transfer;
      pick(trial.approach);
      move(dx, dy, 0);
      wait(2400);
      assert.ok(item.z > 0.09, id + ' held above the target');
      assert.equal(outcomes.length, before, id + ' holding must not count');
      move(0, 0, lower);
      api.setGripper(80);
      assert.ok(Math.hypot(item.x - target.x, item.y - target.y) < 0.002, id + ' centered');
      assert.ok(Math.abs((item.z - target.z) * 1000 - trial.top) < 1, id + ' resting on the target');
    }

    pickAndRelease();
    assert.equal(freshStart(), false);
    assert.equal(readGrasp().firstLift, true);
    assert.equal(readGrasp().slip, false, 'opening deliberately is not a slip');
    if (id === 'ring') {
      const [dx, dy] = readGrasp().firstCloseMm;
      assert.ok(Math.abs(dx) < .1 && Math.abs(dy) < .1, 'first close relative to the ring');
    }
    wait(2400);
    assert.equal(outcomes.length, before, id + ' gripper has not retreated');
    if (id === 'block') {
      // Start a fresh recording with the object already placed. Only the
      // retreat occurs on camera, so the previous lift cannot count.
      global.SkydiveRecorder = { active: true, command: () => true, state: noop };
      try {
        move(0, 0, 100);
      } finally {
        delete global.SkydiveRecorder;
      }
      wait(2400);
      assert.equal(outcomes.length, before, 'a recording cannot inherit a lift');
      assert.deepEqual(readGrasp(), { firstCloseMm: null, firstLift: false, slip: false });
    }
    api.reset();
    wait(2400);
    assert.equal(outcomes.length, before, id + ' reset clears the incomplete attempt');

    if (id === 'block') {
      pickAndRelease();
      move(0, 0, 100);
      wait(1980);
      endAttempt(); // Recording deadline expires just before the dwell completes.
      wait(2400);
      assert.equal(outcomes.length, before, 'no late success after a timeout');
      api.reset();
    }

    pickAndRelease();
    move(0, 0, 100);
    const retreat = now;
    wait(1980);
    assert.equal(outcomes.length, before, id + ' needs two stable seconds');
    wait(420);
    assert.equal(outcomes.length, before + 1, id + ' completed placement');
    assert.equal(outcomes[before].reason, 'success');
    assert.ok(outcomes[before].now >= retreat + 2000);
    wait(2400);
    api.reset();
    wait(2400);
    assert.equal(outcomes.length, before + 1, id + ' duplicate success during idle or reset');

    if (id === 'block') {
      pick(trial.approach);
      move(-120, -420, 0);
      api.setGripper(80);
      wait(2400);
      assert.ok(item.y < -0.5 && Math.abs(item.z) < 0.001, 'block rests partly over the edge');
      assert.equal(outcomes.length, before + 1, 'dropping back on the table allows a retry');
    }
    drop(trial.item, trial.approach, ['item-fell']);
    if (id === 'ring') drop('peg', [112, -115, -190], ['target-fell']);
    if (id === 'spatial03') drop('spare', [-43, 326, -190], []);
    console.log('PASS MuJoCo', id, 'stable placement, drop, reset and one callback per outcome');
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
