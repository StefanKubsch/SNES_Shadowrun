import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { sceneAdditionState } from '../src/state/scene-addition.mjs';
import { partyState } from '../src/state/party.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { addSceneObject } from '../src/game/scene-object-add.mjs';
import { RUNNER_OBJECT_NUMBERS } from '../src/data/runners.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`scene addition shares member, row and caller-bank state (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachCombat(mem.wram);
      detachSceneRoom(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = sceneAdditionState(mem.wram),
      party = partyState(mem),
      a = { mem, dataBank: 0x80, tasks: { append: () => 0 } };
    party.lastMember = -1;
    jakeState(mem).skills.leadership = 3;
    runnerState(mem, 0).armour.rating = 7;
    state.creation.kind = 11;
    state.creation.script = 0;
    state.number = mem.read16(0x800000 + RUNNER_OBJECT_NUMBERS);
    state.position = 16;
    setObjectWord(mem, 'kind', W.OBJECT_LAST_SLOT, 0xffff);
    addSceneObject(mem, a);
    assert.equal(party.lastMember, 0);
    assert.equal(party.member(0).position, 22);
    assert.equal(party.member(0).slot, W.OBJECT_LAST_SLOT);
    assert.equal(mem.read16(W.WRAM + W.PLAYER_OBJECT), W.OBJECT_LAST_SLOT);
    assert.equal(objectWord(mem, 'armour', W.OBJECT_LAST_SLOT), 7);
    // These accesses retain the caller's bank and unwrapped index carry.
    a.dataBank = 0x7f;
    state.setPlayer(a, 0x1234);
    assert.equal(mem.read16(0x7f0000 + W.PLAYER_OBJECT), 0x1234);
    assert.equal(mem.read16(W.WRAM + W.PLAYER_OBJECT), W.OBJECT_LAST_SLOT);
    a.dataBank = 0x7e;
    mem.write16(0x7f0000 + RUNNER_OBJECT_NUMBERS - 2, 0x2345);
    assert.equal(state.runnerNumber(a, 0xfffe), 0x2345);
  });
