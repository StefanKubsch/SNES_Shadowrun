// The sprite pass's occlusion masks and tiles belong to the platform
// (src/platform/sprite-occlusion-buffers.mjs, phase 5 presentation-retirement).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPRITE_OCCLUSION_FIELDS,
  SPRITE_OCCLUSION_LAYOUT,
  detachSpriteOcclusion,
  spriteOcclusion,
} from '../src/platform/sprite-occlusion-buffers.mjs';
import { SCENE_ROOM_FIELDS } from '../src/state/scene-room.mjs';
import { objectSpriteState } from '../src/state/object-sprites.mjs';
import { readStateWord } from '../src/state/objects.mjs';
import { storageContract, blankMemory } from './state-storage-contract.mjs';

test('platform occlusion buffers import, route, project and restore every word', () => {
  storageContract(SPRITE_OCCLUSION_FIELDS, detachSpriteOcclusion);
});

test('the sprite pass writes the platform buffers; the scene owner keeps no occlusion field', () => {
  const mem = blankMemory(),
    sprite = objectSpriteState(mem),
    { occlusionMasks, occlusionTiles } = spriteOcclusion(mem.wram);
  sprite.masks.write(4, 0x1234);
  sprite.tiles.write(6, 0x5678);
  assert.equal(occlusionMasks[2], 0x1234);
  assert.equal(occlusionTiles[3], 0x5678);
  // The byte boundary routes the original addresses to the same words.
  assert.equal(readStateWord(mem.wram, SPRITE_OCCLUSION_LAYOUT.occlusionMasks + 4), 0x1234);
  assert.equal(readStateWord(mem.wram, SPRITE_OCCLUSION_LAYOUT.occlusionTiles + 6), 0x5678);
  assert.equal(SCENE_ROOM_FIELDS.occlusionMasks, undefined);
  assert.equal(SCENE_ROOM_FIELDS.occlusionTiles, undefined);
});
