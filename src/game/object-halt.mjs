// Halt or resume an object and the waiting task representing its task chain.
import { LIFECYCLE_FLAGS } from '../state/object-lifecycle.mjs';
import { tasksOf, waitingTask } from '../script/task-api.mjs';
import { WAIT_HALTED } from '../script/scheduler.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';
import { bankObjectWord, setBankObjectWord } from '../state/objects.mjs';

const withBit = (value, bit, set) => (set ? value | bit : value & ~bit);

// Set or clear the halt bits of the supplied object and its waiting task.
function setHalted(a, object, set) {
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

export const haltObject = (a, object) => setHalted(a, object, true);
export const resumeObject = (a, object) => setHalted(a, object, false);
