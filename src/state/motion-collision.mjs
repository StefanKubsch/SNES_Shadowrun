// Movement collision reads over the collision owner. Cell, box, node and owner
// offsets are bounded over all rooms (collision.mjs, collisionField); an offset
// outside a field stops the task.
import * as W from '../data/wram.mjs';
import { collisionField } from './collision.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
export const MOTION_COLLISION = Object.freeze({
  coordinateMask: W.CELL_COORDINATE_MASK,
  classMask: W.OBJECT_CLASS_MASK,
});
const BOX_FIELDS = ['x0', 'x1', 'y0', 'y1', 'bottom', 'top'],
  OWNER_SHIFT = 2;
const states = new WeakMap();
export function motionCollisionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const read = (name, offset) => collisionField(wram, name, offset).get(),
    boxes = new Map(),
    nodes = new Map();
  const field = (name, offset) => {
    const { get } = collisionField(wram, name, offset);
    return { enumerable: true, get };
  };
  state = Object.defineProperties(
    {
      staticHead: (offset) => read('staticHeads', offset),
      movingHead: (offset) => read('movingHeads', offset),
      owner: (offset) => read('owners', offset >>> OWNER_SHIFT),
      box(offset) {
        let box = boxes.get(offset);
        if (!box) {
          box = Object.defineProperties(
            {},
            Object.fromEntries(BOX_FIELDS.map((name) => [name, field(name, offset)])),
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
            { boxOffset: field('nodeBoxes', offset), next: field('nodeNext', offset) },
          );
          nodes.set(offset, node);
        }
        return node;
      },
    },
    { player: { ...ownedField(wram, sceneRoomState, 'playerObject'), set: undefined } },
  );
  states.set(wram, state);
  return state;
}
