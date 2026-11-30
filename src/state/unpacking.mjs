// Shared unpacking results are published after successful decoding. Encoded stream
// pointers and output buffers remain compatibility fields until content migration.
import { workspaceMemory, scratchWord } from './workspace.mjs';
const FIELDS = {
  limit: 0xdb,
  start: 0xdd,
  cursor: 0xdf,
  source: 0xe1,
  sourceBankWord: 0xe3,
  bitStream: 0xe5,
  literal: 0xe7,
  count: 0xe9,
  lastRun: 0xeb,
  literalWords: 0xed,
  bitsLeft: 0xef,
  bits: 0xf1,
};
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
    Object.fromEntries(Object.entries(FIELDS).map(([name, at]) => [name, scratchWord(raw, at)])),
  );
  states.set(wram, state);
  return state;
}
