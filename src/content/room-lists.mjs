// Live room list content, read through the room's published list cursors (long
// addresses): static boxes, zones, sight boxes and waypoints. The cursors stay in
// room state; the encoded lists and their long carries remain phase 4 content.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

// A byte or word of the list at cursor list + offset; each byte carries into the next bank.
export const roomListByte = (mem, list, offset) => mem.read8((list + offset) & LONG_MASK);
export const roomListWord = (mem, list, offset) =>
  roomListByte(mem, list, offset) | (roomListByte(mem, list, offset + 1) << BYTE_BITS);

// Sight boxes: a count byte, then twelve bytes per box (x0, y0, a skipped word, x1,
// y1, height).
const SIGHT_FIRST_BOX = 1,
  SIGHT_BOX_BYTES = 12,
  SIGHT_BOX_FIELDS = [
    ['x0', 0],
    ['y0', 2],
    ['x1', 6],
    ['y1', 8],
    ['height', 10],
  ];

export const sightBoxCount = (mem, list) => roomListByte(mem, list, 0);
// The list offset just past the sight box n (the index register in the original).
export const sightBoxEnd = (n) => SIGHT_FIRST_BOX + (n + 1) * SIGHT_BOX_BYTES;

// The sight box n, its words read in field order.
export function sightBox(mem, list, n) {
  const at = SIGHT_FIRST_BOX + n * SIGHT_BOX_BYTES,
    box = {};
  for (const [field, offset] of SIGHT_BOX_FIELDS) box[field] = roomListWord(mem, list, at + offset);
  return box;
}

// Waypoints: seven bytes each, a first byte and the x, y and height words. The entry
// offset is formed as the original does (waypoint * 8 - waypoint - waypoint, with the
// borrow of the first subtraction), within a word.
const WAYPOINT_SHIFT = 3,
  WAYPOINT_FIELDS = { x: 1, y: 3, height: 5 };

function waypointEntry(waypoint) {
  const first = ((waypoint << WAYPOINT_SHIFT) & WORD_MASK) - waypoint,
    borrow = first < 0 ? 1 : 0;
  return (first & WORD_MASK) - waypoint - borrow;
}

// The waypoint's raw x, y or height word.
export const waypointWord = (mem, list, index, field) =>
  roomListWord(
    mem,
    (list + ((waypointEntry(index) + WAYPOINT_FIELDS[field]) & WORD_MASK)) & LONG_MASK,
    0,
  );

// The point list word of a point (80:8D4E): the same entry arithmetic as a waypoint,
// at list + entry within a word, without a long wrap of the list address.
export function pointListWord(mem, list, index, field) {
  const address = list + ((waypointEntry(index) + WAYPOINT_FIELDS[field]) & WORD_MASK);
  return mem.read8(address) | (mem.read8(address + 1) << BYTE_BITS);
}
