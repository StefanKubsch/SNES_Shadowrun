// Shared creation arguments and draw-list adapter. Creation returns through kind;
// item flags/record overlap other callers' workspace and are never copied apart.
import * as W from '../data/wram.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
import { WORD_BITS, LONG_MASK } from '../constants/bits.mjs';
export const LAST_CREATION_SLOT = W.OBJECT_LAST_SLOT;
export const CREATION_CLOCK_START = W.ANIMATION_CLOCK_START;
const CREATION_FIELDS = {
  kind: W.DP_OBJECT_KIND,
  x: W.DP_OBJECT_X,
  y: W.DP_OBJECT_Y,
  height: W.DP_OBJECT_HEIGHT,
  script: W.DP_OBJECT_SCRIPT,
  itemFlags: 0x2c,
  itemRecord: 0x29,
  drawIndex: W.DRAW_LIST_INDEX,
};
const states = new WeakMap();
export function objectCreationState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeDrawObject(mem, services, offset, slot) {
        const address = ((dataBankOf(services) << WORD_BITS) + W.DRAW_LIST + offset) & LONG_MASK;
        mem.write16(address, slot);
      },
    },
    Object.fromEntries(
      Object.entries(CREATION_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
