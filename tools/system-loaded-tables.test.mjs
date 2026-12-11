import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';
import { randomWord, rangeMask } from '../src/system/random.mjs';
import { unpackEncoded } from '../src/system/unpack.mjs';
import { randomState } from '../src/state/random.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { lzEncode } from '../src/data/lz.mjs';

const systemNames = ['random_bytes', 'random_masks', 'lz_bit_lengths'];
test('system tables share worker arrays and match every independent source entry', () => {
  const content = structuredClone(cartridge.gameContent),
    raw = new VmMemory(cartridge.rom, undefined, null);
  for (const name of systemNames) {
    const spec = LOOKUP_TABLES.find((row) => row.name === name),
      values = content.tableRecords.get(name),
      width = spec.size === 1 ? 1 : 2;
    assert.equal(values, content.tables.find((row) => row.name === name).values);
    for (let index = 0; index < spec.count; index++)
      assert.equal(
        values[index],
        width === 1 ? raw.read8(spec.address + index) : raw.read16(spec.address + index * width),
      );
  }
});

test('random queries use current loaded arrays and capture bytes before device reads', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  detachFrontend(mem.wram);
  const state = randomState(mem.wram);
  state.lastByte = 0;
  state.frame.counter = 0;
  const bytes = Array(256).fill(7);
  mem.gameContent.tableRecords.set('random_bytes', bytes);
  assert.equal(randomWord(mem, { read: () => 0 }), 0x707);
  state.lastByte = 0;
  const reads = [];
  assert.equal(
    randomWord(mem, {
      read(address) {
        reads.push(address);
        mem.gameContent.tableRecords.set('random_bytes', Array(256).fill(9));
        return 0;
      },
    }),
    0x707,
  );
  assert.deepEqual(reads, [0x2137, 0x213c, 0x213d]);
  assert.equal(randomWord(mem, { read: () => 0 }), 0x909);
  mem.gameContent.tableRecords.set('random_masks', Array(16).fill(5));
  assert.equal(rangeMask(mem, 31), 5);
  mem.gameContent.tableRecords.set('random_masks', Array(16).fill(0));
  assert.equal(rangeMask(mem, 31), 0);
});

test('encoded unpacking resolves current bit lengths before reading a stream', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const lengths = mem.gameContent.tableRecords.get('lz_bit_lengths'),
    encoded = lzEncode(Uint8Array.of(42), [[1]], (value) => lengths[value]);
  const source = 0x7f8000;
  [1, 0, ...encoded, 0, 0].forEach((value, index) => mem.write8(source + index, value));
  assert.equal(unpackEncoded(mem, source, 0x7e, 0x4000).cursor, 0x4001);
  assert.equal(mem.read8(0x7e4000), 42);
  mem.gameContent.tableRecords.set('lz_bit_lengths', null);
  mem.gameContent.tables = [];
  assert.throws(
    () => unpackEncoded(mem, source, 0x7e, 0x4100),
    /loaded_table_required:lz_bit_lengths/,
  );
  assert.equal(mem.read8(0x7e4100), 0);
});
