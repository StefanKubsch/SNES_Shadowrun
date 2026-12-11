// Shared Matrix services and encoded content access (phase 4). The Matrix bank is
// reached through state/matrix-bank.mjs.
import { sceneRuntime } from '../system/scene-runtime.mjs';

// h is the native call accessor of the running scene or NMI.
export function matrixRuntime(h) {
  const scene = sceneRuntime(h);
  return { ...scene, tables: scene.mem.gameContent.matrixTables };
}
