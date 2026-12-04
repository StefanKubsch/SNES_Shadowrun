// The shared scratch slots of the original's direct page. Services use three-byte
// slots on two grids (0E to 80 and AE to D8) in turn: camera, collision, scene
// building, glove, player control, text and window drawing, shooting, hits,
// velocity and others. Each service names its own use of a slot; the slot word has
// this one independent owner. Grid slots already owned by the object work arguments
// stay there, so the slots form runs. Remaining gaps and third bytes belong here
// as well. Odd and split words use the byte boundary, preserving every alias.
import { taskStop } from '../system/task-stop.mjs';
import { ownedField } from './named-fields.mjs';
import { workOwner } from './work-owner.mjs';

const SLOT_BYTES = 3;
const run = (base, count) => Object.freeze({ base, count, bytes: 2, stride: SLOT_BYTES });
const tails = (base, count = 1) => Object.freeze({ base, count, bytes: 1, stride: SLOT_BYTES });
// Each run is named by its first slot's direct page address.
export const SCRATCH_SLOT_FIELDS = Object.freeze({
  word0c: run(0x0c, 1),
  run0e: run(0x0e, 1),
  run1a: run(0x1a, 2),
  run23: run(0x23, 2),
  run2f: run(0x2f, 2),
  run38: run(0x38, 1),
  // Slot 6E to 70 between these runs is the NMI callback (frontend.mjs), not scratch.
  run47: run(0x47, 13),
  run71: run(0x71, 6),
  runAe: run(0xae, 15),
  // Complete the gaps and slot tails without duplicating any object-work byte.
  tail10: tails(0x10),
  tail16: tails(0x16),
  tails19: tails(0x19, 4),
  // The tail at 34 is the Matrix text pointer's low byte (matrix.mjs).
  tails25: tails(0x25, 5),
  tail3a: tails(0x3a),
  tail3d: tails(0x3d),
  tail46: tails(0x46),
  tails49: tails(0x49, 13),
  tails73: tails(0x73, 5),
  words84: Object.freeze({ base: 0x84, count: 15, bytes: 2, stride: 2 }),
  tailsA4: tails(0xa4, 19),
});
const slotAt = [];
for (const [name, { base, count, bytes, stride }] of Object.entries(SCRATCH_SLOT_FIELDS)) {
  if (bytes !== 2) continue;
  for (let index = 0; index < count; index++)
    slotAt[base + index * stride] = Object.freeze({ name, index });
}
export const isScratchSlot = (at) => slotAt[at] !== undefined;
// The run and index of the slot at a direct page address; services name slots by it.
export const scratchSlot = (at) => slotAt[at] ?? taskStop('scratch_slot_required', { at });
const owner = workOwner(SCRATCH_SLOT_FIELDS);
export const scratchSlots = owner.table,
  detachScratchSlots = owner.detach,
  scratchSlotByte = owner.byte,
  setScratchSlotByte = owner.setByte;

// A service's named view of the slot at direct page address at.
export function scratchSlotField(wram, at) {
  const { name, index } = scratchSlot(at);
  return ownedField(wram, scratchSlots, name, index);
}
// Name a service's slot uses: { name: address } to property descriptors.
export const scratchSlotFields = (wram, layout) =>
  Object.fromEntries(
    Object.entries(layout).map(([name, at]) => [name, scratchSlotField(wram, at)]),
  );
