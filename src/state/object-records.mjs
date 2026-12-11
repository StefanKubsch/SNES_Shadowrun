// Script-facing object records. Their property word is the actor holder word, distinct
// from the actor tag at zero. A record inside the scene owner's actorRecords (every
// record the actor table names) is keyed by the state store. Any other identifier,
// such as none (0) or an object without a task (FFFF), reaches the byte the original's
// indexed access reaches; that path is a permanent original-index contract
// (contract:original-index, decision 2026-12-04).
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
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
const RECORDS = SCENE_ROOM_FIELDS.actorRecords,
  RECORDS_BASE = STATE_LAYOUT.sceneRoom.actorRecords,
  RECORD_BYTES = 5;
const inRecords = (id) =>
  Number.isInteger(id) && id >= RECORDS_BASE && id + RECORD_BYTES <= RECORDS_BASE + RECORDS.count;
const games = new WeakMap();
export function scriptRecordState(mem, id) {
  let records = games.get(mem);
  if (!records) games.set(mem, (records = new Map()));
  let record = records.get(id);
  if (record) return record;
  const stored = inRecords(id),
    address = (offset) => (W.WRAM + id + offset) & LONG_MASK,
    readByte = stored
      ? (offset) => sceneRoomState(mem.wram).actorRecords[id - RECORDS_BASE + offset]
      : (offset) => mem.read8(address(offset)),
    writeByte = stored
      ? (offset, value) => {
          sceneRoomState(mem.wram).actorRecords[id - RECORDS_BASE + offset] = value & BYTE_MASK;
        }
      : (offset, value) => mem.write8(address(offset), value & BYTE_MASK),
    byte = (offset) => ({
      enumerable: true,
      get: () => readByte(offset),
      set: (value) => writeByte(offset, value),
    }),
    word = (offset) => ({
      enumerable: true,
      get: () => readByte(offset) | (readByte(offset + 1) << BYTE_BITS),
      set(value) {
        writeByte(offset, value);
        writeByte(offset + 1, value >>> BYTE_BITS);
      },
    });
  record = Object.defineProperties(
    {
      id,
      // These callers store the low byte and the low word of their value; outside
      // actorRecords they keep the original's byte and word bus calls.
      writeCount(value) {
        const at = ACTOR_RECORD_SCHEMA.count.offset;
        if (stored) writeByte(at, value);
        else mem.write8(address(at), value);
      },
      writePropertyWord(value) {
        const at = ACTOR_RECORD_SCHEMA.holder.offset;
        if (!stored) return mem.write16(address(at), value);
        writeByte(at, value);
        writeByte(at + 1, value >>> BYTE_BITS);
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
