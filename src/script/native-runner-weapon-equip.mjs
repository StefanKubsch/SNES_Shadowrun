// Equip the selected member; item and the three parameter bytes are captured
// before the equipment service reads the selected member. The return remains live.
import { finishLeaf } from '../system/native-leaf-support.mjs';
import { equipWeapon } from '../game/runner-equipment.mjs';
import { runnerLifecycleState } from '../state/runner-lifecycle.mjs';
export const equipRunnerWeapon = (a) => {
  const state = runnerLifecycleState(a.mem.wram);
  equipWeapon(
    a.mem,
    state.objectArgument,
    state.weapon.kind,
    state.weapon.damage,
    state.weapon.range,
  );
  return finishLeaf(a);
};
