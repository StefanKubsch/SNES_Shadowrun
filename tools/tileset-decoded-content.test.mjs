import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tilesetRecords } from '../src/content/tileset-records.mjs';
import { sceneTileset, sceneCursorByte, sceneCursorWord } from '../src/content/scenes.mjs';

test('all tileset blocks and attributes match without reading cartridge bytes', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  tilesetRecords(mem).sets.forEach((_, index) =>
    assert.deepEqual(sceneTileset(mem, index * 2), sceneTileset(raw, index * 2)),
  );
  for (const range of tilesetRecords(mem).ranges)
    for (let at = range.token; at < range.end; at++) {
      assert.equal(sceneCursorByte(mem, at, 0), raw.read8(at));
      if (at + 1 < range.end) assert.equal(sceneCursorWord(mem, at, 0), raw.read16(at));
    }
});

test('tileset edits retain column-first word order and independent attributes', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    block = gameContent.tilesetRows[0].blocks[0];
  block.rows[0] = '1234 ABCD';
  block.attribute = 37;
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    set = gameContent.tilesetLayout[0];
  assert.equal(sceneCursorWord(mem, set.blocksToken, 0), 0x1234);
  assert.equal(sceneCursorWord(mem, set.blocksToken, 8), 0xabcd);
  assert.equal(sceneCursorByte(mem, set.attributesToken, 0), 37);
  assert.throws(() => sceneTileset(mem, 1).blocks, /address read/);
});
