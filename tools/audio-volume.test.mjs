// Volume controls (docs/AUDIO-OUTPUT.md, "Volume controls"): dB levels, the bus mix,
// gain glides and the output limiter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOLUME_MIN_DB,
  BUS_MAX_DB,
  volumeDb,
  volumeGain,
  volumeGains,
  volumeText,
  tributeVolumeDb,
  TRIBUTE_VOLUME_DEFAULT_DB,
} from '../src/browser/audio-volume.mjs';
import { BusMix, GainGlide } from '../src/browser/audio-mix.mjs';
import { PeakLimiter } from '../src/browser/audio-limiter.mjs';
import { SampleQueue } from '../src/browser/sample-queue.mjs';
import { DSP_SAMPLE_RATE as FS, RENDER_QUANTUM } from '../src/browser/audio-output.mjs';

const CEILING = 0.891251;
// Deterministic pseudo-random Int16 pairs.
function pairs(count, seed, scale = 20000) {
  let x = seed;
  return Int16Array.from({ length: count * 2 }, () => {
    x = (x * 1103515245 + 12345) >>> 0;
    return Math.round(((x / 2 ** 32) * 2 - 1) * scale);
  });
}

test('volume levels are whole dB within each range, mute at the bottom and exact unity at 0 dB', () => {
  assert.equal(volumeDb('master', null), 0);
  assert.equal(volumeDb('music', 'x'), 0);
  assert.equal(volumeDb('master', '6'), 0, 'master only lowers');
  assert.equal(volumeDb('music', '99'), BUS_MAX_DB);
  assert.equal(volumeDb('effects', '-3.4'), -3);
  assert.equal(volumeDb('effects', '-100'), VOLUME_MIN_DB);
  assert.equal(volumeGain(0), 1);
  assert.equal(volumeGain(VOLUME_MIN_DB), 0);
  assert.ok(Math.abs(volumeGain(BUS_MAX_DB) - 3.98107) < 1e-5);
  assert.ok(Math.abs(volumeGain(-6) - 0.501187) < 1e-6);
  assert.deepEqual(volumeGains({ master: 0, music: 0, effects: 0 }), {
    master: 1,
    music: 1,
    effects: 1,
  });
});

// The bus mix against a plain queue that receives the same full mix.
function busRender({ music, effects, tribute = false, change = null }) {
  const full = pairs(4096, 1),
    sfx = pairs(4096, 2, 5000),
    mix = new BusMix(FS, { music, effects }),
    queue = new SampleQueue(),
    reference = new SampleQueue(),
    referenceEffects = new SampleQueue();
  mix.receive({ original: full, effects: sfx }, queue);
  reference.push(full);
  referenceEffects.push(sfx);
  if (tribute) mix.receive({ command: 'tribute-active', active: true });
  const out = [],
    expected = [];
  for (let block = 0; block < 24; block++) {
    if (block === 8 && change) mix.setGains(change);
    const l = new Float32Array(RENDER_QUANTUM),
      r = new Float32Array(RENDER_QUANTUM),
      fl = new Float32Array(RENDER_QUANTUM),
      fr = new Float32Array(RENDER_QUANTUM),
      el = new Float32Array(RENDER_QUANTUM),
      er = new Float32Array(RENDER_QUANTUM);
    queue.fill(l, r);
    mix.mix(l, r, 1);
    reference.fill(fl, fr);
    referenceEffects.fill(el, er);
    for (let i = 0; i < RENDER_QUANTUM; i++) {
      out.push(l[i], r[i]);
      expected.push([fl[i], fr[i], el[i], er[i]]);
    }
  }
  return { out, expected };
}

test('the Tribute level is in dB, defaults to -12 dB and takes over a stored linear factor', () => {
  assert.equal(tributeVolumeDb(null), TRIBUTE_VOLUME_DEFAULT_DB);
  assert.equal(tributeVolumeDb(null, '0.25'), -12);
  assert.equal(tributeVolumeDb(null, '1'), 0);
  assert.equal(tributeVolumeDb(null, '0.1'), -20);
  assert.equal(tributeVolumeDb(null, '0'), VOLUME_MIN_DB);
  assert.equal(tributeVolumeDb(null, '0.001'), VOLUME_MIN_DB);
  assert.equal(tributeVolumeDb(null, '7'), TRIBUTE_VOLUME_DEFAULT_DB);
  assert.equal(tributeVolumeDb('-9', '0.5'), -9, 'a dB level wins over the legacy factor');
  assert.equal(tributeVolumeDb('6'), 0, 'the Tribute control only lowers');
  assert.equal(tributeVolumeDb('x'), TRIBUTE_VOLUME_DEFAULT_DB);
  assert.equal(volumeText(6, 'off'), '+6 dB');
  assert.equal(volumeText(0, 'off'), '0 dB');
  assert.equal(volumeText(-12, 'off'), '−12 dB');
  assert.equal(volumeText(VOLUME_MIN_DB, 'aus'), 'aus');
});

test('unity bus gains reproduce the full original mix bit for bit', () => {
  const { out, expected } = busRender({ music: 1, effects: 1 });
  assert.ok(expected.some(([l]) => l !== 0));
  expected.forEach(([l, r], i) => {
    assert.equal(out[2 * i], l);
    assert.equal(out[2 * i + 1], r);
  });
});

