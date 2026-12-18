// Interned tile triples, reference counts, hash links and the free stack. Offsets are
// byte offsets of the original tables; an offset outside a table stops the task, except
// the back link of an empty chain (see EMPTY_CHAIN_LINK).
import { SCENE_WALL_LAYOUT, sceneWalls } from './scene-wall-buffers.mjs';
import { SCENE_STACK_FIELDS, SCENE_STACK_LAYOUT, sceneStacks } from './scene-stack-buffers.mjs';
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
    SCENE_STACK_LAYOUT.stackPrevious + EMPTY_CHAIN_END - SCENE_WALL_LAYOUT.wallTiles,
  EMPTY_CHAIN_WORD = (EMPTY_CHAIN_LINK - 1) / BYTES_PER_WORD;
function writeEmptyChainLink(wram, value) {
  const tiles = sceneWalls(wram).wallTiles;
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
// One table entry's words. The accessors live on the prototype, shared by all entries:
// per-entry accessor closures made the first room build create over 12 000 functions
// and left every access polymorphic (36 ms for that picture in the standalone host,
// 2026-12-18).
class TileStackEntry {
  constructor(wram, index) {
    this.wram = wram;
    this.index = index;
  }
}
for (const [name, field] of Object.entries(STACK_FIELDS))
  Object.defineProperty(TileStackEntry.prototype, name, {
    enumerable: true,
    get() {
      return sceneStacks(this.wram)[field][this.index];
    },
    set(value) {
      sceneStacks(this.wram)[field][this.index] = value;
    },
  });
const states = new WeakMap();
export function tileStacksState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const entries = new Map();
  state = Object.defineProperties(
    {
      entry(offset) {
        let entry = entries.get(offset);
        if (!entry) {
          entry =
            offset === EMPTY_CHAIN_END
              ? emptyChainEnd(wram)
              : new TileStackEntry(wram, tableIndex('stackFirst', offset));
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
