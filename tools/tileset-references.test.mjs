import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { sceneTileset, TILESET_BANK } from '../src/content/scenes.mjs';
import { publishedTileset, tilesetAddress } from '../src/content/tileset-records.mjs';
import { TILESET_ATTRIBUTES, TILESET_BLOCKS } from '../src/data/tilesets.mjs';

// The scene record's tileset byte, doubled (src/game/scene-load.mjs).
const TILESET_BYTES = 256;
const cursor = (offset) => ({ offset, address: (TILESET_BANK << 16) | offset });

test('every tileset byte publishes words that select the same tileset and decode to the table', () => {
  const mem = cartridgeMemory(),
    sets = cartridge.gameContent.tilesetRecords.sets;
  for (let byte = 0; byte < TILESET_BYTES; byte++) {
    const doubled = byte << 1;
    let words;
    try {
      words = [mem.read16(TILESET_BLOCKS + doubled), mem.read16(TILESET_ATTRIBUTES + doubled)];
    } catch {
      assert.throws(() => sceneTileset(mem, doubled), /rom_byte_absent/);
      continue;
    }
    const [blocks, attributes] = sceneTileset(mem, doubled),
      state = { blocks: cursor(blocks), attributes: cursor(attributes) };
    assert.equal(tilesetAddress(mem, state.blocks, 'blocks') & 0xffff, words[0]);
    assert.equal(tilesetAddress(mem, state.attributes, 'attributes') & 0xffff, words[1]);
    // The old selection: the set whose two tokens equal both table words.
    const expected = sets.find(
      (set) =>
        (set.blocksToken & 0xffff) === words[0] && (set.attributesToken & 0xffff) === words[1],
    );
    assert.equal(publishedTileset(mem, state), expected, `tileset ${byte}`);
    if (byte < sets.length) assert.deepEqual([blocks, attributes], [byte + 1, byte + 1]);
  }
});
