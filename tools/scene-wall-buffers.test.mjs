import { readSceneWallTile } from '../src/platform/scene-wall-reads.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_WALL_FIELDS,
  SCENE_WALL_LAYOUT,
  sceneWalls,
  detachSceneWalls,
} from '../src/platform/scene-wall-buffers.mjs';
import { SCENE_STACK_LAYOUT, sceneStacks } from '../src/platform/scene-stack-buffers.mjs';
import { tileStacksState } from '../src/platform/tile-stack-state.mjs';
import { sceneRoomState } from '../src/state/scene-room.mjs';
import { objectSpriteState } from '../src/state/object-sprites.mjs';
import { storageContract, blankMemory } from './state-storage-contract.mjs';

test('platform wall tiles import, route, project and restore every shared word', () => {
  storageContract(SCENE_WALL_FIELDS, detachSceneWalls);
});

test('wall occlusion reads retain negative, odd and past-table overlap with neighbouring owners', () => {
  const mem = blankMemory(),
    table = sceneWalls(mem.wram).wallTiles,
    sprite = objectSpriteState(mem),
    bytes = SCENE_WALL_FIELDS.wallTiles.count * 2,
    heights = sceneRoomState(mem.wram).wallHeights,
    heads = sceneStacks(mem.wram).stackHeads;
  heights[heights.length - 1] = 0x1234;
  table[0] = 0x5678;
  table[table.length - 1] = 0x9abc;
  heads[0] = 0xdef0;
  for (const [offset, value] of [
    [-2, 0x1234],
    [0, 0x5678],
    [bytes - 1, 0xf09a],
    [bytes, 0xdef0],
  ]) {
    assert.equal(readSceneWallTile(mem.wram, offset), value);
    assert.equal(sprite.wallTile(offset), value);
  }
  heads[0] = 0x1122;
  assert.equal(sprite.wallTile(bytes), 0x1122);
  assert.equal(sprite.wallTile(bytes - 1), 0x229a);
  assert.throws(() => sprite.wallTile(mem.wram.length - SCENE_WALL_LAYOUT.wallTiles - 1), {
    reason: 'state_index_open',
  });
});

test('empty-chain back links write the same wall words without disturbing their outer bytes', () => {
  const mem = blankMemory(),
    table = sceneWalls(mem.wram).wallTiles,
    at = SCENE_STACK_LAYOUT.stackPrevious + 0xffff - SCENE_WALL_LAYOUT.wallTiles,
    index = (at - 1) / 2;
  table[index] = 0xaabb;
  table[index + 1] = 0xccdd;
  tileStacksState(mem.wram).entry(0xffff).previous = 0x1234;
  assert.equal(table[index], 0x34bb);
  assert.equal(table[index + 1], 0xcc12);
  assert.equal(readSceneWallTile(mem.wram, at), 0x1234);
});
