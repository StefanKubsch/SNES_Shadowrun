// Movement collision reads retain unwrapped state access and the owner bound guard.
// This differs from action queries through the long bus and moving-grid byte wrap.
import * as W from '../data/wram.mjs';
import { readStateWord } from './objects.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const MOTION_COLLISION = Object.freeze({
  coordinateMask: W.CELL_COORDINATE_MASK,
  classMask: W.OBJECT_CLASS_MASK,
});
const BOX_FIELDS = {
  x0: W.COLLISION_BOX_X0,
  x1: W.COLLISION_BOX_X1,
  y0: W.COLLISION_BOX_Y0,
  y1: W.COLLISION_BOX_Y1,
  bottom: W.COLLISION_BOX_BOTTOM,
  top: W.COLLISION_BOX_TOP,
};
const MEMORY_BASE = 0x7e0000,
  MEMORY_BYTES = 0x20000,
  OWNER_SHIFT = 2;
const states = new WeakMap();
export function motionCollisionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const read = (at) => readStateWord(wram, at),
    boxes = new Map(),
    nodes = new Map();
  const field = (at) => ({ enumerable: true, get: () => read(at) });
  state = Object.defineProperties(
    {
      staticHead: (offset) => read(W.STATIC_CELL_HEADS + offset),
      movingHead: (offset) => read(W.COLLISION_CELL_HEADS + offset),
      owner(offset) {
        const at = W.COLLISION_BOX_OBJECT - MEMORY_BASE + (offset >>> OWNER_SHIFT);
        if (at + 1 >= MEMORY_BYTES) taskStop('collision_box_required', { box: offset });
        return read(at);
      },
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          box = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(BOX_FIELDS).map(([name, base]) => [name, field(base + offset)]),
            ),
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
            {
              boxOffset: field(W.COLLISION_NODE_BOX + offset),
              next: field(W.COLLISION_NODE_NEXT + offset),
            },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    { player: field(W.PLAYER_OBJECT) },
  );
  states.set(wram, state);
  return state;
}
