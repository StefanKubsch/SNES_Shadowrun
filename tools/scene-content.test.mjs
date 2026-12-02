import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paletteCycle,
  paletteCycleRecord,
  sceneCursorByte,
  sceneCursorWord,
  sceneGraphic,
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
  const tables = sceneTileset(mem, 4);
  tables.blocks;
  tables.attributes;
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
  const graphic = sceneGraphic(mem, 6);
  graphic.bank;
  graphic.offset;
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
