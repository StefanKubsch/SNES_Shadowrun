// Assign an object's palette to the next upload slot. Upload entries past the list
// continue on the object palette slots (src/platform/palette-state.mjs).
import { paletteState, PALETTE_CAPACITY } from '../platform/palette-state.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const ENTRY_BYTES = 2;
export function paletteSlotInPlace(wram, palette) {
  const state = paletteState(wram),
    offset = (palette << 1) & WORD_MASK;
  let slot = state.readObjectSlot(offset);
  if (slot & WORD_SIGN) {
    slot = state.uploadBytes;
    state.writeObjectSlot(offset, slot);
    state.paletteOffset = offset;
    state.writeUpload(slot, offset);
    state.uploadBytes = (slot + ENTRY_BYTES) & WORD_MASK;
  }
  return slot;
}

// The palette upload list empty and the object palette slots unset (81:A840).
export function clearPaletteSlots(wram) {
  const state = paletteState(wram);
  state.uploadBytes = 0;
  for (let n = 0; n < PALETTE_CAPACITY.objects; n++) state.writeObjectSlot(2 * n, WORD_MASK);
}
