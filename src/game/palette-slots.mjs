// Assign an object's palette to the next upload slot, retaining the original
// guard and mutation order when a malformed upload index leaves the low mirror.
import { paletteState } from '../state/palettes.mjs';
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
