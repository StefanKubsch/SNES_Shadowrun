// Object lifecycle arguments and tile/draw lists through the caller's actual bank.
// Each access resolves that bank anew; there is no buffer wrap or capacity guard.
import * as W from '../data/wram.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
export const LIFECYCLE_FLAGS = Object.freeze({
  halted: W.OBJECT_HALTED,
  animationClockStart: W.ANIMATION_CLOCK_START,
});
const games = new WeakMap();
export function objectLifecycleState(mem, a) {
  let accessors = games.get(mem);
  if (!accessors) games.set(mem, (accessors = new WeakMap()));
  let state = accessors.get(a);
  if (state) return state;
  const address = (offset) => ((dataBankOf(a) << WORD_BITS) + offset) & LONG_MASK,
    read = (offset) => a.mem.read16(address(offset)),
    write = (offset, value) => a.mem.write16(address(offset), value & WORD_MASK),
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
      readNext: (offset) => read(W.VRAM_SLOT_NEXT + offset),
      writeNext: (offset, value) => write(W.VRAM_SLOT_NEXT + offset, value),
      readDraw: (offset) => read(W.DRAW_LIST + offset),
      writeDraw: (offset, value) => write(W.DRAW_LIST + offset, value),
    },
    {
      objectArgument: argument(0),
      slotsLeft: argument(0x17),
      freeCount: bankField(W.VRAM_SLOT_COUNT),
      freeHead: bankField(W.VRAM_SLOT_FREE_LIST),
      drawIndex: bankField(W.DRAW_LIST_INDEX),
    },
  );
  accessors.set(a, state);
  return state;
}
