import { finishLeaf } from '../system/native-leaf-support.mjs';
import { objectLifecycleState } from '../state/object-lifecycle.mjs';
import {
  haltObject as haltLiftedObject,
  resumeObject as resumeLiftedObject,
} from '../game/object-halt.mjs';

// 80:8E96 and 80:8EB8: pass the captured object to the shared lifecycle operation.
// Task callbacks may change caller words; the native returns their current result.
const run = (a, lifted) => {
  lifted(a, objectLifecycleState(a.mem, a).objectArgument);
  return finishLeaf(a);
};
// 80:8E96: halt the object (first argument) and its task.
export const haltObject = (a) => run(a, haltLiftedObject);
// 80:8EB8: resume the object (first argument) and its task.
export const resumeObject = (a) => run(a, resumeLiftedObject);
