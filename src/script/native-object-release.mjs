import { finishLeaf } from '../system/native-leaf-support.mjs';
import { removeObject as removeLiftedObject } from '../game/object-release.mjs';
import { objectLifecycleState } from '../state/object-lifecycle.mjs';

// 80:A8F5: the native's removal subject follows live caller publications after
// graphics release and throughout draw rotation. Its return remains live as well.
export const removeObject = (a) => {
  removeLiftedObject(a.mem, a, objectLifecycleState(a.mem, a).removal);
  return finishLeaf(a);
};
