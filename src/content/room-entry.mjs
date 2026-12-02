// Live room-entry content. Encoded table offsets and header locations stay here
// until phase 4 loads decoded rooms directly. No requested field is read early.
import {
  ROOM_BANK,
  ROOM_TABLE,
  ROOM_ENTRY_DIRECTION,
  ROOM_ENTRY_POSITION,
  ROOM_HEADER_CAMERA,
  ROOM_HEADER_MUSIC,
} from '../data/rooms.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const ENTRY_SHIFT = 3,
  ENTRY_CARRY_BIT = WORD_BITS - ENTRY_SHIFT,
  POSITION_WORD_BYTES = 2;
const entryOffset = (room) =>
  ((room << ENTRY_SHIFT) + room + ((room >>> ENTRY_CARRY_BIT) & 1)) & WORD_MASK;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

export function roomEntryContent(mem, room) {
  const at = ROOM_TABLE + entryOffset(room);
  return {
    get headerLocation() {
      const word = readWord(mem, at);
      return { bank: ROOM_BANK + (word >>> (WORD_BITS - 1)), offset: word | LOROM_OFFSET };
    },
    get direction() {
      return mem.read8(at + ROOM_ENTRY_DIRECTION);
    },
    get x() {
      return readWord(mem, at + ROOM_ENTRY_POSITION);
    },
    get y() {
      return readWord(mem, at + ROOM_ENTRY_POSITION + POSITION_WORD_BYTES);
    },
    get height() {
      return readWord(mem, at + ROOM_ENTRY_POSITION + 2 * POSITION_WORD_BYTES);
    },
  };
}

// Script queries use a single word method; entry and header consumers read bytes.
export const roomHeaderToken = (mem, room) =>
  mem.read16((ROOM_TABLE + entryOffset(room)) & LONG_MASK);
export const roomScene = (mem, header) => readWord(mem, header) & BYTE_MASK;
export const roomMusic = (mem, header) => readWord(mem, header + ROOM_HEADER_MUSIC) & BYTE_MASK;
export const roomCameraBox = (mem, header) => readWord(mem, header + ROOM_HEADER_CAMERA);
