import { workspaceWord } from './workspace-words.mjs';
// Action-box query workspace and reads through the original long memory interface.
// Out-of-span box/node/owner reads can reach the bus and must not become raw RAM reads.
import { COLLISION_FIELDS, collisionTable } from './collision.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';

import { WRAM_BASE } from '../constants/memory-map.mjs';
import { LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
const QUERY_FIELDS = {
  objectArgument: 0,
  directionArgument: 2,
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
  highXHighY: 0x35,
  lowXLowY: 0x38,
  height: 0x3b,
  movedObject: 0x3e,
};
const POINTER_FIELDS = { action: 0, shape: 4 },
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
      const layout = COLLISION_FIELDS[name],
        index = offset / layout.stride;
      field = Number.isInteger(index)
        ? stateField(mem, COLLISION_FIELDS, collisionTable, name, index)
        : {
            enumerable: true,
            get: () => mem.read16((WRAM_BASE + layout.base + offset) & LONG_MASK),
          };
      table.set(offset, field);
    }
    return field;
  };
  const pointer = (at) => {
    const value = Object.defineProperties(
      {},
      { offset: workspaceWord(mem, at), bankWord: workspaceWord(mem, at + 2) },
    );
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (mem.read8(at + 2) << WORD_BITS),
    });
    return value;
  };
  state = Object.defineProperties(
    {
      action: pointer(POINTER_FIELDS.action),
      shape: pointer(POINTER_FIELDS.shape),
      movingHead: (offset) => access('movingHeads', offset).get(),
      readOwner: (offset) =>
        mem.read16(
          (WRAM_BASE + COLLISION_FIELDS.owners.base + (offset >>> OWNER_SHIFT)) & LONG_MASK,
        ),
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
      ...Object.fromEntries(
        Object.entries(QUERY_FIELDS).map(([name, at]) => [name, workspaceWord(mem, at)]),
      ),
      player: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'playerObject'),
    },
  );
  states.set(mem, state);
  return state;
}
