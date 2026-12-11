import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { objectFacingState } from '../src/state/object-facing.mjs';
import { getDirectionToPlayer, turnTowardsObject } from '../src/game/object-facing.mjs';
import { objectDistance, distanceToPlayer } from '../src/game/object-distance.mjs';
import { sceneRoomState } from '../src/state/scene-room.mjs';
test(`object facing keeps wrapped signs, player-read order and no-target exit`, () => {
  const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  detachObjectStorage(mem.wram);
  const state = objectFacingState(mem);
  // The player read comes after the object argument read; it changes the argument.
  sceneRoomState(mem.wram).playerObject = {
    get 0() {
      state.objectArgument = 4;
      return 2;
    },
  };
  setObjectWord(mem, 'x', 0, 100);
  setObjectWord(mem, 'y', 0, 100);
  setObjectWord(mem, 'x', 2, 100);
  setObjectWord(mem, 'y', 2, 200);
  setObjectWord(mem, 'x', 4, 200);
  setObjectWord(mem, 'y', 4, 200);
  state.objectArgument = 0;
  getDirectionToPlayer(mem);
  assert.equal(state.objectArgument, 0);
  assert.equal(state.distanceX, 0);
  assert.equal(state.distanceY, 100);
  setObjectWord(mem, 'x', 2, 0x8064);
  setObjectWord(mem, 'y', 2, 100);
  state.objectArgument = 0;
  getDirectionToPlayer(mem);
  assert.equal(state.objectArgument, 6);
  assert.equal(state.negativeX, 0x8000);
  assert.equal(state.distanceX, 0x8000);
  assert.equal(objectDistance(mem, 0, 2), 0x2000);
  assert.equal(distanceToPlayer(mem, 0), 0x2000);
  state.targetArgument = 0x12ff;
  state.negativeY = 0x1234;
  turnTowardsObject(mem);
  assert.equal(state.targetArgument, 0x12ff);
  assert.equal(state.negativeY, 0x1234);
});
