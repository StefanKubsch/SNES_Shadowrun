import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachWindowsText, WINDOW_TEXT_FIELDS } from '../src/state/windows-text.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { runnerLifecycleState } from '../src/state/runner-lifecycle.mjs';
import { partyState } from '../src/state/party.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { raiseMemberMagicPoints } from '../src/script/native-magic-points-raise.mjs';
import { raiseStateCountBody } from '../src/script/native-state-count-raise.mjs';
import { restoreRunnersBody } from '../src/script/native-runners-restore.mjs';
import { equipRunnerWeapon } from '../src/script/native-runner-weapon-equip.mjs';
import * as W from '../src/data/wram.mjs';
import * as R from '../src/data/runners.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached)
      for (const detach of [detachSceneRoom, detachCombat, detachWindowsText, detachObjectStorage])
        detach(mem.wram);
    const state = runnerLifecycleState(mem.wram),
      party = partyState(mem),
      rows = runnerContent(mem);
    party.member(0).number = rows[0].object;
    setObjectWord(mem, 'number', 0, rows[0].object);
    setObjectWord(mem, 'record', 0, 0xffff);
    state.player = 0;
    state.objectArgument = 0;
    state.amount = 10;
    jakeState(mem).magic = 7;
    jakeState(mem).maxHealth = 33;
    return { mem, state, rows, raw: workspaceMemory(mem.wram), a: { mem } };
  };
  test(
    'runner native raises capture inputs and publish aliased results only after success (' +
      detached +
      ')',
    () => {
      for (const magic of [false, true]) {
        const { mem, state, a } = fixture();
        mem.write8(W.WRAM + W.RECORD_COUNT + 0xffff, 20);
        runnerState(mem, 0).magicPoints = 50;
        const read = mem.read8.bind(mem);
        mem.read8 = (at) => {
          if (at === 0x800000 + R.RUNNER_RECORD_POINTERS) {
            state.objectArgument = 0xbeef;
            state.amount = 0;
          }
          return read(at);
        };
        if (magic) {
          assert.equal(raiseMemberMagicPoints(a), 0xbeef);
          assert.equal(runnerState(mem, 0).magicPoints, 60);
          assert.equal(state.resourceDoubleMagic, 14);
          assert.equal(state.resourceMaximum, 70);
        } else {
          raiseStateCountBody({ a });
          assert.equal(mem.read8(W.WRAM + W.RECORD_COUNT + 0xffff), 30);
          assert.equal(state.resourcePointer, 0x3c00);
          assert.equal(state.resourceMaximum, 33);
        }
        assert.equal(state.resourceBank, 0x7e);
      }
      const { mem, state, a } = fixture();
      partyState(mem).member(0).number = 0;
      state.resourcePointer = 0x1234;
      state.resourceBank = 0x56;
      state.resourceMaximum = 0x789a;
      assert.throws(
        () => raiseMemberMagicPoints(a),
        (e) => e.reason === 'task_native_cf2e_player_outside_group',
      );
      assert.deepEqual(
        [state.resourcePointer, state.resourceBank, state.resourceMaximum],
        [0x1234, 0x56, 0x789a],
      );
      assert.throws(
        () => raiseStateCountBody({ a }),
        (e) => e.reason === 'task_cecb_endless_search',
      );
      assert.deepEqual(
        [state.resourcePointer, state.resourceBank, state.resourceMaximum],
        [0x1234, 0x56, 0x789a],
      );
    },
  );
  test(
    'runner restoration keeps absent refill bytes and byte-only publication (' + detached + ')',
    () => {
      for (const present of [false, true]) {
        const { mem, state, rows, raw, a } = fixture(),
          read = mem.read8.bind(mem);
        raw.write16Bank0(0x68, 0xabcd);
        mem.read8 = (at) => {
          for (const row of rows) {
            if (at === 0x8db020 + row.object) return present && row === rows[0] ? 0xff : 0;
            if (at === 0x8db021 + row.object) return present && row === rows[0] ? 0xff : 0;
          }
          return read(at);
        };
        restoreRunnersBody({ a });
        assert.equal(raw.read16Bank0(0x68), present ? 0xab0e : 0xabcd);
        assert.equal(state.resourceBank, 0x7e);
        assert.equal(state.resourcePointer, present ? 0x3c00 : 0x3bfc);
        if (present) assert.equal(runnerState(mem, 0).magicPoints, 70);
      }
    },
  );
  test(
    'weapon callers capture byte arguments before selection and return the live caller word (' +
      detached +
      ')',
    () => {
      const { mem, state, a, raw } = fixture();
      raw.write16Bank0(2, 0xab12);
      raw.write16Bank0(4, 0xcd34);
      raw.write16Bank0(6, 0xef56);
      raw.write16Bank0(WINDOW_TEXT_FIELDS.memberIndex.base, 2);
      const read = mem.read16.bind(mem);
      mem.read16 = (at) => {
        if (at === 0x800000 + WINDOW_TEXT_FIELDS.memberIndex.base) {
          state.objectArgument = 0xbeef;
          state.weapon.kind = 0;
          state.weapon.damage = 0;
          state.weapon.range = 0;
        }
        return read(at);
      };
      assert.equal(equipRunnerWeapon(a), 0xbeef);
      assert.deepEqual(
        { ...runnerState(mem, 1).weapon },
        { object: runnerContent(mem)[0].object, kind: 0x12, damage: 0x34, range: 0x56 },
      );
      assert.equal(raw.read16Bank0(2), 0xab00);
      assert.equal(raw.read16Bank0(4), 0xcd00);
      assert.equal(raw.read16Bank0(6), 0xef00);
    },
  );
}
