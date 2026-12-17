'use strict';
// Fake the capture source and clock. Run the real recorder, log and download code.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const noop = () => {};
const settle = () => new Promise(resolve => setImmediate(resolve));
let now = 100, starts = 0, track;
const downloads = [];

class MediaRecorder {
  static isTypeSupported(type) { return type.startsWith('video/webm'); }
  state = 'inactive';
  mimeType = 'video/webm';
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
  append: noop, after: noop, before: noop, blur: noop, focus: noop, showModal: noop,
});
const page = vm.createContext({
  MediaRecorder, Blob, navigator: { mediaDevices }, confirm: () => true,
  document: { createElement: element, body: element() }, performance: { now: () => now },
  URL: { createObjectURL: blob => downloads.push(blob) },
  setInterval: () => 1, clearInterval: noop, addEventListener: noop, removeEventListener: noop,
});
page.window = page;
for (const file of ['trial-log', 'recording'])
  vm.runInContext(readFileSync(require.resolve('../web/src/' + file + '.js'), 'utf8'), page);

const recorder = page.SkydiveRecorder;
const read = () => ({ sceneId: 'block', jointsDeg: [0], gripperMm: 80 });
const button = recorder.bind(element(), read, () => ({ depth: 'z' }));
const label = () => button.querySelector('span').textContent;
assert.equal(label(), 'Record');
async function arm() {
  button.onclick();
  await settle();
  assert.equal(recorder.active, true);
  assert.equal(button.dataset.mode, 'armed');
  assert.equal(label(), 'Waiting');
  assert.equal(track.readyState, 'live');
}
async function result(video) {
  await settle();
  assert.equal(recorder.active, false);
  assert.equal(button.dataset.mode, 'idle');
  assert.equal(label(), 'Record');
  assert.equal(track.readyState, 'ended');
  assert.deepEqual(downloads.map(b => b.type), video ? ['video/webm', 'application/json'] : ['application/json']);
  const report = JSON.parse(await downloads.at(-1).text());
  downloads.length = 0;
  return report;
}

(async () => {
  await arm();
  now += 500;
  recorder.event('depth-sample', { kind: 'pin', zMm: 123 });
  recorder.state({ ...read(), gripperMm: 79 });
  assert.equal(starts, 0);
  now += 4000;
  recorder.command(read, { gripperMm: 50 });
  assert.equal(starts, 1);
  assert.equal(button.dataset.mode, 'live');
  assert.equal(label(), 'Stop 00:00');
  now += 700;
  recorder.command(read, { gripperMm: 30 });
  button.onclick();
  const out = await result(true);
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
  recorder.command(read, { gripperMm: 10 });
  const disconnected = await result(false);
  assert.equal(disconnected.reason, 'sharing-ended');
  assert.equal(starts, 1);

  await arm();
  MediaRecorder.prototype.start = () => { throw new Error('encoder unavailable'); };
  recorder.command(read, { gripperMm: 10 });
  const failed = await result(false);
  assert.equal(failed.reason, 'error');
  assert.equal(failed.commandCount, 1);
  assert.equal(failed.video.error, 'Error');
  console.log('PASS armed capture, one start, paired downloads, idle cancellation and failed start');
})().catch(error => { console.error(error); process.exitCode = 1; });
