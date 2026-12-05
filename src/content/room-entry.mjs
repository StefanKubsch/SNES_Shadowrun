// Room-entry records from loaded assets. Saved cursor tokens keep their original
// meaning; exceptional indices and raw-ROM tools retain lazy field reads below.
import {
  ROOM_BANK,
  ROOM_TABLE,
  ROOM_ENTRY_DIRECTION,
  ROOM_ENTRY_POSITION,
  ROOM_HEADER_CAMERA,
  ROOM_HEADER_MUSIC,
} from '../data/rooms.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import { roomEntryRecord, roomRecord } from './room-records.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const ENTRY_SHIFT = 3,
  ENTRY_CARRY_BIT = WORD_BITS - ENTRY_SHIFT,
  POSITION_WORD_BYTES = 2;
const entryOffset = (room) =>
  ((room << ENTRY_SHIFT) + room + ((room >>> ENTRY_CARRY_BIT) & 1)) & WORD_MASK;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

export function roomEntryContent(mem, room) {
  const entry = roomEntryRecord(mem, room);
  if (entry) {
    const word = mem.gameContent.roomLayout.entryTokens[room];
    return {
      headerLocation: { bank: ROOM_BANK + (word >>> (WORD_BITS - 1)), offset: word | LOROM_OFFSET },
      direction: entry.direction,
      x: entry.x,
      y: entry.y,
      height: entry.z,
    };
  }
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
  roomEntryRecord(mem, room)
    ? mem.gameContent.roomLayout.entryTokens[room]
    : mem.read16((ROOM_TABLE + entryOffset(room)) & LONG_MASK);
export const roomScene = (mem, header) =>
  roomRecord(mem, header)?.scene ?? readWord(mem, header) & BYTE_MASK;
export const roomMusic = (mem, header) =>
  roomRecord(mem, header)?.music ?? readWord(mem, header + ROOM_HEADER_MUSIC) & BYTE_MASK;
export const roomCameraBox = (mem, header) => {
  const layout = mem.gameContent?.roomLayout,
    index = layout?.headers.indexOf(header) ?? -1;
  return index >= 0
    ? layout.cameras[index] & WORD_MASK
    : readWord(mem, header + ROOM_HEADER_CAMERA);
};
