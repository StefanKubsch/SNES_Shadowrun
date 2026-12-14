import { PALETTE_BUFFER_OWNER as paletteOwner } from '../platform/palette-buffers.mjs';
import { audioWork } from './audio-work.mjs';
import { soundState } from './sound.mjs';
// Fight lifecycle and list state over the shared combat/scene owners. List offsets
// are byte offsets. The original appends without a capacity check: entries past the
// twelve list words continue on the fight, option and scene words laid out after it.
import * as W from '../data/wram.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { windowManagerState } from './windows.mjs';
import { noticeState } from './notices.mjs';
export const FIGHT_MUSIC_MODE = W.MUSIC_FIGHT;
export const TARGET_FLAGS = Object.freeze({
  onScreen: W.OBJECT_ON_SCREEN,
  excluded: W.OBJECT_NO_TARGET,
});
const combat = (name) => [combatState, COMBAT_FIELDS, name],
  scene = (name) => [sceneRoomState, SCENE_ROOM_FIELDS, name],
  palette = (name) => [paletteOwner.table, paletteOwner.schema, name];
const FIGHT_LIST_SEGMENTS = [
  combat('fightObjects'),
  combat('fightMusic'),
  combat('fightKarma'),
  combat('firstRemoval'),
  combat('fightUnread'),
  combat('spellTarget'),
  combat('harmlessHits'),
  [frontendState, FRONTEND_FIELDS, 'options'],
  scene('reload'),
  scene('exit'),
  palette('colourRequest'),
  palette('colourPhase'),
];
const states = new WeakMap();
export function fightState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const field = (name) => ownedField(mem.wram, combatState, name),
    options = ownedField(mem.wram, frontendState, 'options'),
    entries = new Map();
  state = Object.defineProperties(
    {
      windows: windowManagerState(mem.wram),
      notices: noticeState(mem.wram),
      sound: soundState(mem.wram),
    },
    {
      lastIndex: field('fightIndex'),
      musicBefore: field('fightMusic'),
      karmaAtStart: field('fightKarma'),
      firstRemoval: field('firstRemoval'),
      karma: ownedField(mem.wram, sceneRoomState, 'karma'),
      currentMusic: ownedField(mem.wram, audioWork, 'music'),
      musicEnabled: { get: () => (options.get() & W.OPTION_MUSIC) !== 0 },
      restoreMusic: { get: () => (options.get() & W.OPTION_MUSIC_RESTORE) !== 0 },
    },
  );
  const entry = (offset) => {
    let field = entries.get(offset);
    if (!field) {
      field = continuedWord(mem.wram, FIGHT_LIST_SEGMENTS, offset);
      entries.set(offset, field);
    }
    return field;
  };
  state.readObject = (offset) => entry(offset).get();
  state.writeObject = (offset, object) => entry(offset).set(object);
  states.set(mem, state);
  return state;
}
