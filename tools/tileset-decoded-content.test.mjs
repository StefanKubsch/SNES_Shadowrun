import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tilesetRecords } from '../src/content/tileset-records.mjs';
import { sceneTileset } from '../src/content/scenes.mjs';

test('all tileset blocks and attributes match without reading cartridge bytes', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  tilesetRecords(mem).sets.forEach((set, index) => {
    // The loaded side publishes the tileset index; the raw side the table words.
    assert.deepEqual(sceneTileset(mem, index * 2), [index + 1, index + 1]);
    assert.deepEqual(sceneTileset(raw, index * 2), [
      set.blocksToken & 0xffff,
      set.attributesToken & 0xffff,
    ]);
    set.blocks.forEach((block, n) => {
      assert.equal(block.attribute, raw.read8(set.attributesToken + n));
      assert.deepEqual(
        block.words,
        Array.from({ length: 8 }, (_, w) => raw.read16(set.blocksToken + n * 16 + w * 2)),
      );
    });
  });
});

test('validated tileset edits retain column-first order after cloning', async () => {
  const edited = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tilesets.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes)),
      block = asset.tilesets[0].blocks[0];
    block.rows[0] = '1234 ABCD';
    block.attribute = 37;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(edited.gameContent);
  assert.equal('tilesetRows' in gameContent, false);
  assert.equal('tilesetLayout' in gameContent, false);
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
  assert.equal(tilesetRecords(mem), gameContent.tilesetRecords);
  assert.throws(() => sceneTileset(mem, 1), /address read/);
});
