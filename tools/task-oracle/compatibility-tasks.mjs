// Test oracle (moved from src/state, 2026-12-05): the original's task tables in WRAM,
// compared with the JS scheduler in tools/task-api.test.mjs. Fixed-bank task tables used by compatibility callers. The allocator's live caller
// bank is a separate access path in task-allocation.mjs; these accesses never use it.
import * as V from '../original-vm-layout.mjs';
import { WRAM_BASE } from '../../src/constants/memory-map.mjs';
import { LONG_MASK, WORD_BITS, WORD_MASK } from '../../src/constants/bits.mjs';
const FIELDS = {
  cursor: V.TASK_CURSOR,
  head: V.TASK_LIST_HEAD,
  freeTask: V.TASK_FREE_LIST,
  heapSize: V.HEAP_SIZE_WORD,
  heapNext: V.HEAP_NEXT_WORD,
};
const RECORD = {
  previous: V.TASK_PREVIOUS,
  next: V.TASK_NEXT,
  wait: V.TASK_WAIT,
  events: V.TASK_EVENTS,
  frame: V.TASK_FRAME,
};
const FRAME_BANK_BYTE = 2;
export const INITIAL_TASK_HEAP_SIZE = V.HEAP_INITIAL_SIZE;
const states = new WeakMap();
export function compatibilityTaskState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const field = (offset) => ({
      enumerable: true,
      get: () => mem.read16(WRAM_BASE + offset),
      set: (value) => mem.write16(WRAM_BASE + offset, value & WORD_MASK),
    }),
    records = new Map();
  state = Object.defineProperties(
    {
      task(index) {
        let record = records.get(index);
        if (!record) {
          record = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(RECORD).map(([name, at]) => [name, field(at + 2 * index)]),
            ),
          );
          records.set(index, record);
        }
        return record;
      },
      code(frame) {
        return (
          mem.read16(WRAM_BASE + frame) |
          (mem.read8((WRAM_BASE + frame + FRAME_BANK_BYTE) & LONG_MASK) << WORD_BITS)
        );
      },
    },
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, field(at)])),
  );
  states.set(mem, state);
  return state;
}
