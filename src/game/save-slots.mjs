// Game-facing save operations. The .srm serializer owns the file format; this
// adapter retains the diagnostic checksum workspace and completed-save notification.
import { saveDiagnosticsState } from '../state/main-menu.mjs';
import { savedGameState } from '../state/saved-game.mjs';
import { fourSaveSlots } from './bugfixes.mjs';
import {
  FOUR_SAVE_SLOTS,
  ORIGINAL_SAVE_SLOTS,
  inspectSaveSlot,
  writeSaveSlot,
} from '../storage/srm.mjs';

// Existing callers can keep these imports while format users move to storage/srm.
export {
  SLOT_OFFSETS_FOUR,
  ORIGINAL_SAVE_SLOTS,
  FOUR_SAVE_SLOTS,
  SLOT_CHECKED_BYTES,
  CHECKSUM_WORD_BYTES,
  SECOND_SUM_START,
  CHECKSUM_KEY,
  slotChecksum,
  occupiedSlots,
} from '../storage/srm.mjs';
export const saveSlotCount = (a) => (fourSaveSlots(a) ? FOUR_SAVE_SLOTS : ORIGINAL_SAVE_SLOTS);

export function saveGame(mem, slot, four) {
  writeSaveSlot(mem.sram, slot, savedGameState(mem), four);
  // Presentation observers also need completed saves whose bytes did not change.
  mem.onSaveSlot?.(slot);
}

export function saveSlotValid(mem, slot, four) {
  const state = saveDiagnosticsState(mem.wram),
    { valid, sums } = inspectSaveSlot(mem.sram, slot, four);
  state.slot = slot;
  state.first = sums.first;
  state.low = sums.low;
  state.high = sums.high;
  return valid;
}