test('equal bus gains scale the full mix; differing gains weight music and effects apart', () => {
  const equal = busRender({ music: 2, effects: 2 });
  equal.expected.forEach(([l, r], i) => {
    assert.ok(Math.abs(equal.out[2 * i] - 2 * l) < 1e-6);
    assert.ok(Math.abs(equal.out[2 * i + 1] - 2 * r) < 1e-6);
  });
  const apart = busRender({ music: 0.5, effects: 3 });
  apart.expected.forEach(([l, r, el, er], i) => {
    assert.ok(Math.abs(apart.out[2 * i] - (0.5 * (l - el) + 3 * el)) < 1e-6);
    assert.ok(Math.abs(apart.out[2 * i + 1] - (0.5 * (r - er) + 3 * er)) < 1e-6);
  });
  const effectsOnly = busRender({ music: 0, effects: 1 });
  effectsOnly.expected.forEach(([, , el], i) =>
    assert.ok(Math.abs(effectsOnly.out[2 * i] - el) < 1e-6),
  );
});

test('the Tribute fade removes only the music bus and gain changes glide to exact targets', () => {
  const tribute = busRender({ music: 1, effects: 2, tribute: true });
  // After the 20 ms fade (640 pairs) only the raised effects remain.
  tribute.expected.slice(700).forEach(([, , el], i) => {
    assert.ok(Math.abs(tribute.out[2 * (i + 700)] - 2 * el) < 1e-6);
  });
  const changed = busRender({ music: 1, effects: 1, change: { music: 0.25, effects: 0.25 } });
  const at = 8 * RENDER_QUANTUM;
  // The first changed pair still lies near unity, the glide then settles exactly.
  const [l0] = changed.expected[at];
  if (l0 !== 0) assert.ok(Math.abs(changed.out[2 * at] / l0 - 1) < 0.01);
  changed.expected.slice(at + 2500).forEach(([l], i) => {
    assert.equal(changed.out[2 * (i + at + 2500)], Math.fround(0.25 * l));
  });
  const glide = new GainGlide(FS, 1);
  glide.target = 0;
  let steps = 0;
  while (glide.next() !== 0) steps++;
  assert.ok(steps > 100 && steps < 10000, `steps ${steps}`);
  glide.target = 1;
  while (glide.next() !== 1);
  assert.equal(glide.value, 1);
});

function limit(left, right) {
  const limiter = new PeakLimiter(FS),
    outLeft = Float32Array.from(left),
    outRight = Float32Array.from(right);
  for (let at = 0; at < left.length; at += RENDER_QUANTUM)
    limiter.process(
      outLeft.subarray(at, at + RENDER_QUANTUM),
      outRight.subarray(at, at + RENDER_QUANTUM),
    );
  return { limiter, outLeft, outRight };
}

test('below its ceiling the limiter is an exact delay', () => {
  const left = Float32Array.from({ length: 8192 }, (_, i) => 0.85 * Math.sin(i * 0.031)),
    right = Float32Array.from({ length: 8192 }, (_, i) => -0.8 * Math.sin(i * 0.017));
  const { limiter, outLeft, outRight } = limit(left, right),
    d = limiter.delay;
  assert.equal(d, Math.round(0.002 * FS) - 1);
  for (let i = d; i < left.length; i++) {
    assert.equal(outLeft[i], left[i - d]);
    assert.equal(outRight[i], right[i - d]);
  }
  assert.equal(limiter.limited, 0);
});

test('the limiter holds peaks at the ceiling, links both channels and returns to exact pass-through', () => {
  const n = 65536,
    burst = (i) => i >= 4000 && i < 9000,
    left = Float32Array.from({ length: n }, (_, i) => (burst(i) ? 2.5 : 0.5) * Math.sin(i * 0.05)),
    right = Float32Array.from({ length: n }, (_, i) => (burst(i) ? 1 : 0.4) * Math.cos(i * 0.07));
  // A single full-scale spike must be caught as well.
  left[12000] = 1;
  const { limiter, outLeft, outRight } = limit(left, right),
    d = limiter.delay;
  assert.ok(limiter.limited > 0);
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(outLeft[i]) <= CEILING + 1e-6, `left ${i} ${outLeft[i]}`);
    assert.ok(Math.abs(outRight[i]) <= CEILING + 1e-6, `right ${i} ${outRight[i]}`);
  }
  // Stereo link: both channels carry the same gain.
  for (let i = 4000 + d + 100; i < 9000; i += 97) {
    const gl = outLeft[i] / left[i - d],
      gr = outRight[i] / right[i - d];
    if (Math.abs(left[i - d]) > 0.1 && Math.abs(right[i - d]) > 0.1)
      assert.ok(Math.abs(gl - gr) < 1e-5, `gain ${i}: ${gl} ${gr}`);
  }
  // Far after the last reduction the output is the delayed input again, exactly.
  for (let i = 50000; i < n; i++) {
    assert.equal(outLeft[i], left[i - d]);
    assert.equal(outRight[i], right[i - d]);
  }
});
