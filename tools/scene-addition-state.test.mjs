import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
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
import { detachObjectWork } from '../src/state/object-work.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { addSceneObject } from '../src/game/scene-object-add.mjs';
import { RUNNER_OBJECT_NUMBERS } from '../src/data/runners.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  for (const mode of ['unchanged', 'reselected', 'full'])
    test(`scene addition preserves captured slot and live player result (${detached}, ${mode})`, () => {
      const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
      if (detached) {
        detachScratchSlots(mem.wram);
        detachCombat(mem.wram);
        detachSceneRoom(mem.wram);
        detachObjectStorage(mem.wram);
        detachObjectWork(mem.wram);
      }
      const state = sceneAdditionState(mem.wram),
        party = partyState(mem),
        creation = objectCreationState(mem.wram);
      let appends = 0;
      const a = {
        mem,
        dataBank: 0x80,
        tasks: {
          append() {
            appends++;
            if (mode === 'reselected') {
              setObjectWord(mem, 'selection', W.OBJECT_LAST_SLOT, 0);
              setObjectWord(mem, 'direction', W.OBJECT_LAST_SLOT, 1);
              setObjectWord(mem, 'frameCount', W.OBJECT_LAST_SLOT, 0);
            }
            return 0;
          },
        },
      };
      party.lastMember = -1;
      jakeState(mem).skills.leadership = 3;
      runnerState(mem, 0).armour.rating = 7;
      state.kindArgument = mode === 'full' ? 6 : 11;
      state.directionArgument = 0;
      const number = mem.read16(0x800000 + RUNNER_OBJECT_NUMBERS);
      state.number = number;
      state.position = 16;
      creation.drawIndex = 0xfffe;
      if (mode !== 'full') setObjectWord(mem, 'kind', W.OBJECT_LAST_SLOT, 0xffff);
      addSceneObject(mem, a);
      assert.equal(party.lastMember, 0);
      assert.equal(party.member(0).position, 22);
      const slot = mode === 'full' ? 6 : W.OBJECT_LAST_SLOT,
        player = mode === 'reselected' ? objectActionState(mem.wram).entry : slot;
      assert.equal(appends, mode === 'full' ? 0 : 1);
      assert.equal(party.member(0).slot, slot);
      assert.equal(objectWord(mem, 'number', slot), number);
      assert.equal(mem.read16(W.WRAM + W.PLAYER_OBJECT), player);
      assert.equal(objectWord(mem, 'armour', slot), 7);
      if (mode === 'reselected') assert.notEqual(player, slot);
      if (mode === 'full') assert.equal(creation.drawIndex, 0xfffe);
      // These accesses retain the caller's bank and unwrapped index carry.
      a.dataBank = 0x7f;
      state.setPlayer(a, 0x1234);
      assert.equal(mem.read16(0x7f0000 + W.PLAYER_OBJECT), 0x1234);
      assert.equal(mem.read16(W.WRAM + W.PLAYER_OBJECT), player);
      a.dataBank = 0x7e;
      mem.write16(0x7f0000 + RUNNER_OBJECT_NUMBERS - 2, 0x2345);
      assert.equal(state.runnerNumber(a, 0xfffe), 0x2345);
    });
