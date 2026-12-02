// Resolve a shared workspace word to its existing named owner. Complete words
// access the owner's array directly; odd, split and unowned words retain the
// caller's byte path. Descriptors follow late detachment without copying fields.
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { SCRATCH_SLOT_FIELDS, scratchSlots } from './scratch-slots.mjs';
import { UNPACKING_FIELDS, unpackingWork } from './unpacking-work.mjs';
import { AUDIO_WORK_FIELDS, audioWork } from './audio-work.mjs';
import { SERVICE_POINTER_FIELDS, servicePointers } from './service-pointers.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { COLLISION_FIELDS, collisionTable } from './collision.mjs';
import { SPRITE_FIELDS, spriteTable } from './sprites.mjs';
import { OBJECT_FIELDS, OBJECT_SLOTS, objectTable, hasDetachedObjects } from './objects.mjs';
import { scratchWord, scratchByte } from './workspace.mjs';
import { stateField } from './named-fields.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const objectSchema = Object.fromEntries(
  Object.entries(OBJECT_FIELDS).map(([name, base]) => [
    name,
    { base, count: OBJECT_SLOTS, bytes: 2, stride: 2 },
  ]),
);
// Resolve only when constructing a cached descriptor. Retain one range per field,
// rather than allocating a lookup entry for every word in the large map buffers.
const ownedFields = [];
for (const [schema, owner] of [
  [OBJECT_WORK_FIELDS, objectWork],
  [SCRATCH_SLOT_FIELDS, scratchSlots],
  [UNPACKING_FIELDS, unpackingWork],
  [AUDIO_WORK_FIELDS, audioWork],
  [SERVICE_POINTER_FIELDS, servicePointers],
  [FRONTEND_FIELDS, frontendState],
  [MATRIX_FIELDS, matrixState],
  [SCENE_ROOM_FIELDS, sceneRoomState],
  [COMBAT_FIELDS, combatState],
  [WINDOW_TEXT_FIELDS, windowsText],
  [CAMERA_MAP_FIELDS, cameraMaps],
  [COLLISION_FIELDS, collisionTable],
  [SPRITE_FIELDS, spriteTable],
  [objectSchema, (wram) => (hasDetachedObjects(wram) ? objectTable(wram) : undefined)],
])
  for (const [name, { base, count, bytes, stride = bytes }] of Object.entries(schema)) {
    ownedFields.push({ schema, owner, name, base, count, bytes, stride });
  }

function ownedWord(mem, at, keepLongFallback) {
  const field = ownedFields.find(
      ({ base, count, bytes, stride }) =>
        bytes === 2 &&
        at >= base &&
        at < base + count * stride &&
        Number.isInteger((at - base) / stride),
    ),
    fallback = scratchWord(mem, at);
  if (!field) return fallback;
  const { schema, owner, name, base, stride } = field,
    index = (at - base) / stride;
  // These two providers already used the long-memory fixture path. Retain it;
  // newly migrated callers keep their original bank-zero fallback below.
  if (keepLongFallback && (schema === OBJECT_WORK_FIELDS || schema === SCRATCH_SLOT_FIELDS))
    return stateField(mem, schema, owner, name, index);
  return {
    enumerable: true,
    get() {
      const values = owner(mem.wram)?.[name];
      return values ? values[index] : fallback.get();
    },
    set(value) {
      const values = owner(mem.wram)?.[name];
      if (values) values[index] = value;
      else fallback.set(value);
    },
  };
}

export const workspaceWord = (mem, at) => ownedWord(mem, at, true);

// Window/menu caller words historically use the supplied bank-zero methods.
// Keep that fixture path and their non-enumerable public properties until detached.
export function callerWord(mem, at) {
  const field = ownedWord(mem, at, false);
  field.enumerable = false;
  return field;
}

// Byte views share the same owner as complete words, preserving the other byte
// of a word and the holes of strided fields. Construction selects the store, as
// scratchByte did; the descriptor follows owners installed on that store later.
export function workspaceByte(wram, at) {
  const field = ownedFields.find(({ base, count, bytes, stride }) => {
      const offset = at - base;
      return (
        Number.isInteger(offset) &&
        offset >= 0 &&
        offset < count * stride &&
        offset % stride < bytes
      );
    }),
    fallback = scratchByte(wram, at);
  if (!field) return fallback;
  const { owner, name, base, stride } = field,
    offset = at - base,
    index = Math.floor(offset / stride),
    shift = (offset % stride) * BYTE_BITS,
    mask = BYTE_MASK << shift;
  return {
    enumerable: true,
    get() {
      const values = owner(wram)?.[name];
      return values ? (values[index] >>> shift) & BYTE_MASK : fallback.get();
    },
    set(value) {
      const values = owner(wram)?.[name];
      if (values) values[index] = (values[index] & ~mask) | ((value & BYTE_MASK) << shift);
      else fallback.set(value);
    },
  };
}
