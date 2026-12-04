// The shared scratch slots of the original's direct page. Services use three-byte
// slots on two grids (0E to 80 and AE to D8) in turn: camera, collision, scene
// building, glove, player control, text and window drawing, shooting, hits,
// velocity and others. Each service names its own use of a slot; the slot word has
// this one independent owner. Grid slots already owned by the object work arguments
// stay there, so the slots form runs. Remaining gaps and third bytes belong here
// as well. Odd and split words use the byte boundary, preserving every alias.
import { taskStop } from '../system/task-stop.mjs';
import { ownedField, ownedByte, joinedWord } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { frontendState } from './frontend.mjs';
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
  // The slot at 2F is split: its high byte at 30 is the frontend's interrupt mask
  // (step 281, interruptMaskSlotWord below).
  tail2f: tails(0x2f),
  run32: run(0x32, 1),
  run38: run(0x38, 1),
  // Slot 6E to 70 between these runs is the NMI callback (frontend.mjs), not scratch.
  // Slot 68 is the action menu's window (windows-text.mjs, step 269).
  run47: run(0x47, 11),
  run6b: run(0x6b, 1),
  // The slot at 77 and its tail at 79 are the scene's object list cursor
  // (service-pointers.mjs, step 267).
  run71: run(0x71, 2),
  run7a: run(0x7a, 3),
  // Slots AE and D2 hold the text style and character (windows-text.mjs, step 268).
  runB1: run(0xb1, 11),
  runD5: run(0xd5, 2),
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
  tails73: tails(0x73, 2),
  tails7c: tails(0x7c, 2),
  // Words from 84 to A1, without the room list cursors (86 to 88, 9A to 9F) and the
  // sound directory pointer (8C to 8E), which keep frame state (step 266).
  word84: run(0x84, 1),
  tail89: tails(0x89),
  word8a: run(0x8a, 1),
  tail8f: tails(0x8f),
  words90: Object.freeze({ base: 0x90, count: 5, bytes: 2, stride: 2 }),
  wordA0: run(0xa0, 1),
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

// Low direct page words that the original reads and writes whole across a scratch slot
// byte and a byte of another owner (object work or the frontend), named by their direct
// page address like the slots. Several callers use them in turn (the boot screens and
// the start menu text at 10, the start menu and the frontend phases at 16, 18 and 1C,
// the tile stack's pending words at 1C and 1E, the spell cast's bank word at A4,
// the scene start at 2E, the action box query and the scene builder at 2F); 30, the high
// byte of the word at 2F, is the frontend's interrupt mask (the NMITIMEN shadow, step 281).
const LOW_PAGE_WORDS = Object.freeze({
  0x10: (wram) => [
    ownedField(wram, scratchSlots, 'tail10'),
    ownedByte(wram, objectWork, 'pointerOffset', 0, 0),
  ],
  0x16: (wram) => [
    ownedField(wram, scratchSlots, 'tail16'),
    ownedByte(wram, objectWork, 'slotChange', 0, 0),
  ],
  0x18: (wram) => [
    ownedByte(wram, objectWork, 'slotChange', 0, 1),
    ownedField(wram, scratchSlots, 'tails19', 0),
  ],
  0x1c: (wram) => [
    ownedField(wram, scratchSlots, 'tails19', 1),
    ownedByte(wram, scratchSlots, 'run1a', 1, 0),
  ],
  0x1e: (wram) => [
    ownedByte(wram, scratchSlots, 'run1a', 1, 1),
    ownedField(wram, scratchSlots, 'tails19', 2),
  ],
  0xa4: (wram) => [
    ownedField(wram, scratchSlots, 'tailsA4', 0),
    ownedByte(wram, objectWork, 'blastDamage', 0, 0),
  ],
  0x2e: (wram) => [
    ownedField(wram, scratchSlots, 'tails25', 3),
    ownedField(wram, scratchSlots, 'tail2f'),
  ],
  0x2f: (wram) => [
    ownedField(wram, scratchSlots, 'tail2f'),
    ownedField(wram, frontendState, 'interruptMask'),
  ],
});
export function lowPageWord(wram, at) {
  if (!Object.hasOwn(LOW_PAGE_WORDS, at)) taskStop('low_page_word_required', { at });
  return joinedWord(...LOW_PAGE_WORDS[at](wram));
}
