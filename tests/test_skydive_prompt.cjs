// Run with node tests/test_skydive_prompt.cjs. No browser or clipboard needed.
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../web/src/skydive-prompt.js');
const { single, blockTrial, blockAC } = window.SkydivePrompt;
assert.match(blockTrial, /4 minutes from the first arm or gripper command/);
assert.match(blockTrial, /hover over or click/);
const block = {
  sceneId: 'block',
  instruction: 'Place the red block inside the red square',
  controls: { ee: true, joint: false },
  tcp: { positionMm: [123.456, 7, 8] },
};
const mode = { axisMode: false, frame: 'world', depth: 'off', trial: false };
const rgb = single(block, mode);
assert.ok(rgb.includes(block.instruction));
assert.doesNotMatch(rgb, /depth|ΔXYZ|123\.456/i);
assert.match(rgb, /Base frame/);
assert.match(rgb, /Move and Rotate/);
const depth = single(block, { ...mode, depth: 'z' });
assert.match(depth, /along the camera axis/);
assert.doesNotMatch(depth, /ΔXYZ/);
const drag = single(block, { ...mode, axisMode: true, frame: 'tool', depth: 'xyz' });
assert.match(drag, /ΔXYZ/);
assert.match(drag, /Tool frame/);
assert.match(drag, /Drag the arrows/);
assert.match(drag, /Fine/);
assert.doesNotMatch(drag, /Move and Rotate/);
assert.match(single({ ...block, controls: { joint: true, ee: false } }, mode), /J1–J7 joint buttons/);
for (const depth of ['off', 'z']) {
  const trial = { ...mode, trial: true, depth };
  assert.equal(single(block, trial), blockTrial);
  const ring = single({ ...block, sceneId: 'ring', instruction: 'Place the ring over the post' }, trial);
  assert.match(ring, /ring over the post/);
  assert.doesNotMatch(ring, /block/);
}
const ac = { ...mode, trial: true, compare: 'ac' };
assert.equal(single(block, ac), blockAC);
assert.equal(single(block, { ...ac, depth: 'dense' }), blockAC);
assert.equal(single(block, { ...ac, depth: 'dense', compare: null }), blockAC);
assert.match(blockAC, /external camera is fixed\. The wrist camera moves with the gripper/);
assert.doesNotMatch(blockTrial, /external camera is fixed/);
assert.match(blockAC, /If depth maps are visible/);
assert.match(blockAC, /4 minutes from the first arm or gripper command/);
const dense = single(block, { ...mode, depth: 'dense' });
assert.match(dense, /depth maps/);
assert.ok(dense.includes(block.instruction));
assert.doesNotMatch(dense, /4 minutes|external camera is fixed/);
for (const prompt of [blockAC, dense]) {
  assert.match(prompt, /Yellow is near and dark blue is far/);
  assert.match(prompt, /each map’s millimeter scale/);
  assert.match(prompt, /along the camera axis\. Do not use it directly as the vertical step size/);
  assert.doesNotMatch(prompt, /hover|click|sample|toggle the depth map|ΔXYZ|123\.456/i);
}
for (const prompt of [blockAC, blockTrial, rgb, depth, drag, dense]) {
  assert.doesNotMatch(prompt, /\p{Script=Han}/u);
  assert.match(prompt, /Do not reset, switch apps, inspect the source code, or call APIs/);
}
assert.equal(single(block, { ...ac, depth: 'z' }), blockTrial);
assert.match(single(block, { ...ac, depth: 'xyz' }), /ΔXYZ/);
console.log('PASS scene, controls, frame, depth, identical A/B and A/C instructions');
