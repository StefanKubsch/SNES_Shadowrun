import test from 'node:test';
import assert from 'node:assert/strict';
import { faceRoomDirection } from '../src/game/member-facing.mjs';
import { roomFacingDirection, selectionStep } from '../src/content/room-facing.mjs';
import { objectActionState } from '../src/state/object-actions.mjs';
import { partyState } from '../src/state/party.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';

for (const detached of [false, true])
  for (const fails of [false, true])
    test(`member facing retains velocity-read prefixes and late action arguments (${detached}, failure=${fails})`, () => {
      const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
      if (detached) {
        detachObjectStorage(mem.wram);
        detachObjectWork(mem.wram);
        detachCombat(mem.wram);
        detachSceneRoom(mem.wram);
      }
      const state = objectActionState(mem.wram),
        party = partyState(mem);
      roomTransitionState(mem.wram).room = 0;
      party.lastMember = 0;
      party.member(0).number = 42;
      setObjectWord(mem, 'number', 2, 42);
      setObjectWord(mem, 'velocityY', 2, 0x7777);
      setObjectWord(mem, 'direction', 2, 1);
      setObjectWord(mem, 'selection', 2, 9);
      setObjectWord(mem, 'kind', 4, 0x0b);
      setObjectWord(mem, 'selection', 4, 0xffff);
      setObjectWord(mem, 'direction', 4, 6);
      state.actorArgument = 2;
      state.actionArgument = 9;
      const read = mem.read8.bind(mem),
        failure = new Error('velocity unavailable');
      mem.read8 = (at) => {
        if (at === 0x8d929f) return 3;
        if (at === 0x80bbfa + 6) return 0x11;
        if (at === 0x80bbfa + 7) return 0x22;
        if (at === 0x80bc0a + 6) {
          assert.equal(state.directionArgument, 3);
          assert.equal(state.actionArgument, 9);
          if (fails) throw failure;
          return 0x33;
        }
        if (at === 0x80bc0a + 7) {
          state.actorArgument = 4;
          state.directionArgument = 6;
          return 0x44;
        }
        return read(at);
      };
      if (fails) {
        assert.throws(
          () => faceRoomDirection(mem),
          (error) => error === failure,
        );
        assert.equal(state.actorArgument, 2);
        assert.equal(state.actionArgument, 9);
        assert.equal(state.directionArgument, 3);
        assert.equal(objectWord(mem, 'velocityY', 2), 0x7777);
        assert.equal(objectWord(mem, 'selection', 4), 0xffff);
      } else {
        faceRoomDirection(mem);
        assert.equal(state.actorArgument, 4);
        assert.equal(state.actionArgument, 6);
        assert.equal(objectWord(mem, 'velocityY', 2), 0x4433);
        assert.equal(objectWord(mem, 'selection', 4), 2);
        assert.equal(objectWord(mem, 'direction', 4), 6);
      }
      assert.equal(state.roomDirection, 3);
      assert.equal(objectWord(mem, 'velocityX', 2), 0x2211);
      assert.equal(objectWord(mem, 'selection', 2), 9);
      assert.equal(objectWord(mem, 'direction', 2), 1);
    });

test('room facing content keeps the room index carry and lazy step reads', () => {
  const reads = [],
    mem = {
      read8(at) {
        reads.push(at);
        return at & 0xff;
      },
    };
  // Room 2000: eight times wraps to zero and the carry adds one to the room.
  assert.equal(roomFacingDirection(mem, 0x2000), (0x8d929f + 0x2001) & 0xff);
  assert.deepEqual(reads, [0x8d929f + 0x2001]);
  reads.length = 0;
  assert.equal(roomFacingDirection(mem, 0xffff), (0x8d929f + 0xfff8) & 0xff);
  reads.length = 0;
  const step = selectionStep(mem, 7);
  assert.deepEqual(reads, []);
  assert.equal(step.y, 0x1918);
  assert.deepEqual(reads, [0x80bc0a + 14, 0x80bc0a + 15]);
  assert.equal(step.x, 0x0908);
});
