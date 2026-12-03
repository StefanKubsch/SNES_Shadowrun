// Script queries over the named owners: buttons in the frontend owner, the player
// object in the scene owner, the glove target and the glove's screen coordinates (the
// high bytes of its fixed-point position) in the combat owner. The original reads
// whole words through its data bank, which mirrors these low workspace fields; the
// coordinate queries keep only the byte, so the neighbouring byte is never observed.
import { ownedField, ownedByte } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { combatState } from './combat.mjs';
const FIELDS = {
  held: [frontendState, 'padHeld'],
  pressed: [frontendState, 'padPressed'],
  player: [sceneRoomState, 'playerObject'],
  targetTag: [combatState, 'gloveTarget'],
  targetObject: [combatState, 'gloveObject'],
};
const states = new WeakMap();
export function scriptServiceState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {},
    {
      gloveX: ownedByte(mem.wram, combatState, 'gloveX', 0, 1),
      gloveY: ownedByte(mem.wram, combatState, 'gloveY', 0, 1),
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, [owner, field]]) => [
          name,
          ownedField(mem.wram, owner, field),
        ]),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
