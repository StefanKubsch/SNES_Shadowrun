// Equipment display arguments share the text/window workspace. The player query
// keeps its caller-bank bus access; the selected spell uses its combat owner.
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { windowManagerState } from './windows.mjs';
import { scriptServiceState } from './script-services.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { stateField } from './named-fields.mjs';
const KIND_SCRATCH = 0x6b;
const states = new WeakMap();
export function statusDisplayState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    { text: windowManagerState(raw) },
    {
      kindIndex: scratchWord(raw, KIND_SCRATCH),
      spellName: stateField(mem, COMBAT_FIELDS, combatState, 'spellName'),
      player: { get: () => scriptServiceState(mem).player },
    },
  );
  states.set(mem, state);
  return state;
}
