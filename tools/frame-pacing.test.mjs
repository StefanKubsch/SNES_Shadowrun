// Display-locked picture pacing (src/browser/frame-pacing.mjs) with synthetic
// requestAnimationFrame timestamps: jitter, 0.1 ms coarsening, missed refreshes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FramePacer,
  LOCK_TOLERANCE,
  detectedStandard,
  measureRefresh,
  refreshPeriod,
} from '../src/browser/frame-pacing.mjs';
import { NTSC } from '../src/constants/video-standard.mjs';

// Deterministic jitter in [-1, 1) (a linear congruential sequence).
function jitterSource(seed = 1) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

// Run the pacer like start.mjs: every due picture is shown at once.
function run({ hz, ticks, jitterMs = 0.3, quantumMs = 0.1, miss = () => false, pacer }) {
  pacer ??= new FramePacer();
  const period = 1000 / hz,
    random = jitterSource();
  const dues = [];
  let shown = 0,
    refresh = 0;
  pacer.reset(0, 0);
  for (let i = 0; i < ticks; i++) {
    refresh += miss(i) ? 2 : 1;
    const exact = refresh * period + jitterMs * random();
    const now = Math.round(exact / quantumMs) * quantumMs;
    const due = pacer.due(now, shown);
    dues.push(due);
    if (due > 0) shown += due;
  }
  return { pacer, dues, shown, elapsed: refresh * period };
}

test('a 50 Hz display shows every picture for exactly one refresh', () => {
  const { pacer, dues } = run({ hz: 50, ticks: 3000 });
  assert.equal(pacer.multiple, 1);
  assert.ok(Math.abs(pacer.refreshHz - 50) < 0.01, `${pacer.refreshHz} Hz`);
  // After the measuring window every refresh brings exactly one picture.
  assert.ok(dues.slice(100).every((due) => due === 1));
});

test('multiples of 50 Hz hold each picture for the same number of refreshes', () => {
  for (const [hz, multiple] of [
    [100, 2],
    [150, 3],
    [200, 4],
  ]) {
    const { pacer, dues } = run({ hz, ticks: 4000 });
    assert.equal(pacer.multiple, multiple, `${hz} Hz`);
    const steady = dues.slice(400);
    const shown = steady.map((due) => Math.max(0, due));
    // One picture every multiple refreshes, never two at once.
    assert.ok(shown.every((count) => count <= 1));
    const first = shown.indexOf(1);
    for (let i = first; i < shown.length; i++)
      assert.equal(shown[i], (i - first) % multiple === 0 ? 1 : 0, `${hz} Hz refresh ${i}`);
  }
});

test('other refresh rates keep the 20 ms wall-clock schedule', () => {
  for (const hz of [60, 75, 120, 144, 165, 240]) {
    const { pacer, shown, elapsed, dues } = run({ hz, ticks: 3000 });
    assert.equal(pacer.multiple, 0, `${hz} Hz`);
    assert.ok(Math.abs(pacer.refreshHz - hz) < 0.05, `${hz}: ${pacer.refreshHz}`);
    assert.ok(Math.abs(shown - elapsed / 20) <= 1, `${hz} Hz shows ${shown}`);
    if (hz >= 60) assert.ok(dues.every((due) => due <= 1));
  }
});

test('the lock tolerates a slightly fast or slow display, not a different rate', () => {
  const near = 50 * (1 + LOCK_TOLERANCE * 0.5),
    far = 50 * (1 + LOCK_TOLERANCE * 2);
  assert.equal(run({ hz: near, ticks: 1000 }).pacer.multiple, 1);
  assert.equal(run({ hz: 50 / (1 + LOCK_TOLERANCE * 0.5), ticks: 1000 }).pacer.multiple, 1);
  assert.equal(run({ hz: far, ticks: 1000 }).pacer.multiple, 0);
  assert.equal(run({ hz: 48, ticks: 1000 }).pacer.multiple, 0);
});

