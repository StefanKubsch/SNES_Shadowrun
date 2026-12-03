import { workspaceByte } from './workspace-words.mjs';
import { soundState } from './sound.mjs';
// Shared hit result, harmless-hit count, player stun and sound/window arguments.
// Scratch views preserve the remaining native caller byte/word aliases.
import * as W from '../data/wram.mjs';
import { combatState } from './combat.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
import { objectWork } from './object-work.mjs';
import { windowManagerState } from './windows.mjs';
export const DAMAGE_FLAGS = Object.freeze({
  damageable: W.OBJECT_DAMAGEABLE,
  hittable: W.OBJECT_HITTABLE,
});
const HIT_SLOTS = { result: 0xb4, shooter: 0xb7 };
const states = new WeakMap();
export function hitState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {};
  Object.assign(descriptors, scratchSlotFields(wram, HIT_SLOTS));
  descriptors.argument = ownedField(wram, objectWork, 'kind');
  descriptors.damageLow = workspaceByte(wram, 0);
  descriptors.harmlessHits = ownedField(wram, combatState, 'harmlessHits');
  descriptors.frames = ownedField(wram, combatState, 'hitFrames');
  descriptors.karma = ownedField(wram, sceneRoomState, 'karma');
  descriptors.player = ownedField(wram, sceneRoomState, 'playerObject');
  state = Object.defineProperties(
    {
      windows: windowManagerState(wram),
      sound: soundState(wram),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
