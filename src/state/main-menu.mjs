// Main/save menu caller fields share window and sound arguments. The main menu
// window and the play timer are named owner fields (step 279).
import { windowsText } from './windows-text.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { windowManagerState } from './windows.mjs';
import { hitState } from './hits.mjs';
import { argumentWords, objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
// The caller arguments by position. The save diagnostics keep the slot in the scratch
// slot at 0E and read the object work pointer offset's low byte (11) and the two bytes
// of the tile count (14, 15).
const ARGUMENTS = { argument: 0, value: 1, row: 2, visibleRows: 3, list: 4, listBank: 5 };
const DIAGNOSTIC_BYTES = {
  first: ['pointerOffset', 0],
  low: ['tileCount', 0],
  high: ['tileCount', 1],
};
const SAVE_SLOT = 0x0e;
const states = new WeakMap(),
  diagnostics = new WeakMap();
export function mainMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      opening: windowManagerState(mem.wram).opening,
      sound: hitState(mem.wram).sound,
    },
    {
      ...argumentWords(mem.wram, ARGUMENTS),
      window: ownedField(mem.wram, windowsText, 'mainWindow'),
      timer: ownedField(mem.wram, sceneRoomState, 'timer'),
    },
  );
  states.set(mem, state);
  return state;
}
export function saveDiagnosticsState(wram) {
  let state = diagnostics.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      slot: scratchSlotField(wram, SAVE_SLOT),
      ...Object.fromEntries(
        Object.entries(DIAGNOSTIC_BYTES).map(([name, [field, byte]]) => [
          name,
          ownedByte(wram, objectWork, field, 0, byte),
        ]),
      ),
    },
  );
  diagnostics.set(wram, state);
  return state;
}
