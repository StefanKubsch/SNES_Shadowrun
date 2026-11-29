// Turn towards another object or the player using shared named direction state.
import { turnObject } from './object-turn.mjs';
import { objectFacingState } from '../state/object-facing.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

const PLUS_Y = 0,
  PLUS_X_PLUS_Y = 1,
  PLUS_X = 2,
  PLUS_X_MINUS_Y = 3,
  MINUS_Y = 4,
  MINUS_X_MINUS_Y = 5,
  MINUS_X = 6,
  MINUS_X_PLUS_Y = 7;
const NO_TARGET = 0xff;

// Measure both wrapped axes before choosing the dominant axis or diagonal.
function directionTowards(mem, object, target) {
  const state = objectFacingState(mem),
    axis = (field, minus, distance) => {
      const difference =
          (objectWord(mem, field, target) - objectWord(mem, field, object)) & WORD_MASK,
        negative = (difference & WORD_SIGN) !== 0;
      state[minus] = negative ? difference : 0;
      state[distance] = negative ? -difference & WORD_MASK : difference;
    };
  state.negativeX = 0;
  state.negativeY = 0;
  axis('x', 'negativeX', 'distanceX');
  axis('y', 'negativeY', 'distanceY');
  const distanceX = state.distanceX,
    distanceY = state.distanceY,
    minusX = state.negativeX !== 0,
    minusY = state.negativeY !== 0;
  if (distanceY >>> 1 >= distanceX) return minusY ? MINUS_Y : PLUS_Y;
  if (distanceX >>> 1 >= distanceY) return minusX ? MINUS_X : PLUS_X;
  if (minusX) return minusY ? MINUS_X_MINUS_Y : MINUS_X_PLUS_Y;
  return minusY ? PLUS_X_MINUS_Y : PLUS_X_PLUS_Y;
}
const directionToPlayer = (mem) =>
  directionTowards(mem, objectFacingState(mem).objectArgument, objectFacingState(mem).player);
function turnCall(mem, direction) {
  objectFacingState(mem).targetArgument = direction;
  turnObject(mem, mem.wram);
}

// A target whose low byte is the missing-object marker leaves the state untouched.
export function turnTowardsObject(mem) {
  const state = objectFacingState(mem),
    target = state.targetArgument;
  if ((target & BYTE_MASK) === NO_TARGET) return;
  turnCall(mem, directionTowards(mem, state.objectArgument, target));
}
export function turnTowardsPlayer(mem) {
  turnCall(mem, directionToPlayer(mem));
}
// Return the player-facing direction through the caller argument.
export function getDirectionToPlayer(mem) {
  objectFacingState(mem).objectArgument = directionToPlayer(mem);
}
