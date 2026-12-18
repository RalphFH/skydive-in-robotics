// Run with node tests/test_skydive_prompt.cjs. No browser or clipboard needed.
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../web/src/tasks.js');
require('../web/src/skydive-prompt.js');
const { single, blockTrial, pairedBlock } = window.SkydivePrompt;
assert.match(blockTrial, /4 minutes from the first arm or gripper command/);
assert.match(blockTrial, /hover over or click/);
const block = {
  sceneId: 'block',
  instruction: window.SkydiveTasks.find(task => task.id === 'block').instruction,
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
const paired = { ...mode, trial: true, compare: 'depth' };
assert.equal(single(block, paired), pairedBlock);
assert.equal(single(block, { ...paired, depth: 'dense' }), pairedBlock);
assert.equal(single(block, { ...paired, depth: 'dense', compare: null }), pairedBlock);
assert.match(pairedBlock, /external camera is fixed\. The wrist camera moves with the gripper/);
assert.doesNotMatch(blockTrial, /external camera is fixed/);
assert.match(pairedBlock, /If depth maps are visible/);
assert.match(pairedBlock, /4 minutes from the first arm or gripper command/);
for (const [sceneId, instruction, outcome] of [
  ['spatial03', 'Move the black bowl from the table center to the white plate', /bowl.*stayed on the white plate/],
  ['spatial06', 'Move the black bowl from the white ramekin to the white plate', /bowl out of the ramekin.*stayed on the white plate/],
  ['can', 'Put the yellow can in the teal basket', /can.*stayed inside the basket/],
  ['ring', 'Slide the blue ring onto the orange peg', /ring.*stayed around the peg/],
]) {
  const state = { ...block, sceneId, instruction };
  const camera = single(state, { ...paired, compare: 'camera' });
  assert.match(camera, /4 minutes/);
  assert.match(camera, /external camera is fixed/);
  assert.doesNotMatch(camera, /depth|height|wide|tight|°/i);
  const prompt = single(state, paired);
  assert.equal(prompt, single(state, { ...paired, depth: 'dense' }));
  assert.ok(prompt.includes(instruction));
  assert.match(prompt, /lift the object, release it at the target, then raise the gripper/);
  assert.match(prompt, /external camera is fixed\. The wrist camera moves with the gripper/);
  assert.match(prompt, /If depth maps are visible/);
  assert.match(prompt, /4 minutes from the first arm or gripper command/);
  assert.match(prompt, /Report whether you lifted/);
  assert.match(prompt, outcome);
  assert.doesNotMatch(prompt, /block|hover|click|ΔXYZ|123\.456/i);
  assert.doesNotMatch(single(state, { ...paired, trial: false }), /4 minutes|external camera is fixed/);
  assert.doesNotMatch(single(state, { ...paired, compare: null }), /4 minutes|external camera is fixed/);
}
const dense = single(block, { ...mode, depth: 'dense' });
assert.match(dense, /depth maps/);
assert.ok(dense.includes(block.instruction));
assert.doesNotMatch(dense, /4 minutes|external camera is fixed/);
for (const prompt of [pairedBlock, dense]) {
  assert.match(prompt, /Yellow is near and dark blue is far/);
  assert.match(prompt, /each map’s millimeter scale/);
  assert.match(prompt, /along the camera axis\. Do not use it directly as the vertical step size/);
  assert.doesNotMatch(prompt, /hover|click|sample|toggle the depth map|ΔXYZ|123\.456/i);
}
for (const prompt of [pairedBlock, blockTrial, rgb, depth, drag, dense]) {
  assert.doesNotMatch(prompt, /\p{Script=Han}/u);
  assert.match(prompt, /Do not reset, switch apps, inspect the source code, or call APIs/);
}
assert.equal(single(block, { ...paired, depth: 'z' }), blockTrial);
assert.match(single(block, { ...paired, depth: 'xyz' }), /ΔXYZ/);

for (const { id, instruction } of window.SkydiveTasks) {
  const state = { ...block, sceneId: id, instruction };
  for (const options of [paired, mode, { ...mode, axisMode: true, frame: 'tool' }]) {
    const original = single(state, { ...options, depth: 'dense' });
    const height = single(state, { ...options, depth: 'height' });
    const cue = height.split('\n').find(line => line.includes('height maps'));
    assert.ok(cue);
    assert.match(cue, /heights above the table/);
    assert.match(cue, /Both maps use the same fixed 0–250 mm scale/);
    assert.match(cue, /Dark blue marks table level \(0 mm\) or lower\. Yellow marks 250 mm or higher/);
    assert.match(cue, /Do not use height as a step size/);
    assert.doesNotMatch(cue, /depth|near|far|camera axis|ΔXYZ|123\.456/i);
    assert.doesNotMatch(original, /height maps/);
    if (options.trial) {
      assert.equal(original, single(state, { ...options, depth: 'off' }));
      assert.equal(height, single(state, { ...options, depth: 'height', compare: null }));
      assert.match(height, /4 minutes from the first arm or gripper command/);
      assert.equal(height.replace(/If height maps are visible,.*/, ''), original.replace(/If depth maps are visible,.*/, ''));
    } else {
      assert.equal(height.replace(/On the height maps,.*/, ''), original.replace(/On the depth maps,.*/, ''));
    }
  }
}
console.log('PASS controls, frame, legacy probes, RGB, RGB + Depth and RGB + Height prompts for five tasks');
