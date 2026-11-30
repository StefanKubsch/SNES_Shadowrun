// Restore all runners and retain the cursor plus the last doubled magic byte.
import { restoreRunners } from '../game/runner-state.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
export function restoreRunnersBody(h) {
  const { mem } = h.a,
    state = runnerLifecycleState(mem.wram),
    { record, doubleMagic } = restoreRunners(mem);
  state.resourcePointer = record & WORD_MASK;
  state.resourceBank = record >>> WORD_BITS;
  if (doubleMagic !== undefined) state.refillDoubleMagic = doubleMagic;
}
