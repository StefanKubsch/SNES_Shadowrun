// Test oracle (moved from src/script/task-api.mjs, 2026-12-05): the task API over the
// original's task tables and heap in WRAM. tools/task-api.test.mjs compares JsTasks
// with it; live play always uses JsTasks.
import { NO_TASK, slotOf } from '../../src/script/task-api.mjs';
import { scriptCallState } from '../../src/state/script-calls.mjs';
import { compatibilityTaskState, INITIAL_TASK_HEAP_SIZE } from './compatibility-tasks.mjs';
import { appendScriptTask } from './task-append.mjs';
import { TASK_SLOTS } from '../../src/script/scheduler.mjs';
import { SCRIPTS } from '../../src/scripts/index.mjs';
import { scriptCallContent } from '../../src/content/script-calls.mjs';

const SCRIPT_COUNT = SCRIPTS.length;

// The original's task tables and heap in WRAM. The append takes a frame from the heap
// on the stack of accessor `a` (src/game/task-append.mjs).
export class WramTasks {
  constructor(a) {
    this.a = a;
    this.mem = a.mem;
    this.state = compatibilityTaskState(this.mem);
  }
  entry(task) {
    return this.state.task(slotOf(task));
  }
  current() {
    return this.state.cursor;
  }
  previous(task) {
    return this.entry(task).previous;
  }
  wait(task) {
    return this.entry(task).wait;
  }
  setWait(task, mask) {
    this.entry(task).wait = mask;
  }
  events(task) {
    return this.entry(task).events;
  }
  setEvents(task, bits) {
    this.entry(task).events = bits;
  }
  // The script whose bytecode the task's frame points to (none: NO_TASK).
  script(task) {
    const frame = this.entry(task).frame;
    const code = this.state.code(frame);
    return scriptCallContent(this.mem).scriptForCode(code, SCRIPT_COUNT) ?? NO_TASK;
  }
  append(script, args) {
    scriptCallState(this.mem).publish(args);
    return appendScriptTask(this.a, script);
  }
  // 80:C1A6: all slots in the free list, the task list empty, the heap one free block.
  reset() {
    const state = this.state;
    state.freeTask = 0;
    state.head = NO_TASK;
    state.cursor = NO_TASK;
    state.task(0).previous = NO_TASK;
    for (let slot = TASK_SLOTS - 1; slot >= 0; slot--)
      state.task(slot).next = slot === TASK_SLOTS - 1 ? NO_TASK : 2 * (slot + 1);
    state.heapSize = INITIAL_TASK_HEAP_SIZE;
    state.heapNext = 0;
  }
}
