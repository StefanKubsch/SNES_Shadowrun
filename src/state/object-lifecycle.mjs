// Object lifecycle arguments and tile/draw lists through the caller's actual bank.
// Each access resolves that bank anew; there is no buffer wrap or capacity guard.
import { WORD_MASK } from '../constants/bits.mjs';
import {
  OBJECT_LIST_FIELDS as LIST,
  readBankListWord,
  writeBankListWord,
} from './object-lists.mjs';
import { MOTION_FLAGS } from './moving-grid.mjs';
import { CREATION_CLOCK_START } from './object-creation.mjs';
export const LIFECYCLE_FLAGS = Object.freeze({
  halted: MOTION_FLAGS.halted,
  animationClockStart: CREATION_CLOCK_START,
});
const games = new WeakMap();
export function objectLifecycleState(mem, a) {
  let accessors = games.get(mem);
  if (!accessors) games.set(mem, (accessors = new WeakMap()));
  let state = accessors.get(a);
  if (state) return state;
  const read = (offset) => readBankListWord(a.mem, a, offset),
    write = (offset, value) => writeBankListWord(a.mem, a, offset, 0, value & WORD_MASK),
    bankField = (offset) => ({
      enumerable: true,
      get: () => read(offset),
      set: (value) => write(offset, value),
    }),
    argument = (offset) => ({
      enumerable: true,
      get: () => mem.read16Bank0(offset),
      set: (value) => mem.write16Bank0(offset, value & WORD_MASK),
    });
  state = Object.defineProperties(
    {
      readNext: (offset) => read(LIST.nextTile + offset),
      writeNext: (offset, value) => write(LIST.nextTile + offset, value),
      readDraw: (offset) => read(LIST.draw + offset),
      writeDraw: (offset, value) => write(LIST.draw + offset, value),
    },
    {
      objectArgument: argument(0),
      slotsLeft: argument(0x17),
      freeCount: bankField(LIST.freeCount),
      freeHead: bankField(LIST.freeHead),
      drawIndex: bankField(LIST.lastDraw),
    },
  );
  accessors.set(a, state);
  return state;
}
