// The shared scratch slots of the original's direct page. Services use three-byte
// slots on two grids (0E to 80 and AE to D8) in turn: camera, collision, scene
// building, glove, player control, text and window drawing, shooting, hits,
// velocity and others. Each service names its own use of a slot; the slot word has
// this one independent owner. Grid slots already owned by the object work arguments
// stay there, so the slots form runs. Third bytes and odd byte views stay on the
// byte boundary, which routes owned bytes here, so word accesses across slot edges
// keep their original aliases.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { stateField } from './named-fields.mjs';

const SLOT_BYTES = 3;
const run = (base, count) => Object.freeze({ base, count, bytes: 2, stride: SLOT_BYTES });
// Each run is named by its first slot's direct page address.
export const SCRATCH_SLOT_FIELDS = Object.freeze({
  run0e: run(0x0e, 1),
  run1a: run(0x1a, 2),
  run23: run(0x23, 2),
  run2f: run(0x2f, 2),
  run38: run(0x38, 1),
  run47: run(0x47, 20),
  runAe: run(0xae, 15),
});
const slotAt = [],
  byteFields = [];
for (const [name, { base, count }] of Object.entries(SCRATCH_SLOT_FIELDS))
  for (let index = 0; index < count; index++) {
    const at = base + index * SLOT_BYTES;
    slotAt[at] = Object.freeze({ name, index });
    for (let byte = 0; byte < 2; byte++)
      byteFields[at + byte] = { name, index, shift: byte * BYTE_BITS };
  }
export const isScratchSlot = (at) => slotAt[at] !== undefined;
// The run and index of the slot at a direct page address; services name slots by it.
export const scratchSlot = (at) => slotAt[at] ?? taskStop('scratch_slot_required', { at });
const tables = new WeakMap();
export const scratchSlots = (wram) => tables.get(wram);
export function detachScratchSlots(wram) {
  let table = tables.get(wram);
  if (!table) {
    table = {};
    for (const [name, { base, count }] of Object.entries(SCRATCH_SLOT_FIELDS)) {
      const values = new Uint16Array(count);
      for (let index = 0; index < count; index++) {
        const at = base + index * SLOT_BYTES;
        values[index] = wram[at] | (wram[at + 1] << BYTE_BITS);
      }
      table[name] = values;
    }
    tables.set(wram, table);
  }
  return table;
}
export function scratchSlotByte(wram, at) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  return f ? (table[f.name][f.index] >>> f.shift) & BYTE_MASK : undefined;
}
export function setScratchSlotByte(wram, at, value) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  if (!f) return false;
  const values = table[f.name],
    mask = BYTE_MASK << f.shift;
  values[f.index] = (values[f.index] & ~mask) | ((value & BYTE_MASK) << f.shift);
  return true;
}

// A service's named view of the slot at direct page address at (mem: a memory with
// read16/write16 for fixtures that have not detached the owner).
export function scratchSlotField(mem, at) {
  const { name, index } = scratchSlot(at);
  return stateField(mem, SCRATCH_SLOT_FIELDS, scratchSlots, name, index);
}
// Name a service's slot uses: { name: address } to property descriptors.
export const scratchSlotFields = (mem, layout) =>
  Object.fromEntries(Object.entries(layout).map(([name, at]) => [name, scratchSlotField(mem, at)]));
