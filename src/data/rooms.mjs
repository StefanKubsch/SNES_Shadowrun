// Rooms (docs/ROM-FREE.md, step 2). 80:A4BF (proof/replay/main-transition.mjs)
// takes entry n = 7E:2DE2 of the room table 8D:929D (498 entries of 9 bytes):
// a header word, a byte to DP 11 (handed to 80:AAAF as the direction by
// 80:A2FA) and the words x, y, z to DP 14, 17, 1A (start position for A2FA
// and the camera of A464). A44D sets the bank 99 + bit 15 of the word and
// A4BF sets bit 15 of the offset, so the header lies at
// (99 + bit 15):(word | 8000). Two entries hold FFFF and point nowhere.
// Header, read in this order:
// - +0 scene number (81:A117), +1 music (FF none; A4BF against 1CDE, EF47),
// - +2 word: pointer to the camera box; A4BF stores it minus 1 to 0CDA,
//   81:8A05 reads 4 words from it (minimum and maximum of DP 41, then of
//   DP 44) unless the first is FFFF. A word FFFF follows that no code reads.
// - +4 actors (80:A3B6): count byte, 6 bytes each: x in bits 0-10 of the
//   first word, y in bits 0-10 of the second, the high five bits of both
//   form DP 06 (x bits low), then the offset into the actor table 8D:B01F
//   (src/data/actors.mjs, entries of 7 bytes; stored as the entry index).
// - five lists, each a count byte and its entries; A3B6 leaves the start in
//   DP 9A. 81:8756 reads the first three with 81:8701 into the collision
//   boxes (six words: low x, y, z, high x, y, z), the second and third with
//   a data word, and leaves DP 9D at the second. 80:8000 tests the player
//   against the second (data: script started through C34A) and the third
//   (data: target room for A4BF). A4BF steps on to DP F3 (fourth list, points
//   of three words, read by 80:C6C7, D105, D2E7, 8D4E) and DP FC (fifth list,
//   six words: x0, y0, unused, x1, y1, height for the sight line 81:A25F).
// All 192 headers lie back to back from 99:8000 to 99:C5D8 and from 9A:8000
// to 9A:AD64; three of them have no table entry. No other code points into
// these banks (only A44D loads #99), so a room may change its size: the
// table words and box pointers are written from the layout, a run that no
// longer fits its bank range is refused (room_layout_changed), and a shorter
// run is filled with 00 up to the original end.
// Native form assets/vm-rooms.json: entries (room index or null, direction,
// x, y, z) and rooms in address order.
import { VmFault } from '../vm/memory.mjs';
import { bankedReferenceCodec, referenceCodec } from '../content/reference-codec.mjs';
import { ACTORS, ACTOR_BYTES as ACTOR_ENTRY_BYTES } from './actors.mjs';
import {
  BYTE_MASK,
  WORD_MASK,
  BYTE_BITS,
  HEX_RADIX,
  WORD_BITS,
  WORD_SIGN,
  BANK_MASK,
} from '../constants/bits.mjs';
import { LOROM_OFFSET_MASK } from '../constants/memory-map.mjs';

// Table entry: header word, direction byte, then the words x, y, z.
export const ROOM_ENTRY_BYTES = 9;
const ENTRY_BYTES = ROOM_ENTRY_BYTES,
  ENTRY_DIRECTION = 2,
  ENTRY_POSITION = 3;
export const ROOM_TABLE = 0x8d929d,
  ROOM_ENTRIES = 498;
// The header lies at (ROOM_BANK + bit 15 of the word):(word | 8000).
export const ROOM_BANK = 0x99;
const ROOM_HIGH_BANK = 0x9a,
  BANK_SELECT = WORD_SIGN;
// Header: scene, music, camera box pointer, actor count, then the actors.
const HEADER_MUSIC = 1,
  HEADER_CAMERA = 2,
  HEADER_ACTOR_COUNT = 4,
  HEADER_PLACEHOLDER = [0, 0],
  ROOM_ACTOR_BYTES = 6,
  ROOM_WORD_BYTES = 2;
