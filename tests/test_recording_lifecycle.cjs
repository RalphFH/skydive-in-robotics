'use strict';
// Fake the capture source and clock. Run the real recorder, log and download code.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const noop = () => {};
const settle = () => new Promise(resolve => setImmediate(resolve));
let now = 100, starts = 0, track, arms = 1;
let timer, controlStops = 0;
let rejectNext = false, webm = false;
function fireTimer() {
  assert.ok(timer && now >= timer.at);
  const { fn } = timer;
  timer = undefined;
  fn();
}
const downloads = [];
const dialogs = [];

class MediaRecorder {
  static isTypeSupported(type) { return !webm || type.startsWith('video/webm'); }
  constructor(stream, { mimeType }) {
    assert.equal(mimeType, webm ? 'video/webm;codecs=vp8' : 'video/mp4;codecs=avc1');
    this.mimeType = mimeType;
  }
  state = 'inactive';
  start() {
    starts++;
    this.state = 'recording';
  }
  stop() {
    assert.equal(this.state, 'recording');
    this.state = 'inactive';
    // Real stop() delivers its last data asynchronously, before the stop event.
    queueMicrotask(() => {
      this.ondataavailable({ data: new Blob(['frame']) });
      this.onstop();
    });
  }
}
const mediaDevices = {
  async getDisplayMedia({ audio }) {
    assert.equal(audio, false);
    track = {
      readyState: 'live', getSettings: () => ({ displaySurface: 'browser' }),
      stop() { this.readyState = 'ended'; },
    };
    const tracks = [track];
    return { getTracks: () => tracks, getVideoTracks: () => tracks };
  },
};
const element = () => ({
  dataset: {}, children: {}, querySelector(key) { return this.children[key] ??= element(); },
  addEventListener: noop, setAttribute: noop,
  append(...nodes) { this.nodes = nodes; }, after: noop, before: noop, blur: noop, focus: noop,
  showModal() { dialogs.push(this); },
});
const page = vm.createContext({
  MediaRecorder, Blob, navigator: { mediaDevices }, confirm: () => true,
  location: { protocol: 'http:', hostname: '127.0.0.1' },
  document: { createElement: element, body: element(), documentElement: { dataset: { runFolder: '/Run' } } },
  performance: { now: () => now },
  async fetch(url, { headers, body, mode, method }) {
    assert.equal(url, '/runs');
    assert.equal(mode, 'same-origin');
    assert.equal(method, 'POST');
    if (rejectNext) { rejectNext = false; return { ok: false }; }
    const size = Number(headers['X-Log-Bytes']);
    downloads.push({ report: JSON.parse(await body.slice(0, size).text()), video: await body.slice(size).text() });
    return { ok: true, json: () => ({ ok: true, folder: headers['X-Run-Name'] }) };
  },
  setTimeout(fn, delay) {
    assert.equal(timer, undefined, 'only one pending recording clock');
    timer = { fn, at: now + delay };
    return timer;
  },
  clearTimeout(id) { if (id === timer) timer = undefined; },
  addEventListener: noop, removeEventListener: noop,
});
page.window = page;
for (const file of ['trial-log', 'run-download', 'recording'])
  vm.runInContext(readFileSync(require.resolve('../web/src/' + file + '.js'), 'utf8'), page);

const recorder = page.SkydiveRecorder;
const read = () => ({ sceneId: 'block', jointsDeg: [0], gripperMm: 80 });
const modes = [];
const button = recorder.bind(element(), read, () => ({ arms, depth: 'z' }),
  () => controlStops++, mode => modes.push(mode));
