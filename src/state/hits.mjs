import { soundState } from './sound.mjs';
// Shared hit result, harmless-hit count, player stun and sound/window arguments.
// Scratch views preserve the remaining native caller byte/word aliases.
import * as W from '../data/wram.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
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
  descriptors.argument = stateField(raw, OBJECT_WORK_FIELDS, objectWork, 'kind');
  descriptors.damageLow = scratchByte(mem.wram, 0);
  descriptors.harmlessHits = stateField(mem, COMBAT_FIELDS, combatState, 'harmlessHits');
  descriptors.frames = stateField(mem, COMBAT_FIELDS, combatState, 'hitFrames');
  descriptors.karma = stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'karma');
  descriptors.player = stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'playerObject');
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
