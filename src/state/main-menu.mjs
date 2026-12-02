// Main/save menu caller fields share window and sound arguments. Saved window
// and timer accesses retain their actual code-bank bus path.
import { WINDOW_TEXT_FIELDS } from './windows-text.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { windowManagerState } from './windows.mjs';
import { hitState } from './hits.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
const FIELDS = { argument: 0, value: 2, row: 4, visibleRows: 6, list: 8, listBank: 0x0a };
const DIAGNOSTIC_BYTES = { first: 0x11, low: 0x14, high: 0x15 };
const SAVE_SLOT = 0x0e;
const states = new WeakMap(),
  diagnostics = new WeakMap();
export function mainMenuState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    windowAddress = CODE_BANK_BASE + WINDOW_TEXT_FIELDS.mainWindow.base;
  state = Object.defineProperties(
    {
      opening: windowManagerState(raw).opening,
      sound: hitState(mem).sound,
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      window: {
        get: () => mem.read16(windowAddress),
        set(value) {
          mem.write16(windowAddress, value);
        },
      },
      timer: { get: () => mem.read16(CODE_BANK_BASE + SCENE_ROOM_FIELDS.timer.base) },
    },
  );
  states.set(mem, state);
  return state;
}
export function saveDiagnosticsState(wram) {
  let state = diagnostics.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {},
    {
      slot: workspaceWord(raw, SAVE_SLOT),
      ...Object.fromEntries(
        Object.entries(DIAGNOSTIC_BYTES).map(([name, at]) => [name, scratchByte(wram, at)]),
      ),
    },
  );
  diagnostics.set(wram, state);
  return state;
}
