// Learned spells, their menu-name buffer and saved window. The learned list uses
// full storage; name writes keep low-bank carry and overflow aliases.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
import { navigationState } from './menu.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
const SPELL_WINDOW_ARGUMENT = 0x0e;
const states = new WeakMap();
export function learnedSpellState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    spells = new Map(),
    names = new Map();
  const field = (cache, offset, schema, owner, name, bank) => {
    let value = cache.get(offset);
    if (!value) {
      value = stateField(mem, schema, owner, name, offset / 2, bank);
      cache.set(offset, value);
    }
    return value;
  };
  state = Object.defineProperties(
    {
      windows: windowManagerState(mem),
      readSpell: (offset) =>
        field(spells, offset, SCENE_ROOM_FIELDS, sceneRoomState, 'spells').get(),
      writeSpell: (offset, value) =>
        field(spells, offset, SCENE_ROOM_FIELDS, sceneRoomState, 'spells').set(value),
      writeName: (offset, value) =>
        field(
          names,
          offset + 2,
          WINDOW_TEXT_FIELDS,
          windowsText,
          'spellChoices',
          CODE_BANK_BASE,
        ).set(value),
    },
    {
      window: workspaceWord(raw, SPELL_WINDOW_ARGUMENT),
      header: stateField(mem, WINDOW_TEXT_FIELDS, windowsText, 'spellChoices', 0, CODE_BANK_BASE),
    },
  );
  state.configureChoice = (a, column, visibleRows) =>
    navigationState(a).configure({
      window: state.windows.windowArgument,
      column,
      row: 0,
      visibleRows,
      storage: 'spell',
    });
  states.set(mem, state);
  return state;
}
