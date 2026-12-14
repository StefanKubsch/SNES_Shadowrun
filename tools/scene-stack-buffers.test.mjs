import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_STACK_FIELDS,
  SCENE_STACK_LAYOUT,
  SCENE_STACK_OWNER,
  sceneStacks,
  detachSceneStacks,
} from '../src/platform/scene-stack-buffers.mjs';
import { readSceneLayerWord } from '../src/platform/scene-map-buffers.mjs';
import { SCENE_MAP_FIELDS } from '../src/platform/scene-map-buffers.mjs';
import { storageContract } from './state-storage-contract.mjs';

test('platform scene stacks import, route, project and restore every list word', () => {
  storageContract(SCENE_STACK_FIELDS, detachSceneStacks);
});

test('stack byte ranges reject holes and camera carry reads the same live first list', () => {
  const wram = new Uint8Array(0x20000),
    table = sceneStacks(wram),
    owner = SCENE_STACK_OWNER;
  for (const [name, { count }] of Object.entries(SCENE_STACK_FIELDS)) {
    const base = SCENE_STACK_LAYOUT[name];
    owner.setByte(wram, base, 0x156);
    owner.setByte(wram, base + 1, 0x178);
    owner.setByte(wram, base + count * 2 - 1, 0x19a);
    assert.equal(table[name][0], 0x7856);
    assert.equal(table[name].at(-1), 0x9a00);
    assert.equal(owner.byte(wram, base), 0x56);
    assert.equal(owner.byte(wram, base + count * 2 - 1), 0x9a);
  }
  for (const at of [
    -1,
    0.5,
    NaN,
    0,
    SCENE_STACK_LAYOUT.stackFirst - 1,
    SCENE_STACK_LAYOUT.stackFree + SCENE_STACK_FIELDS.stackFree.count * 2,
    SCENE_STACK_LAYOUT.stackHeads + SCENE_STACK_FIELDS.stackHeads.count * 2,
  ]) {
    assert.equal(owner.byte(wram, at), undefined);
    assert.equal(owner.setByte(wram, at, 1), false);
  }
  const offset = SCENE_MAP_FIELDS.layerLow.count * 2;
  assert.equal(readSceneLayerWord(wram, 'layerLow', offset), 0x7856);
  table.stackFirst[0] = 0x1234;
  assert.equal(readSceneLayerWord(wram, 'layerLow', offset), 0x1234);
});
