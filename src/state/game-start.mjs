// New-game fields share the saved owners. Clears retain ascending byte writes;
// the startup choice and the two initial topic bytes keep their caller aliases.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { combatState } from './combat.mjs';
import { ownedField } from './named-fields.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { clearScriptVariableWords } from './saved-script-variables.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { frontendState } from './frontend.mjs';
export const STARTUP_MUSIC_OPTIONS = 3,
  STOPPED_STARTUP_TIMER = 0xffff;
const states = new WeakMap();
export function gameStartupState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {
      // The new game clears the funds (two words) and the karma.
      resources: Object.defineProperties(
        {},
        {
          karma: ownedField(wram, sceneRoomState, 'karma'),
          fundsLow: ownedField(wram, sceneRoomState, 'funds'),
          fundsHigh: ownedField(wram, sceneRoomState, 'funds', 1),
        },
      ),
      room: roomTransitionState(wram),
      clearFirstSpell() {
        sceneRoomState(wram).spells[0] = 0;
      },
      clearScriptVariables(count) {
        clearScriptVariableWords(wram, count);
      },
    },
    {
      choice: workspaceWord(wram, 0),
      musicOptions: ownedField(wram, frontendState, 'options'),
      timer: ownedField(wram, sceneRoomState, 'timer'),
      topicsStart: workspaceWord(wram, SCENE_ROOM_FIELDS.topics.base),
      selectedSpellScript: ownedField(wram, combatState, 'spellScript'),
      selectedSpellName: ownedField(wram, combatState, 'spellName'),
    },
  );
  states.set(wram, state);
  return state;
}
