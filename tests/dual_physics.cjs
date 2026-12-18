'use strict';
// Headless dynamical tests. Only the assertions inspect free-body transforms.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
const T = require('../web/vendor/three.min.js');
require('../web/src/kinematics.js');
require('../web/vendor/mujoco.js');
require('../web/src/robot-shapes.js');
require('../web/dual/ur5e.js');
const K = global.UR5eKinematics;
require('../web/dual/physics.js');

const bases = {
  left: { pos: [-0.648, 0, 0], yaw: 0 },
  right: { pos: [0.648, 0, 0], yaw: Math.PI },
};
const sides = Object.keys(bases);
const prop = (pos, mass, shapes) => ({
  node: new T.Group(),
  pos,
  quat: [0, 0, 0, 1],
  mass,
  shapes,
  friction: 0.65,
});
const box = (pos, size) => ({ type: 'box', size, pos });
function bench(mj, props, run) {
  const sim = buildDualPhysics(mj, { bases, table: [1.68, 1], props });
  // Symmetric commands are expressed in the local frame of each UR5e.
  const tcp = (side) => K.fk(sim.read(side).joints).tcp.p;
  const goto = (x, z) => {
    const goals = {};
    for (const side of sides) {
      const start = tcp(side);
      const delta = [x, 0, z].map((v, i) => (v - start[i]) * 1000);
      goals[side] = { q: K.solveIncrement(sim.read(side).joints, delta.concat(0, 0, 0)) };
    }
    sim.drive(goals);
  };
  const jaws = (gap) => sim.drive({ left: { gap }, right: { gap } });
  try {
    run({ sim, tcp, goto, jaws });
  } finally {
    sim.dispose();
  }
}

(async () => {
  const mj = await loadPhysicsEngine();
  const cubes = [-0.2, 0.2].map((x) =>
    prop([x, 0, 0.025], 0.08, [box([0, 0, 0], [0.05, 0.05, 0.05])]),
  );
  bench(mj, cubes, ({ sim, goto, jaws }) => {
    assert.throws(() => sim.drive({ left: { gap: 0 }, right: { gap: 81 } }), RangeError);
    sim.advance(300);
    assert(sim.read('left').width > 79.99, 'Invalid pair changed the left jaw');
    goto(0.448, 0.03);
    jaws(0);
    goto(0.448, 0.155);
    sim.advance(500);
    sim.paint();
    for (const side of sides) assert(Math.abs(sim.read(side).width - 50) < 0.5);
    assert(
      cubes.every((c) => c.node.position.z > 0.145),
      'Both cubes should rise',
    );
    sim.drive({ left: { gap: 80 } });
    sim.paint();
    assert(cubes[0].node.position.z < 0.026 && cubes[1].node.position.z > 0.145);
    sim.drive({ right: { gap: 80 } });
    sim.paint();
    assert(cubes.every((c) => Math.abs(c.node.position.z - 0.025) < 0.001));
    sim.reset();
    sim.paint();
    assert(cubes.every((c) => c.node.position.distanceTo(new T.Vector3(...c.pos)) < 0.0001));
  });
  console.log('PASS independent jaws, atomic rejection, reset and two freely falling objects');

  // One rigid body with two grips. Only changing fingertip friction should
  // change the lift result. No grasp flag or named target goes into physics.
  const beam = prop([0, 0, 0], 0.33, [
    { ...box([0, 0, 0.05], [0.32, 0.22, 0.1]), weight: 7 },
    ...[-0.18, 0.18].map((x) => box([x, 0, 0.1], [0.08, 0.036, 0.033])),
  ]);
  const pad = robotShapes.finger.find((s) => s.pad);
  const rubber = pad.friction;
  try {
    for (const slick of [false, true]) {
      pad.friction = slick ? [0.0001, 0.00001, 0.00001] : rubber;
      bench(mj, [beam], ({ sim, goto, jaws }) => {
        goto(0.448, 0.1);
        jaws(0);
        goto(0.448, 0.24);
        sim.advance(500);
        sim.paint();
        const z = beam.node.position.z;
        if (slick) assert(z < 0.001, 'Slick pads must lose the load');
        else assert(z > 0.13 && beam.node.quaternion.w > 0.99, 'Lifted load must stay level');
        jaws(80);
        sim.paint();
        assert(Math.abs(beam.node.position.z) < 0.001);
        console.log('PASS shared load', slick ? 'slippery' : 'normal', (z * 1000).toFixed(2), 'mm');
      });
    }
  } finally {
    pad.friction = rubber;
  }

  bench(mj, [], ({ sim, tcp, goto }) => {
    goto(0.648, 0.22); // Identical requested world TCP positions, palms in the way.
    const separation = 1.296 - tcp('left')[0] - tcp('right')[0];
    assert(separation > 0.04 && separation < 0.15, 'Hands should contact and stop');
    sim.reset();
    goto(0.448, -0.04); // Attempt to drive both fingertips through the bench.
    for (const side of sides) assert(tcp(side)[2] > 0.005 && tcp(side)[2] < 0.012);
  });
  console.log('PASS inter-arm and workbench collisions');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
