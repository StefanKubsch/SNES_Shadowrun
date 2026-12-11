// The saved fields of the existing scene and party owners. The serializer addresses
// these fields by name and reads and restores the owners' arrays directly.
import { sceneRoomState } from './scene-room.mjs';
import { combatState } from './combat.mjs';

const OWNERS = Object.freeze({ scene: sceneRoomState, combat: combatState });
export function savedGameState(mem) {
  const { wram } = mem;
  return {
    get: (owner, field, index) => OWNERS[owner](wram)[field][index],
    set(owner, field, index, value) {
      OWNERS[owner](wram)[field][index] = value;
    },
  };
}
