// The shared scratch slots of the original's direct page: three-byte slots from AE
// to D8 whose low words serve unrelated services in turn (text drawing, window
// drawing, text decoding, shooting, hits and velocity). Each service names its own
// use of a slot; the slot word has this one independent owner. Third bytes and odd
// byte views stay on the byte boundary, which routes owned bytes here, so word
// accesses across slot edges keep their original aliases.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { stateField } from './named-fields.mjs';

const FIRST_SLOT = 0xae,
  SLOT_BYTES = 3,
  SLOT_COUNT = 15;
export const SCRATCH_SLOT_FIELDS = Object.freeze({
  slots: Object.freeze({ base: FIRST_SLOT, count: SLOT_COUNT, bytes: 2, stride: SLOT_BYTES }),
});
// The slot index of a direct page address; services name slots by their address.
export const scratchSlot = (at) => {
  const index = (at - FIRST_SLOT) / SLOT_BYTES;
  if (!Number.isInteger(index) || index < 0 || index >= SLOT_COUNT)
    taskStop('scratch_slot_required', { at });
  return index;
};
const tables = new WeakMap(),
  byteFields = [];
for (let index = 0; index < SLOT_COUNT; index++)
  for (let byte = 0; byte < 2; byte++)
    byteFields[FIRST_SLOT + index * SLOT_BYTES + byte] = { index, shift: byte * BYTE_BITS };
export const scratchSlots = (wram) => tables.get(wram);
export function detachScratchSlots(wram) {
  let table = tables.get(wram);
  if (!table) {
    const slots = new Uint16Array(SLOT_COUNT);
    for (let index = 0; index < SLOT_COUNT; index++) {
      const at = FIRST_SLOT + index * SLOT_BYTES;
      slots[index] = wram[at] | (wram[at + 1] << BYTE_BITS);
    }
    table = { slots };
    tables.set(wram, table);
  }
  return table;
}
export function scratchSlotByte(wram, at) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  return f ? (table.slots[f.index] >>> f.shift) & BYTE_MASK : undefined;
}
export function setScratchSlotByte(wram, at, value) {
  const table = tables.get(wram),
    f = table && byteFields[at];
  if (!f) return false;
  const mask = BYTE_MASK << f.shift;
  table.slots[f.index] = (table.slots[f.index] & ~mask) | ((value & BYTE_MASK) << f.shift);
  return true;
}

// A service's named view of the slot at direct page address at (mem: a memory with
// read16/write16 for fixtures that have not detached the owner).
export const scratchSlotField = (mem, at) =>
  stateField(mem, SCRATCH_SLOT_FIELDS, scratchSlots, 'slots', scratchSlot(at));
// Name a service's slot uses: { name: address } to property descriptors.
export const scratchSlotFields = (mem, layout) =>
  Object.fromEntries(Object.entries(layout).map(([name, at]) => [name, scratchSlotField(mem, at)]));
