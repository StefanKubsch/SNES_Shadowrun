// Lifecycle caller values share the independent object-work owner. Tile/draw lists
// retain the caller's actual bank, resolved anew for each access without a capacity guard.
import { WORD_MASK } from '../constants/bits.mjs';
import {
  OBJECT_LIST_FIELDS as LIST,
  readBankListWord,
  writeBankListWord,
} from './object-lists.mjs';
import { MOTION_FLAGS } from './moving-grid.mjs';
import { CREATION_CLOCK_START } from './object-creation.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { objectLifecycleTarget } from './object-lifecycle-targets.mjs';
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
  const raw = workspaceMemory(mem.wram),
    read = (offset) => readBankListWord(a.mem, a, offset),
    write = (offset, value) => writeBankListWord(a.mem, a, offset, 0, value & WORD_MASK),
    bankField = (offset) => ({
      enumerable: true,
      get: () => read(offset),
      set: (value) => write(offset, value),
    }),
    argument = (name) => stateField(raw, OBJECT_WORK_FIELDS, objectWork, name);
  state = Object.defineProperties(
    {
      object: (slot) => objectLifecycleTarget(mem, a, slot),
      // Removal keeps reading its subject after graphics and draw callbacks.
      // This adapter owns the caller alias; explicit callers can supply another
      // live subject without publishing through the shared argument fields.
      removal: {
        get object() {
          return state.objectArgument;
        },
      },
      readNext: (offset) => read(LIST.nextTile + offset),
      writeNext: (offset, value) => write(LIST.nextTile + offset, value),
      readDraw: (offset) => read(LIST.draw + offset),
      writeDraw: (offset, value) => write(LIST.draw + offset, value),
    },
    {
      objectArgument: argument('kind'),
      slotsLeft: argument('slotChange'),
      freeCount: bankField(LIST.freeCount),
      freeHead: bankField(LIST.freeHead),
      drawIndex: bankField(LIST.lastDraw),
    },
  );
  accessors.set(a, state);
  return state;
}
