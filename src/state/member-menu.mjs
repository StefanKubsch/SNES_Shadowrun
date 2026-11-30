import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
// Selection and windows shared by the party, status, item and spell menus.
// Named fields use the existing independent window owner during phase 3.
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { stateField } from './named-fields.mjs';
import { runnerState } from './runners.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { windowManagerState } from './windows.mjs';
import { runnerMetadata, memberRecordAddress } from '../content/runners.mjs';
import { DP_MEMBER_RECORD, DP_MEMBER_RECORD_BANK, PAD_SELECT } from '../data/wram.mjs';
import { WORD_MASK, WORD_SIGN, WORD_BITS } from '../constants/bits.mjs';

const states = new WeakMap();
export function memberMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const field = (name, index = 0) => stateField(mem, WINDOW_TEXT_FIELDS, windowsText, name, index),
    selected = field('memberIndex'),
    raw = workspaceMemory(mem.wram),
    descriptors = { argument: scratchWord(raw, 0) };
  for (const [name, owner] of Object.entries({
    number: 'memberNumber',
    object: 'memberObject',
    health: 'memberCount',
    portrait: 'memberPortrait',
    datajack: 'memberDatajack',
    active: 'memberActive',
    itemsAtOnce: 'itemsAtOnce',
    redrawPortrait: 'portraitRedraw',
    endWord: 'dialogEnd',
    runSpell: 'spellRunsScript',
    itemClass: 'itemClass',
  }))
    descriptors[name] = field(owner);
  for (const [index, name] of ['window', 'menuWindow', 'submenuWindow', 'extraWindow'].entries())
    descriptors[name] = field('menuWindows', index);
  descriptors.runnerIndex = {
    get() {
      const value = selected.get();
      return (value & WORD_SIGN ? value - WORD_MASK - 1 : value) / 2;
    },
    set(value) {
      selected.set(value * 2);
    },
  };
  state = Object.defineProperties({ text: windowManagerState(raw) }, descriptors);
  const pressed = stateField(mem, FRONTEND_FIELDS, frontendState, 'padPressed');
  const notices = Array.from({ length: 4 }, (_, index) => field('noticeWindows', index));
  Object.defineProperties(state, {
    player: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'playerObject'),
    storyStage: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'storyStage'),
    hasNotices: { get: () => notices.some((notice) => !(notice.get() & WORD_SIGN)) },
    selectPressed: { get: () => (pressed.get() & PAD_SELECT) !== 0 },
    details: { get: () => runnerMetadata(mem, state.runnerIndex) },
    stats: {
      get: () =>
        Number.isInteger(state.runnerIndex) && state.runnerIndex >= 0 && state.runnerIndex < 13
          ? runnerState(mem, state.runnerIndex).stats
          : state.details.stats,
    },
    equipment: { get: () => runnerState(mem, (selected.get() & 0x3fff) / 2) },
    resources: { get: () => runnerState(mem, selected.get() >>> 1) },
  });
  // Write-only compatibility cursor for the golden projection and raw caller
  // fixtures. Live menus read named stats, never this serialized pointer.
  state.prepareRecord = (index, position = 0) => {
    const address = memberRecordAddress(mem, index);
    mem.write16Bank0(DP_MEMBER_RECORD, (address + position) & WORD_MASK);
    mem.write8(DP_MEMBER_RECORD_BANK, address >>> WORD_BITS);
  };
  let recordPosition = 0;
  Object.defineProperty(state, 'recordPosition', {
    get: () => recordPosition,
    set(value) {
      recordPosition = value;
      state.prepareRecord(state.runnerIndex, value);
    },
  });
  const inventory = new Map();
  state.inventoryRow = (index) => {
    let row = inventory.get(index);
    if (!row) {
      row = Object.defineProperties(
        {},
        {
          text: field('listNames', index),
          actor: field('listIndices', index),
          count: field('listValues', index),
        },
      );
      inventory.set(index, row);
    }
    return row;
  };
  states.set(mem, state);
  return state;
}
