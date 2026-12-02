// New-game fields share the saved owners. Clears retain ascending byte writes;
// the startup choice and the two initial topic bytes keep their caller aliases.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { savedScriptVariables } from './saved-script-variables.mjs';
import { partyResourcesState } from './party-resources.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
export const STARTUP_MUSIC_OPTIONS = 3,
  STOPPED_STARTUP_TIMER = 0xffff;
const states = new WeakMap();
export function gameStartupState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      resources: partyResourcesState(raw),
      room: roomTransitionState(wram),
      clearFirstSpell() {
        raw.write16Bank0(SCENE_ROOM_FIELDS.spells.base, 0);
      },
      clearScriptVariables(count) {
        savedScriptVariables(raw).clearWords(count);
      },
    },
    {
      choice: workspaceWord(raw, 0),
      musicOptions: stateField(raw, FRONTEND_FIELDS, frontendState, 'options'),
      timer: stateField(raw, SCENE_ROOM_FIELDS, sceneRoomState, 'timer'),
      topicsStart: workspaceWord(raw, SCENE_ROOM_FIELDS.topics.base),
      selectedSpellScript: stateField(raw, COMBAT_FIELDS, combatState, 'spellScript'),
      selectedSpellName: stateField(raw, COMBAT_FIELDS, combatState, 'spellName'),
    },
  );
  states.set(wram, state);
  return state;
}
