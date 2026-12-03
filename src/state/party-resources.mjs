// Shared party balances and resource arguments. The selected-member bus read stays
// distinct from the menu's saved selection; cost and result share the caller word.
import { sceneRoomState } from './scene-room.mjs';
import { WINDOW_TEXT_FIELDS } from './windows-text.mjs';
import { ownedField } from './named-fields.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
const EQUIPMENT_MEMBER_MASK = 0x3fff;
const states = new WeakMap(),
  funds = new WeakMap();
// The party's funds as two words of the scene owner, over the state store.
export function partyFundsState(wram) {
  let state = funds.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      fundsLow: ownedField(wram, sceneRoomState, 'funds'),
      fundsHigh: ownedField(wram, sceneRoomState, 'funds', 1),
    },
  );
  funds.set(wram, state);
  return state;
}
export function partyResourcesState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      karma: ownedField(mem.wram, sceneRoomState, 'karma'),
      fundsLow: ownedField(mem.wram, sceneRoomState, 'funds'),
      fundsHigh: ownedField(mem.wram, sceneRoomState, 'funds', 1),
      cost: workspaceByte(mem.wram, 0),
      result: workspaceWord(mem.wram, 0),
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
