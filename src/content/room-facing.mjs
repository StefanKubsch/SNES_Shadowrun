// Room facing content: the room's start direction and the selection steps by
// direction. Reads stay live; the encoded record stride remains a phase 4 boundary.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

const ROOM_DIRECTIONS = 0x8d929f,
  // The record index: the room times 8 (ASL thrice, the last one's carry is bit 13)
  // plus the room with that carry.
  ROOM_SHIFT = 3,
  ROOM_CARRY_BIT = 13,
  STEPS_X = 0x80bbfa,
  STEPS_Y = 0x80bc0a,
  STEP_BYTES = 2;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// The room's facing direction byte; any room word is accepted with its index carry.
export function roomFacingDirection(mem, room) {
  const record =
    (((room << ROOM_SHIFT) & WORD_MASK) + room + ((room >>> ROOM_CARRY_BIT) & 1)) & WORD_MASK;
  return mem.read8((ROOM_DIRECTIONS + record) & LONG_MASK);
}

// The step words for a direction; each axis is read when requested.
export function selectionStep(mem, direction) {
  const offset = direction * STEP_BYTES;
  return {
    get x() {
      return readWord(mem, STEPS_X + offset);
    },
    get y() {
      return readWord(mem, STEPS_Y + offset);
    },
  };
}
