// The task API of game code (docs/SCRIPT-VM-LIFT.md, phase 4). Game code reaches the
// script tasks only through it: the current task, the wait mask and event bits of a
// task, the task a waiting parent waits for, the script number of a task, a new task for a
// script (80:C34A) and the reset of all tasks (80:C1A6).
//
// A task is named by its task word, the value objects keep in their task field
// (7E:1350): twice its slot (0-94), negative for none. Callers test the sign before
// they name a task; any other word stops at the frontier `task_slot_required`.
//
// JsTasks implements it over the JS scheduler (src/script/scheduler.mjs); tasksOf(a)
// gives the one attached to an accessor (`a.tasks`). The original's task tables and
// heap in WRAM are a test oracle (tools/task-oracle/wram-tasks.mjs) since 2026-12-05:
// live play never used them.
import { taskStop } from '../system/task-stop.mjs';
import { NONE, TASK_SLOTS, WAIT_FOR_CHILD } from './scheduler.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

export const NO_TASK = WORD_MASK;
// A parent waiting for its child task: wait mask bit 15 (80:C36A writes FFFFh).
const WAITS_FOR_CHILD = WAIT_FOR_CHILD & WORD_SIGN;

const isTask = (task) =>
  Number.isInteger(task) && !(task & 1) && task >= 0 && task < 2 * TASK_SLOTS;
export function slotOf(task) {
  if (!isTask(task)) taskStop('task_slot_required', { task });
  return task >>> 1;
}
export const taskWord = (slot) => (slot === NONE ? NO_TASK : 2 * slot);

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

// The tasks of an accessor: the JS scheduler's task API attached to it (a.tasks).
// The original's WRAM task tables are a test oracle only (tools/task-oracle).
export function tasksOf(a) {
  if (!a.tasks) taskStop('tasks_required');
  return a.tasks;
}

// Named argument sources serve game compositions without exposing memory to the
// task API. Resolve the provider and method before asking for the live arguments.
export function appendScriptFrom(a, script, source) {
  return tasksOf(a).append(script, source.forScript(script));
}

// Casting reads the selected script once for the task and again for its signature.
// Keep those live reads after provider resolution, rather than snapshotting selection
// before entering the task boundary.
export function appendSelectedScriptFrom(a, selection, source) {
  return tasksOf(a).append(selection.script, source.forScript(selection.script));
}
