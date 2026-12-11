import test from 'node:test';
import * as W from '../src/data/wram.mjs';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { runnerLifecycleState } from '../src/state/runner-lifecycle.mjs';
import { defaultEquipment } from '../src/content/runners.mjs';
import {
  actorStateFlags,
  actorStateCount,
  setActorStateFlags,
  countDownObjectState,
  raiseActorStateCount,
  isActorStateProperty,
} from '../src/game/actor-state.mjs';
import { actorRecordReference } from '../src/content/actors.mjs';
import { setItemProperty } from '../src/game/runner-equipment.mjs';
import { runnerStrength, restoreRunners } from '../src/game/runner-state.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { jakeState } from '../src/state/jake.mjs';

// raw: no loaded records, for the per-entry byte boundary of actor queries.
const memory = (raw = false) => {
  const mem = raw ? new VmMemory(cartridge.rom, undefined, null) : cartridgeMemory();
  detachSceneRoom(mem.wram);
  detachCombat(mem.wram);
  detachObjectStorage(mem.wram);
  return mem;
};
test(`runner restoration retains reverse order and shared count records`, () => {
  const mem = memory(),
    rows = runnerContent(mem),
    jake = jakeState(mem);
  jake.magic = 7;
  jake.maxHealth = 33;
  // The runners' actor records through the loaded catalogue, recording each visit.
  const records = new Map(rows.map((row, index) => [row.object / 7, index < 2 ? 0xffff : 0])),
    visits = [];
  mem.gameContent = {
    ...mem.gameContent,
    actors: mem.gameContent.actors.map((actor, index) =>
      records.has(index)
        ? {
            ...actor,
            get record() {
              visits.push(index);
              return records.get(index);
            },
          }
        : actor,
    ),
  };
  const result = restoreRunners(mem);
  assert.deepEqual(visits, [...records.keys()].reverse());
  assert.equal(mem.read8(0x7f0001), 33);
  assert.equal(runnerState(mem, 0).magicPoints, 70);
  assert.equal(runnerState(mem, 1).magicPoints, rows[1].stats.magic * 10);
  // Step 482: only the doubled magic byte is returned; the record cursor is unread.
  assert.equal(result, 14);
});
test(`actor record guards retain captured IDs, zero reads and unmasked count stores`, () => {
  const mem = memory(true),
    read = mem.read8.bind(mem);
  let record = 0;
  mem.read8 = (at) => (at === 0x8db020 ? record & 0xff : at === 0x8db021 ? record >>> 8 : read(at));
  mem.write8(0x7e0001, 0x12);
  mem.write8(0x7e0002, 0x34);
  assert.equal(actorStateFlags(mem, 0), 0x12);
  assert.equal(actorStateCount(mem, 0), 0x34);
  setActorStateFlags(mem, 0, 0, () => assert.fail('zero record must skip the guard'));
  assert.equal(actorStateFlags(mem, 0), 0x12);
  record = 0xffff;
  setActorStateFlags(mem, 0, 0x123, (id) => {
    assert.equal(id, 0xffff);
    record = 0x200;
    return false;
  });
  assert.equal(mem.read8(0x7f0000), 0x23);
  record = 0xffff;
  setObjectWord(mem, 'number', 0, 0);
  mem.write8(0x7f0001, 1);
  const writes = [],
    write = mem.write8.bind(mem);
  mem.write8 = (at, value) => {
    writes.push([at, value]);
    write(at, value);
  };
  assert.equal(
    countDownObjectState(mem, 0, (id, count) => {
      assert.equal(id, 0xffff);
      assert.equal(count, 0);
      record = 0x200;
      return 0x100;
    }),
    0,
  );
  assert.deepEqual(writes, [[0x7f0001, 0x100]]);
  assert.equal(mem.read8(0x7f0001), 0);
  record = 0xffff;
  mem.write8(0x7f0001, 255);
  raiseActorStateCount(mem, 0, 3);
  assert.equal(mem.read8(0x7f0001), 2);
});