const label = () => button.querySelector('span').textContent;
assert.equal(label(), 'Record');
async function arm() {
  assert.equal(recorder.outcome('success'), false);
  button.onclick();
  assert.equal(modes.at(-1), 'busy');
  assert.equal(recorder.outcome('success'), false); // Still selecting a tab.
  await settle();
  assert.equal(recorder.outcome('success'), false); // Waiting for the first command.
  assert.equal(recorder.outcome('item-fell'), false);
  assert.equal(timer, undefined);
  assert.equal(recorder.active, true);
  assert.equal(button.dataset.mode, 'armed');
  assert.equal(modes.at(-1), 'armed');
  assert.equal(label(), 'Waiting');
  assert.equal(track.readyState, 'live');
}
async function result(video) {
  await settle();
  assert.equal(recorder.active, false);
  assert.equal(button.dataset.mode, 'idle');
  assert.equal(modes.at(-1), 'idle');
  assert.equal(label(), 'Record');
  assert.equal(track.readyState, 'ended');
  const [save, close] = dialogs.at(-1).querySelector('.trial-files').nodes;
  assert.equal(save.textContent, 'Download');
  assert.equal(downloads.length, 0);
  if (rejectNext) {
    await save.onclick();
    assert.equal(save.disabled, false);
    assert.equal(downloads.length, 0);
  }
  const pending = save.onclick();
  assert.ok(close.disabled);
  await save.onclick();
  await pending;
  assert.equal(close.disabled, false);
  assert.equal(save.textContent, 'Done');
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].video, video ? 'frame' : '');
  const { report } = downloads[0];
  if (!video) assert.equal(report.video.mimeType, null);
  assert.equal(timer, undefined);
  downloads.length = 0;
  assert.equal(recorder.outcome('success'), false);
  if (report.reason !== 'success') {
    if (['item-fell', 'target-fell', 'tile-lifted', 'timeout'].includes(report.reason)) assert.equal(report.success, false);
    else assert.equal('success' in report, false);
    assert.equal('successMs' in report, false);
    assert.notEqual(dialogs.at(-1).querySelector('h2').textContent, 'Task complete');
  }
  return report;
}

