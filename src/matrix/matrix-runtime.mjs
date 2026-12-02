// Shared Matrix services and encoded content access (phase 4).
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { matrixTables } from './matrix-tables.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
const LONG_MASK = 0xffffff;

// Words at a long CPU address (cartridge tables, the map in bank 7F, texts); the
// second byte follows across a bank end as on the CPU.
export const longWord = (mem, address) =>
  mem.read8(address & LONG_MASK) | (mem.read8((address + 1) & LONG_MASK) << BYTE_BITS);
export const setLongWord = (mem, address, value) => {
  mem.write8(address & LONG_MASK, value & BYTE_MASK);
  mem.write8((address + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
};

// h is the native call accessor of the running scene or NMI.
export function matrixRuntime(h) {
  const scene = sceneRuntime(h);
  // The control tables of bank 81 by name (src/matrix/matrix-tables.mjs).
  return { ...scene, tables: matrixTables(scene.mem) };
}
