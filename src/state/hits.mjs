import { soundState } from './sound.mjs';
// Shared hit result, harmless-hit count, player stun and sound/window arguments.
// Scratch views preserve the remaining native caller byte/word aliases.
import * as W from '../data/wram.mjs';
import { combatState } from './combat.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
import { objectWork } from './object-work.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { windowManagerState } from './windows.mjs';
export const DAMAGE_FLAGS = Object.freeze({
  damageable: W.OBJECT_DAMAGEABLE,
  hittable: W.OBJECT_HITTABLE,
});
const HIT_SLOTS = { result: 0xb4, shooter: 0xb7 };
const states = new WeakMap();
export function hitState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    descriptors = {};
  Object.assign(descriptors, scratchSlotFields(raw, HIT_SLOTS));
  descriptors.argument = ownedField(mem.wram, objectWork, 'kind');
  descriptors.damageLow = scratchByte(mem.wram, 0);
  descriptors.harmlessHits = ownedField(mem.wram, combatState, 'harmlessHits');
  descriptors.frames = ownedField(mem.wram, combatState, 'hitFrames');
  descriptors.karma = ownedField(mem.wram, sceneRoomState, 'karma');
  descriptors.player = ownedField(mem.wram, sceneRoomState, 'playerObject');
  state = Object.defineProperties(
    {
      windows: windowManagerState(mem),
      sound: soundState(mem.wram),
    },
    descriptors,
  );
  states.set(mem, state);
  return state;
}
