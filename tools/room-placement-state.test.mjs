import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { roomPlacementState } from '../src/state/room-placement.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { actorRecordState } from '../src/state/actor-records.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { partyState } from '../src/state/party.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { detachObjectStorage, objectWord, setObjectWord } from '../src/state/objects.mjs';
import { createGroupSequence, placeRoomActorsSequence } from '../src/game/room-actors.mjs';
import { createObject, createActorItem } from '../src/game/object-create.mjs';
import { ACTOR_TABLE, ACTORS, ACTOR_BYTES, ACTOR_RECORD } from '../src/data/actors.mjs';
import * as W from '../src/data/wram.mjs';

function memory(detached) {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  if (detached) {
    detachSceneRoom(mem.wram);
    detachMatrix(mem.wram);
    detachObjectStorage(mem.wram);
    detachObjectWork(mem.wram);
    detachCombat(mem.wram);
  }
  return mem;
}

for (const detached of [false, true]) {
  test(`group setup, creation, turn and metadata retain separate live result steps (${detached})`, () => {
    const mem = memory(detached),
      state = roomPlacementState(mem.wram),
      creation = objectCreationState(mem.wram),
      party = partyState(mem),
      number = runnerContent(mem)[0].object;
    party.lastMember = 0;
    party.member(0).kind = 0x0b;
    party.member(0).number = number;
    Object.assign(state.room, { startX: 10, startY: 20, startHeight: 3, startDirection: 3 });
    creation.drawIndex = 0xfffe;
    setObjectWord(mem, 'kind', W.OBJECT_LAST_SLOT, 0xffff);
    const a = {
        mem,
        dataBank: 0x80,
        tasks: {
          append() {
            creation.kind = 2;
            return 4;
          },
        },
      },
      sequence = createGroupSequence({ a });
    sequence.next().value();
    sequence.next().value();
    assert.equal(creation.kind, 0x0b);
    assert.equal(creation.drawIndex, 0xfffe);
    creation.x = 11;
    sequence.next().value();
    assert.equal(objectWord(mem, 'x', W.OBJECT_LAST_SLOT), 44);
    assert.equal(creation.kind, 2);
    sequence.next().value();
    assert.equal(state.room.playerObject, 2);
    assert.equal(state.action.actionArgument, 3);
    creation.kind = 4;
    setObjectWord(mem, 'direction', 4, 3);
    sequence.next().value();
    creation.kind = 6;
    sequence.next().value();
    assert.equal(party.member(0).slot, 6);
    assert.equal(objectWord(mem, 'number', 6), number);
    assert.equal(state.room.playerObject, 2);
    assert.equal(sequence.next().done, true);
  });

  test(`creation preserves full-slot exit and late task-slot reread (${detached})`, () => {
    const mem = memory(detached),
      state = objectCreationState(mem.wram),
      a = { mem, dataBank: 0x80 };
    state.kind = 1;
    state.drawIndex = 0xfffe;
    createObject(mem, mem.wram, a);
    assert.equal(state.kind, 1);
    assert.equal(state.drawIndex, 0xfffe);
    setObjectWord(mem, 'kind', W.OBJECT_LAST_SLOT, 0xffff);
    assert.equal(
      createActorItem(
        mem,
        a,
        { flags: 9, record: 10, kind: 1, script: 0xffff },
        { x: 0x4001, y: 2, height: 3 },
      ),
      W.OBJECT_LAST_SLOT,
    );
    assert.equal(objectWord(mem, 'x', W.OBJECT_LAST_SLOT), 4);
    assert.equal(objectWord(mem, 'y', W.OBJECT_LAST_SLOT), 8);
    assert.equal(objectWord(mem, 'height', W.OBJECT_LAST_SLOT), 12);
    assert.equal(state.drawIndex, 0);
    assert.equal(mem.read16(W.WRAM + W.DRAW_LIST), W.OBJECT_LAST_SLOT);
    assert.equal(state.x, 2);
    assert.equal(state.itemFlags, 9);
    assert.equal(state.itemRecord, 10);
    setObjectWord(mem, 'kind', W.OBJECT_LAST_SLOT, 0xffff);
    state.kind = 1;
    state.script = 0;
    a.tasks = {
      append(script) {
        assert.equal(script, 0);
        state.kind = 2;
        return 6;
      },
    };
    createObject(mem, mem.wram, a);
    assert.equal(objectWord(mem, 'task', 2), 6);
    assert.equal(state.kind, 2);
  });

  for (const mode of ['hidden', 'held', 'empty']) {
    test(`room placement retains ${mode} actor workspace (${detached})`, () => {
      const mem = memory(detached),
        state = roomPlacementState(mem.wram);
      state.memberIndex = 0.5;
      assert.equal(mem.read16(W.WRAM + 0x26), 1);
      state.room.header.offset = 0x6000;
      state.room.header.bank = 0x7e;
      state.room.actorsEnd.bank = 0x7e;
      state.actorRecord = 0x1234;
      state.actorsLeft = 0x55;
      state.creation.kind = 0x3456;
      let actor = 0;
      if (mode !== 'empty') {
        for (; actor < ACTORS * ACTOR_BYTES; actor += ACTOR_BYTES) {
          const flags = mem.read8(ACTOR_TABLE + actor),
            record = mem.read16(ACTOR_TABLE + ACTOR_RECORD + actor);
          if (mode === 'hidden' ? flags === 0 : flags !== 0 && record !== 0) break;
        }
        assert.ok(actor < ACTORS * ACTOR_BYTES);
        const record = mem.read16(ACTOR_TABLE + ACTOR_RECORD + actor);
        if (mode === 'held') actorRecordState(mem, record).holder = 5;
        mem.write16(W.WRAM + 0x6005, 0xf801);
        mem.write16(W.WRAM + 0x6007, 0x8002);
        mem.write16(W.WRAM + 0x6009, actor);
      }
      mem.write8(W.WRAM + 0x6004, mode === 'empty' ? 0 : 1);
      for (const step of placeRoomActorsSequence({ a: { mem } })) step();
      assert.equal(state.room.actorsEnd.offset, mode === 'empty' ? 0x6005 : 0x600b);
      assert.equal(state.actorsLeft, mode === 'empty' ? 0x55 : 0);
      assert.equal(state.creation.kind, 0x3456);
      if (mode !== 'empty') {
        assert.equal(state.creation.x, 1);
        assert.equal(state.creation.y, 2);
        assert.equal(state.creation.height, 0x21f);
        assert.equal(
          state.actorRecord,
          mode === 'hidden' ? 0x1234 : mem.read16(ACTOR_TABLE + ACTOR_RECORD + actor),
        );
      }
    });
  }
}
