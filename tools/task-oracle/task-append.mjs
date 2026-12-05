// Test oracle (moved from src/game, 2026-12-05). Allocate a compatibility task frame and prepend its task to the active list.
import { taskStop } from '../../src/system/task-stop.mjs';
import { taskAllocationState, TASK_ALLOCATION } from './task-allocation.mjs';
import { scriptHeaderSource } from '../../src/content/script-headers.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../../src/constants/bits.mjs';
const HEAP_MIN_SPLIT_BYTES = TASK_ALLOCATION.heapHeaderBytes + 1;

// Take a heap block of size bytes: the first free block that fits, merged
// with the free blocks after it; split when enough is left over. Returns the block's
// data address.
function allocateHeapBlock(a, size) {
  const state = taskAllocationState(a);
  const full = () => taskStop('task_heap_required', { size }),
    request = () => state.request,
    next = (x) => state.heap(x).next,
    sizeWord = (x) => state.heap(x).size;
  state.request = size;
  let x = 0;
  for (;;) {
    let blockSize = sizeWord(x);
    if (blockSize & TASK_ALLOCATION.heapUsed) {
      x = next(x);
      if (!x) return full();
      continue;
    }
    // The free block, merged with the free blocks after it until it fits; rest is what
    // is left over when it fits.
    let rest = null;
    for (;;) {
      const difference = blockSize - request();
      if (difference >= 0) {
        rest = difference;
        break;
      }
      const y = next(x);
      if (!y) return full();
      const following = sizeWord(y);
      if (following & TASK_ALLOCATION.heapUsed) break;
      // ADC without CLC: the carry of the first addition goes into the second.
      const sum = following + sizeWord(x);
      state.heap(x).size = sum + TASK_ALLOCATION.heapHeaderBytes + (sum > WORD_MASK ? 1 : 0);
      state.heap(x).next = next(y);
      blockSize = sizeWord(x);
    }
    if (rest === null) {
      x = next(x);
      if (!x) return full();
      continue;
    }
    if (rest >= HEAP_MIN_SPLIT_BYTES) {
      const following = next(x),
        sum = x + request(),
        y = (sum + TASK_ALLOCATION.heapHeaderBytes + (sum > WORD_MASK ? 1 : 0)) & WORD_MASK;
      state.heap(x).next = y;
      // SBC with the borrow of the first subtraction going into the second.
      const difference = sizeWord(x) - request();
      state.heap(y).size = difference - TASK_ALLOCATION.heapHeaderBytes - (difference < 0 ? 1 : 0);
      state.heap(y).next = following;
      state.heap(x).size = request() | TASK_ALLOCATION.heapUsed;
    } else state.heap(x).size = sizeWord(x) | TASK_ALLOCATION.heapUsed;
    return (x + TASK_ALLOCATION.heapData) & WORD_MASK;
  }
}

// Allocate the frame of a task for script and take a free task slot for it;
// returns the slot. Game state only (user decision 2026-11-17): the carry and overflow
// of the original's last addition (the frame's end) are not produced.
function allocateTaskFrame(a, script) {
  const state = taskAllocationState(a);
  const { mem } = a,
    source = scriptHeaderSource(mem, script);
  state.headerBank = source.bankWord();
  state.argumentBytes = source.argumentBytes();
  state.headerOffset = source.pointer();
  // The two counts of the script header and the fixed bytes, added in 8 bits; the
  // carry of the first addition goes into the second.
  const header = state.headerAddress(mem),
    counts = source.counts(header),
    size =
      ((counts & BYTE_MASK) + TASK_ALLOCATION.frameFixedBytes + (counts > BYTE_MASK ? 1 : 0)) &
      BYTE_MASK;
  state.frameSize = size;
  const frame = allocateHeapBlock(a, size);
  state.frame = frame;
  const returnBase = frame + TASK_ALLOCATION.returnBase;
  state.writeFrame('returnPointer', returnBase);
  // The arguments in the direct page words from 00 go to the end of the frame, the
  // operand stack starts below them. The carry of the return base goes into the end.
  const start = state.frame,
    frameSize = state.frameSize,
    end = (start + frameSize + (returnBase > WORD_MASK ? 1 : 0)) & WORD_MASK;
  let x = (end - 1) & WORD_MASK;
  const argumentBytes = state.argumentBytes;
  if (argumentBytes & 1) taskStop('script_arguments_required', { script });
  for (let y = argumentBytes; y; y -= 2) {
    const argument = state.readArgument(y);
    x = (x - 1) & WORD_MASK;
    state.writeArgument(mem, x, argument);
    x = (x - 1) & WORD_MASK;
  }
  state.writeFrame('operandStack', x);
  state.writeFrame('script', state.headerOffset + TASK_ALLOCATION.headerCounts);
  state.writeFrame('scriptBank', state.headerBank);
  state.writeFrame('pc', 0);
  const slot = state.freeTask;
  if (slot & WORD_SIGN) taskStop('task_slot_required', { script });
  state.task(slot).continuation = 0;
  state.task(slot).wait = 0;
  state.freeTask = state.task(slot).next;
  state.task(slot).frame = state.frame;
  return slot;
}

// Start a task for script at the head of the task list; returns its slot and
// the list's old head.
export function appendTask(a, script) {
  const state = taskAllocationState(a);
  const slot = allocateTaskFrame(a, script);
  state.task(slot).next = state.head;
  state.task(slot).previous = TASK_ALLOCATION.noneTask;
  const head = state.head;
  if (!(head & WORD_SIGN)) state.task(head).previous = slot;
  state.head = slot;
  return { slot, head };
}

// Start a task for script with the compatibility data bank and direct
// page of a, without a CPU call frame; returns the new task slot.
export function appendScriptTask(a, script) {
  return appendTask(a, script).slot;
}
