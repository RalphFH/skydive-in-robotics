'use strict';
// Exercise the private scorer against the bundled MuJoCo WASM, without WebGL.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
const T = require('../web/vendor/three.min.js');
const K = require('../web/src/kinematics.js');
require('../web/vendor/mujoco.js');
require('../web/src/robot-shapes.js');
require('../web/src/physics.js');

const box = (id, pos, size, mass) => ({
  id, pos, mass, friction: 0.65, node: new T.Group(), quat: [0, 0, 0, 1],
  shapes: [{ type: 'box', size, pos: [0, 0, size[2] / 2] }],
});

(async () => {
  const mj = await loadPhysicsEngine();
  const block = box('item', [0.42, -0.085, 0], [0.054, 0.054, 0.054], 0.085);
  const pad = box('destination', [0.55, 0.15, 0], [0.125, 0.125, 0.004], 0.072);
  // A separate prop rests on link0 throughout the test.
  const spare = box('spare', [-0.11, 0, 0.0845], [0.018, 0.018, 0.012], 0.01);
  const sim = buildPhysics(mj, [block, pad, spare]);
  const go = (x, y, z) => {
    const { joints } = sim.read();
    const delta = K.fk(joints).tcp.p.map((v, i) => ([x, y, z][i] - v) * 1000);
    sim.drive(K.solveIncrement(joints, delta.concat(0, 0, 0)));
  };
  const expect = (flags, item = block, target = pad) => {
    sim.paint();
    assert.deepEqual(sim.taskContacts(item.id, target.id), {
      left: false, right: false, robot: false, target: false, other: false, ...flags,
    });
  };
  try {
    expect({ other: true });
    expect({ robot: true }, spare);
    go(0.42, -0.085, 0.16);
    go(0.42, -0.085, 0.027);
    expect({ other: true });
    sim.drive(null, 0);
    const held = { left: true, right: true, robot: true };
    expect({ ...held, other: true });
    go(0.42, -0.085, 0.13);
    expect(held);
    assert(block.node.position.z > 0.1);

    // Repeated reads must leave the physical state and contact list intact.
    const before = sim.read();
    for (let i = 0; i < 1000; i++) assert.deepEqual(sim.taskContacts(block.id, pad.id),
      { ...held, target: false, other: false });
    assert.deepEqual(sim.read(), before);

    go(0.55, 0.15, 0.13);
    go(0.55, 0.15, 0.033);
    sim.drive(null, 80);
    go(0.55, 0.15, 0.12);
    expect({ target: true });
    assert(Math.abs(block.node.position.z - 0.004) < 0.001);
    expect({ other: true }, block, spare);
    expect({ target: true, other: true }, pad, block);

    // Place one open finger just on the top surface, then repeat on the other side.
    for (const [y, side] of [[-0.13, 'right'], [-0.04, 'left']]) {
      sim.reset();
      expect({ other: true });
      go(0.42, y, 0.16);
      go(0.42, y, 0.062);
      expect({ [side]: true, robot: true, other: true });
    }
    console.log('PASS MuJoCo', mj.mj_versionString(), 'table, fingers, robot, lift and target contacts');
  } finally {
    sim.dispose();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
