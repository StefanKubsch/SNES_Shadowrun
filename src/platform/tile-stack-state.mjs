// Interned tile triples, reference counts, hash links and the free stack. Offsets are
// byte offsets of the original tables; an offset outside a table stops the task, except
// the back link of an empty chain (see EMPTY_CHAIN_LINK).
import { STATE_LAYOUT } from '../state/state-layout.mjs';
import { SCENE_STACK_FIELDS, SCENE_STACK_LAYOUT, sceneStacks } from './scene-stack-buffers.mjs';
import { sceneRoomState } from '../state/scene-room.mjs';
import { ownedField } from '../state/named-fields.mjs';
import { objectWork } from '../state/object-work.mjs';
import { lowPageWord, scratchSlotField } from '../state/scratch-slots.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
export const TILE_STACK_LAYOUT = Object.freeze({
  lastOffset: (SCENE_STACK_FIELDS.stackFirst.count - 1) * 2,
  lastBucket: (SCENE_STACK_FIELDS.stackHeads.count - 1) * 2,
});
// The pending tile triple and free offset: direct page words 1A to 21, named by their
// owners (the scratch slot at 1A, the low page words at 1C and 1E, the object work
// clock sum at 20). writePending addresses them by byte offset from the first.
const PENDING_WORDS = Object.freeze({
  first: (wram) => scratchSlotField(wram, 0x1a),
  second: (wram) => lowPageWord(wram, 0x1c),
  third: (wram) => lowPageWord(wram, 0x1e),
  freeOffset: (wram) => ownedField(wram, objectWork, 'clockSum'),
});
const PENDING_NAMES = Object.keys(PENDING_WORDS);
const STACK_FIELDS = {
  first: 'stackFirst',
  second: 'stackSecond',
  third: 'stackThird',
  next: 'stackNext',
  previous: 'stackPrevious',
  uses: 'stackUses',
};
const BYTES_PER_WORD = 2;
// Interning into an empty chain stores the new entry as the back link of the chain
// end FFFF. The original's indexed store reaches past the link table into the wall
// tiles, the high byte of one wall tile word and the low byte of the next.
const EMPTY_CHAIN_END = WORD_MASK,
  EMPTY_CHAIN_LINK =
    SCENE_STACK_LAYOUT.stackPrevious + EMPTY_CHAIN_END - STATE_LAYOUT.sceneRoom.wallTiles,
  EMPTY_CHAIN_WORD = (EMPTY_CHAIN_LINK - 1) / BYTES_PER_WORD;
function writeEmptyChainLink(wram, value) {
  const tiles = sceneRoomState(wram).wallTiles;
  tiles[EMPTY_CHAIN_WORD] = (tiles[EMPTY_CHAIN_WORD] & BYTE_MASK) | (value << BYTE_BITS);
  tiles[EMPTY_CHAIN_WORD + 1] =
    (tiles[EMPTY_CHAIN_WORD + 1] & ~BYTE_MASK) | ((value & WORD_MASK) >>> BYTE_BITS);
}
const emptyChainEnd = (wram) =>
  Object.defineProperty({}, 'previous', {
    enumerable: true,
    set(value) {
      writeEmptyChainLink(wram, value);
    },
  });
function tableIndex(name, offset) {
  const index = offset / BYTES_PER_WORD;
  if (!Number.isInteger(index) || index < 0 || index >= SCENE_STACK_FIELDS[name].count)
    taskStop('tile_stack_offset_open', { name, offset });
  return index;
}
const states = new WeakMap();
export function tileStacksState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const entries = new Map();
  const entryFields = (index) =>
    Object.fromEntries(
      Object.entries(STACK_FIELDS).map(([name, field]) => [
        name,
        {
          enumerable: true,
          get: () => sceneStacks(wram)[field][index],
          set(value) {
            sceneStacks(wram)[field][index] = value;
          },
        },
      ]),
    );
  state = Object.defineProperties(
    {
      entry(offset) {
        let entry = entries.get(offset);
        if (!entry) {
          entry =
            offset === EMPTY_CHAIN_END
              ? emptyChainEnd(wram)
              : Object.defineProperties({}, entryFields(tableIndex('stackFirst', offset)));
          entries.set(offset, entry);
        }
        return entry;
      },
      readFree: (offset) => sceneStacks(wram).stackFree[tableIndex('stackFree', offset)],
      writeFree(offset, value) {
        sceneStacks(wram).stackFree[tableIndex('stackFree', offset)] = value;
      },
      readHead: (offset) => sceneStacks(wram).stackHeads[tableIndex('stackHeads', offset)],
      writeHead(offset, value) {
        sceneStacks(wram).stackHeads[tableIndex('stackHeads', offset)] = value;
      },
      writePending(offset, value) {
        const name = PENDING_NAMES[offset / BYTES_PER_WORD];
        if (name === undefined)
          taskStop('state_index_open', { name: 'tilePending', index: offset });
        state[name] = value;
      },
    },
    Object.fromEntries(Object.entries(PENDING_WORDS).map(([name, word]) => [name, word(wram)])),
  );
  states.set(wram, state);
  return state;
}
