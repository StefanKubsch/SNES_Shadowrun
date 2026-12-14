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
import { staticGridState } from '../src/state/static-grid.mjs';
import { decodeReference } from '../src/content/reference-codec.mjs';
import { paletteCycleRecord } from '../src/content/scenes.mjs';
import { paletteCycleSource } from '../src/platform/frame-uploads.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { unpackingState } from '../src/state/unpacking.mjs';

const sceneAsset = JSON.parse(new TextDecoder().decode(await readAsset('vm-scenes.json')));
// The original record word of each palette cycle index.
const cycleWords = new Map(),
  original = new VmMemory(cartridge.rom, undefined, null);
for (let palette = 0; palette < 256; palette++)
  cycleWords.set(paletteCycleRecord(cartridge, palette), paletteCycleRecord(original, palette));
const digest = (mem) => createHash('sha256').update(toWram(mem)).digest('hex');
function construct(index, loaded) {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = loaded
    ? structuredClone(cartridge.gameContent)
    : { tables: cartridge.gameContent.tables };
  const sequence = loadSceneSequence({ a: { mem } }, index);
  sequence.next().value();
  const first = 0x7fda14,
    end = first + encodeScene(sceneAsset.scenes[index]).length,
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
  // Project the published definition, cycle and object list references back to their
  // original words.
  if (loaded) {
    const palettes = paletteState(mem.wram);
    palettes.cycleRecord = cycleWords.get(palettes.cycleRecord) ?? palettes.cycleRecord;
    // A cycle slot's colours position stands for its colour words in the cycle bank.
    for (let slot = 0; slot < palettes.cycleCount; slot++) {
      const cycle = palettes.cycle(slot);
      cycle.table = paletteCycleSource(mem, cycle.table) & 0xffff;
    }
    for (const state of [sceneBuildingState(mem.wram), staticGridState(mem.wram)])
      state.definition.offset = decodeReference(
        mem.gameContent.objectReferences,
        state.definition.offset,
      );
    // After both lists the index cursor (3) stands for the record's end.
    const objects = sceneBuildingState(mem.wram).objects;
    assert.equal(objects.offset, 3);
    objects.offset = end & 0xffff;
    const unpacking = unpackingState(mem.wram),
      source = ((unpacking.sourceBankWord & 0xff) << 16) | unpacking.source;
    unpacking.source = decodeReference(mem.gameContent.streamReferences, source);
  }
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
  assert.equal(loaded.gameContent.sceneRows[0].backdrop, 0x7c1f);
  const mem = new VmMemory(loaded.rom, undefined, null);
  mem.gameContent = loaded.gameContent;
  const sequence = loadSceneSequence({ a: { mem } }, 0);
  sequence.next().value();
  sequence.next().value();
  assert.equal(sceneBuildingState(mem.wram).backdrop, 0x7c1f);
  sequence.return();
});

test('named shape and object-list edits control construction independently of the compatibility buffer', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = structuredClone(cartridge.gameContent);
  const row = mem.gameContent.sceneRows[0];
  row.shapes = [{ kind: 'line', row: 8, column: 0, step: 0x7e, value: 1, length: 0 }];
  row.lists = [{ entries: [] }, { entries: [] }];
  const sequence = loadSceneSequence({ a: { mem } }, 0);
  for (const step of sequence) step();
  const state = sceneBuildingState(mem.wram);
  assert.equal(state.readGrid(0x400), 1);
  assert.equal(state.content.lists[0].entries.length, 0);
  assert.equal(state.content.lists[1].entries.length, 0);
  assert.equal(state.record.offset, 0xda1e);
  // With loaded content the object list cursor holds the first list's index from 1.
  assert.equal(state.objects.offset, 1);
});

test('all scene records and list publications are prepared before worker cloning', () => {
  const content = structuredClone(cartridge.gameContent);
  for (const [index, row] of content.sceneRows.entries()) {
    const source = sceneAsset.scenes[index];
    assert.equal(row.backdrop, parseInt(source.backdrop, 16));
    assert.equal(row.tileset, source.tileset);
    assert.deepEqual(row.shapes, source.shapes);
    for (const [n, name] of ['objects_76a8', 'objects_46a8'].entries())
      assert.deepEqual(row.lists[n], { entries: source[name] });
    assert.equal(row.objects_76a8, undefined);
    assert.equal(row.objects_46a8, undefined);
  }
});
