// Pad-boundary options share the saved player and active matrix state. Raw access
// preserves byte-only decker writes and the callback's short-circuit bank check.
import { sceneRoomState } from './scene-room.mjs';
import { matrixState } from './matrix.mjs';
import { ownedField } from './named-fields.mjs';
import { actorRecordState } from './actor-records.mjs';
import * as W from '../data/wram.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { BYTE_BITS, WORD_MASK } from '../constants/bits.mjs';
export const JAKE_STATE_RECORD = 0x33dc;
const MATRIX_CALLBACK = 0x81bec3;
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
  const callback = workspaceWord(wram, W.NMI_CALLBACK),
    bank = workspaceByte(wram, W.NMI_CALLBACK_BANK);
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
          callback.get() === (MATRIX_CALLBACK & WORD_MASK) &&
          bank.get() === MATRIX_CALLBACK >>> (2 * BYTE_BITS),
      },
    },
  );
  states.set(wram, state);
  return state;
}
