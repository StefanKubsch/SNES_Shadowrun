// Shared party balances and resource arguments. The selected member is the window
// owner's member index (a word index); the equipment view masks its two top bits as
// the original does. Cost and result share the caller word.
import { sceneRoomState } from './scene-room.mjs';
import { windowsText } from './windows-text.mjs';
import { ownedField } from './named-fields.mjs';
import { argumentByte, argumentWord } from './object-work.mjs';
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
  const memberIndex = ownedField(mem.wram, windowsText, 'memberIndex');
  state = Object.defineProperties(
    {},
    {
      karma: ownedField(mem.wram, sceneRoomState, 'karma'),
      fundsLow: ownedField(mem.wram, sceneRoomState, 'funds'),
      fundsHigh: ownedField(mem.wram, sceneRoomState, 'funds', 1),
      cost: argumentByte(mem.wram, 0, 0),
      result: argumentWord(mem.wram, 0),
      selectedMember: {
        get: () => memberIndex.get() >>> 1,
      },
      equipmentMember: {
        get: () => (memberIndex.get() & EQUIPMENT_MEMBER_MASK) / 2,
      },
    },
  );
  states.set(mem, state);
  return state;
}
