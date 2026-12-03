// Direction queries share movement distances and turn arguments.
// The player object is the scene owner's named field.
import { movementState } from './movement.mjs';
import { ownedField } from './named-fields.mjs';
import { sceneRoomState } from './scene-room.mjs';
const states = new WeakMap();
export function objectFacingState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const movement = movementState(mem.wram),
    fields = {
      objectArgument: 'objectArgument',
      targetArgument: 'directionArgument',
      distanceX: 'distanceX',
      distanceY: 'distanceY',
      negativeX: 'negativeX',
      negativeY: 'negativeY',
    };
  state = Object.defineProperties(
    {},
    {
      ...Object.fromEntries(
        Object.entries(fields).map(([name, field]) => [
          name,
          {
            enumerable: true,
            get: () => movement[field],
            set: (value) => {
              movement[field] = value;
            },
          },
        ]),
      ),
      player: { ...ownedField(mem.wram, sceneRoomState, 'playerObject'), enumerable: false },
    },
  );
  states.set(mem, state);
  return state;
}