test('missed refreshes are counted, so the pictures catch up without a lost lock', () => {
  const { pacer, dues, shown } = run({ hz: 50, ticks: 2000, miss: (i) => i > 500 && i % 97 === 0 });
  assert.equal(pacer.multiple, 1);
  // A tick after a missed refresh brings two pictures; all others one.
  for (let i = 600; i < 2000; i++) assert.equal(dues[i], i % 97 === 0 ? 2 : 1, `tick ${i}`);
  assert.ok(shown > 2000);
});

test('switching to the lock neither repeats nor skips a picture', () => {
  const { dues, shown, elapsed } = run({ hz: 50, ticks: 200, jitterMs: 0 });
  // Unlocked at first (no measurement yet), locked afterwards: never two at once.
  assert.ok(dues.every((due) => due <= 1));
  assert.ok(Math.abs(shown - elapsed / 20) <= 1);
});

test('reset after a pause starts a new schedule without a burst', () => {
  const pacer = run({ hz: 50, ticks: 300 }).pacer;
  assert.equal(pacer.multiple, 1);
  // Five seconds later the game resumes with 300 pictures shown.
  const resume = 300 * 20 + 5000;
  pacer.reset(resume, 300);
  assert.equal(pacer.due(resume + 7, 300), 0, 'the first frame only sets the baseline');
  assert.equal(pacer.due(resume + 27, 300), 1);
  assert.equal(pacer.due(resume + 47, 301), 1);
  assert.equal(pacer.multiple, 1, 'the interruption is not measured');
});

// The 50/60 Hz switch (video-standard.mjs): 16.639 ms pictures lock to 60 Hz.
test('the 60 Hz picture of the switch locks to a 60 Hz display, also after a live switch', () => {
  const ntscMs = NTSC.pictureMs;
  const fresh = run({ hz: 60, ticks: 1000, pacer: new FramePacer(ntscMs) });
  assert.equal(fresh.pacer.multiple, 1);
  assert.ok(fresh.dues.slice(100).every((due) => due === 1));
  // Start at 50 Hz on a 60 Hz display (unlocked), then switch.
  const pacer = new FramePacer();
  const period = 1000 / 60;
  let shown = 0,
    now = 0;
  pacer.reset(0, 0);
  for (let i = 0; i < 300; i++) {
    now += period;
    shown += Math.max(0, pacer.due(now, shown));
  }
  assert.equal(pacer.multiple, 0);
  pacer.setFrameMs(ntscMs, now, shown);
  const after = [];
  for (let i = 0; i < 300; i++) {
    now += period;
    const due = pacer.due(now, shown);
    after.push(due);
    shown += Math.max(0, due);
  }
  assert.equal(pacer.multiple, 1);
  // One picture per refresh from the switch on: a refresh (16.667 ms) is longer than
  // the new picture, and the kept measuring window locks at the next frame.
  assert.ok(after.every((due) => due === 1));
});

// Automatic 50/60 Hz choice (user decision 2026-12-05): 60 Hz unless only 50 Hz
// pictures lock to the display.
test('the display decides between the 50 and 60 Hz picture, preferring 60 Hz', () => {
  for (const [hz, standard] of [
    [60, 'ntsc'],
    [59.94, 'ntsc'],
    [120, 'ntsc'],
    [240, 'ntsc'],
    [300, 'ntsc'],
    [50, 'pal'],
    [49.95, 'pal'],
    [100, 'pal'],
    [200, 'pal'],
    [75, 'ntsc'],
    [144, 'ntsc'],
    [165, 'ntsc'],
  ])
    assert.equal(detectedStandard(1000 / hz, NTSC.pictureMs, 20), standard, `${hz} Hz`);
});

test('the refresh measurement averages jitter and counts missed frames', async () => {
  const random = jitterSource(3);
  let now = 0,
    frame = 0;
  // A 60 Hz display with 0.1 ms coarsening, jitter and every 37th refresh missed.
  const raf = (step) =>
    queueMicrotask(() => {
      frame++;
      now += (frame % 37 === 0 ? 2 : 1) * (1000 / 60);
      step(Math.round((now + 0.3 * random()) * 10) / 10);
    });
  const period = await measureRefresh(120, raf);
  assert.ok(Math.abs(1000 / period - 60) < 0.05, `${1000 / period} Hz`);
  assert.equal(refreshPeriod([20, 20, 40, 20]), 20);
});
