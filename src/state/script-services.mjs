// Script queries share named field definitions and retain full bus-word reads.
import { FRONTEND_FIELDS } from './frontend.mjs';
import { SCENE_ROOM_FIELDS } from './scene-room.mjs';
import { COMBAT_FIELDS } from './combat.mjs';
import { readGloveScreenWord } from './frame-jobs.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
const FIELDS = {
  held: FRONTEND_FIELDS.padHeld.base,
  pressed: FRONTEND_FIELDS.padPressed.base,
  player: SCENE_ROOM_FIELDS.playerObject.base,
  targetTag: COMBAT_FIELDS.gloveTarget.base,
  targetObject: COMBAT_FIELDS.gloveObject.base,
};
const states = new WeakMap();
export function scriptServiceState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      gloveX: { enumerable: true, get: () => readGloveScreenWord(mem, 'gloveX') },
      gloveY: { enumerable: true, get: () => readGloveScreenWord(mem, 'gloveY') },
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [
          name,
          {
            enumerable: true,
            get: () => dataBankWord(mem, at),
          },
        ]),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
