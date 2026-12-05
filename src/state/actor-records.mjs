// Mutable actor records share the saved scene owner's bytes. Record identifiers
// remain opaque legacy tokens until every object/actor consumer has migrated.
import { STATE_LAYOUT } from './state-layout.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { continuedByte } from './continued-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { actorRecordField } from './actor-record-schema.mjs';
import { OBJECT_FIELD_RULES } from './object-records.mjs';

const RECORDS = SCENE_ROOM_FIELDS.actorRecords,
  RECORDS_BASE = STATE_LAYOUT.sceneRoom.actorRecords,
  NO_TASK = OBJECT_FIELD_RULES.noTask;
// A hit on an object without a record or with its count used up stores the count
// word on the object's task as a record (src/game/object-hit.mjs). An object without a
// task holds NO_TASK (FFFF) there, and the original's indexed store reaches the
// following bank: record byte n is wall map byte n - 1. Its first byte stops the task.
const NO_TASK_WALL_MAP = [[sceneRoomState, SCENE_ROOM_FIELDS, 'wallMap']],
  NO_TASK_FIRST_WALL_BYTE = 1;

function recordByte(wram, id, offset) {
  if (id === NO_TASK) {
    if (offset >= NO_TASK_FIRST_WALL_BYTE)
      return continuedByte(wram, NO_TASK_WALL_MAP, offset - NO_TASK_FIRST_WALL_BYTE);
    const stop = () => taskStop('actor_record_open', { id, offset });
    return { enumerable: true, get: stop, set: stop };
  }
  const index = id - RECORDS_BASE + offset;
  if (!Number.isInteger(index) || index < 0 || index >= RECORDS.count)
    taskStop('actor_record_open', { id, offset });
  return {
    enumerable: true,
    get: () => sceneRoomState(wram).actorRecords[index],
    set(value) {
      sceneRoomState(wram).actorRecords[index] = value;
    },
  };
}

const games = new WeakMap();
export function actorRecordState(wram, id) {
  let records = games.get(wram);
  if (!records) games.set(wram, (records = new Map()));
  let record = records.get(id);
  if (record) return record;
  const byte = (offset) => recordByte(wram, id, offset),
    word = (offset) => {
      const low = byte(offset),
        high = byte(offset + 1);
      return {
        enumerable: true,
        get: () => low.get() | (high.get() << BYTE_BITS),
        set(value) {
          low.set(value & BYTE_MASK);
          high.set(value >>> BYTE_BITS);
        },
      };
    };
  record = Object.defineProperties(
    { id },
    Object.fromEntries(
      Object.entries({
        property: 'tagAndFlags',
        count: 'count',
        countWord: 'countWord',
        holder: 'holder',
      }).map(([name, field]) => [name, actorRecordField(field, byte, word)]),
    ),
  );
  records.set(id, record);
  return record;
}
