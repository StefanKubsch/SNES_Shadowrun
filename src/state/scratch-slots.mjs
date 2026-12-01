// The shared scratch slots of the original's direct page. Services use three-byte
// slots on two grids (0E to 80 and AE to D8) in turn: camera, collision, scene
// building, glove, player control, text and window drawing, shooting, hits,
// velocity and others. Each service names its own use of a slot; the slot word has
// this one independent owner. Grid slots already owned by the object work arguments
// stay there, so the slots form runs. Third bytes and odd byte views stay on the
// byte boundary, which routes owned bytes here, so word accesses across slot edges
// keep their original aliases.
import { taskStop } from '../system/task-stop.mjs';
import { stateField } from './named-fields.mjs';
import { workOwner } from './work-owner.mjs';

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
const slotAt = [];
for (const [name, { base, count }] of Object.entries(SCRATCH_SLOT_FIELDS))
  for (let index = 0; index < count; index++)
    slotAt[base + index * SLOT_BYTES] = Object.freeze({ name, index });
export const isScratchSlot = (at) => slotAt[at] !== undefined;
// The run and index of the slot at a direct page address; services name slots by it.
export const scratchSlot = (at) => slotAt[at] ?? taskStop('scratch_slot_required', { at });
const owner = workOwner(SCRATCH_SLOT_FIELDS);
export const scratchSlots = owner.table,
  detachScratchSlots = owner.detach,
  scratchSlotByte = owner.byte,
  setScratchSlotByte = owner.setByte;

// A service's named view of the slot at direct page address at (mem: a memory with
// read16/write16 for fixtures that have not detached the owner).
export function scratchSlotField(mem, at) {
  const { name, index } = scratchSlot(at);
  return stateField(mem, SCRATCH_SLOT_FIELDS, scratchSlots, name, index);
}
// Name a service's slot uses: { name: address } to property descriptors.
export const scratchSlotFields = (mem, layout) =>
  Object.fromEntries(Object.entries(layout).map(([name, at]) => [name, scratchSlotField(mem, at)]));
