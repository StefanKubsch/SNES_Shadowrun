// Pending frame transfers over platform mailboxes and shared game fields.
import { ownedField, ownedByte } from './named-fields.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { combatState } from './combat.mjs';
// Upload requests and their sizes in their owners: [owner, field, index].
const OWNED = {
  mapHeld: [cameraMaps, 'uploadHeld'],
  gloveKind: [combatState, 'gloveKind'],
  glovePicture: [combatState, 'gloveLimitKind'],
};
const states = new WeakMap();
export function frameJobsState(wram) {
  let state = states.get(wram);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      ...Object.fromEntries(
        Object.entries(OWNED).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      // The glove's screen coordinates are the high bytes of its fixed-point position.
      gloveX: ownedByte(wram, combatState, 'gloveX', 0, 1),
      gloveY: ownedByte(wram, combatState, 'gloveY', 0, 1),
    },
  );
  states.set(wram, state);
  return state;
}
