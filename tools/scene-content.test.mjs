import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedGraphic } from '../src/content/graphic-records.mjs';
import {
  paletteCycle,
  paletteCycleRecord,
  sceneCursorByte,
  sceneCursorWord,
  sceneGraphicPointer,
  sceneObjectDefinition,
  sceneStream,
  sceneTileSource,
  sceneTileset,
} from '../src/content/scenes.mjs';
import { CYCLE_TABLE, CYCLES } from '../src/data/palette-cycles.mjs';
import { TILESET_ATTRIBUTES, TILESET_BLOCKS } from '../src/data/tilesets.mjs';
import { OBJECT_TABLE } from '../src/data/object-types.mjs';
import { GRAPHIC_TABLE } from '../src/data/object-graphics.mjs';
import { TILE_TABLE } from '../src/data/tiles.mjs';
import { reversedBits } from '../src/platform/bit-reverse.mjs';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { SCENE_TABLE } from '../src/data/lz-streams.mjs';

import { publishedTileset } from '../src/content/tileset-records.mjs';
test('all loaded scene sources preserve both pointer and full bank word without image reads', () => {
  const mem = cartridgeMemory();
  const word = (at) => mem.read8(at) | (mem.read8(at + 1) << 8);
  const expected = cartridge.gameContent.sceneRows.map((_, n) => ({
    offset: word(SCENE_TABLE + n * 3),
    bankWord: word(SCENE_TABLE + n * 3 + 2),
  }));
  mem.read8 = () => {
    throw Error('scene source image read');
  };
  const cloned = structuredClone(mem.gameContent);
  mem.gameContent = cloned;
  expected.forEach((source, n) => assert.deepEqual(sceneStream(mem, n), source));
  cloned.sceneSources[0] = { offset: 0x1234, bankWord: 0xab89 };
  assert.deepEqual(sceneStream(mem, 0), cloned.sceneSources[0]);
});

const recorder = (value = () => 0) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('scene streams read the pointer, then the bank word, with the word index', () => {
  const { reads, mem } = recorder();
  const stream = sceneStream(mem, 0x5556);
  assert.deepEqual(reads, []);
  stream.offset;
  stream.bankWord;
  assert.deepEqual(reads, [0x8bf9e5, 0x8bf9e6, 0x8bf9e7, 0x8bf9e8]);
});

test('palette cycles stop at the first match and read records lazily across the bank', () => {
  const match = CYCLE_TABLE + 3,
    { reads, mem } = recorder((at) => (at === match ? 0x42 : at === match + 1 ? 0xfc : 0xff));
  assert.equal(paletteCycleRecord(mem, 0x1242), 0xfffc);
  assert.deepEqual(reads, [CYCLE_TABLE, match, match + 1, match + 2]);
  reads.length = 0;
  assert.equal(paletteCycleRecord(mem, 0x17), undefined);
  assert.equal(reads.length, CYCLES);
  reads.length = 0;
  const cycle = paletteCycle(mem, 0xfffc);
  assert.equal(cycle.colours, 0x10004);
  assert.deepEqual(reads, []);
  cycle.step;
  assert.deepEqual(reads, [0x8c0000, 0x8c0001]);
});

test('tilesets, definitions and graphics keep their order, masks and carries', () => {
  const { reads, mem } = recorder();
  sceneTileset(mem, 4);
  assert.deepEqual(reads, [
    TILESET_BLOCKS + 4,
    TILESET_BLOCKS + 5,
    TILESET_ATTRIBUTES + 4,
    TILESET_ATTRIBUTES + 5,
  ]);
  reads.length = 0;
  sceneObjectDefinition(mem, 0xc002);
  assert.deepEqual(reads, [OBJECT_TABLE + 2, OBJECT_TABLE + 3]);
  reads.length = 0;
  sceneGraphicPointer(mem, 6);
  assert.deepEqual(reads, [GRAPHIC_TABLE + 8, GRAPHIC_TABLE + 6, GRAPHIC_TABLE + 7]);
});

test('scene cursors, tile sources and mirrored bytes keep their long carries and indices', () => {
  const { reads, mem } = recorder();
  sceneCursorByte(mem, 0x8bffff, 1);
  sceneCursorWord(mem, 0x8bfffe, 1);
  sceneTileSource(mem, 0x3ffc);
  reversedBits(mem, 0x80);
  assert.deepEqual(reads, [
    0x8c0000,
    0x8bffff,
    0x8c0000,
    TILE_TABLE + 0x1ffe,
    TILE_TABLE + 0x1fff,
    0x81a097,
  ]);
});

test('scene sources share worker records and retain captured ownership across replacement', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    mem = { gameContent, read8: () => assert.fail('image read') },
    graphic = gameContent.graphicRecords.graphics[0],
    tileset = sceneTileset(mem, 0);
  assert.deepEqual(sceneGraphicPointer(mem, 0), [graphic.token >>> 16, 1]);
  assert.equal(publishedGraphic(mem, (graphic.token & ~0xffff) | 1), graphic);
  assert.deepEqual(tileset, [1, 1]);
  const replacement = structuredClone(gameContent);
  replacement.graphicRecords.graphics[0].token = 0x8e007b;
  replacement.tilesetRecords.sets[0].blocksToken = 456;
  mem.gameContent = replacement;
  assert.deepEqual(sceneGraphicPointer(mem, 0), [0x8e, 1]);
  assert.equal(publishedGraphic(mem, 0x8e0001), replacement.graphicRecords.graphics[0]);
  const published = { blocks: { offset: 1 }, attributes: { offset: 1 } };
  assert.deepEqual(sceneTileset(mem, 0), [1, 1]);
  assert.equal(publishedTileset(mem, published), replacement.tilesetRecords.sets[0]);
  for (const index of [-1, 0.5, 99999]) {
    assert.throws(() => sceneGraphicPointer(mem, index), /image read/);
    assert.throws(() => sceneTileset(mem, index), /image read/);
  }
});

test('exceptional graphic sources keep raw offset reads after the bank read installs content', () => {
  const reads = [],
    mem = {
      read8: (at) => {
        reads.push(at);
        mem.gameContent = cartridge.gameContent;
        return at & 255;
      },
    },
    pointer = sceneGraphicPointer(mem, 0);
  assert.deepEqual(pointer, [(GRAPHIC_TABLE + 2) & 255, 0xfbfa]);
  assert.deepEqual(reads, [GRAPHIC_TABLE + 2, GRAPHIC_TABLE, GRAPHIC_TABLE + 1]);
});
