// Script-facing object records retain opaque identifiers and actual byte bus access.
// Their property word is the actor holder word, distinct from the actor tag at zero.
import * as W from '../data/wram.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
import { ACTOR_RECORD_SCHEMA, actorRecordField } from './actor-record-schema.mjs';
export const OBJECT_FIELD_RULES = Object.freeze({
  depthMask: W.OBJECT_DEPTH_MODE_MASK,
  depthClearMask: W.OBJECT_DEPTH_MODE_CLEAR_MASK,
  hidden: W.OBJECT_HIDDEN,
  covered: W.OBJECT_COVERED,
  propertyReset: W.RECORD_PROPERTY_RESET,
  noTask: W.NO_TASK,
});
const games = new WeakMap();
export function scriptRecordState(mem, id) {
  let records = games.get(mem);
  if (!records) games.set(mem, (records = new Map()));
  let record = records.get(id);
  if (record) return record;
  const address = (offset) => (W.WRAM + id + offset) & LONG_MASK,
    byte = (offset) => ({
      enumerable: true,
      get: () => mem.read8(address(offset)),
      set: (value) => mem.write8(address(offset), value & BYTE_MASK),
    }),
    word = (offset) => ({
      enumerable: true,
      get() {
        const at = address(offset);
        return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
      },
      set(value) {
        const at = address(offset);
        mem.write8(at, value & BYTE_MASK);
        mem.write8((at + 1) & LONG_MASK, value >>> BYTE_BITS);
      },
    });
  record = Object.defineProperties(
    {
      id,
      // These callers retain their original bus call and value normalization.
      writeCount(value) {
        mem.write8(address(ACTOR_RECORD_SCHEMA.count.offset), value);
      },
      writePropertyWord(value) {
        mem.write16(address(ACTOR_RECORD_SCHEMA.holder.offset), value);
      },
    },
    {
      firstByte: actorRecordField('firstByte', byte, word),
      flags: actorRecordField('flags', byte, word),
      count: actorRecordField('count', byte, word),
      property: actorRecordField('holder', byte, word),
    },
  );
  records.set(id, record);
  return record;
}
