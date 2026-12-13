import test from 'node:test';
import assert from 'node:assert/strict';
import { copySceneTile, overlaySceneTile } from '../src/platform/scene-tile-composition.mjs';

const reverse = (v) => {
  let result = 0;
  for (let bit = 0; bit < 8; bit++) result = (result << 1) | ((v >>> bit) & 1);
  return result;
};
const reversals = Uint8Array.from({ length: 256 }, (_, i) => reverse(i));
const mem = { gameContent: { tableRecords: new Map([['bit_reverse', reversals]]) } };
function fixture(source, initial, failAt = -1) {
  const result = initial.slice(),
    events = [];
  const cache = {
    readData(at, size) {
      events.push(['source', at, size]);
      if (at === failAt) throw Error('source unavailable');
      return source[at] | (size === 2 ? source[at + 1] << 8 : 0);
    },
    readComposed(at, size) {
      events.push(['read', at, size]);
      return result[at] | (size === 2 ? result[at + 1] << 8 : 0);
    },
    writeComposed(at, value, size) {
      events.push(['write', at, size]);
      result[at] = value;
      if (size === 2) result[at + 1] = value >>> 8;
    },
  };
  return { cache, result, events };
}
for (const flip of [0, 0x4000, 0x8000, 0xc000]) {
  test(`scene tile composition preserves both flips and overlay transparency (${flip.toString(16)})`, () => {
    for (let seed = 0; seed < 16; seed++) {
      const source = Uint8Array.from({ length: 32 }, (_, i) => (seed * 71 + i * 37) & 255),
        initial = Uint8Array.from({ length: 32 }, (_, i) => (seed * 19 + i * 11) & 255),
        expected = Uint8Array.from({ length: 32 }, (_, i) => {
          const row = i % 8,
            plane = Math.floor(i / 8),
            value = source[plane * 8 + (flip & 0x8000 ? 7 - row : row)];
          return flip & 0x4000 ? reverse(value) : value;
        });
      const copied = fixture(source, initial);
      copySceneTile(mem, copied.cache, 0, flip);
      assert.deepEqual(copied.result, expected);
      const overlaid = fixture(source, initial);
      overlaySceneTile(mem, overlaid.cache, 0, flip);
      const merged = initial.map((value, i) => {
        const row = i % 8;
        let mask = 0;
        for (let plane = 0; plane < 4; plane++) mask |= expected[plane * 8 + row];
        return (value & ~mask) | expected[i];
      });
      assert.deepEqual(overlaid.result, merged);
      const size = flip & 0x4000 ? 1 : 2,
        reads = 32 / size;
      assert.ok(overlaid.events.slice(0, reads).every(([kind]) => kind === 'source'));
      const writes = overlaid.events.filter(([kind]) => kind === 'write');
      const firstRow = writes.slice(0, 8).map(([, at]) => at);
      const start = flip & 0x8000 ? 8 - size : 0;
      assert.deepEqual(firstRow, [
        start,
        start + 8,
        start + 16,
        start + 24,
        start,
        start + 8,
        start + 16,
        start + 24,
      ]);
      for (const run of [copySceneTile, overlaySceneTile]) {
        const broken = fixture(source, initial, 32 - size);
        assert.throws(() => run(mem, broken.cache, 0, flip), /source unavailable/);
        assert.deepEqual(broken.result, initial);
        assert.ok(broken.events.every(([kind]) => kind === 'source'));
      }
    }
  });
}
test('scene tile reversal uses the live loaded table and source offset', () => {
  const source = new Uint8Array(64).fill(0x12),
    initial = new Uint8Array(32),
    edited = {
      gameContent: { tableRecords: new Map([['bit_reverse', new Uint8Array(256).fill(0xa5)]]) },
    },
    f = fixture(source, initial);
  copySceneTile(edited, f.cache, 32, 0x4000);
  assert.ok(f.result.every((v) => v === 0xa5));
  assert.deepEqual(f.events[0], ['source', 32, 1]);
  assert.deepEqual(f.events[31], ['source', 63, 1]);
});
