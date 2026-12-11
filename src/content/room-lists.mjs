// Loaded room spatial arrays, with isolated long-carry reads for exceptional indices.
// List cursors hold list indices (src/data/rooms.mjs); exceptional ones decode to addresses.
import { roomListRecord } from './room-records.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { pointerWord } from '../system/open-bus.mjs';

// A byte or word of the list at address list + offset; each byte carries into the next bank.
export const roomListByte = (mem, list, offset) => mem.read8((list + offset) & LONG_MASK);
export const roomListWord = (mem, list, offset) =>
  roomListByte(mem, list, offset) | (roomListByte(mem, list, offset + 1) << BYTE_BITS);

const codec = (mem) => mem.gameContent?.roomLayout?.cursors;
export const roomListAddress = (mem, cursor) => decodeReference(codec(mem), cursor);
// The cursor word at address at plus offset within its bank (exceptional lists); it
// names a loaded list when it lands on one.
export const roomListCursorAt = (mem, at, offset) =>
  encodeReference(codec(mem), (at & ~WORD_MASK) | ((at + offset) & WORD_MASK)) & WORD_MASK;
// The cursor word after the list: its loaded successor, or past its count and entries.
export function nextRoomListCursor(mem, cursor, bytes) {
  const at = roomListAddress(mem, cursor);
  return (
    (roomListRecord(mem, cursor)?.next ??
      roomListCursorAt(mem, at, 1 + roomListByte(mem, at, 0) * bytes)) & WORD_MASK
  );
}

// Sight boxes: a count byte, then twelve bytes per box (x0, y0, a skipped word, x1,
// y1, height).
const SIGHT_FIRST_BOX = 1,
  SIGHT_BOX_BYTES = 12,
  SIGHT_BOX_FIELDS = { x0: 0, y0: 2, x1: 6, y1: 8, height: 10 };

export const sightBoxCount = (mem, list) =>
  roomListRecord(mem, list)?.entries.length ?? roomListByte(mem, roomListAddress(mem, list), 0);
// The list offset just past the sight box n (the index register in the original).
export const sightBoxEnd = (n) => SIGHT_FIRST_BOX + (n + 1) * SIGHT_BOX_BYTES;

// The sight box n, its words read in field order.
export function sightBox(mem, list, n) {
  const record = roomListRecord(mem, list);
  if (record?.name === 'sight' && Number.isInteger(n) && n >= 0 && record.entries[n])
    return record.entries[n];
  const box = {},
    address = roomListAddress(mem, list),
    at = SIGHT_FIRST_BOX + n * SIGHT_BOX_BYTES;
  for (const [field, offset] of Object.entries(SIGHT_BOX_FIELDS))
    box[field] = roomListWord(mem, address, at + offset);
  return box;
}

// Points follow the count byte: three words each, x, y and height. The entry
// offset is formed as the original does (waypoint * 8 - waypoint - waypoint, with the
// borrow of the first subtraction), within a word.
const WAYPOINT_SHIFT = 3,
  WAYPOINT_FIELDS = { x: 1, y: 3, height: 5 };

function waypointEntry(waypoint) {
  const first = ((waypoint << WAYPOINT_SHIFT) & WORD_MASK) - waypoint,
    borrow = first < 0 ? 1 : 0;
  return (first & WORD_MASK) - waypoint - borrow;
}

const pointField = (mem, list, index, field) => {
  const record = roomListRecord(mem, list);
  if (record?.name !== 'points' || !Number.isInteger(index) || index < 0) return;
  const point = record.entries[index];
  if (field === 'x') return point?.x;
  if (field === 'y') return point?.y;
  return field === 'height' ? point?.height : undefined;
};
const pointOffset = (index, field) => (waypointEntry(index) + WAYPOINT_FIELDS[field]) & WORD_MASK;
export const waypointWord = (mem, list, index, field) =>
  pointField(mem, list, index, field) ??
  roomListWord(mem, (roomListAddress(mem, list) + pointOffset(index, field)) & LONG_MASK, 0);

// Swarm targets use the pointer bank on open bus, unlike ordinary waypoint reads.
export const swarmWaypointWord = (mem, list, index, field) =>
  pointField(mem, list, index, field) ??
  pointerWord(mem, roomListAddress(mem, list), pointOffset(index, field));

// The point list word of a point (80:8D4E): the same entry arithmetic as a waypoint,
// at list + entry within a word, without a long wrap of the list address.
export function pointListWord(mem, list, index, field) {
  const value = pointField(mem, list, index, field);
  if (value !== undefined) return value;
  const address = roomListAddress(mem, list) + pointOffset(index, field);
  return mem.read8(address) | (mem.read8(address + 1) << BYTE_BITS);
}
