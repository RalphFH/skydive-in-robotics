'use strict';
// Boundary cases with controlled poses. The separate simulation test uses real contacts.
const assert = require('node:assert/strict');
global.window = global;
const T = global.THREE = require('../web/vendor/three.min.js');
require('../web/src/task-success.js');

const definitions = {
  block: ['block', 'pad', .004], can: ['can', 'basket', .009],
  ring: ['ring', 'peg', .012], spatial03: ['bowl', 'plate', .006], spatial06: ['bowl', 'plate', .006],
};
const clear = [.5, .15, .25];
// Commands and poses in a failed first attempt followed by a successful retry.
for (const trial of ['slip', 'release', 'retry']) {
  const item = new T.Group(), target = new T.Group();
  const hit = { other: true };
  const score = createTaskScorer({ id: 'ring', goal: [.5, .15, .012] },
    [{ id: 'ring', node: item }, { id: 'peg', node: target }], { taskContacts: () => hit });
  item.position.set(.42, .1, 0);
  score.grip([.392, .105, .022], 80, 74);
  score.grip(clear, 74, 0);
  if (trial === 'retry') {
    score.grip(clear, 70, 80);
    score.grip(clear, 80, 0);
  }
  Object.assign(hit, { left: true, right: true, other: false });
  item.position.z = .03;
  score(clear, .01);
  if (trial === 'release') score.grip(clear, 70, 80);
  Object.assign(hit, { left: false, right: false });
  item.position.z = .02;
  score(clear, .01);
  assert.deepEqual(score.grasp, { firstCloseMm: [-28, 5], firstLift: trial !== 'retry', slip: trial === 'slip' });
}
function scene(id, lift = .1, contacts = { left: true, right: true, robot: true }) {
  const [objectId, targetId, surface] = definitions[id];
  const item = new T.Group(), target = new T.Group();
  const start = id === 'spatial06' ? .041 : 0;
  item.position.set(.4, 0, start);
  target.position.set(.5, .15, 0);
  const props = [{ id: objectId, node: item }, { id: targetId, node: target }];
  const hit = { ...contacts };
  const score = createTaskScorer({ id, goal: [.5, .15, surface] }, props, {
    belowTable() { return false; },
    taskContacts(a, b) {
      assert.equal(a, objectId);
      assert.equal(b, targetId);
      return hit;
    },
  });
  item.position.z += lift;
  assert.equal(score(clear, 0), false);
  Object.assign(hit, { left: false, right: false, robot: false, other: false, target: true });
  item.position.set(.5, .15, surface);
  const wait = (frames = 25, tcp = clear) => {
    let count = 0;
    for (let i = 0; i < frames; i++) {
      const reason = score(tcp, .1);
      if (reason) {
        assert.equal(reason, 'success');
        ++count;
      }
    }
    return count;
  };
  return { wait, hit, target, item };
}

for (const id of Object.keys(definitions)) {
  assert.equal(scene(id).wait(70), 1, id + ' must only score once');
  assert.equal(scene(id, .003).wait(), 0, 'too little lift');
  assert.equal(scene(id, .1, { robot: true, left: true }).wait(), 0, 'pushed by one finger');
  assert.equal(scene(id, .1, { left: true, right: true, other: true }).wait(), 0, 'supported throughout');
  const test = scene(id);
  test.hit.target = false;
  assert.equal(test.wait(), 0, 'not supported by the destination');
  test.hit.target = true;
  test.hit.robot = true;
  assert.equal(test.wait(), 0, 'still touching the robot');
  test.hit.robot = false;
  assert.equal(test.wait(25, [.5, .15, .025]), 0, 'no retreat');
  assert.equal(test.wait(15), 0);
  test.hit.other = true;
  assert.equal(test.wait(1), 0);
  test.hit.other = false;
  assert.equal(test.wait(15), 0, 'broken dwell');
  test.target.position.x += .004;
  assert.equal(test.wait(15), 0, 'destination shifted');
  test.item.rotation.z = .1;
  assert.equal(test.wait(15), 0, 'object turned');
  assert.equal(test.wait(10), 1);
}

const turned = scene('block');
turned.item.position.x += .03;
turned.item.rotation.z = Math.PI / 4;
assert.equal(turned.wait(), 0, 'rotated corner overhangs the pad');
turned.target.rotation.z = Math.PI / 4;
assert.equal(turned.wait(), 1, 'fits on the rotated pad');
const drift = scene('block');
for (let i = 0; i < 40; i++) {
  drift.item.position.x += .0004;
  assert.equal(drift.wait(1), 0, 'slow drift');
}
const ring = scene('ring');
ring.item.position.y += .014;
assert.equal(ring.wait(), 0, 'on base beside peg');
const can = scene('can');
can.item.position.x += .06;
assert.equal(can.wait(), 0, 'over basket wall');
can.item.position.x = .5;
can.item.rotation.y = Math.PI / 2;
can.item.position.set(.45,.15,.039);
assert.equal(can.wait(), 1, 'can lying flat inside basket');
const bowl = scene('spatial06');
bowl.item.position.x += .065;
assert.equal(bowl.wait(), 0, 'foot outside plate');
console.log('PASS all task boundaries, target-relative placement, no lift, retreat and interrupted dwell');
