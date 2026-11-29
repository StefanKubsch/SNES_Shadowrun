// Halt or resume an object and the waiting task representing its task chain.
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../state/object-lifecycle.mjs';
import { tasksOf, waitingTask } from '../script/task-api.mjs';
import { WAIT_HALTED } from '../script/scheduler.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';
import { bankObjectWord, setBankObjectWord } from '../state/objects.mjs';

const withBit = (value, bit, set) => (set ? value | bit : value & ~bit);

// Set (halt) or clear (resume) the halt bits of the object in word 00 and of its task.
function setHalted(mem, a, set) {
  const object = objectLifecycleState(mem, a).objectArgument;
  setBankObjectWord(
    a,
    'flags',
    object,
    withBit(bankObjectWord(a, 'flags', object), LIFECYCLE_FLAGS.halted, set),
  );
  const task = bankObjectWord(a, 'task', object);
  if (task & WORD_SIGN) return;
  const tasks = tasksOf(a),
    waiting = waitingTask(tasks, task);
  tasks.setWait(waiting, withBit(tasks.wait(waiting), WAIT_HALTED, set));
}

export const haltObject = (mem, a) => setHalted(mem, a, true);
export const resumeObject = (mem, a) => setHalted(mem, a, false);
