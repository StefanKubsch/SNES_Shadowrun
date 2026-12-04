import { argumentByte, argumentWord, argumentWords } from './object-work.mjs';
import { serviceWords } from './service-words.mjs';
// Action-box query workspace over the collision owner. Box, node, cell and owner
// offsets are bounded over all rooms (collision.mjs, collisionField).
import { collisionField } from './collision.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { textPointerUpperWord } from './matrix.mjs';
import { ownedField } from './named-fields.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
// The caller's arguments and the word at 35 (the Matrix text pointer's bytes, scratch
// for other services outside the Matrix, step 265) stay shared; the query's bounds and cell
// locals are its own (service-words.mjs).
// The caller arguments by position.
const QUERY_ARGUMENTS = { objectArgument: 0, directionArgument: 1 };
const queryWords = serviceWords({
  lowX: 0x11,
  highX: 0x14,
  lowY: 0x17,
  highY: 0x1a,
  bottom: 0x1d,
  top: 0x20,
  lowXColumn: 0x23,
  highXColumn: 0x26,
  lowYRow: 0x29,
  highYRow: 0x2c,
  highXLowY: 0x2f,
  lowXHighY: 0x32,
  lowXLowY: 0x38,
  height: 0x3b,
  movedObject: 0x3e,
});
// The action and shape pointers: an offset argument and the bank word argument after it.
const POINTER_FIELDS = { action: 0, shape: 2 },
  OWNER_SHIFT = 2;
const BOX_FIELDS = ['x0', 'x1', 'y0', 'y1', 'bottom', 'top'];
const states = new WeakMap();
export function collisionQueryState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const accesses = new Map(),
    boxes = new Map(),
    nodes = new Map();
  const access = (name, offset) => {
    let table = accesses.get(name);
    if (!table) accesses.set(name, (table = new Map()));
    let field = table.get(offset);
    if (!field) {
      field = collisionField(mem.wram, name, offset);
      table.set(offset, field);
    }
    return field;
  };
  const pointer = (position) => {
    const bank = argumentByte(mem.wram, position + 1, 0),
      value = Object.defineProperties(
        {},
        {
          offset: argumentWord(mem.wram, position),
          bankWord: argumentWord(mem.wram, position + 1),
        },
      );
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (bank.get() << WORD_BITS),
    });
    return value;
  };
  state = Object.defineProperties(
    {
      action: pointer(POINTER_FIELDS.action),
      shape: pointer(POINTER_FIELDS.shape),
      movingHead: (offset) => access('movingHeads', offset).get(),
      readOwner: (offset) => access('owners', offset >>> OWNER_SHIFT).get(),
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          box = Object.defineProperties(
            {},
            Object.fromEntries(BOX_FIELDS.map((name) => [name, access(name, offset)])),
          );
          boxes.set(offset, box);
        }
        return box;
      },
      node(offset) {
        let node = nodes.get(offset);
        if (!node) {
          node = Object.defineProperties(
            {},
            { boxOffset: access('nodeBoxes', offset), next: access('nodeNext', offset) },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    {
      ...argumentWords(mem.wram, QUERY_ARGUMENTS),
      highXHighY: textPointerUpperWord(mem.wram),
      ...queryWords(mem.wram),
      player: ownedField(mem.wram, sceneRoomState, 'playerObject'),
    },
  );
  states.set(mem, state);
  return state;
}
