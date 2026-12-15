// Kind metadata for creation, script queries and glove names. Regular game kinds
// read the decoded asset. Original-index carry and raw-ROM tools keep the byte
// boundary below; only the requested field is read on that compatibility path.
import { KIND_TABLE, KIND_FLAGS_OFFSET, KIND_VALUE_OFFSET } from '../data/kinds.mjs';
import { textReference } from './texts.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const entry = (kind) => {
  const twice = (kind * 2) & WORD_MASK;
  return (twice * 2 + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK;
};
const address = (kind, offset) => (KIND_TABLE + entry(kind) + offset) & LONG_MASK;
const byteWord = (mem, at) => mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const record = (mem, kind) =>
  Number.isInteger(kind) && kind >= 0 ? mem.gameContent?.kinds[kind] : undefined;

// On the compatibility path creation and glove search read two bytes; script
// queries retain full word reads.
export const initialKindFlags = (mem, kind) =>
  record(mem, kind)?.flags ?? byteWord(mem, address(kind, KIND_FLAGS_OFFSET));
// The kind's name as a text reference.
export const kindName = (mem, kind) =>
  textReference(mem, record(mem, kind)?.name ?? byteWord(mem, address(kind, 0)));
export const kindValue = (mem, kind) =>
  record(mem, kind)?.value ?? mem.read16(address(kind, KIND_VALUE_OFFSET));
export const kindFlags = (mem, kind) =>
  record(mem, kind)?.flags ?? mem.read16(address(kind, KIND_FLAGS_OFFSET));

// Door kinds. Their flags match those of devices, so they are listed by name from
// assets/vm-kinds.json and assets/vm-texts.json: Wooden Door (18, 23), Automatic Door
// (19, 4B), Crypt Door (1A), Fridge Door (1B), Glass doors (62), Door (76, 92), Elevator
// Doors (87), Elevator Door (93, 94), Glass Door (BA). tools/object-markers.test.mjs
// checks the list against the names. Object markers leave them out; auto-open doors
// (src/game/auto-open-doors.mjs) opens only them.
export const DOOR_KINDS = new Set([
  0x18, 0x19, 0x1a, 0x1b, 0x23, 0x4b, 0x62, 0x76, 0x87, 0x92, 0x93, 0x94, 0xba,
]);
