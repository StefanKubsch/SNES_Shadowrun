// Pad-boundary options share the saved player and active matrix state. Raw access
// preserves byte-only decker writes and the callback's short-circuit bank check.
import * as W from '../data/wram.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { BYTE_BITS, WORD_MASK } from '../constants/bits.mjs';
export const JAKE_STATE_RECORD = 0x33dc;
const MATRIX_CALLBACK = 0x81bec3;
const WORDS = {
  storyStage: W.STORY_STAGE,
  fundsLow: W.NUYEN,
  fundsHigh: W.NUYEN + 2,
  sceneRequest: W.SCENE_REQUEST,
  timer: W.TIMER,
  deckerRecord: W.DECKER_RECORD,
  matrixHealth: W.MATRIX_HEALTH,
};
const BYTES = {
  health: JAKE_STATE_RECORD + W.RECORD_COUNT,
  deckerHealth: W.DECKER_HEALTH,
  computerSkill: W.DECKER_COMPUTER_SKILL,
};
const states = new WeakMap();
export function playOptionsState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    callback = workspaceWord(raw, W.NMI_CALLBACK),
    bank = scratchByte(wram, W.NMI_CALLBACK_BANK);
  state = Object.defineProperties(
    {},
    {
      ...Object.fromEntries(
        Object.entries(WORDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTES).map(([name, at]) => [name, scratchByte(wram, at)]),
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
