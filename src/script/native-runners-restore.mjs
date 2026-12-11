// Restore all runners; the last doubled magic byte lands in the action window's low byte.
import { restoreRunners } from '../game/runner-state.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
export function restoreRunnersBody(h) {
  const doubleMagic = restoreRunners(h.a.mem);
  if (doubleMagic !== undefined) runnerLifecycleState(h.a.mem.wram).refillDoubleMagic = doubleMagic;
}
