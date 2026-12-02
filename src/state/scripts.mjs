// Named, typed script fields over the same storage the game functions use: the
// scripts access the owners' arrays directly.
import { SCRIPT_FIELDS } from './script-fields.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

export const SCRIPT_STATE_OWNERS = Object.freeze({
  frontend: [FRONTEND_FIELDS, frontendState],
  scene: [SCENE_ROOM_FIELDS, sceneRoomState],
  combat: [COMBAT_FIELDS, combatState],
  matrix: [MATRIX_FIELDS, matrixState],
  windows: [WINDOW_TEXT_FIELDS, windowsText],
});
const states = new WeakMap();

export function scriptState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {};
  for (const [path, owner, field, index, bytes] of SCRIPT_FIELDS) {
    const table = SCRIPT_STATE_OWNERS[owner][1],
      mask = bytes === 1 ? BYTE_MASK : WORD_MASK,
      parts = path.split('.'),
      name = parts.pop();
    let parent = state;
    for (const part of parts) parent = parent[part] ??= {};
    Object.defineProperty(parent, name, {
      enumerable: true,
      get: () => table(mem.wram)[field][index] & mask,
      set(value) {
        const values = table(mem.wram)[field];
        values[index] = (values[index] & ~mask) | (value & mask);
      },
    });
  }
  states.set(mem, state);
  return state;
}