test(`unequip keeps word writes and late object-number reads; Strength keeps bank high byte`, () => {
  const mem = memory(),
    runner = runnerState(mem, 2);
  runner.armour.object = 0x5555;
  setObjectWord(mem, 'number', 0, 0x1234);
  setObjectWord(mem, 'record', 0, 0xffff);
  const writes = [],
    write = mem.write16.bind(mem);
  mem.write16 = (at, value) => {
    writes.push([at, value]);
    write(at, value);
    if (at === 0x7f0002) setObjectWord(mem, 'number', 0, 0x5555);
  };
  setItemProperty(mem, 0, 0x5678, true);
  assert.deepEqual(writes[0], [0x7f0002, 0x5678]);
  assert.deepEqual({ ...runner.armour }, defaultEquipment(mem, 2).armour);
  const state = runnerLifecycleState(mem.wram);
  mem.write8(0xa5, 0x7b);
  state.objectArgument = 0;
  setObjectWord(mem, 'number', 0, runnerContent(mem)[1].object);
  runnerStrength(mem);
  assert.equal(state.objectArgument, runnerState(mem, 1).stats.strength);
  // Step 483: the record pointer at A2 holds the runner index from 1 in the record bank.
  assert.equal(mem.read16Bank0(0xa2), 2);
  assert.equal(mem.read8(0xa4), runnerContent(mem)[1].record >>> 16);
  assert.equal(mem.read8(0xa5), 0x7b);
  assert.equal(state.recordOffset, 2);
});
test(`actor property predicates reread the reference after the nonzero guard`, () => {
  const mem = memory(true),
    read = mem.read8.bind(mem),
    visits = [];
  let queries = 0;
  mem.write16(0x7e2e08, 0xbeef);
  mem.read8 = (at) => {
    visits.push(at);
    if (at === 0x8db020) return ++queries === 1 ? 0 : 5;
    if (at === 0x8db021) return 0x2e;
    return read(at);
  };
  assert.equal(isActorStateProperty(mem, 0, 0xbeef), 0xffff);
  // The record itself lies in actorRecords and is read from the state store.
  assert.deepEqual(visits, [0x8db020, 0x8db021, 0x8db020, 0x8db021]);
});

test('actor record queries use only two live bytes, including full address carry', () => {
  const visits = [],
    mem = {
      read8(at) {
        visits.push(at);
        return at === 0xffffff ? 0x34 : 0x12;
      },
    };
  assert.equal(actorRecordReference(mem, 0xffffff - 0x8db020), 0x1234);
  assert.deepEqual(visits, [0xffffff, 0]);
  visits.length = 0;
  const failure = new Error('record high byte missing');
  mem.read8 = (at) => {
    visits.push(at);
    if (visits.length === 2) throw failure;
    return 0;
  };
  assert.throws(
    () => actorRecordReference(mem, 7),
    (error) => error === failure,
  );
  assert.deepEqual(visits, [0x8db027, 0x8db028]);
});

test(`the equipment row past the thirteen runners lies on the magic points`, () => {
  const mem = cartridgeMemory();
  detachCombat(mem.wram);
  const past = runnerState(mem, 13);
  mem.write16(W.WRAM + W.MAGIC_POINTS, 0x1234);
  mem.write8(W.WRAM + W.MAGIC_POINTS + 7, 0x56);
  assert.equal(past.armour.object, 0x1234);
  assert.equal(past.weapon.range, 0x56);
  past.weapon.object = 0xabcd;
  assert.equal(mem.read16(W.WRAM + W.MAGIC_POINTS + 3), 0xabcd);
  assert.equal(runnerState(mem, 3).magicPoints, 0xcd);
  assert.throws(() => past.magicPoints, { reason: 'runner_row_open' });
  assert.throws(() => runnerState(mem, 14), { reason: 'runner_row_open' });
});