// Actor: x and y in bits 0-10 of two words, their high five bits the flags,
// then the offset of an entry of the actor table (ACTOR_ENTRY_BYTES each).
const COORDINATE_MASK = 0x7ff,
  FLAG_SHIFT = 11,
  FLAG_BITS = 5,
  FLAG_LOW_MASK = (1 << FLAG_BITS) - 1,
  FLAGS_MAX = (1 << (2 * FLAG_BITS)) - 1;
// Camera box: four words unless the first is FFFF; a word FFFF ends the header.
const CAMERA_WORDS = 4,
  NONE = 0xffff;
export const ROOM_RUNS = [
  [0x998000, 0x99c5d8],
  [0x9a8000, 0x9aad64],
];
const LISTS = [
  ['boxes', 6, false],
  ['scripts', 6, true],
  ['exits', 6, true],
  ['points', 3, false],
  ['sight', 6, false],
];

// Offset of the music byte in a room header (FF none; 80:A4BF hands it to 81:EF47).
export const ROOM_HEADER_MUSIC = HEADER_MUSIC;
// Further offsets read by 80:A4BF and 80:A3B6: the camera box pointer, the actor count,
// and the direction and position words of a table entry.
export const ROOM_HEADER_CAMERA = HEADER_CAMERA,
  ROOM_HEADER_ACTOR_COUNT = HEADER_ACTOR_COUNT,
  ROOM_ENTRY_DIRECTION = ENTRY_DIRECTION,
  ROOM_ENTRY_POSITION = ENTRY_POSITION;
// A room's bytes at bank offset base; encoding validates every field.
export function encodeRoom(room, base) {
  const bytes = [],
    put = (v) => bytes.push(v & BYTE_MASK, (v >> BYTE_BITS) & BYTE_MASK);
  const value = (v, max) => {
    if (!Number.isInteger(v) || v < 0 || v > max) throw new VmFault('room_value_required', base);
    return v;
  };
  const list = (items, max = BYTE_MASK) => {
    if (!Array.isArray(items) || items.length > max) throw new VmFault('room_value_required', base);
    return items;
  };
  bytes.push(value(room.scene, BYTE_MASK), value(room.music, BYTE_MASK), ...HEADER_PLACEHOLDER);
  bytes.push(list(room.actors).length);
  for (const a of room.actors) {
    const flags = value(a.flags, FLAGS_MAX);
    put(value(a.x, COORDINATE_MASK) | ((flags & FLAG_LOW_MASK) << FLAG_SHIFT));
    put(value(a.y, COORDINATE_MASK) | ((flags >> FLAG_BITS) << FLAG_SHIFT));
    put(ACTOR_ENTRY_BYTES * value(a.actor, ACTORS - 1));
  }
  for (const [name, count, data] of LISTS) {
    bytes.push(list(room[name]).length);
    for (const item of room[name]) {
      const box = data ? item?.box : item;
      list(box, count).forEach((v) => put(value(v, WORD_MASK)));
      if (box.length !== count) throw new VmFault('room_value_required', base);
      if (data) put(value(name === 'scripts' ? item.script : item.room, WORD_MASK));
    }
  }
  const box = base + bytes.length;
  bytes[HEADER_CAMERA] = box & BYTE_MASK;
  bytes[HEADER_CAMERA + 1] = (box >> BYTE_BITS) & BYTE_MASK;
  if (room.camera !== null) {
    if (list(room.camera, CAMERA_WORDS).length !== CAMERA_WORDS || room.camera[0] === NONE)
      throw new VmFault('room_value_required', base);
    room.camera.forEach((v) => put(value(v, WORD_MASK)));
  }
  put(NONE);
  return bytes;
}

