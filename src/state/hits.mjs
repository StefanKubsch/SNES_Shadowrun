import { objectCreationState } from './object-creation.mjs';
// Shared hit result, harmless-hit count, player stun and creation/audio arguments.
// Scratch views preserve byte/word aliases while the creation adapter is migrated.
import * as W from '../data/wram.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory, scratchWord, scratchByte } from './workspace.mjs';
import { windowManagerState } from './windows.mjs';
export const DAMAGE_FLAGS = Object.freeze({
  damageable: W.OBJECT_DAMAGEABLE,
  hittable: W.OBJECT_HITTABLE,
});
const HIT_SCRATCH = { result: 0xb4, shooter: 0xb7, argument: 0 };
const states = new WeakMap();
export function hitState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    descriptors = {};
  for (const [name, at] of Object.entries(HIT_SCRATCH)) descriptors[name] = scratchWord(raw, at);
  descriptors.damageLow = scratchByte(mem.wram, 0);
  descriptors.harmlessHits = stateField(mem, COMBAT_FIELDS, combatState, 'harmlessHits');
  descriptors.frames = stateField(mem, COMBAT_FIELDS, combatState, 'hitFrames');
  descriptors.karma = stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'karma');
  descriptors.player = stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'playerObject');
  const rawFields = (fields) =>
    Object.defineProperties(
      {},
      Object.fromEntries(Object.entries(fields).map(([name, at]) => [name, scratchWord(raw, at)])),
    );
  state = Object.defineProperties(
    {
      windows: windowManagerState(mem),
      creation: objectCreationState(mem.wram),
      sound: rawFields({
        effect: W.DP_SOUND_EFFECT,
        level: W.DP_SOUND_LEVEL,
        voices: W.DP_SOUND_VOICE,
      }),
    },
    descriptors,
  );
  states.set(mem, state);
  return state;
}
