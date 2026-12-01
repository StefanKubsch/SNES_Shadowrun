// Equipment display arguments share the text/window workspace. The player query
// keeps its caller-bank bus access; the selected spell uses its combat owner.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { windowManagerState } from './windows.mjs';
import { scriptServiceState } from './script-services.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { stateField } from './named-fields.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { objectWord } from './objects.mjs';
import { STATE_COUNT } from '../data/actors.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
const KIND_SCRATCH = 0x6b;
const ARGUMENTS = {
  argument: 0,
  value: 2,
  high: 4,
  visibleRows: 6,
  maximumMagic: 8,
  list: 8,
  listBank: 0x0a,
};
const states = new WeakMap();
export function statusDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    {
      text: windowManagerState(raw),
      opening: windowManagerState(raw).opening,
      readHealth(object) {
        const record = objectWord(mem, 'record', object);
        return mem.read16((WRAM_BASE + STATE_COUNT + record) & LONG_MASK) & BYTE_MASK;
      },
    },
    {
      ...Object.fromEntries(
        Object.entries(ARGUMENTS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      kindIndex: workspaceWord(raw, KIND_SCRATCH),
      spellName: stateField(raw, COMBAT_FIELDS, combatState, 'spellName'),
      player: { get: () => scriptServiceState(mem).player },
      targetTag: { get: () => scriptServiceState(mem).targetTag },
      targetObject: { get: () => scriptServiceState(mem).targetObject },
      // These status reads deliberately retain word-wide bus access, even when
      // the saved state has an independent owner.
      karma: { get: () => mem.read16(WRAM_BASE + SCENE_ROOM_FIELDS.karma.base) },
      fundsLow: { get: () => mem.read16(WRAM_BASE + SCENE_ROOM_FIELDS.funds.base) },
      fundsHigh: { get: () => mem.read16(WRAM_BASE + SCENE_ROOM_FIELDS.funds.base + 2) },
    },
  );
  states.set(mem, state);
  return state;
}
