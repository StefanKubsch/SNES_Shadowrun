import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachObjectStorage, objectTable } from '../src/state/objects.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { combatQueryState } from '../src/state/combat-query.mjs';
import { randomState } from '../src/state/random.mjs';
import { fightState, TARGET_FLAGS } from '../src/state/fight.mjs';
import { partyState } from '../src/state/party.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import {
  appendToFightListNative,
  chooseEnemyTargetNative,
  chooseRandomFightTargetNative,
  findNearestVisibleMemberNative,
  canAttackNative,
} from '../src/script/native-script-leaves.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachCombat(mem.wram);
      detachFrontend(mem.wram);
    }
    const state = combatQueryState(mem.wram),
      objects = objectTable(mem.wram),
      fight = fightState(mem),
      party = partyState(mem);
    party.lastIndex = 2;
    party.member(0).slot = 2;
    party.member(1).slot = 4;
    roomTransitionState(mem.wram).sight.offset = 0x7000;
    roomTransitionState(mem.wram).sight.bank = 0x7e;
    return {
      mem,
      state,
      objects,
      fight,
      party,
      a: {
        mem,
        busRead() {
          assert.fail('unexpected hardware read');
        },
      },
    };
  };
  test('off-screen queries preserve distance and random workspace (' + detached + ')', () => {
    const { mem, state, a } = fixture(),
      random = randomState(mem.wram);
    state.memberDistance = 11;
    state.nearestDistance = 22;
    state.nearestMember = 33;
    for (const query of [
      chooseEnemyTargetNative,
      chooseRandomFightTargetNative,
      findNearestVisibleMemberNative,
      canAttackNative,
    ]) {
      state.objectArgument = 0;
      state.targetArgument = 2;
      random.mask = 0x4567;
      assert.equal(query(a), query === canAttackNative ? 0 : 0xffff);
      assert.deepEqual(
        [
          state.memberDistance,
          state.nearestDistance,
          state.nearestMember,
          state.targetArgument,
          random.mask,
        ],
        [11, 22, 33, 2, 0x4567],
      );
    }
  });
  test(
    'nearest query retains reverse ties, partial last distance and captured object (' +
      detached +
      ')',
    () => {
      const { mem, state, objects, a } = fixture();
      objects.flags.fill(TARGET_FLAGS.onScreen);
      for (const index of [1, 2]) {
        objects.x[index] = 10;
        objects.y[index] = 10;
        objects.height[index] = 5;
      }
      const read = mem.read8.bind(mem);
      mem.read8 = (address) => {
        if (address === 0x7e7000) state.objectArgument = 8;
        return read(address);
      };
      state.objectArgument = 0;
      assert.equal(findNearestVisibleMemberNative(a), 4);
      assert.deepEqual(
        [state.memberDistance, state.nearestDistance, state.nearestMember],
        [20, 25, 4],
      );
    },
  );
  test('target queries publish draw fields after live candidate gating (' + detached + ')', () => {
    for (const query of [chooseEnemyTargetNative, chooseRandomFightTargetNative])
      for (const excluded of [false, true]) {
        const { mem, state, objects, fight, a } = fixture(),
          random = randomState(mem.wram);
        objects.flags.fill(TARGET_FLAGS.onScreen);
        fight.lastIndex = 2;
        fight.writeObject(0, 2);
        fight.writeObject(2, 4);
        state.objectArgument = 0;
        state.targetArgument = 0x9999;
        random.mask = 0x8888;
        let draws = 0;
        a.busRead = (address) => {
          if (address === 0x2137) {
            draws++;
            assert.equal(state.targetArgument, 0x9999);
            assert.equal(random.mask, 0x8888);
            state.objectArgument = 8;
            state.targetArgument = 9;
            random.lastByte = 0;
            random.frame.counter = 0x1b;
            if (excluded) objects.flags[2] |= TARGET_FLAGS.excluded;
          }
          return 0;
        };
        assert.equal(query(a), excluded ? 0xffff : 4);
        assert.equal(draws, 1);
        assert.deepEqual([state.targetArgument, random.mask], [2, 3]);
      }
  });
  test(
    'attack and list insertion retain captured inputs and shared result aliases (' + detached + ')',
    () => {
      const { mem, state, objects, fight, a } = fixture();
      objects.flags.fill(TARGET_FLAGS.onScreen);
      fight.lastIndex = 0;
      fight.writeObject(0, 2);
      const read = mem.read8.bind(mem);
      mem.read8 = (address) => {
        if (address === 0x7e7000) {
          state.objectArgument = 8;
          state.targetArgument = 4;
        }
        return read(address);
      };
      state.objectArgument = 0;
      state.targetArgument = 2;
      assert.equal(canAttackNative(a), 0xffff);
      assert.equal(state.targetArgument, 4);
      state.objectArgument = 6;
      assert.equal(appendToFightListNative(a), 6);
      assert.equal(fight.lastIndex, 2);
      assert.equal(fight.readObject(2), 6);
    },
  );
}
