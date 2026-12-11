// Pad-boundary options share the saved player and active matrix state. Raw access
// preserves byte-only decker writes and the callback's short-circuit bank check.
import { FRAME_CALLBACKS, frameCallback } from '../content/frame-callbacks.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { matrixState } from './matrix.mjs';
import { ownedField } from './named-fields.mjs';
import { actorRecordState } from './actor-records.mjs';
import { frontendState } from './frontend.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
export const JAKE_STATE_RECORD = 0x33dc;
// Owner fields of WORDS by name: [owner, field, index].
const OWNED_WORDS = {
  storyStage: [sceneRoomState, 'storyStage'],
  fundsLow: [sceneRoomState, 'funds'],
  fundsHigh: [sceneRoomState, 'funds', 1],
  sceneRequest: [sceneRoomState, 'request'],
  timer: [sceneRoomState, 'timer'],
  deckerRecord: [matrixState, 'deckerRecord'],
  matrixHealth: [matrixState, 'health'],
};
// Owner fields of BYTES by name: [owner, field, index].
const OWNED_BYTES = {
  deckerHealth: [matrixState, 'deckerHealth'],
  computerSkill: [matrixState, 'computerSkill'],
};
const states = new WeakMap();
export function playOptionsState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const callback = ownedField(wram, frontendState, 'nmiCallback'),
    bank = ownedField(wram, frontendState, 'nmiCallbackBank');
  state = Object.defineProperties(
    {},
    {
      ...Object.fromEntries(
        Object.entries(OWNED_WORDS).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      // Jake's health: the count of his state record.
      health: {
        enumerable: true,
        get: () => actorRecordState(wram, JAKE_STATE_RECORD).count,
        set(value) {
          actorRecordState(wram, JAKE_STATE_RECORD).count = value;
        },
      },
      ...Object.fromEntries(
        Object.entries(OWNED_BYTES).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      matrixActive: {
        get: () =>
          (callback.get() | (bank.get() << WORD_BITS)) === frameCallback(FRAME_CALLBACKS.matrix),
      },
    },
  );
  states.set(wram, state);
  return state;
}
