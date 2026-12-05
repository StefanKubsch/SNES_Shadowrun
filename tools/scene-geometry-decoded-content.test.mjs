import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { SCENE_EDITS_FILE, SCENE_EDITS_FORMAT } from '../src/data/scene-edits.mjs';
import { encodeScene } from '../src/data/scenes.mjs';
import { loadSceneSequence } from '../src/game/scene-load.mjs';
import { buildCollisionGrid } from '../src/game/collision-grid.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { sceneBuildingState } from '../src/state/scene-building.mjs';
import { toWram } from './to-wram.mjs';

const digest = (mem) => createHash('sha256').update(toWram(mem)).digest('hex');
function construct(index, loaded) {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  if (loaded) mem.gameContent = cartridge.gameContent;
  const sequence = loadSceneSequence({ a: { mem } }, index);
  sequence.next().value();
  const first = 0x7fda14,
    end = first + encodeScene(cartridge.gameContent.sceneRows[index]).length,
    read8 = mem.read8.bind(mem);
  if (loaded)
    mem.read8 = (at) => {
      assert.ok(at < first || at >= end, 'decoded scene buffer read');
      return read8(at);
    };
  for (const step of sequence) step();
  const room = roomTransitionState(mem.wram);
  room.actorsEnd.bank = 0x7e;
  room.actorsEnd.offset = 0x1000;
  buildCollisionGrid(mem, mem.wram);
  return mem;
}

test('all scenes and their collision objects traverse loaded geometry with identical projected state', () => {
  for (let index = 0; index < cartridge.gameContent.sceneRows.length; index++)
    assert.equal(digest(construct(index, true)), digest(construct(index, false)), `scene ${index}`);
});

test('the loader retains edited backdrops in decoded scene content', async () => {
  const source = cartridge.gameContent.sceneRows[0];
  const loaded = await loadCartridge((name) =>
    name === SCENE_EDITS_FILE
      ? new TextEncoder().encode(
          JSON.stringify({
            format: SCENE_EDITS_FORMAT,
            edits: [{ address: source.address, backdrop: '7C1F' }],
          }),
        )
      : readAsset(name),
  );
  assert.equal(loaded.gameContent.sceneRows[0].backdrop, '7C1F');
  const mem = new VmMemory(loaded.rom, undefined, null, loaded.present);
  mem.gameContent = loaded.gameContent;
  const sequence = loadSceneSequence({ a: { mem } }, 0);
  sequence.next().value();
  sequence.next().value();
  assert.equal(sceneBuildingState(mem.wram).backdrop, 0x7c1f);
  sequence.return();
});

test('named shape and object-list edits control construction independently of the compatibility buffer', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  mem.gameContent = structuredClone(cartridge.gameContent);
  const row = mem.gameContent.sceneRows[0];
  row.shapes = [{ kind: 'line', row: 8, column: 0, step: 0x7e, value: 1, length: 0 }];
  row.objects_76a8 = [];
  row.objects_46a8 = [];
  const sequence = loadSceneSequence({ a: { mem } }, 0);
  for (const step of sequence) step();
  const state = sceneBuildingState(mem.wram);
  assert.equal(state.readGrid(0x400), 1);
  assert.equal(state.content.lists[0].entries.length, 0);
  assert.equal(state.content.lists[1].entries.length, 0);
  assert.equal(state.record.offset, 0xda1e);
});
