// Shared party balances and resource arguments. The selected-member bus read stays
// distinct from the menu's saved selection; cost and result share the caller word.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { WINDOW_TEXT_FIELDS } from './windows-text.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
const EQUIPMENT_MEMBER_MASK = 0x3fff;
const states = new WeakMap();
export function partyResourcesState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    field = (name, index = 0) => stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, name, index);
  state = Object.defineProperties(
    {},
    {
      karma: field('karma'),
      fundsLow: field('funds'),
      fundsHigh: field('funds', 1),
      cost: scratchByte(mem.wram, 0),
      result: workspaceWord(raw, 0),
      selectedMember: {
        get: () => mem.read16(CODE_BANK_BASE + WINDOW_TEXT_FIELDS.memberIndex.base) >>> 1,
      },
      equipmentMember: {
        get: () =>
          (mem.read16(CODE_BANK_BASE + WINDOW_TEXT_FIELDS.memberIndex.base) &
            EQUIPMENT_MEMBER_MASK) /
          2,
      },
    },
  );
  states.set(mem, state);
  return state;
}
