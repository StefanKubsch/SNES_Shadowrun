// Shared unpacking results are published after successful decoding into their owner
// (unpacking-work.mjs). The encoded stream pointers they hold and the output buffers
// remain compatibility content until the data phase.
import { workspaceMemory } from './workspace.mjs';
import { UNPACKING_FIELDS, unpackingWork } from './unpacking-work.mjs';
import { stateField } from './named-fields.mjs';
const states = new WeakMap();
export function unpackingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      publish(result, start, source, bankWord) {
        state.limit = result.limit;
        state.start = start;
        state.cursor = result.cursor;
        state.source = source;
        state.sourceBankWord = bankWord;
        state.bitStream = result.bitStream;
        state.literal = result.literal;
        state.count = result.count;
        state.lastRun = result.lastRun;
        state.literalWords = 0;
        state.bitsLeft = result.bitsLeft;
        state.bits = result.bits;
      },
    },
    Object.fromEntries(
      Object.keys(UNPACKING_FIELDS).map((name) => [
        name,
        stateField(raw, UNPACKING_FIELDS, unpackingWork, name),
      ]),
    ),
  );
  states.set(wram, state);
  return state;
}
