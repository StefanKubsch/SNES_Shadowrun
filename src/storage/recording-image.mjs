// The recording format's state check. Recordings (src/browser/recording.mjs and
// docs/RECORDING.md) store an FNV-1a hash of the game state every CHECK_EVERY NMIs.
// This adapter owns that compatibility: it hashes the 128 KiB image the byte boundary
// projects from the named state owners, in address order, with the bytes that are not
// game state set to zero. Game and browser code know nothing of this layout.
//
// User decision 2026-12-04: format 2 leaves out STATE_SCRATCH, as the golden traces
// do, so caller arguments may move into service owners of their own. Format 1 hashed
// every byte; its checks are no longer compared (src/browser/recording.mjs).
import { readStateByte } from '../state/objects.mjs';
import { fnv1a } from '../data/fnv.mjs';

// WRAM that is not game state (docs/MATRIX-LIFT.md, "What the same result means"):
// direct page scratch, the unpacker and sample loader state, the main stack, the
// interrupted A and S saved by the NMI and the NMI stack. Half-open ranges.
export const STATE_SCRATCH = Object.freeze([
  [0x0000, 0x0034],
  [0x0089, 0x008c],
  [0x008f, 0x009a],
  [0x00db, 0x00f3],
  // A direct page local word of several routines (the move's old coordinate, sprite,
  // palette and scene scratch), each writing it before reading it.
  [0x006b, 0x006d],
  // A direct page local long pointer (the object tiles' picture, the camera, collision,
  // sprite and scene loaders' locals), each writing it before reading it.
  [0x0041, 0x0044],
  [0x0100, 0x01ca],
  [0x1c78, 0x1cbc],
]);
// Zero the scratch ranges of an image in place and return it.
export function maskStateScratch(image) {
  for (const [from, to] of STATE_SCRATCH) image.fill(0, from, to);
  return image;
}

// FNV-1a over the projected WRAM image with STATE_SCRATCH as zero.
export function recordingStateHash(wram) {
  const image = new Uint8Array(wram.length);
  for (let at = 0; at < wram.length; at++) image[at] = readStateByte(wram, at);
  return fnv1a(maskStateScratch(image));
}
