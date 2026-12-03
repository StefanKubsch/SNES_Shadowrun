// Karma upgrades and menu rows share the named Jake record and window owner.
// Counts and the selected row are ordinary game values; list rows outside the
// window owner's lists stop the task.
import { sceneRoomState } from './scene-room.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { jakeState } from './jake.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
const states = new WeakMap();
export function karmaMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const window = (name, index = 0) =>
      indexedField(mem.wram, WINDOW_TEXT_FIELDS, windowsText, name, index),
    rows = new Map(),
    // The restoration service takes the player object and the amount as its first
    // two caller arguments.
    restoredObject = Object.defineProperty({}, 'value', workspaceWord(mem.wram, 0)),
    restoredAmount = Object.defineProperty({}, 'value', workspaceWord(mem.wram, 2));
  state = Object.defineProperties(
    { rowCount: 0, previousRowCount: -1, selectedRow: 0, text: windowManagerState(mem.wram) },
    {
      balance: ownedField(mem.wram, sceneRoomState, 'karma'),
      player: ownedField(mem.wram, sceneRoomState, 'playerObject'),
      balanceWindow: ownedField(mem.wram, windowsText, 'menuWindows'),
      categoryWindow: ownedField(mem.wram, windowsText, 'menuWindows', 1),
      headerWindow: ownedField(mem.wram, windowsText, 'menuWindows', 2),
      listWindow: ownedField(mem.wram, windowsText, 'menuWindows', 3),
    },
  );
  state.prepareRestoration = (amount) => {
    restoredObject.value = state.player;
    restoredAmount.value = amount;
  };
  state.row = (index) => {
    let row = rows.get(index);
    if (!row) {
      const source = window('listIndices', index);
      row = Object.defineProperties(
        {},
        {
          text: window('listNames', index),
          value: window('listValues', index),
          sourceIndex: {
            get: () => source.get() / 2,
            set(value) {
              source.set(value * 2);
            },
          },
        },
      );
      rows.set(index, row);
    }
    return row;
  };
  state.value = (upgrade) => {
    const [group, name] = upgrade.field.split('.'),
      jake = jakeState(mem);
    return name ? jake[group][name] : jake[group];
  };
  state.buy = (upgrade) => {
    const value = state.value(upgrade),
      cost = value * 8;
    if (state.balance < cost) return false;
    state.balance -= cost;
    const [group, name] = upgrade.field.split('.'),
      jake = jakeState(mem);
    if (name) jake[group][name] = value + 1;
    else jake[group] = value + 1;
    return true;
  };
  states.set(mem, state);
  return state;
}
