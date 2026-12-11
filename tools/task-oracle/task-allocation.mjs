// Test oracle (moved from src/state, 2026-12-05): the original's heap allocator over
// WRAM. Named task/heap records for the compatibility allocator. All bank accesses resolve
// the caller bank and memory again; current-frame fields are resolved after arguments.
import * as V from '../original-vm-layout.mjs';
import { NO_TASK } from '../../src/data/wram.mjs';
import { dataBankOf } from '../../src/system/data-bank.mjs';
import { serviceWords } from '../../src/state/service-words.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK, LONG_MASK } from '../../src/constants/bits.mjs';
export const TASK_ALLOCATION = Object.freeze({
  noneTask: NO_TASK,
  heapHeaderBytes: V.HEAP_HEADER_BYTES,
  heapData: V.HEAP_DATA,
  heapUsed: V.HEAP_USED,
  frameFixedBytes: V.FRAME_FIXED_BYTES,
  returnBase: V.FRAME_RETURN_BASE,
  headerCounts: 2,
});
const FIELDS = {
  request: V.HEAP_REQUEST,
  frameSize: V.FRAME_SIZE,
  argumentBytes: V.FRAME_ARGUMENT_BYTES,
  freeTask: V.TASK_FREE_LIST,
  head: V.TASK_LIST_HEAD,
};
const FRAME_FIELDS = {
  returnPointer: V.FRAME_RETURN,
  operandStack: V.FRAME_OPERAND_STACK,
  script: 0,
  scriptBank: 2,
  pc: 3,
};
const HEAP_FIELDS = { size: V.HEAP_SIZE_WORD, next: V.HEAP_NEXT_WORD },
  TASK_FIELDS = {
    next: V.TASK_NEXT,
    previous: V.TASK_PREVIOUS,
    wait: V.TASK_WAIT,
    continuation: V.TASK_CONTINUATION,
    frame: V.TASK_FRAME,
  };
// The task header pointer and the new frame (71 to 75) are the allocator's own words
// (service-words.mjs); the bank word keeps its alias with the frame's low byte.
const directWords = serviceWords({ headerOffset: 0x71, headerBank: 0x73, frame: 0x74 });
const states = new WeakMap();
export function taskAllocationState(a) {
  let state = states.get(a);
  if (state) return state;
  const address = (offset) => ((dataBankOf(a) << WORD_BITS) + offset) & LONG_MASK,
    read = (offset) => a.mem.read16(address(offset)),
    write = (offset, value) => a.mem.write16(address(offset), value & WORD_MASK),
    field = (offset) => ({
      enumerable: true,
      get: () => read(offset),
      set: (value) => write(offset, value),
    }),
    heaps = new Map(),
    tasks = new Map();
  const record = (cache, offset, layout) => {
    let value = cache.get(offset);
    if (!value) {
      value = Object.defineProperties(
        {},
        Object.fromEntries(Object.entries(layout).map(([n, base]) => [n, field(base + offset)])),
      );
      cache.set(offset, value);
    }
    return value;
  };
  state = Object.defineProperties(
    {
      heap: (offset) => record(heaps, offset, HEAP_FIELDS),
      task: (offset) => record(tasks, offset, TASK_FIELDS),
      headerAddress: () => ((state.headerBank & BYTE_MASK) << WORD_BITS) | state.headerOffset,
      readArgument: (offset) => read(0xfffe + offset),
      writeArgument: (mem, offset, value) => mem.write16Bank0(offset, value),
      writeFrame: (name, value) => write(state.frame + FRAME_FIELDS[name], value),
    },
    {
      ...Object.fromEntries(Object.entries(FIELDS).map(([n, at]) => [n, field(at)])),
      ...directWords(a.mem.wram),
    },
  );
  states.set(a, state);
  return state;
}
