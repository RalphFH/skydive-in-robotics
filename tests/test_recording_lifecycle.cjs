'use strict';
// Fake the capture source and clock. Run the real recorder, log and download code.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const noop = () => {};
const settle = () => new Promise(resolve => setImmediate(resolve));
let now = 100, starts = 0, track, arms = 1;
const downloads = [];
const dialogs = [];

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
  append: noop, after: noop, before: noop, blur: noop, focus: noop,
  showModal() { dialogs.push(this); },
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
const button = recorder.bind(element(), read, () => ({ arms, depth: 'z' }));
const label = () => button.querySelector('span').textContent;
assert.equal(label(), 'Record');
async function arm() {
  assert.equal(recorder.success(), false);
  button.onclick();
  assert.equal(recorder.success(), false); // Still selecting a tab.
  await settle();
  assert.equal(recorder.success(), false); // Waiting for the first command.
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
  assert.equal(recorder.success(), false);
  if (report.reason !== 'success') {
    assert.equal('success' in report, false);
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
  assert.equal(recorder.success(), false); // Manual stop already requested.
  const out = await result(true);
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
  assert.equal(recorder.success(), true);
  assert.equal(recorder.active, false);
  assert.equal(button.dataset.mode, 'busy');
  assert.equal(track.readyState, 'ended');
  assert.equal(recorder.success(), false); // Final video data still pending.
  assert.equal(recorder.command(read, { gripperMm: 30 }), undefined);
  track.onended();
  assert.equal(dialogs.length, before);
  const success = await result(true);
  assert.equal(dialogs.length, before + 1);
  const box = dialogs.at(-1);
  assert.equal(box.querySelector('h2').textContent, 'Task complete');
  assert.match(box.querySelector('p').textContent, /Recording stopped automatically.*Download the video and log/);
  assert.equal(success.reason, 'success');
  assert.equal(success.success, true);
  assert.equal(success.waitMs, 3200);
  assert.equal(success.firstCommandMs, 0);
  assert.equal(success.successMs, 2600);
  assert.equal(success.durationMs, success.successMs);
  assert.equal(success.commandCount, 2);
  assert.equal(success.video.bytes, 5);

  await arm();
  recorder.command(read, { gripperMm: 20 });
  track.readyState = 'ended';
  assert.equal(recorder.success(), false);
  track.onended();
  assert.equal((await result(true)).reason, 'sharing-ended');

  arms = 2;
  await arm();
  recorder.command(read, { left: { gripperMm: 20 } });
  assert.equal(recorder.success(), false);
  assert.equal(button.dataset.mode, 'live');
  button.onclick();
  assert.equal((await result(true)).reason, 'manual');
  arms = 1;

  await arm();
  MediaRecorder.prototype.start = () => { throw new Error('encoder unavailable'); };
  assert.equal(recorder.command(read, { gripperMm: 10 }), undefined);
  const failed = await result(false);
  assert.equal(failed.reason, 'error');
  assert.equal(failed.commandCount, 1);
  assert.equal(failed.video.error, 'Error');
  console.log('PASS armed capture, success auto-stop, paired downloads, manual and dual stop, disconnect and failed start');
})().catch(error => { console.error(error); process.exitCode = 1; });
