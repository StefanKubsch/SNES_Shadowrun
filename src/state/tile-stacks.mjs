// Interned tile triples, reference counts, hash links and the free stack. Offsets are
// byte offsets of the original tables; an offset outside a table stops the task, except
// the back link of an empty chain (see EMPTY_CHAIN_LINK).
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
export const TILE_STACK_LAYOUT = Object.freeze({
  lastOffset: (CAMERA_MAP_FIELDS.stackFirst.count - 1) * 2,
  lastBucket: (CAMERA_MAP_FIELDS.stackHeads.count - 1) * 2,
});
const PENDING_FIELDS = { first: 0x1a, second: 0x1c, third: 0x1e, freeOffset: 0x20 };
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
    CAMERA_MAP_FIELDS.stackPrevious.base + EMPTY_CHAIN_END - SCENE_ROOM_FIELDS.wallTiles.base,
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
  if (!Number.isInteger(index) || index < 0 || index >= CAMERA_MAP_FIELDS[name].count)
    taskStop('tile_stack_offset_open', { name, offset });
  return index;
}
const states = new WeakMap();
export function tileStacksState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const entries = new Map(),
    pendingWords = new Map();
  const entryFields = (index) =>
    Object.fromEntries(
      Object.entries(STACK_FIELDS).map(([name, field]) => [
        name,
        {
          enumerable: true,
          get: () => cameraMaps(wram)[field][index],
          set(value) {
            cameraMaps(wram)[field][index] = value;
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
      readFree: (offset) => cameraMaps(wram).stackFree[tableIndex('stackFree', offset)],
      writeFree(offset, value) {
        cameraMaps(wram).stackFree[tableIndex('stackFree', offset)] = value;
      },
      readHead: (offset) => cameraMaps(wram).stackHeads[tableIndex('stackHeads', offset)],
      writeHead(offset, value) {
        cameraMaps(wram).stackHeads[tableIndex('stackHeads', offset)] = value;
      },
      writePending(offset, value) {
        let field = pendingWords.get(offset);
        if (!field)
          pendingWords.set(offset, (field = workspaceWord(wram, PENDING_FIELDS.first + offset)));
        field.set(value);
      },
    },
    Object.fromEntries(
      Object.entries(PENDING_FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
