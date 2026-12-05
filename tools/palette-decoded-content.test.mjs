import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { paletteRange } from '../src/content/palette-records.mjs';
import { cycleRecords } from '../src/content/cycle-records.mjs';
import { copyPalette } from '../src/platform/scene-palette.mjs';
import { toWram } from './to-wram.mjs';

const address = (label) => parseInt(label.replace(':', ''), 16);
const memory = (gameContent) => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  mem.gameContent = gameContent;
  return mem;
};
const copy = (mem, source, count) => {
  let output;
  copyPalette(
    mem,
    {
      video: {
        setColourBytes: (first, bytes) => {
          output = [first, bytes];
        },
      },
    },
    source,
    0,
    count,
  );
  return output;
};
const digest = (mem) => createHash('sha256').update(toWram(mem)).digest('hex');

test('every palette and cycle colour copy matches raw bytes and state without image reads', () => {
  const content = cartridge.gameContent,
    ranges = [
      ...content.paletteRows.map((row) => ({
        token: address(row.address),
        count: row.colors.length,
      })),
      ...cycleRecords({ gameContent: content }).colours.map((row) => ({
        token: row.token,
        count: row.values.length,
      })),
    ];
  for (const { token, count } of ranges) {
    const raw = memory(),
      mem = memory(content);
    mem.read8 = () => assert.fail('palette image read');
    for (let n = 0; n < count; n++)
      assert.equal(paletteRange(mem, token + 2 * n).values[n], raw.read16(token + 2 * n));
    assert.deepEqual(copy(mem, token, count), copy(raw, token, count));
    assert.equal(digest(mem), digest(raw));
  }
});

test('palette edits and unaligned colour copies use the loaded words at the presentation boundary', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = memory(content),
    row = content.paletteRows.find((row) => row.colors.length >= 2),
    token = address(row.address);
  row.colors[0] = '001F';
  row.colors[1] = '03E0';
  content.cycleRows[0].colors[0] = '7C00';
  mem.read8 = () => assert.fail('palette image read');
  assert.deepEqual(copy(mem, token, 2), [0, [0x1f, 0, 0xe0, 3]]);
  assert.deepEqual(copy(mem, token + 1, 1), [0, [0, 0xe0]]);
  const cycle = cycleRecords(mem).colours[0];
  assert.deepEqual(copy(mem, cycle.token, 1), [0, [0, 0x7c]]);
});

test('a copy crossing a decoded range preserves the committed byte prefix on a missing source', () => {
  const content = cartridge.gameContent,
    mem = memory(content),
    row = content.paletteRows[0],
    end = address(row.address) + row.colors.length * 2,
    reads = [],
    failure = new Error('packed overlap absent');
  mem.read8 = (at) => {
    reads.push(at);
    throw failure;
  };
  assert.throws(
    () => copy(mem, end - 2, 2),
    (error) => error === failure,
  );
  assert.deepEqual(reads, [end]);
  const raw = memory();
  const expected = copy(raw, end - 2, 1);
  // The first complete colour has already reached the shadow before the failure.
  const rawState = toWram(raw),
    actual = toWram(mem);
  assert.deepEqual(actual.subarray(0x0d1e, 0x0d20), rawState.subarray(0x0d1e, 0x0d20));
  assert.equal(expected[1].length, 2);
});
