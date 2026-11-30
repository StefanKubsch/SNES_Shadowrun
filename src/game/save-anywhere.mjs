// Save into the existing .srm slots at a free player-control input boundary.
// Availability retains the scene-request and running-countdown checks of the bed menu.
import { playOptionsState } from '../state/play-options.mjs';
import { FOUR_SAVE_SLOTS, saveGame, saveSlotCount } from './save-slots.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// Slots 3/4 only with the four-slot option (src/game/save-slots.mjs).
export const SAVE_SLOT_EVENTS = Object.freeze([
  'save-slot-1',
  'save-slot-2',
  'save-slot-3',
  'save-slot-4',
]);
const NO_SCENE_REQUEST = WORD_MASK;

export function saveAnywhereReachable(game) {
  const state = playOptionsState(game.memory.wram);
  return (
    game.controlNmi >= 0 &&
    game.nmis - game.controlNmi <= 1 &&
    !game.choosing &&
    state.sceneRequest === NO_SCENE_REQUEST &&
    (state.timer & WORD_SIGN) !== 0
  );
}

// slot: 0 for "Save game 1", 1 for "Save game 2" and so on.
export function saveToSlot(game, slot) {
  const count = saveSlotCount({ vm: game.vm });
  if (!Number.isInteger(slot) || slot < 0 || slot >= count)
    throw new RangeError('save slot ' + slot);
  saveGame(game.memory, slot, count === FOUR_SAVE_SLOTS);
}
