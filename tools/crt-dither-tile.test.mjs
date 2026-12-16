import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TILE_MODULE, TILE_SIZE, formattedTileModule } from './crt-dither-tile.mjs';
import { DITHER_TILE_RANKS, DITHER_TILE_SIZE } from '../src/crt/dither-tile.mjs';
import { DITHER_OFFSETS, ditherOffset, outputByte } from '../src/crt/signal.mjs';

// Eye-like low-pass for the visibility check (pixels) and the bound on the
// filtered rounding error in codes: an independent white-noise pattern gives
// about 0.07 there (docs/CRT-FILTER.md, "Output-area integration and encoding").
const LOW_PASS_SIGMA = 1.5,
  LOW_PASS_REACH = 6,
  FILTERED_ERROR_LIMIT = 0.025;

test('the dither tile module is the generator output', async () => {
  assert.equal(await readFile(TILE_MODULE, 'utf8'), await formattedTileModule());
});

test('the dither tile ranks every pixel once and offsets are exact float32 values', () => {
  const n = TILE_SIZE * TILE_SIZE;
  assert.equal(DITHER_TILE_SIZE, TILE_SIZE);
  assert.deepEqual(
    DITHER_TILE_RANKS.toSorted((a, b) => a - b),
    Array.from({ length: n }, (_, r) => r),
  );
  for (let i = 0; i < n; i++) assert.equal(DITHER_OFFSETS[i], (DITHER_TILE_RANKS[i] + 0.5) / n);
  // The tile repeats in both directions, also for negative coordinates.
  assert.equal(ditherOffset(3 + TILE_SIZE, 5 + 2 * TILE_SIZE), ditherOffset(3, 5));
  assert.equal(ditherOffset(-1, -1), ditherOffset(TILE_SIZE - 1, TILE_SIZE - 1));
  // Black and white stay exact; the three channels share the threshold.
  for (let y = 0; y < TILE_SIZE; y++)
    for (let x = 0; x < TILE_SIZE; x++) {
      assert.equal(outputByte(0, x, y), 0);
      assert.equal(outputByte(1, x, y), 255);
    }
});

test('the dither tile keeps the low-passed rounding error small on flat fields', () => {
  const size = TILE_SIZE,
    weights = [];
  for (let m = -LOW_PASS_REACH; m <= LOW_PASS_REACH; m++)
    weights.push(Math.exp((-m * m) / (2 * LOW_PASS_SIGMA * LOW_PASS_SIGMA)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const wrap = (value) => (value + size) % size;
  for (const code of [0.1, 1.3, 3.5, 10.25, 127.5, 200.9]) {
    const error = new Float64Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) error[y * size + x] = outputByte(code / 255, x, y) - code;
    let mean = 0;
    for (const value of error) mean += value / error.length;
    // The tile keeps the mean exactly to one rank step.
    assert.ok(Math.abs(mean) <= 1 / (size * size) + 1e-12, `code ${code}: mean error ${mean}`);
    const rows = new Float64Array(size * size),
      both = new Float64Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let m = -LOW_PASS_REACH; m <= LOW_PASS_REACH; m++)
          sum += weights[m + LOW_PASS_REACH] * error[y * size + wrap(x + m)];
        rows[y * size + x] = sum / total;
      }
    let power = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let m = -LOW_PASS_REACH; m <= LOW_PASS_REACH; m++)
          sum += weights[m + LOW_PASS_REACH] * rows[wrap(y + m) * size + x];
        both[y * size + x] = sum / total;
        power += both[y * size + x] ** 2;
      }
    const rms = Math.sqrt(power / (size * size));
    assert.ok(rms < FILTERED_ERROR_LIMIT, `code ${code}: low-passed error ${rms}`);
  }
});