// Validated room records and their layout; only tools write their bytes
// (tools/image-content.mjs).
export function roomRecords({ entries, rooms }) {
  if (entries?.length !== ROOM_ENTRIES || !Array.isArray(rooms))
    throw new VmFault('room_layout_changed', ROOM_TABLE);
  // Transitional tokens for callers whose saved cursors still name the original
  // layout. Content consumers use the corresponding decoded room, never its bytes.
  const address = [],
    cameras = [],
    entryTokens = [],
    listTokens = [],
    lists = new Map();
  for (const [start, end] of ROOM_RUNS) {
    const bank = (start >> WORD_BITS).toString(HEX_RADIX).toUpperCase();
    let at = start;
    rooms.forEach((room, n) => {
      if (room?.bank !== bank) return;
      address[n] = at;
      const bytes = encodeRoom(room, at & WORD_MASK);
      cameras[n] =
        (at & BANK_MASK) | bytes[HEADER_CAMERA] | (bytes[HEADER_CAMERA + 1] << BYTE_BITS);
      room.cameraToken = cameras[n] & WORD_MASK;
      room.headerToken = at;
      room.actors = room.actors.map(({ x, y, flags, actor }) => ({
        x,
        y,
        height: flags,
        number: actor * ACTOR_ENTRY_BYTES,
      }));
      if (room.camera) {
        const [minimumA, maximumA, minimumB, maximumB] = room.camera;
        room.camera = { minimumA, maximumA, minimumB, maximumB };
      }
      room.points = room.points.map(([x, y, height]) => ({ x, y, height }));
      let token = at + HEADER_ACTOR_COUNT + 1 + room.actors.length * ROOM_ACTOR_BYTES;
      // A list cursor holds the list's index from 1 in its room bank; a room keeps its
      // first list's cursor, and each list the cursor after it.
      room.lists = (at & ~WORD_MASK) | (listTokens.length + 1);
      for (const [name, words, data] of LISTS) {
        const entries = room[name],
          next = token + 1 + entries.length * (words + (data ? 1 : 0)) * ROOM_WORD_BYTES;
        if (name === 'sight')
          entries.forEach(([x0, y0, , x1, y1, height], n) => {
            entries[n] = { x0, y0, x1, y1, height };
          });
        const cursor = (at & ~WORD_MASK) | listTokens.push(token);
        lists.set(cursor, { name, entries, next: cursor + 1 });
        token = next;
      }
      if (at + bytes.length > end) throw new VmFault('room_layout_changed', at);
      at += bytes.length;
    });
  }
  if (address.length !== rooms.length || address.includes(undefined))
    throw new VmFault('room_layout_changed', ROOM_TABLE);
  // The table word of a room: bit 15 selects the second room bank.
  const words = address.map(
    (at) => (at >> WORD_BITS === ROOM_HIGH_BANK ? BANK_SELECT : 0) | (at & LOROM_OFFSET_MASK),
  );
  entries.forEach((e, n) => {
    const at = ROOM_TABLE + ENTRY_BYTES * n;
    if (e.room !== null && !(Number.isInteger(e.room) && address[e.room] !== undefined))
      throw new VmFault('room_value_required', at);
    entryTokens[n] = e.room === null ? NONE : words[e.room];
    const value = (v, max) => {
      if (!Number.isInteger(v) || v < 0 || v > max) throw new VmFault('room_value_required', at);
      return v;
    };
    [e.x, e.y, e.z].forEach((v) => value(v, WORD_MASK));
    value(e.direction, BYTE_MASK);
    const { z: height, ...entry } = e;
    entries[n] = { ...entry, height };
  });
  // Published header words hold the room index from 1 (src/content/reference-codec.mjs).
  // The camera box pointer holds it too, in the room bank (src/content/camera-bounds.mjs).
  const references = referenceCodec(words),
    boxes = bankedReferenceCodec(cameras.map((camera) => camera - 1)),
    cursors = bankedReferenceCodec(listTokens);
  return { headers: address, cameras, entryTokens, rooms, references, boxes, lists, cursors };
}
