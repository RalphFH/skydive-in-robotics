'use strict';
// Offline assertions only. The interactive app never imports this file.
// Ported from RoboTwin-Platform/RoboTwin at 11702113eb0ef07d57222e2de88770d020b925c5
// envs/{lift_pot,stack_blocks_two}.py check_success and envs/robot/robot.py.
// Copyright (c) 2025 Tianxing Chen (陈天行). See ../web/licenses/RoboTwin-LICENSE.txt.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
const T = (global.THREE = require('../web/vendor/three.min.js'));
require('../web/src/kinematics.js');
require('../web/vendor/mujoco.js');
require('../web/src/robot-shapes.js');
require('../web/dual/ur5e.js');
const K = global.UR5eKinematics;
require('../web/dual/physics.js');
require('../web/dual/tasks.js');

const bases = {
  left: { pos: [-0.648, 0, 0], yaw: 0 },
  right: { pos: [0.648, 0, 0], yaw: Math.PI },
};
const sides = Object.keys(bases);
function liftPot(pot, tcp) {
  const up = new T.Vector3(0, 0, 1).applyQuaternion(pot.quaternion);
  return (
    pot.position.z + 0.74 > 0.82 &&
    up.z > 0.8 &&
    sides.every((side, i) => {
      const handle = new T.Vector3(i ? 0.2 : -0.2, 0, 0.1);
      handle.applyQuaternion(pot.quaternion).add(pot.position);
      return handle.distanceTo(tcp[side]) < 0.03;
    })
  );
}
function stackTwo(red, green, width) {
  // The upstream guide proposes a target, but success is relative to the red block.
  const diff = green.position.clone().sub(red.position);
  return (
    Math.abs(diff.x) < 0.025 &&
    Math.abs(diff.y) < 0.025 &&
    Math.abs(diff.z - 0.05) < 0.012 &&
    sides.every((side) => width[side] / 80 > 0.8)
  );
}
function bench(mj, id, test) {
  const scene = new T.Scene();
  const { props, dispose } = DualTasks.create(scene, id, 0);
  const sim = buildDualPhysics(mj, { props, bases, table: [1.68, 1] });
  // All control commands below are fixed, relative to robot measurements only.
  function step(arms, action) {
    const commands = {};
    for (const side of arms) {
      const sign = side === 'left' ? 1 : -1;
      if (typeof action === 'number') commands[side] = { gap: action };
      else {
        const [x, y, z] = action;
        commands[side] = {
          q: K.solveIncrement(sim.read(side).joints, [x * sign, y * sign, z, 0, 0, 0]),
        };
      }
    }
    sim.drive(commands);
  }
  function check() {
    sim.paint();
    const width = {},
      tcp = {};
    for (const side of sides) {
      const arm = sim.read(side);
      const { pos, yaw } = bases[side];
      tcp[side] = new T.Vector3(...K.fk(arm.joints).tcp.p)
        .applyAxisAngle(new T.Vector3(0, 0, 1), yaw)
        .add(new T.Vector3(...pos));
      width[side] = arm.width;
    }
    return id === 'lift_pot'
      ? liftPot(props[0].node, tcp)
      : stackTwo(props[0].node, props[1].node, width);
  }
  try {
    assert(!check(), 'task already satisfied at reset');
    test(sim, step, check, props);
    sim.reset();
    assert(!check(), 'reset must restore the initial layout');
  } finally {
    sim.dispose();
    dispose();
    assert.equal(scene.children.length, 0);
  }
}
function checkLayouts() {
  const scene = new T.Scene();
  for (let seed = 1; seed <= 50; seed++) {
    const pot = DualTasks.create(scene, 'lift_pot', seed);
    const p = pot.props[0].node;
    assert(Math.max(Math.abs(p.position.x), Math.abs(p.position.y)) <= 0.05);
    assert(Math.abs(p.rotation.z) <= Math.PI / 8);
    pot.dispose();
    const blocks = DualTasks.create(scene, 'stack_blocks_two', seed);
    const [red, green] = blocks.props.map((p) => p.node);
    for (const block of [red, green]) {
      const { x, y, z } = block.position;
      assert(Math.abs(x) >= 0.05 && Math.abs(x) <= 0.28 && y >= -0.08 && y <= 0.05);
      assert(Math.abs(x) >= 0.15 || y <= 0);
      assert(Math.hypot(x, y + 0.1) >= 0.15 && Math.abs(block.rotation.z) <= 0.75);
      assert.equal(z, 0.026);
    }
    assert(red.position.distanceTo(green.position) >= 0.1);
    blocks.dispose();
  }
  assert.equal(scene.children.length, 0);
}
(async () => {
  checkLayouts();
  const mj = await loadPhysicsEngine();
  bench(mj, 'lift_pot', (sim, step, check, [pot]) => {
    step(sides, [0, 0, -120]);
    step(sides, 0);
    assert(!check(), 'grasp alone must not satisfy lift');
    step(sides, [0, 0, 140]);
    sim.advance(2000);
    const lifted = check();
    console.log('lift_pot after 4 s, height mm', (pot.node.position.z * 1000).toFixed(1));
    assert(lifted, 'lift_pot failed');
    step(sides, 80);
    sim.advance(500);
    assert(!check(), 'ungripped pot should fall');
    assert(pot.node.position.z < 0.005);
  });
  bench(mj, 'stack_blocks_two', (sim, step, check, props) => {
    for (const side of sides) {
      const arm = [side],
        left = side === 'left';
      step(arm, [0, 0, -195]);
      step(arm, 0);
      step(arm, [0, 0, 120]);
      step(arm, [left ? 200 : -200, -130, 0]);
      step(arm, [0, 0, left ? -117 : -67]);
      assert(!check(), 'placing requires both grippers to open');
      step(arm, 80);
      step(arm, [0, 0, 120]);
      step(arm, [left ? -200 : 200, 130, 0]);
    }
    sim.advance(1000);
    const stacked = check();
    console.log(
      'stack_blocks_two after 2 s, centres mm',
      props.map((p) => p.node.position.toArray().map((n) => Number((n * 1000).toFixed(1)))),
    );
    assert(stacked, 'stack_blocks_two failed');
  });
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
