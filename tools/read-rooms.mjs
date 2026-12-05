// Original room extraction is tools-only; runtime spatial queries use loaded lists.
import { VmFault } from '../src/vm/memory.mjs';
import { ROOM_RUNS, ROOM_BANK, ROOM_ENTRIES, ROOM_TABLE } from '../src/data/rooms.mjs';
import { ACTORS, ACTOR_BYTES as ACTOR_ENTRY_BYTES } from '../src/data/actors.mjs';
import { BYTE_BITS, WORD_BITS, HEX_RADIX, BANK_MASK } from '../src/constants/bits.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';
const HEADER_SCENE = 0,
  HEADER_MUSIC = 1,
  HEADER_CAMERA = 2,
  HEADER_ACTOR_COUNT = 4,
  HEADER_ACTORS = 5,
  ACTOR_WORDS = 3,
  ACTOR_BYTES = 6,
  COORDINATE_MASK = 0x7ff,
  FLAG_SHIFT = 11,
  FLAG_BITS = 5,
  NONE = 0xffff,
  CAMERA_WORDS = 4,
  ENTRY_BYTES = 9,
  ENTRY_POSITION = 3,
  ENTRY_DIRECTION = 2,
  POSITION_WORDS = 3;
const LISTS = [
  ['boxes', 6, false],
  ['scripts', 6, true],
  ['exits', 6, true],
  ['points', 3, false],
  ['sight', 6, false],
];
const word = (read8, cpu) => read8(cpu) | (read8(cpu + 1) << BYTE_BITS);
const words = (read8, cpu, n) => Array.from({ length: n }, (_, i) => word(read8, cpu + 2 * i));
const headerAddress = (w) =>
  w === NONE ? null : ((ROOM_BANK + (w >>> 15)) << WORD_BITS) | w | LOROM_OFFSET;
function readRoom(read8, at) {
  const room = {
    bank: (at >> WORD_BITS).toString(HEX_RADIX).toUpperCase(),
    scene: read8(at + HEADER_SCENE),
    music: read8(at + HEADER_MUSIC),
  };
  let p = at + HEADER_ACTORS;
  room.actors = Array.from({ length: read8(at + HEADER_ACTOR_COUNT) }, () => {
    const [x, y, actor] = words(read8, p, ACTOR_WORDS);
    p += ACTOR_BYTES;
    if (actor % ACTOR_ENTRY_BYTES || actor >= ACTOR_ENTRY_BYTES * ACTORS)
      throw new VmFault('room_layout_required', p - 2);
    return {
      x: x & COORDINATE_MASK,
      y: y & COORDINATE_MASK,
      flags: (x >> FLAG_SHIFT) | ((y >> FLAG_SHIFT) << FLAG_BITS),
      actor: actor / ACTOR_ENTRY_BYTES,
    };
  });
  for (const [name, count, data] of LISTS) {
    room[name] = Array.from({ length: read8(p++) }, () => {
      const box = words(read8, p, count);
      p += 2 * count;
      if (!data) return box;
      const value = word(read8, p);
      p += 2;
      return name === 'scripts' ? { box, script: value } : { box, room: value };
    });
  }
  const box = (at & BANK_MASK) | word(read8, at + HEADER_CAMERA);
  if (box !== p) throw new VmFault('room_layout_required', at);
  room.camera = word(read8, p) === NONE ? null : words(read8, p, CAMERA_WORDS);
  p += room.camera ? 2 * CAMERA_WORDS : 0;
  if (word(read8, p) !== NONE) throw new VmFault('room_layout_required', p);
  return { room, end: p + 2 };
}

export function readRooms(read8) {
  const rooms = [],
    index = new Map();
  for (const [start, end] of ROOM_RUNS) {
    let at = start;
    while (at < end) {
      const r = readRoom(read8, at);
      index.set(at, rooms.length);
      rooms.push(r.room);
      at = r.end;
    }
    if (at !== end) throw new VmFault('room_layout_required', at);
  }
  const entries = Array.from({ length: ROOM_ENTRIES }, (_, n) => {
    const at = ROOM_TABLE + ENTRY_BYTES * n,
      w = word(read8, at),
      [x, y, z] = words(read8, at + ENTRY_POSITION, POSITION_WORDS);
    const room = w === NONE ? null : index.get(headerAddress(w));
    if (room === undefined) throw new VmFault('room_layout_required', at);
    return { room, direction: read8(at + ENTRY_DIRECTION), x, y, z };
  });
  return { entries, rooms };
}

export const roomHeader = (read8, entry) =>
  headerAddress(word(read8, ROOM_TABLE + ENTRY_BYTES * entry));
