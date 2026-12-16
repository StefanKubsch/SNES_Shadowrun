// The recording format's state check. Recordings (src/browser/recording.mjs and
// docs/RECORDING.md) store an FNV-1a hash of the game state every CHECK_EVERY NMIs.
// This adapter owns that compatibility: it hashes the 128 KiB image the byte boundary
// projects from the named state owners, in address order, with the bytes that are not
// game state set to zero. Game and browser code know nothing of this layout.
//
// User decision 2026-12-04: the recording format leaves out STATE_SCRATCH, as the
// golden traces do, so caller arguments may move into service owners of their own.
// Format 3 widened it by the direct page caller words below; format 4 narrowed the low
// direct page to the bytes the scratch probe proved free of frame state. The checks of
// formats 1 to 4 are no longer compared (src/browser/recording.mjs).
import { readStateByte } from '../state/objects.mjs';
import { fnv1a } from '../data/fnv.mjs';

// WRAM that is not game state (docs/MATRIX-LIFT.md, "What the same result means"):
// direct page scratch, the unpacker and sample loader state, the main stack, the
// interrupted A and S saved by the NMI and the NMI stack. Half-open ranges.
export const STATE_SCRATCH = Object.freeze([
  // Format 4 (step 281): the low direct page as far as the scratch probe proved it free
  // of frame state. 00 and 01, 04, 08 to 0F, 14 and 15, 17 to 19, 1C and 1D (object
  // work arguments and scratch slots read across frames), 16 (the low byte of the
  // cutscene speed, which shares the slot tail there) and 30 (the NMITIMEN shadow) are
  // state.
  [0x0002, 0x0004],
  [0x0005, 0x0008],
  [0x0010, 0x0014],
  [0x001a, 0x001c],
  [0x001e, 0x0030],
  [0x0031, 0x0034],
  // Direct page caller words (user decision 2026-12-04): each byte from here to 0x00db
  // passed tools/golden/scratch-probe.mjs over every golden trace, that is, it is
  // written before it is read within every frame. Left as state: 34 to 36 (the Matrix
  // text pointer), 68 and 69, 6E to 70 (the NMI callback), 77 to 79, 82 and 83, 86 to
  // 88, 8C to 8E, 9A to 9F, A8 to AC, AE, D2 and D3, and F3 to FF.
  [0x0037, 0x0068],
  [0x006a, 0x006e],
  [0x0071, 0x0077],
  [0x007a, 0x0082],
  [0x0084, 0x0086],
  [0x0089, 0x008c],
  [0x008f, 0x009a],
  [0x00a0, 0x00a8],
  [0x00ad, 0x00ae],
  [0x00af, 0x00d2],
  [0x00d4, 0x00f3],
  [0x0100, 0x01ca],
  // Format 5 (step 345, user decision 2026-12-05): the text decoder's bits left and bit
  // buffer. Only the encoded reader for ids without a loaded text uses them, and the
  // scratch probe found them written before read within every frame of every trace.
  [0x0206, 0x020a],
  [0x1c78, 0x1cbc],
  // Format 7 (b-sequencer, user decision 2026-12-16): the port transport's directory
  // bank (8E), command token (1CE4) and buffered byte pair (1CE6/1CE7), which left the
  // game state with the port (docs/READABLE-GAME.md, part B rule 2).
  [0x008e, 0x008f],
  [0x1ce4, 0x1ce5],
  [0x1ce6, 0x1ce8],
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
