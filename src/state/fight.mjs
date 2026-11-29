// Fight lifecycle and list state over the shared combat/scene owners. List offsets
// retain their caller bridge; overflow entries preserve the original low-bank alias.
import * as W from '../data/wram.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { windowManagerState } from './windows.mjs';
import { noticeState } from './notices.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
export const FIGHT_MUSIC_MODE = W.MUSIC_FIGHT;
export const TARGET_FLAGS = Object.freeze({
  onScreen: W.OBJECT_ON_SCREEN,
  excluded: W.OBJECT_NO_TARGET,
});
const states = new WeakMap();
export function fightState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    field = (name) => stateField(mem, COMBAT_FIELDS, combatState, name),
    options = stateField(mem, FRONTEND_FIELDS, frontendState, 'options'),
    entries = new Map();
  state = Object.defineProperties(
    {
      windows: windowManagerState(mem),
      notices: noticeState(mem),
      sound: Object.defineProperties(
        {},
        {
          effect: scratchWord(raw, W.DP_SOUND_EFFECT),
          level: scratchWord(raw, W.DP_SOUND_LEVEL),
          voices: scratchWord(raw, W.DP_SOUND_VOICE),
        },
      ),
    },
    {
      lastIndex: field('fightIndex'),
      musicBefore: field('fightMusic'),
      karmaAtStart: field('fightKarma'),
      firstRemoval: field('firstRemoval'),
      karma: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'karma'),
      currentMusic: scratchWord(raw, W.MUSIC),
      musicEnabled: { get: () => (options.get() & W.OPTION_MUSIC) !== 0 },
      restoreMusic: { get: () => (options.get() & W.OPTION_MUSIC_RESTORE) !== 0 },
    },
  );
  const entry = (offset) => {
    let field = entries.get(offset);
    if (!field) {
      field = stateField(
        mem,
        COMBAT_FIELDS,
        combatState,
        'fightObjects',
        offset / 2,
        CODE_BANK_BASE,
      );
      entries.set(offset, field);
    }
    return field;
  };
  state.readObject = (offset) => entry(offset).get();
  state.writeObject = (offset, object) => entry(offset).set(object);
  states.set(mem, state);
  return state;
}
