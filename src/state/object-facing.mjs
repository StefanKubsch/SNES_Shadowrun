// Direction queries share movement distances and turn arguments.
// Player reads retain the original code-bank access through the actual memory bus.
import { movementState } from './movement.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { PLAYER_OBJECT } from '../data/wram.mjs';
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
      player: { get: () => dataBankWord(mem, PLAYER_OBJECT) },
    },
  );
  states.set(mem, state);
  return state;
}