(async () => {
  assert.equal(recorder.command(read, { gripperMm: 50 }), undefined);
  await arm();
  now += 500;
  recorder.event('depth-sample', { kind: 'pin', zMm: 123 });
  recorder.state({ ...read(), gripperMm: 79 });
  assert.equal(starts, 0);
  now += 4000;
  assert.equal(recorder.command(read, { gripperMm: 50 }), true);
  assert.equal(starts, 1);
  assert.equal(button.dataset.mode, 'live');
  assert.equal(label(), 'Stop 00:00');
  now += 700;
  assert.equal(recorder.command(read, { gripperMm: 30 }), undefined);
  button.onclick();
  assert.equal(recorder.outcome('success'), false); // Manual stop already requested.
  rejectNext = true;
  const out = await result(true);
  assert.deepEqual(modes, ['idle', 'busy', 'armed', 'live', 'busy', 'idle']);
  assert.equal(out.reason, 'manual');
  assert.equal(out.waitMs, 4500);
  assert.equal(out.durationMs, 700);
  assert.equal(out.firstCommandMs, 0);
  assert.equal(out.firstDepthMs, -4000);
  assert.equal(out.commandCount, 2);

  for (const stop of [() => button.onclick(), () => track.onended()]) {
    await arm();
    now += 80;
    stop();
    const idle = await result(false);
    assert.equal(idle.waitMs, 80);
    assert.equal(idle.durationMs, 0);
    assert.equal(idle.firstCommandMs, null);
    assert.deepEqual(idle.events, []);
  }
  assert.equal(starts, 1);
  // A display track can disappear before the browser delivers its ended event.
  await arm();
  track.readyState = 'ended';
  assert.equal(recorder.command(read, { gripperMm: 10 }), undefined);
  const disconnected = await result(false);
  assert.equal(disconnected.reason, 'sharing-ended');
  assert.equal(starts, 1);

  await arm();
  now += 3200;
  assert.equal(recorder.command(read, { gripperMm: 40 }), true);
  now += 600;
  assert.equal(recorder.command(read, { gripperMm: 80 }), undefined);
  now += 2000; // The task checker has confirmed a stable placement.
  const before = dialogs.length;
  assert.equal(recorder.outcome('success'), true);
  assert.equal(recorder.active, false);
  assert.equal(button.dataset.mode, 'busy');
  assert.equal(track.readyState, 'ended');
  assert.equal(recorder.outcome('success'), false); // Final video data still pending.
  assert.equal(recorder.command(read, { gripperMm: 30 }), undefined);
  track.onended();
  assert.equal(dialogs.length, before);
  const success = await result(true);
  assert.equal(dialogs.length, before + 1);
  const box = dialogs.at(-1);
  assert.equal(box.querySelector('h2').textContent, 'Task complete');
  assert.match(box.querySelector('p').textContent, /Recording stopped automatically.*Download the MP4 and JSON log/);
  assert.equal(success.reason, 'success');
  assert.equal(success.success, true);
  assert.equal(success.waitMs, 3200);
  assert.equal(success.firstCommandMs, 0);
  assert.equal(success.successMs, 2600);
  assert.equal(success.durationMs, success.successMs);
  assert.equal(success.commandCount, 2);
  assert.equal(success.video.bytes, 5);
  assert.equal(controlStops, 1);

  for (const reason of ['item-fell', 'target-fell']) {
    await arm();
    recorder.command(read, { gripperMm: 25 });
    now += 1200;
    assert.equal(recorder.outcome(reason), true);
    assert.equal(recorder.outcome('success'), false);
    assert.equal(recorder.outcome(reason), false);
    const fall = await result(true);
    assert.equal(fall.reason, reason);
    assert.equal(fall.durationMs, 1200);
    assert.equal(dialogs.at(-1).querySelector('h2').textContent, 'Task failed');
    assert.match(dialogs.at(-1).querySelector('p').textContent,
      reason === 'item-fell' ? /object fell/ : /destination fell/);
  }
  assert.equal(controlStops, 3);

  // No commands, frames or interactions are needed after the first action.
  await arm();
  now += 300000;
  assert.equal(label(), 'Waiting');
  recorder.command(read, { gripperMm: 25 });
  now += 239999;
  fireTimer(); // Simulate a delayed browser timer.
  assert.equal(label(), 'Stop 03:59');
  assert.equal(timer.at, now + 1);
  now++;
  fireTimer();
  assert.equal(track.readyState, 'ended');
  assert.equal(recorder.outcome('success'), false);
  const timeout = await result(true);
  assert.equal(timeout.reason, 'timeout');
  assert.equal(timeout.durationMs, 240000);
  assert.equal(timeout.waitMs, 300000);
  assert.equal(dialogs.at(-1).querySelector('h2').textContent, 'Time limit reached');
  assert.equal(controlStops, 4);

  // The final settle frame may race the timer. At the limit, timeout wins.
  for (const [ms, reason] of [[239999, 'success'], [240000, 'timeout'], [240150, 'timeout']]) {
    await arm();
    recorder.command(read, { gripperMm: 25 });
    now += ms;
    assert.equal(recorder.outcome('success'), true);
    assert.equal((await result(true)).reason, reason);
  }
  const late = [
    () => recorder.command(read, { gripperMm: 55 }), () => recorder.state(read()),
    () => recorder.event('layout', {}), () => button.onclick(),
  ];
  for (const action of late) {
    await arm();
    recorder.command(read, { gripperMm: 25 });
    now += 240005;
    action();
    const report = await result(true);
    assert.equal(report.reason, 'timeout');
    assert.equal(report.commandCount, 1);
    assert.equal(report.events.some(e => e.type === 'layout'), false);
  }
  assert.equal(controlStops, 11);

  await arm();
  recorder.command(read, { gripperMm: 40 });
  assert.equal(recorder.outcome('tile-lifted'), true);
  const lifted = await result(true);
  assert.equal(lifted.reason, 'tile-lifted');
  assert.equal(lifted.success, false);

  await arm();
  recorder.command(read, { gripperMm: 20 });
  track.readyState = 'ended';
  assert.equal(recorder.outcome('success'), false);
  track.onended();
  assert.equal((await result(true)).reason, 'sharing-ended');

  arms = 2;
  webm = true;
  await arm();
  recorder.command(read, { left: { gripperMm: 20 } });
  assert.equal(recorder.outcome('success'), true);
  assert.equal(recorder.outcome('target-fell'), false);
  assert.equal((await result(true)).reason, 'success');
  await arm();
  recorder.command(read, { right: { gripperMm: 20 } });
  now += 250000;
  fireTimer();
  assert.equal((await result(true)).reason, 'timeout');
  arms = 1;

  await arm();
  MediaRecorder.prototype.start = () => { throw new Error('encoder unavailable'); };
  assert.equal(recorder.command(read, { gripperMm: 10 }), undefined);
  const failed = await result(false);
  assert.equal(failed.reason, 'error');
  assert.equal(failed.commandCount, 1);
  assert.equal(failed.video.error, 'Error');
  assert.equal(controlStops, 14);
  console.log('PASS capture, outcomes, deadline races, single download, retry, manual and dual automatic stop, disconnect and failed start');
})().catch(error => { console.error(error); process.exitCode = 1; });
