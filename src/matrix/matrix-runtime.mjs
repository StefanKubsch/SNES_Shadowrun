// Shared Matrix services and encoded content access (phase 4). The Matrix bank is
// reached through state/matrix-bank.mjs.
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { matrixTables } from './matrix-tables.mjs';

// h is the native call accessor of the running scene or NMI.
export function matrixRuntime(h) {
  const scene = sceneRuntime(h);
  // The control tables of bank 81 by name (src/matrix/matrix-tables.mjs).
  return { ...scene, tables: matrixTables(scene.mem) };
}
