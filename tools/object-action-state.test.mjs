import { detachObjectWork } from '../src/state/object-work.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import { hitState } from '../src/state/hits.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { turnObject } from '../src/game/object-turn.mjs';
import { hitObjectsInBlastSequence } from '../src/game/object-blast.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`blast range and animation caller aliases (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectWork(mem.wram);
      detachCombat(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = objectActionState(mem.wram);
    state.entry = 2;
    state.entryBank = 3;
    assert.equal(state.actorArgument, 2);
    assert.equal(state.actionArgument, 3);
    setObjectWord(mem, 'direction', 2, 1);
    setObjectWord(mem, 'selection', 2, 0xffff);
    setObjectWord(mem, 'frameCount', 2, 0);
    state.directions = 0x1234;
    turnObject(mem, mem.wram);
    assert.equal(objectWord(mem, 'direction', 2), 3);
    assert.equal(state.directions, 0x1234);
    // The blast includes distance 95, excludes 96 and ignores empty objects.
    for (let slot = 0; slot <= W.OBJECT_LAST_SLOT; slot += 2)
      setObjectWord(mem, 'kind', slot, 0xffff);
    for (const [slot, x] of [
      [82, 95],
      [84, 96],
      [86, 0],
    ]) {
      setObjectWord(mem, 'kind', slot, 1);
      setObjectWord(mem, 'flags', slot, W.OBJECT_HITTABLE);
      setObjectWord(mem, 'x', slot, x);
    }
    state.actorArgument = 0;
    state.actionArgument = 7;
    const hits = hitState(mem);
    for (const step of hitObjectsInBlastSequence({ a: { mem } }, [])) {
      step();
      // The second included target receives the new damage after the first hit.
      if (hits.harmlessHits === 1) state.blastDamage = 11;
    }
    assert.equal(hits.harmlessHits, 2);
    assert.equal(hits.argument, 11);
    assert.equal(state.blastCentre, 0);
  });
}
