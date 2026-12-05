import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tilesetRecords } from '../src/content/tileset-records.mjs';
import { sceneTileset, TILESET_BANK } from '../src/content/scenes.mjs';

test('all tileset blocks and attributes match without reading cartridge bytes', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  tilesetRecords(mem).sets.forEach((set, index) => {
    const tables = sceneTileset(mem, index * 2);
    assert.deepEqual(tables, sceneTileset(raw, index * 2));
    assert.equal((TILESET_BANK << 16) + tables.blocks, set.blocksToken);
    assert.equal((TILESET_BANK << 16) + tables.attributes, set.attributesToken);
    set.blocks.forEach((block, n) => {
      assert.equal(block.attribute, raw.read8(set.attributesToken + n));
      assert.deepEqual(
        block.words,
        Array.from({ length: 8 }, (_, w) => raw.read16(set.blocksToken + n * 16 + w * 2)),
      );
    });
  });
});

test('tileset edits retain column-first order and independent attributes', () => {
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
    record = tilesetRecords(mem).sets[0].blocks[0];
  assert.equal(record.words[0], 0x1234);
  assert.equal(record.words[4], 0xabcd);
  assert.equal(record.attribute, 37);
  assert.throws(() => sceneTileset(mem, 1).blocks, /address read/);
});
