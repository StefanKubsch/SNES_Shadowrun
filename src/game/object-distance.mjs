// The larger wrapped axis distance in coarse position units.
import { objectFacingState } from '../state/object-facing.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

const QUARTER_SHIFT = 2;

// The magnitude of a 16-bit difference as the original forms it.
function magnitude(mem, field, object, other) {
  const difference = (objectWord(mem, field, object) - objectWord(mem, field, other)) & WORD_MASK;
  return difference & WORD_SIGN ? -difference & WORD_MASK : difference;
}

export const objectDistance = (mem, object, other) =>
  Math.max(magnitude(mem, 'x', object, other), magnitude(mem, 'y', object, other)) >>>
  QUARTER_SHIFT;
export const distanceToPlayer = (mem, object) =>
  objectDistance(mem, object, objectFacingState(mem).player);
