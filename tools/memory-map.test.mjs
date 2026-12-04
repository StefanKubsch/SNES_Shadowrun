import test from 'node:test';
import assert from 'node:assert/strict';
import { wramOffsetOf } from '../src/constants/memory-map.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { writeStateByte } from '../src/state/objects.mjs';
import { cartridge } from './cartridge-harness.mjs';

test('work RAM offsets follow the bus map of VmMemory', () => {
  assert.equal(wramOffsetOf(0x7e0000), 0);
  assert.equal(wramOffsetOf(0x7fffff), 0x1ffff);
  assert.equal(wramOffsetOf(0x0014b2), 0x14b2);
  assert.equal(wramOffsetOf(0x8014b2), 0x14b2);
  assert.equal(wramOffsetOf(0xbf1fff), 0x1fff);
  assert.equal(wramOffsetOf(0x802000), -1);
  assert.equal(wramOffsetOf(0x4014b2), -1);
  assert.equal(wramOffsetOf(0xc014b2), -1);
  assert.equal(wramOffsetOf(0xff8000), -1);
  // Every mapped address reads the same byte through the bus.
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  for (const [address, value] of [
    [0x7e0123, 0x11],
    [0x7f4567, 0x22],
    [0x811abc, 0x33],
  ]) {
    writeStateByte(mem.wram, wramOffsetOf(address), value);
    assert.equal(mem.read8(address), value);
  }
});
