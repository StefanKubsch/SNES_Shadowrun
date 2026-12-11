import { FIRST_ARGUMENT, finishLeaf, leafArgument } from '../system/native-leaf-support.mjs';
import { bobObject as bob } from '../game/object-bob.mjs';
// Script adapters for one bob step; the phase constants are shared with game motion.
export {
  PHASE_MASK,
  WAVE_WORD_INDEX_MASK,
  QUARTER_PHASE,
  HALF_PHASE,
} from '../game/object-bob.mjs';
// 80:D714: bob the object (first argument) by the first bob phase.
export const bobObject = (a) => {
  bob(a.mem, leafArgument(a, FIRST_ARGUMENT), false);
  return finishLeaf(a);
};
// 80:D73B: bob the object (first argument) by the second bob phase, half a period later.
export const bobSecondObject = (a) => {
  bob(a.mem, leafArgument(a, FIRST_ARGUMENT), true);
  return finishLeaf(a);
};
