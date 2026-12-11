// Decoded room bounds for the projected camera axes. The published box pointer, a byte
// before the limits, holds its room's index from 1 (src/content/reference-codec.mjs).
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';
import { roomHeaderContent } from './room-entry.mjs';
const CAMERA_FIELDS = { minimumA: 1, maximumA: 3, minimumB: 5, maximumB: 7 };
const layout = (mem) => mem.gameContent?.roomLayout;
// The loaded room a published box names, if any.
const boxRoom = (mem, box, n = (box & WORD_MASK) - 1, rooms = layout(mem)) =>
  rooms && !((rooms.cameras[n] ^ box) & ~WORD_MASK) ? rooms.rooms[n] : undefined;
// The camera box word of a published header: its camera word less one, encoded.
export const roomCameraBox = (mem, header) =>
  encodeReference(
    layout(mem)?.boxes,
    (header & ~WORD_MASK) | ((roomHeaderContent(mem, header).cameraToken - 1) & WORD_MASK),
  ) & WORD_MASK;
// Loaded bounds are shared; undefined selects the exceptional per-field reads below.
export const cameraBoundsContent = (mem, box) => boxRoom(mem, box)?.camera ?? undefined;
// One limit of an exceptional source, read live at each access as two bytes. A loaded
// room without bounds keeps the no-box minimum and reads its other limits.
export function exceptionalCameraLimit(mem, box, field) {
  if (field === 'minimumA' && boxRoom(mem, box)?.camera === null) return WORD_MASK;
  const at = decodeReference(layout(mem)?.boxes, box) + CAMERA_FIELDS[field];
  return mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}
