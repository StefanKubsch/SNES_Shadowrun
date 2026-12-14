// Object tile allocation reset, after the sprite-table transfer has completed.
import { WORD_MASK } from '../constants/bits.mjs';

// 81:A772: 64 object VRAM slots, chained in steps of 2 from slot 2 to slot EE, skip the
// lower tile row of 16x16 sprites.
const OBJECT_TILE_SLOTS = 0x40,
  TILE_SLOT_LAST = 0xee,
  TILE_SLOT_LOWER_ROW = 0x10,
  TILE_SLOT_FIRST = 2;
const EMPTY_LIST = WORD_MASK - 1;

export function resetObjectTileSlots(state) {
  state.drawIndex = EMPTY_LIST;
  state.uploadIndex = EMPTY_LIST;
  state.freeCount = OBJECT_TILE_SLOTS;
  state.freeHead = TILE_SLOT_FIRST;
  for (let x = TILE_SLOT_LAST; x >= 0; x -= 2) {
    const next = x + 2;
    state.writeNext(x, next + (next & TILE_SLOT_LOWER_ROW));
  }
}
