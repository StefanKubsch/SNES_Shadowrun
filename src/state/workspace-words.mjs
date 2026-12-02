// Resolve a shared workspace word to its existing named owner. Complete words
// access the owner's array directly; odd, split and unowned words retain the
// caller's byte path. Descriptors follow late detachment without copying fields.
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { SCRATCH_SLOT_FIELDS, scratchSlots } from './scratch-slots.mjs';
import { UNPACKING_FIELDS, unpackingWork } from './unpacking-work.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { COLLISION_FIELDS, collisionTable } from './collision.mjs';
import { SPRITE_FIELDS, spriteTable } from './sprites.mjs';
import { OBJECT_FIELDS, OBJECT_SLOTS, objectTable, hasDetachedObjects } from './objects.mjs';
import { scratchWord } from './workspace.mjs';
import { stateField } from './named-fields.mjs';

const objectSchema = Object.fromEntries(
  Object.entries(OBJECT_FIELDS).map(([name, base]) => [
    name,
    { base, count: OBJECT_SLOTS, bytes: 2, stride: 2 },
  ]),
);
// Resolve only when constructing a cached descriptor. Retain one range per field,
// rather than allocating a lookup entry for every word in the large map buffers.
const wordFields = [];
for (const [schema, owner] of [
  [OBJECT_WORK_FIELDS, objectWork],
  [SCRATCH_SLOT_FIELDS, scratchSlots],
  [UNPACKING_FIELDS, unpackingWork],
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
    if (bytes !== 2) continue;
    wordFields.push({ schema, owner, name, base, count, stride });
  }

function ownedWord(mem, at, keepLongFallback) {
  const field = wordFields.find(
      ({ base, count, stride }) =>
        at >= base && at < base + count * stride && Number.isInteger((at - base) / stride),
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
