// Run with node tests/test_skydive_prompt.cjs. No browser or clipboard needed.
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../web/src/skydive-prompt.js');
const { single, blockTrial } = window.SkydivePrompt;
assert.match(blockTrial, /首次操控机械臂或夹爪起，最多 4 分钟/);
const block = {
  sceneId: 'block',
  instruction: '把红色积木放进红色方框内',
  controls: { ee: true, joint: false },
  tcp: { positionMm: [123.456, 7, 8] },
};
const mode = { axisMode: false, frame: 'world', depth: 'off', trial: false };
const rgb = single(block, mode);
assert.ok(rgb.includes(block.instruction));
assert.doesNotMatch(rgb, /深度|ΔXYZ|123\.456/);
assert.match(rgb, /基座系/);
const depth = single(block, { ...mode, depth: 'z' });
assert.match(depth, /光轴深度/);
assert.doesNotMatch(depth, /ΔXYZ/);
const drag = single(block, { ...mode, axisMode: true, frame: 'tool', depth: 'xyz' });
assert.match(drag, /ΔXYZ/);
assert.match(drag, /工具系/);
assert.match(drag, /拖动箭头/);
assert.doesNotMatch(drag, /加减按钮/);
assert.match(single({ ...block, controls: { joint: true, ee: false } }, mode), /关节角/);
for (const depth of ['off', 'z']) {
  const trial = { ...mode, trial: true, depth };
  assert.equal(single(block, trial), blockTrial);
  const ring = single({ ...block, sceneId: 'ring', instruction: '将圆环套上立柱' }, trial);
  assert.match(ring, /圆环/);
  assert.doesNotMatch(ring, /积木/);
}
console.log('PASS scene, controls, frame, depth, identical A/B instructions');
