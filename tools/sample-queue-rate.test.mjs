// Rate control of the browser sample queue (src/browser/sample-queue.mjs) for
// display-locked pacing (frame-pacing.mjs): the producer follows the display
// clock, the consumer the audio clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SampleQueue } from '../src/browser/sample-queue.mjs';

const RATE = 32000,
  QUANTUM = 128,
  FRAME_PAIRS = 640;

// Producer frames every 20 ms / (1 + drift) of audio time; the consumer
// renders 128-pair quanta with rate control before each quantum.
function simulate(drift, seconds, value = () => 1000) {
  const q = new SampleQueue({ declick: false });
  const framePeriod = FRAME_PAIRS / (1 + drift);
  let produced = 0,
    produceAt = 0,
    rendered = 0,
    maxQueued = 0;
  const left = new Float32Array(QUANTUM),
    right = new Float32Array(QUANTUM);
  while (rendered < seconds * RATE) {
    while (produceAt <= rendered) {
      q.push(Int16Array.from({ length: FRAME_PAIRS * 2 }, (_, i) => value(produced + (i >> 1))));
      produced += FRAME_PAIRS;
      produceAt += framePeriod;
    }
    q.control(QUANTUM, RATE);
    q.fill(left, right);
    rendered += QUANTUM;
    if (rendered > 30 * RATE) maxQueued = Math.max(maxQueued, q.queued);
  }
  return { q, maxQueued };
}

test('a display clock 0.2 % fast or 0.3 % slow plays ten minutes without a break', () => {
  for (const drift of [0.002, -0.003, 0.0001]) {
    const { q, maxQueued } = simulate(drift, 600);
    // Only the start-up silence before the prebuffer; no underrun or drop.
    assert.equal(q.underruns, 0, `drift ${drift}`);
    assert.equal(q.dropped, 0, `drift ${drift}`);
    assert.ok(Math.abs(q.rate - 1 - drift) < 2e-4, `drift ${drift}: rate ${q.rate}`);
    // The fill settles at prebuffer * (1 + drift / gain), well below the limit.
    assert.ok(maxQueued < 5120, `drift ${drift}: ${maxQueued}`);
  }
});

test('without rate control the same drift runs empty', () => {
  const q = new SampleQueue({ declick: false });
  const left = new Float32Array(QUANTUM),
    right = new Float32Array(QUANTUM);
  let produceAt = 0;
  for (let rendered = 0; rendered < 120 * RATE; rendered += QUANTUM) {
    while (produceAt <= rendered) {
      q.push(new Int16Array(FRAME_PAIRS * 2).fill(1000));
      produceAt += FRAME_PAIRS / (1 - 0.003);
    }
    q.fill(left, right);
  }
  assert.ok(q.underruns > 0);
});

test('a changed rate shifts the pitch and keeps level and continuity', () => {
  const frequency = 1000,
    amplitude = 16000,
    rate = 1.004;
  // A large limit keeps the whole pre-filled tone (the default drops above 160 ms).
  const q = new SampleQueue({ declick: false, prebuffer: 640, limit: 1 << 20 });
  const tone = (n) => Math.round(amplitude * Math.sin((2 * Math.PI * frequency * n) / RATE));
  for (let frame = 0; frame < 60; frame++)
    q.push(Int16Array.from({ length: FRAME_PAIRS * 2 }, (_, i) => tone(frame * 640 + (i >> 1))));
  q.rate = rate;
  const out = new Float32Array(30000),
    right = new Float32Array(30000);
  q.fill(out, right);
  // Frequency from rising zero crossings with linear interpolation.
  const crossings = [];
  for (let i = 1; i < out.length; i++)
    if (out[i - 1] < 0 && out[i] >= 0) crossings.push(i - 1 + out[i - 1] / (out[i - 1] - out[i]));
  const measured = ((crossings.length - 1) * RATE) / (crossings.at(-1) - crossings[0]);
  assert.ok(Math.abs(measured / (frequency * rate) - 1) < 1e-5, `${measured} Hz`);
  // Level: the cubic keeps a 1 kHz tone within 0.1 % (0.01 dB) of its amplitude.
  const peak = Math.max(...out.slice(1000).map(Math.abs));
  assert.ok(Math.abs(peak / (amplitude / 0x8000) - 1) < 1e-3, `peak ${peak}`);
  // Continuity across the 640-pair chunk boundaries: no step above the tone's slope.
  const slope = ((2 * Math.PI * frequency * rate) / RATE) * (amplitude / 0x8000);
  for (let i = 1; i < out.length; i++)
    assert.ok(Math.abs(out[i] - out[i - 1]) <= slope * 1.01, `step at ${i}`);
  assert.deepEqual(Array.from(right), Array.from(out));
});

test('rate one at phase zero passes every pair unchanged', () => {
  const q = new SampleQueue({ declick: false, prebuffer: 4 }),
    reference = new SampleQueue({ declick: false, prebuffer: 4 });
  const samples = Int16Array.from({ length: 2000 }, (_, i) => (i * 7919) % 30000);
  q.push(samples.slice());
  reference.push(samples.slice());
  // Control requested while running, but the fill sits exactly at its target.
  q.prebuffer = q.queued;
  reference.prebuffer = reference.queued;
  const a = new Float32Array(500),
    b = new Float32Array(500),
    scratch = new Float32Array(500);
  q.control(QUANTUM, RATE);
  q.fill(a, scratch);
  reference.fill(b, scratch);
  assert.equal(q.rate, 1);
  assert.deepEqual(Array.from(a), Array.from(b));
});
