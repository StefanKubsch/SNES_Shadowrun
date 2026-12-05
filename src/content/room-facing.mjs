// Room facing from decoded entries; exceptional room indices and the selection
// step tables retain their original content boundaries below.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { roomEntryRecord } from './room-records.mjs';
import { decodeOnce, tableEntries } from '../data/named-tables.mjs';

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
  const entry = roomEntryRecord(mem, room);
  if (entry) return entry.direction;
  const record =
    (((room << ROOM_SHIFT) & WORD_MASK) + room + ((room >>> ROOM_CARRY_BIT) & 1)) & WORD_MASK;
  return mem.read8((ROOM_DIRECTIONS + record) & LONG_MASK);
}

// The step words for a direction; each axis is read when requested.
export function selectionStep(mem, direction) {
  if (mem.gameContent?.tables && Number.isInteger(direction) && direction >= 0) {
    const tables = decodeOnce(mem, 'selection_steps', (source) => ({
      selection_steps_x: tableEntries(source, 'selection_steps_x'),
      selection_steps_y: tableEntries(source, 'selection_steps_y'),
    }));
    if (direction < tables.selection_steps_x.length)
      return { x: tables.selection_steps_x[direction], y: tables.selection_steps_y[direction] };
  }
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
