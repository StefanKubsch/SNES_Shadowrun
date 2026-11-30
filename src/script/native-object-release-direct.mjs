import { finishLeaf } from '../system/native-leaf-support.mjs';
import { releaseObjectGraphics as releaseLiftedGraphics } from '../game/object-release.mjs';
import { objectLifecycleState } from '../state/object-lifecycle.mjs';

// 80:AA4C: capture the native's object argument, then release its graphics.
// The return still reads the live caller result after the graphics-list writes.
export const releaseObjectGraphics = (a) => {
  releaseLiftedGraphics(a.mem, a, objectLifecycleState(a.mem, a).objectArgument);
  return finishLeaf(a);
};
