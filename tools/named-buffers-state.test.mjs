// Named screen buffers of the front end scenes (step 278): reads and writes by name
// and offset reach the original long addresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { namedBuffers } from '../src/state/named-buffers.mjs';
import { cutsceneBufferAddress } from '../src/platform/cutscene-buffers.mjs';
import { titleBufferAddress } from '../src/platform/title-buffers.mjs';

test('a named buffer reads and writes words and bytes at its long address', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    buffers = namedBuffers({ row: 0x7f0100 }),
    row = buffers.buffer(mem, 'row');
  row.setWord(2, 0x1234);
  assert.equal(mem.read16(0x7f0102), 0x1234);
  row.setByte(5, 0x1ab);
  assert.equal(row.byte(5), 0xab);
  assert.equal(row.word(2), 0x1234);
  assert.equal(buffers.address('row', 0x10), 0x7f0110);
  assert.equal(buffers.buffer(mem, 'row'), row);
  assert.throws(() => buffers.buffer(mem, 'missing'), { reason: 'state_index_open' });
});

test('scene buffers keep their original addresses', () => {
  assert.equal(cutsceneBufferAddress('textMap'), 0x7e4ea8);
  assert.equal(cutsceneBufferAddress('layerTable'), 0x7e5ea8);
  assert.equal(cutsceneBufferAddress('lineScroll'), cutsceneBufferAddress('picture'));
  assert.equal(titleBufferAddress('prologueMap') >>> 16, 0x7e);
});
