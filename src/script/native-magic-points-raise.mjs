// Raise a member's magic and publish the maximum only after the raise succeeds.
import { finishLeaf } from '../system/native-leaf-support.mjs';
import { raiseMagicPoints } from '../game/runner-state.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
export function raiseMemberMagicPointsInPlace(a) {
  const state = runnerLifecycleState(a.mem.wram);
  state.resourceMaximum = raiseMagicPoints(a.mem, state.objectArgument, state.amount);
}
export const raiseMemberMagicPoints = (a) => {
  raiseMemberMagicPointsInPlace(a);
  return finishLeaf(a);
};
