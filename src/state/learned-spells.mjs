// Learned spells, their menu-name buffer and saved window. Offsets outside the
// learned list or the name buffer stop the task (eight spells and the end mark fit).
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
import { navigationState } from './menu.mjs';
const SPELL_WINDOW_ARGUMENT = 0x0e;
const states = new WeakMap();
export function learnedSpellState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    spells = new Map(),
    names = new Map();
  const field = (cache, offset, schema, owner, name) => {
    let value = cache.get(offset);
    if (!value) {
      value = indexedField(mem.wram, schema, owner, name, offset / 2);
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
        field(names, offset + 2, WINDOW_TEXT_FIELDS, windowsText, 'spellChoices').set(value),
    },
    {
      window: workspaceWord(raw, SPELL_WINDOW_ARGUMENT),
      header: ownedField(mem.wram, windowsText, 'spellChoices'),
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
