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
import { roomEntryRecord } from './room-records.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';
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
  if (entry) return entry;
  const at = ROOM_TABLE + entryOffset(room);
  return {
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

// Published header words hold the room index from 1 (src/content/reference-codec.mjs);
// bit 15 of the table word selects the second room bank.
const references = (mem) => mem.gameContent?.roomLayout?.references;
const tableWord = (mem, room, read) =>
  roomEntryRecord(mem, room)
    ? mem.gameContent.roomLayout.entryTokens[room]
    : read(ROOM_TABLE + entryOffset(room));
export function roomEntryHeader(mem, room) {
  const word = tableWord(mem, room, (at) => readWord(mem, at));
  const bank = ROOM_BANK + (word >>> (WORD_BITS - 1));
  return (bank << WORD_BITS) | encodeReference(references(mem), word);
}
// Script queries use a single word method; entry and header consumers read bytes.
export const roomHeaderToken = (mem, room) =>
  encodeReference(
    references(mem),
    tableWord(mem, room, (at) => mem.read16(at & LONG_MASK)),
  );
// The loaded room a published header names, if any.
export const publishedRoom = (mem, header) =>
  mem.gameContent?.roomLayout?.rooms[(header & WORD_MASK) - 1];
// The original address of a published header, for exceptional reads.
export const roomHeaderAddress = (mem, header) =>
  (header & ~WORD_MASK) | decodeReference(references(mem), header & WORD_MASK) | LOROM_OFFSET;
// Resolve the published room header once. Exceptional headers keep lazy field reads.
export function roomHeaderContent(mem, published) {
  const header = roomHeaderAddress(mem, published);
  return (
    publishedRoom(mem, published) ?? {
      get scene() {
        return readWord(mem, header) & BYTE_MASK;
      },
      get music() {
        return readWord(mem, header + ROOM_HEADER_MUSIC) & BYTE_MASK;
      },
      get cameraToken() {
        return readWord(mem, header + ROOM_HEADER_CAMERA);
      },
    }
  );
}
