// Shared native/task caller arguments and result, named by position. Scripts pass up
// to eight words and natives up to seven (the call signature tables); the original
// keeps them as consecutive words at the start of the direct page. The first six are
// the object work argument words (argumentWord in object-work.mjs); the seventh and
// eighth are the scratch slot words at 0C and 0E. The result replaces the first word.
import { argumentWord } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { scriptCallContent } from '../content/script-calls.mjs';
import { taskStop } from '../system/task-stop.mjs';

const OBJECT_WORK_ARGUMENTS = 6;
const SCRATCH_ARGUMENTS = Object.freeze([0x0c, 0x0e]);
export const SCRIPT_CALL_ARGUMENTS = OBJECT_WORK_ARGUMENTS + SCRATCH_ARGUMENTS.length;

// The argument word at a position of a script or native call.
export function scriptArgumentWord(wram, position) {
  if (position < OBJECT_WORK_ARGUMENTS) return argumentWord(wram, position);
  const at = SCRATCH_ARGUMENTS[position - OBJECT_WORK_ARGUMENTS];
  return at === undefined
    ? taskStop('script_argument_position_open', { position })
    : scratchSlotField(wram, at);
}

const states = new WeakMap();
const taskSources = new WeakMap();
// Default game callers resolve their current argument memory only when the task
// provider has already selected its append method. Creating the source does no I/O.
export function taskArgumentSource(services) {
  let source = taskSources.get(services);
  if (!source) {
    source = { forScript: (script) => scriptCallState(services.mem).forScript(script) };
    taskSources.set(services, source);
  }
  return source;
}
export function scriptCallState(mem) {
  let state = states.get(mem);
  if (state) return state;
  // Cache descriptors per actual store, since fixtures can replace mem.wram and later
  // return to an earlier store.
  const stores = new WeakMap();
  const argumentField = (position) => {
    const wram = mem.wram;
    let fields = stores.get(wram);
    if (!fields) stores.set(wram, (fields = []));
    return (fields[position] ??= scriptArgumentWord(wram, position));
  };
  state = {
    argument(position) {
      return argumentField(position).get();
    },
    setArgument(position, value) {
      argumentField(position).set(value);
    },
    arguments(count) {
      return Array.from({ length: count }, (_, position) => state.argument(position));
    },
    forScript(script) {
      // Capture the collection method before the signature read: callbacks may
      // replace it, just as task-provider resolution can change caller values.
      return state.arguments(scriptCallContent(mem).scriptArgumentWords(script));
    },
    publish(args) {
      args.forEach((value, position) => state.setArgument(position, value));
    },
    get result() {
      return state.argument(0);
    },
  };
  states.set(mem, state);
  return state;
}
