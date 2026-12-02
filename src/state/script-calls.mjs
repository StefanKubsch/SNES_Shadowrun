// Shared native/task caller arguments and result. Raw leaf words and full bus words
// deliberately remain separate access paths until the caller schemas are retired.
import { workspaceMemory } from './workspace.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { scriptCallContent } from '../content/script-calls.mjs';
const WORD_BYTES = 2;
const states = new WeakMap();
export function scriptCallState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {
    argument(offset) {
      return workspaceMemory(mem.wram).read16Bank0(offset);
    },
    setArgument(offset, value) {
      workspaceMemory(mem.wram).write16Bank0(offset, value);
    },
    arguments(count) {
      return Array.from({ length: count }, (_, index) =>
        mem.read16(WRAM_BASE + WORD_BYTES * index),
      );
    },
    forScript(script) {
      const count = scriptCallContent(mem).scriptArgumentWords(script);
      return state.arguments(count);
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
