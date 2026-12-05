// Room placement from decoded rows and runner records. Encoded row sizes remain
// only for published list cursors and exceptional-index compatibility reads.
import { ROOM_HEADER_ACTOR_COUNT } from '../data/rooms.mjs';
import { RUNNER_LAST_INDEX, RUNNER_OBJECT_NUMBERS } from '../data/runners.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { findRunnerIndex } from './runners.mjs';
import { roomRecord } from './room-records.mjs';
import { ACTOR_BYTES as ACTOR_REFERENCE_STRIDE } from '../data/actors.mjs';

const COORDINATE_MASK = 0x7ff,
  HEIGHT_SHIFT = 11,
  Y_HEIGHT_SHIFT = 5,
  ROW_WORD_BYTES = 2,
  ROW_WORDS = 3,
  ROW_BYTES = ROW_WORDS * ROW_WORD_BYTES,
  FIRST_ROW = ROOM_HEADER_ACTOR_COUNT + 1,
  RUNNER_BANK = 0x80,
  INDEX_WORDS = 0x8000;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

export function roomActorList(mem, header) {
  const room = roomRecord(mem, header);
  return {
    get count() {
      if (room) return room.actors.length;
      return mem.read8((header + ROOM_HEADER_ACTOR_COUNT) & LONG_MASK);
    },
    at(index) {
      const actor = Number.isInteger(index) && index >= 0 ? room?.actors[index] : undefined;
      if (actor)
        return {
          x: actor.x,
          y: actor.y,
          height: actor.flags,
          number: actor.actor * ACTOR_REFERENCE_STRIDE,
        };
      const at = header + FIRST_ROW + index * ROW_BYTES,
        x = readWord(mem, at),
        y = readWord(mem, at + ROW_WORD_BYTES),
        number = readWord(mem, at + 2 * ROW_WORD_BYTES);
      return {
        x: x & COORDINATE_MASK,
        y: y & COORDINATE_MASK,
        height: (x >>> HEIGHT_SHIFT) | ((y >>> HEIGHT_SHIFT) << Y_HEIGHT_SHIFT),
        number,
      };
    },
    after(count) {
      return FIRST_ROW + count * ROW_BYTES;
    },
  };
}

function runnerIndex(mem, bank, number, words, reason) {
  if (bank === RUNNER_BANK && mem.gameContent?.runnerRows) {
    const index = findRunnerIndex(mem, number);
    if (index >= 0) return index;
  }
  for (let n = 0, offset = RUNNER_LAST_INDEX; n < words; n++, offset = (offset - 2) & WORD_MASK)
    if (readWord(mem, (bank << WORD_BITS) + RUNNER_OBJECT_NUMBERS + offset) === number)
      return offset / 2;
  return taskStop(reason, { number });
}

// Return an ordinary runner index. The unbounded source search is stopped only
// after every even word offset has been read, including the next-bank carry.
export const placementRunnerIndex = (mem, number) =>
  runnerIndex(mem, RUNNER_BANK, number, INDEX_WORDS, 'group_runner_required');

// Scene addition searches through the caller's data bank. Its source loop reads
// once more, the first offset again after the full turn, before it is stopped.
export const additionRunnerIndex = (mem, bank, number) =>
  runnerIndex(mem, bank, number, INDEX_WORDS + 1, 'runner_number_required');
