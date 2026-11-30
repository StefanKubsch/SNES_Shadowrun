import { scriptCallState } from '../state/script-calls.mjs';
import { finishLeaf } from '../system/native-leaf-support.mjs';
import {
  circleSwarmLeader as circle,
  startPathSwarm as startPath,
  startWaveSwarm as startWave,
} from '../game/swarm-start.mjs';

// The native boundary supplies origin arguments; the game services take values.
const lifted =
  (run, needsOrigin = false) =>
  (a) => {
    if (needsOrigin) run(a.mem, a, scriptCallState(a.mem).argument(0));
    else run(a.mem, a);
    return finishLeaf(a);
  };
// 80:D7DD: start the path swarm around the object (first argument).
export const startPathSwarm = lifted(startPath, true);
// 80:D260: start the wave swarm around the object (first argument).
export const startWaveSwarm = lifted(startWave, true);
// 80:D63C: move the circling leader and add its followers.
export const circleSwarmLeader = lifted(circle);
