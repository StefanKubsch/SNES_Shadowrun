// Raise member health and publish the resulting maximum.
import { raiseStateCount } from '../game/runner-state.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
export function raiseStateCountBody(h) {
  const state = runnerLifecycleState(h.a.mem.wram);
  state.resourceMaximum = raiseStateCount(h.a.mem, state.objectArgument, state.amount);
}
