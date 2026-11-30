// Raise member health and publish the resulting record cursor and maximum.
import { raiseStateCount } from '../game/runner-state.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
export function raiseStateCountBody(h) {
  const { mem } = h.a,
    state = runnerLifecycleState(mem.wram),
    { record, max } = raiseStateCount(mem, state.objectArgument, state.amount);
  state.resourcePointer = record & WORD_MASK;
  state.resourceBank = record >>> WORD_BITS;
  state.resourceMaximum = max;
}
