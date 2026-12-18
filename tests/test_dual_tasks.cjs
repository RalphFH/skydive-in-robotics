// Open-loop regressions run in the browser's actual WASM solver.
// Only the test inspects scene transforms. No scripted actions ship to the UI.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.location = { search: '' };
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
global.THREE = require('../web/vendor/three.min.js');
require('../web/vendor/mujoco.js');
require('../web/src/kinematics.js');
require('../web/src/robot-shapes.js');
for (const module of ['ur5e','tasks','physics','score','simulation']) require('../web/dual/' + module + '.js');
let frame, now = 0, sim, props;
const noop = () => {};
global.requestAnimationFrame = cb => { frame = cb; };
global.addEventListener = noop;
global.createDualView = () => ({ scene: new THREE.Scene(), home: noop, update: noop, draw: noop, invalidate: noop });
const create = buildDualPhysics;
global.buildDualPhysics = (mj, config) => {
  props = config.props;
  sim = create(mj, config);
  return sim;
};
function wait(ms) { for (let t=0; t<ms; t+=20) frame(now+=20); }

// Isolate failure paths without relying on the exact landing pose of a drop.
{
  const node = new THREE.Group();
  const hit = { pads: 15, arm: true, support: false };
  const score = createDualScorer('carry_pot', [{node}], {
    contacts: () => [hit], read: () => ({ width: hit.arm ? 36 : 80 }),
  });
  node.position.set(0,-.11,.09);
  assert.equal(score(0), false);
  Object.assign(hit, { pads: 0, arm: false, support: true });
  node.position.z = 0;
  assert.equal(score(0), false);
  node.position.y = .15;
  assert.equal(score(0), false);
  assert.equal(score(2.1), false, 'Sliding the pot on the table cannot pass');
  node.position.z = -.2;
  assert.equal(score(0), 'item-fell');
  assert.equal(score(1), false, 'Only one terminal event per trial');
}

(async () => {
  const mj = await loadPhysicsEngine();
  Object.defineProperty(performance,'now',{value:()=>now});
  const results = [];
  const api = createDualSimulation(mj, noop, assert.fail, r => results.push(r));
  function move(side, x, y, z) {
    const cmd = y === undefined ? { gripper: x - api.getState()[side === 'both' ? 'left' : side].gripperMm } :
      { ee:[x,y,z,0,0,0] };
    const d = side === 'both' ? {left:cmd, right:{...cmd}} : {[side]:cmd};
    if (cmd.gripper !== undefined && side === 'both') d.right.gripper = x - api.getState().right.gripperMm;
    api.step(d);
    wait(60);
    if (process.env.DEBUG) console.log(side, x, y??'', z??'', props.map(p=>p.node.position.toArray().map(n=>Math.round(n*1000))), sim.contacts().map(h=>h.pads));
  }
  const both = (...cmd) => move('both',...cmd);
  const start = api.getState();
  for (const side of ['left','right']) {
    assert.equal(start[side].jointsDeg.length,6);
    assert.ok(Math.abs(start[side].tcp.positionMm[2]-222)<.1);
  }
  for (const task of ['lift_pot','carry_pot','stack_blocks_two','swap_blocks']) {
    api.selectScene(task);
    results.length = 0;
    wait(2200);
    assert.equal(results.length,0);
    if (task.endsWith('pot')) {
      if (task === 'carry_pot') both(0,-110,0);
      both(0,0,-120); both(0);
      wait(2100);
      assert.equal(results.length,0);
      both(0,0,130);
      assert.equal(sim.contacts()[0].pads,15);
      if (task === 'carry_pot') {
        both(0,260,0);
        both(0,0,-128);
        wait(2200);
        assert.equal(results.length,0);
        both(80); both(0,0,100);
      }
    } else {
      const loc = {left:[-200,0,222],right:[200,0,222]};
      function transfer(side,x,y,X,Y,Z=30) {
        const go = (a,b,c) => {
          const [u,v,w] = loc[side];
          move(side,a-u,b-v,c-w);
          loc[side]=[a,b,c];
        };
        go(x,y,170); go(x,y,27); move(side,0); go(x,y,150);
        go(X,Y,150); go(X,Y,Z); move(side,80); go(X,Y,170);
        go(side === 'left' ? -200 : 200,0,222);
      }
      if (task==='stack_blocks_two') {
        transfer('left',-200,0,0,-130);
        transfer('right',200,0,0,-130,80);
      } else {
        transfer('left',-200,0,0,-130);
        transfer('right',200,0,0,130);
        transfer('left',0,130,-200,0);
        transfer('right',0,-130,200,0);
      }
    }
    wait(1200);
    assert.equal(results.length,0, 'premature success');
    wait(1300);
    assert.deepEqual(results,['success'],task);
    api.reset(); wait(2400);
    assert.equal(results.length,1);
    console.log('PASS', task);
  }
})().catch(e=>{ console.error(e); process.exitCode = 1; });
