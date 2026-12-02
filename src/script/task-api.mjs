// The task API of game code (docs/SCRIPT-VM-LIFT.md, phase 4). Game code reaches the
// script tasks only through it: the current task, the wait mask and event bits of a
// task, the task a waiting parent waits for, the script number of a task, a new task for a
// script (80:C34A) and the reset of all tasks (80:C1A6).
//
// A task is named by its task word, the value objects keep in their task field
// (7E:1350): twice its slot (0-94), negative for none. Callers test the sign before
// they name a task; any other word stops at the frontier `task_slot_required`.
//
// Two implementations:
// - JsTasks over the JS scheduler (src/script/scheduler.mjs);
// - WramTasks over the original's task tables and heap in WRAM, for compatibility
//   fixtures and the frozen register-level references. The live game uses JsTasks.
//
// tasksOf(a) gives the tasks of an accessor: the JS scheduler's when one is attached to
// it (`a.tasks`), else the WRAM tables.
import { taskStop } from '../system/task-stop.mjs';
import { scriptCallState } from '../state/script-calls.mjs';
import { compatibilityTaskState, INITIAL_TASK_HEAP_SIZE } from '../state/compatibility-tasks.mjs';
import { appendScriptTask } from '../game/task-append.mjs';
import { NONE, TASK_SLOTS, WAIT_FOR_CHILD } from './scheduler.mjs';
import { SCRIPTS } from '../scripts/index.mjs';
import { scriptCallContent } from '../content/script-calls.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

export const NO_TASK = WORD_MASK;
// A parent waiting for its child task: wait mask bit 15 (80:C36A writes FFFFh).
const WAITS_FOR_CHILD = WAIT_FOR_CHILD & WORD_SIGN;
const SCRIPT_COUNT = SCRIPTS.length;

const isTask = (task) =>
  Number.isInteger(task) && !(task & 1) && task >= 0 && task < 2 * TASK_SLOTS;
function slotOf(task) {
  if (!isTask(task)) taskStop('task_slot_required', { task });
  return task >>> 1;
}
const taskWord = (slot) => (slot === NONE ? NO_TASK : 2 * slot);

// The argument words a caller leaves for a new task in the words 7E:0000.. (as the
// original's caller does for 80:C34A), in the order the script pulls them.
export const argumentWords = (mem, script) => scriptCallState(mem).forScript(script);

// The task that runs for `task`: a parent that waits for its child task stands for the
// child (the child sits before it in the task list), down to a task that does not wait
// for one. A chain longer than the task slots is a cycle, which the original follows
// forever.
export function waitingTask(tasks, task) {
  for (let links = 0; tasks.wait(task) & WAITS_FOR_CHILD; links++) {
    if (links === TASK_SLOTS) taskStop('task_chain_unbounded', { task });
    task = tasks.previous(task);
  }
  return task;
}
// ORs event bits into the task that runs for `task`; returns that task and its events.
export function sendEvents(tasks, task, bits) {
  const waiting = waitingTask(tasks, task),
    events = tasks.events(waiting) | bits;
  tasks.setEvents(waiting, events);
  return { task: waiting, events };
}

// The tasks of the JS scheduler.
export class JsTasks {
  constructor(scheduler) {
    this.scheduler = scheduler;
  }
  entry(task) {
    return this.scheduler.slots[slotOf(task)];
  }
  current() {
    return taskWord(this.scheduler.cursor);
  }
  previous(task) {
    return taskWord(this.entry(task).previous);
  }
  wait(task) {
    return this.entry(task).wait;
  }
  setWait(task, mask) {
    this.entry(task).wait = mask & WORD_MASK;
  }
  events(task) {
    return this.entry(task).events;
  }
  setEvents(task, bits) {
    this.entry(task).events = bits & WORD_MASK;
  }
  // The number of the script the task runs.
  script(task) {
    const { task: state } = this.entry(task);
    if (state === null) taskStop('task_slot_free', { task });
    return state.script;
  }
  // 80:C34A: a new task for `script` at the head of the task list; returns its word.
  append(script, args) {
    return taskWord(this.scheduler.append(script, args));
  }
  // 80:C1A6.
  reset() {
    this.scheduler.reset();
  }
}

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

const WRAM_TASKS = new WeakMap();
export function tasksOf(a) {
  if (a.tasks) return a.tasks;
  let tasks = WRAM_TASKS.get(a);
  if (!tasks) WRAM_TASKS.set(a, (tasks = new WramTasks(a)));
  return tasks;
}

// 80:C34A for lifted callers without its JSR frame: the script as a parameter and its
// arguments in the caller workspace. Resolve the provider and append method before
// collecting the live arguments. Return the new task independently of caller words,
// which the compatibility allocator can change. Explicit sources serve compositions
// whose argument memory and task services are supplied separately.
export function appendScript(a, script, mem) {
  return tasksOf(a).append(script, argumentWords(mem ?? a.mem, script));
}

// Named argument sources serve game compositions without exposing memory to the
// task API. Resolve the provider and method before asking for the live arguments.
export function appendScriptFrom(a, script, source) {
  return tasksOf(a).append(script, source.forScript(script));
}

// Casting reads the selected script once for the task and again for its signature.
// Keep those live reads after provider resolution, rather than snapshotting selection
// before entering the task boundary.
export function appendSelectedScript(a, selection, mem) {
  return tasksOf(a).append(selection.script, argumentWords(mem ?? a.mem, selection.script));
}

export function appendSelectedScriptFrom(a, selection, source) {
  return tasksOf(a).append(selection.script, source.forScript(selection.script));
}
