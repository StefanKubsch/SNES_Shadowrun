// Shared native/task caller arguments and result. Raw leaf words and full bus words
// deliberately remain separate access paths until the caller schemas are retired.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { scriptCallContent } from '../content/script-calls.mjs';
const WORD_BYTES = 2;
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
  // Leaf arguments use owner fields directly. Cache descriptors per actual store,
  // since fixtures can replace mem.wram and later return to an earlier store.
  const stores = new WeakMap();
  const argumentField = (offset) => {
    const wram = mem.wram;
    let fields = stores.get(wram);
    if (!fields) stores.set(wram, (fields = new Map()));
    let field = fields.get(offset);
    if (!field) {
      field = workspaceWord(workspaceMemory(wram), offset);
      fields.set(offset, field);
    }
    return field;
  };
  state = {
    argument(offset) {
      return argumentField(offset).get();
    },
    setArgument(offset, value) {
      argumentField(offset).set(value);
    },
    arguments(count) {
      return Array.from({ length: count }, (_, index) =>
        mem.read16(WRAM_BASE + WORD_BYTES * index),
      );
    },
    forScript(script) {
      // Capture the collection method before the signature read: callbacks may
      // replace it, just as task-provider resolution can change caller values.
      return state.arguments(scriptCallContent(mem).scriptArgumentWords(script));
    },
    publish(args) {
      args.forEach((value, index) => mem.write16(WRAM_BASE + WORD_BYTES * index, value));
    },
    get result() {
      return mem.read16(WRAM_BASE);
    },
  };
  states.set(mem, state);
  return state;
}
