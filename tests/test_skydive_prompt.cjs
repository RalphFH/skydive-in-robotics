// Run with node tests/test_skydive_prompt.cjs. No browser or clipboard needed.
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../web/src/skydive-prompt.js');
const { single, blockTrial, blockAC } = window.SkydivePrompt;
assert.match(blockTrial, /首次操控机械臂或夹爪起，最多 4 分钟/);
assert.match(blockTrial, /悬停或单击/);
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
const ac = { ...mode, trial: true, compare: 'ac' };
assert.equal(single(block, ac), blockAC);
assert.equal(single(block, { ...ac, depth: 'dense' }), blockAC);
assert.equal(single(block, { ...ac, depth: 'dense', compare: null }), blockAC);
assert.match(blockAC, /外部相机固定，腕相机随夹爪移动/);
assert.doesNotMatch(blockTrial, /外部相机固定/);
assert.match(blockAC, /若有伪彩深度图/);
assert.match(blockAC, /首次操控机械臂或夹爪起，最多 4 分钟/);
const dense = single(block, { ...mode, depth: 'dense' });
assert.match(dense, /伪彩深度图/);
assert.ok(dense.includes(block.instruction));
assert.doesNotMatch(dense, /4 分钟|外部相机固定/);
for (const prompt of [blockAC, dense]) {
  assert.match(prompt, /近黄远深蓝/);
  assert.match(prompt, /各图的毫米色条/);
  assert.match(prompt, /光轴深度不能直接当作竖直距离/);
  assert.doesNotMatch(prompt, /悬停|点击|单击|取样|切换深度图|ΔXYZ|123\.456/);
}
assert.equal(single(block, { ...ac, depth: 'z' }), blockTrial);
assert.match(single(block, { ...ac, depth: 'xyz' }), /ΔXYZ/);
console.log('PASS scene, controls, frame, depth, identical A/B and A/C instructions');
