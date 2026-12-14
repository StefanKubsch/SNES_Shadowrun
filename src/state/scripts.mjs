import { PALETTE_BUFFER_OWNER as paletteOwner } from '../platform/palette-buffers.mjs';
import { screenEffectRequests } from '../platform/colour-requests.mjs';
// Script fields and screen-effect requests over the shared owners.
import { STATE_LAYOUT } from './state-layout.mjs';
import { SCRIPT_FIELDS } from './script-fields.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

// Each owner: its schema (shape), its table and its layout (state-layout.mjs), which only
// the decompiler and its fixtures use to map original operands to named fields.
export const SCRIPT_STATE_OWNERS = Object.freeze({
  palette: [paletteOwner.schema, paletteOwner.table, paletteOwner.layout],
  frontend: [FRONTEND_FIELDS, frontendState, STATE_LAYOUT.frontend],
  scene: [SCENE_ROOM_FIELDS, sceneRoomState, STATE_LAYOUT.sceneRoom],
  combat: [COMBAT_FIELDS, combatState, STATE_LAYOUT.combat],
  matrix: [MATRIX_FIELDS, matrixState, STATE_LAYOUT.matrix],
  windows: [WINDOW_TEXT_FIELDS, windowsText, STATE_LAYOUT.windowsText],
});
const states = new WeakMap();

export function scriptState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = { screen: Object.create(screenEffectRequests) };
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
