// Run against web/ on disk, or pass the published project URL for a read-only smoke test.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const home = process.argv[2] || pathToFileURL(path.join(__dirname, '../web/index.html')).href;
const url = (path) => new URL(path, home).href;

(async () => {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1440, height: 870 } });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push([response.url(), response.status()]);
    });
    const waitForScene = async (name) =>
      page.waitForFunction((id) => window.skydive?.getState().sceneId === id, name, {
        timeout: 45000,
      });
    const checkFocusActions = async () => {
      await page.waitForSelector('#focusActions #copySkydive');
      const actions = await page.locator('#focusActions :is(button, select)').evaluateAll(nodes => nodes.map(node => {
        const { x, y, right, bottom } = node.getBoundingClientRect();
        return { id: node.id, label: node.innerText, x, y, right, bottom };
      }));
      assert.deepEqual(actions.map(b => b.id), ['exitFocus', 'recordTrial', 'copySkydive', 'reset', 'focusTask', 'depthMode']);
      const [back, record, copy, reset, task, observation] = actions;
      assert.equal(record.label, 'Record');
      assert.equal(copy.label, 'Copy Instrument');
      assert.equal(reset.label, 'Reset');
      assert.equal(await page.getAttribute('#reset', 'aria-label'), 'Reset scene');
      assert.equal(await page.locator('#reset').count(), 1);
      assert.ok(back.x < 40 && back.y < 40 && back.right < record.x && record.right < copy.x);
      assert.ok(copy.right < reset.x && reset.right < task.x && task.right < observation.x);
      assert.ok(observation.right <= page.viewportSize().width);
      assert.ok(await page.isEnabled('#focusActions select#focusTask[aria-label="Task"]'));
      assert.deepEqual(await page.locator('#focusTask option').evaluateAll(
        options => options.map(o => [o.value, o.textContent])), tasks);
      assert.equal(await page.inputValue('#focusTask'), await page.evaluate(() => window.skydive.getState().sceneId));
      assert.ok(await page.isEnabled('#focusActions select#depthMode[aria-label="Observation"]'));
      const camera = await page.locator('.viewport').boundingBox();
      assert.ok(actions.every(b => b.bottom <= camera.y));
    };
    const checkFocusReset = async (depth) => {
      const home = await page.evaluate(() => window.skydive.getState());
      await page.click('[data-motion="X+"]');
      await page.click('#closeGrip');
      await page.waitForFunction(x => {
        const state = window.skydive.getState();
        return state.tcp.positionMm[0] > x + 0.5 && state.gripperMm < 60;
      }, home.tcp.positionMm[0]);
      await page.selectOption('#depthMode', 'off');
      assert.equal(await page.locator('.dense-map:visible').count(), 0);
      await page.selectOption('#depthMode', depth);
      const metric = depth === 'height' ? 'height' : 'depth';
      for (const camera of ['Wrist', 'External'])
        await page.waitForSelector('.dense-map[aria-label="' + camera + ' camera ' + metric + ' map"]');
      const moved = await page.evaluate(() => window.skydive.getState());
      assert.ok(moved.tcp.positionMm[0] > home.tcp.positionMm[0] + 0.5 && moved.gripperMm < 60);
      assert.equal(await page.textContent('#mainLabel'), 'Wrist camera');
      assert.ok(await page.isHidden('#swap'));
      await page.click('#focusActions #reset');
      const restored = await page.evaluate(() => window.skydive.getState());
      assert.ok(restored.jointsDeg.every((v, i) => Math.abs(v - home.jointsDeg[i]) < 0.01));
      assert.ok(Math.abs(restored.gripperMm - home.gripperMm) < 0.1);
      assert.equal(restored.sceneId, home.sceneId);
      assert.equal(await page.inputValue('#focusTask'), home.sceneId);
      assert.ok(await page.isVisible('body.focus-mode #focusActions #reset'));
      assert.equal(await page.textContent('#mainLabel'), 'Wrist camera');
      assert.equal(await page.inputValue('#depthMode'), depth);
    };
    await page.goto(home);
    await page.waitForSelector('#welcome[open] #enterDual');
    assert.match(await page.getAttribute('#changelog', 'href'), /\/blob\/main\/CHANGELOG\.md/);
    for (const width of [1440, 1280, 1152, 1024, 921, 768, 560, 390]) {
      await page.setViewportSize({ width, height: 870 });
      const result = await page.evaluate(() => {
        const style = (id) => {
          const button = document.getElementById(id);
          const css = getComputedStyle(button);
          return [css.color, css.backgroundColor, button.offsetWidth, button.offsetHeight];
        };
        const welcome = document.getElementById('welcome');
        return {
          single: style('enterSim'),
          dual: style('enterDual'),
          overflow: welcome.scrollWidth - welcome.clientWidth,
        };
      });
      assert.deepEqual(result.single, result.dual);
      assert.equal(result.single[1], 'rgb(33, 95, 241)');
      assert.equal(result.overflow, 0);
    }
    await page.setViewportSize({ width: 1440, height: 870 });
    if (process.env.HOME_SCREENSHOT) await page.screenshot({ path: process.env.HOME_SCREENSHOT });
    await page.click('#enterDual');
    await waitForScene('lift_pot');
    assert.equal(await page.locator('.feeds canvas').count(), 3);
    await page.selectOption('#task', 'stack_blocks_two');
    await waitForScene('stack_blocks_two');
    await page.goBack();
    await page.click('#enterSim');
    await page.waitForSelector('#enterFocus');
    assert.equal(await page.locator('#copySkydive, #recordTrial, [data-motion], #buttons').count(), 0);
    const observations = ['RGB', 'RGB + Depth', 'RGB + Height'];
    assert.deepEqual(await page.locator('input[name="depth"] + span').allTextContents(), observations);
    const tasks = await page.locator('#tasks input').evaluateAll(
      inputs => inputs.map(input => [input.value, input.nextElementSibling.textContent]));
    assert.equal(tasks.length, 5);
    assert.equal(await page.evaluate(() => typeof window.skydive), 'undefined');
    await page.click('input[value="ring"] + span');
    await page.click('input[value="wrist"] + span');
    await page.click('input[value="dense"] + span');
    assert.match(await page.getAttribute('#enterFocus', 'href'), /compare=depth/);
    assert.match(await page.getAttribute('#inset', 'src'), /ring-wrist-depth\.webp$/);
    await page.click('#swapPreview');
    assert.match(await page.getAttribute('#preview', 'src'), /ring-wrist-depth\.webp$/);
    await page.click('#enterFocus');
    await waitForScene('ring');
    await page.waitForSelector('body.focus-mode #recordTrial');
    assert.equal(await page.textContent('#mainLabel'), 'Wrist camera');
    assert.equal(await page.textContent('#depthMode option:checked'), 'RGB + Depth');
    assert.deepEqual(await page.locator('#depthMode option').allTextContents(), observations);
    await checkFocusActions();
    assert.ok(await page.isVisible('#buttons'));
    await checkFocusReset('dense');
    assert.equal(await page.locator('.dense-map:visible').count(), 2);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#enterFocus');
    for (const value of ['ring', 'wrist', 'dense'])
      assert.equal(await page.isChecked('input[value="' + value + '"]'), true);
    await page.click('input[value="height"] + span');
    assert.match(await page.getAttribute('#inset', 'src'), /ring-wrist-height\.webp$/);
    await page.click('#enterFocus');
    await waitForScene('ring');
    await checkFocusActions();
    assert.equal(await page.textContent('#depthMode option:checked'), 'RGB + Height');
    await page.waitForSelector('.dense-map[aria-label="Wrist camera height map"]');
    assert.equal(await page.locator('.dense-legend[data-metric="Height (mm)"]:visible').count(), 2);
    await page.click('#closeGrip');
    await page.waitForFunction(() => window.skydive.getState().gripperMm < 60);
    await page.selectOption('#focusTask', 'can');
    await waitForScene('can');
    assert.ok(await page.isVisible('body.focus-mode #focusTask'));
    assert.ok(await page.evaluate(() => window.skydive.getState().gripperMm > 79));
    assert.equal(await page.textContent('#mainLabel'), 'Wrist camera');
    assert.equal(await page.inputValue('#depthMode'), 'height');
    await checkFocusReset('height');
    await page.selectOption('#depthMode', 'dense');
    await page.waitForSelector('.dense-map[aria-label="Wrist camera depth map"]');
    assert.equal(await page.locator('.dense-legend[data-metric="Depth (mm)"]:visible').count(), 2);
    await page.click('#exitFocus');
    await page.waitForSelector('#enterFocus');
    for (const value of ['can', 'wrist', 'dense'])
      assert.equal(await page.isChecked('input[value="' + value + '"]'), true);
    await page.goto(await page.locator('#log').evaluate(link => link.href));
    assert.equal(await page.inputValue('#task'), 'can');
    assert.deepEqual(await page.locator('select[aria-label="Observation"]').evaluateAll(
      fields => fields.map(field => field.value)), observations);
    await page.goto(url('#sim'));
    await waitForScene('spatial03');
    const reset = await page.waitForSelector('.topbar #reset');
    await page.click('#tryFocus');
    await page.waitForSelector('body.focus-mode');
    await checkFocusActions();
    assert.ok(await reset.evaluate(button => button.matches('#focusActions #reset')));
    await page.click('#exitFocus');
    await page.waitForSelector('body:not(.focus-mode) #focusMode');
    assert.ok(await page.isHidden('#focusActions'));
    assert.ok(await page.isVisible('.scene-header #sceneChoice'));
    assert.ok(await reset.evaluate(button => button.matches('.topbar #reset')));
    assert.ok(await reset.isVisible());
    assert.ok(await page.isVisible('.toolbar #depthMode'));
    assert.equal(await page.innerText('.scene-header #copySkydive'), 'Copy prompt');
    await page.goto(url('#focus'));
    await page.reload();
    await waitForScene('spatial03');
    assert.equal(await page.isVisible('.topbar'), false);
    const dual = url(home.startsWith('file:') ? 'dual/index.html' : 'dual/');
    await page.goto(dual + '?task=stack_blocks_two');
    await waitForScene('stack_blocks_two');
    console.log('PASS home, both arms, both tasks, back, single-arm focus and bookmarks');
    const phone = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      userAgent: 'iPhone',
    });
    const downloads = [];
    phone.on('request', (r) => {
      if (/mujoco|three\.min|panda-assets|wood\.js/.test(r.url())) downloads.push(r.url());
    });
    for (const link of [home, url('#sim'), dual]) {
      await phone.goto(link);
      await phone.waitForSelector('#welcome.phone #starRepo');
      assert.equal(await phone.locator('a:visible').count(), 1);
      assert.equal(await phone.isVisible('.phone-note'), true);
    }
    assert.deepEqual(downloads, []);
    assert.deepEqual(errors, []);
    console.log('PASS phone fallback, no phone model downloads or page errors');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
