// Object fields and script-facing records, with live object and caller aliases.
import { partyState } from '../state/party.mjs';
import { longObjectWord, objectWord, setLongObjectWord, setObjectWord } from '../state/objects.mjs';
import { scriptRecordState, OBJECT_FIELD_RULES } from '../state/object-records.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// The object's flag word.
export const objectFlags = (mem, object) => objectWord(mem, 'flags', object);
// Replace the object's flag word.
export const setObjectFlags = (mem, object, flags) =>
  setObjectWord(mem, 'flags', object, flags & WORD_MASK);
// Set bits in the object's flag word.
export const setObjectFlagBits = (mem, object, bits) =>
  setObjectFlags(mem, object, objectFlags(mem, object) | bits);
// Keep only these bits of the object's flag word.
export const keepObjectFlagBits = (mem, object, bits) =>
  setObjectFlags(mem, object, objectFlags(mem, object) & bits);

// The object's record pointer (0: none).
export const objectRecord = (mem, object) => objectWord(mem, 'record', object);
const recordField = (mem, object, name) => scriptRecordState(mem, objectRecord(mem, object))[name];
// Byte 0 of the object's record (its meaning is still open).
export const recordFirstByte = (mem, object) => recordField(mem, object, 'firstByte');
// The flag byte of the object's record.
export const recordFlags = (mem, object) => recordField(mem, object, 'flags');
// The count byte of the object's record.
export const recordCount = (mem, object) => recordField(mem, object, 'count');
// The property word of the object's record.
export function recordProperty(mem, object) {
  return recordField(mem, object, 'property');
}
// A byte of the object's record changed by change(old) unless it has no record.
function changeRecordByte(mem, object, name, change) {
  const record = objectRecord(mem, object);
  if (record === 0) return;
  const entry = scriptRecordState(mem, record);
  entry[name] = change(entry[name], record) & BYTE_MASK;
}
// The flag byte of the object's record set to the low byte of flags.
export const setRecordFlags = (mem, object, flags) =>
  changeRecordByte(mem, object, 'flags', () => flags);
// Bits (low byte) set in the flag byte of the object's record.
export const setRecordFlagBits = (mem, object, bits) =>
  changeRecordByte(mem, object, 'flags', (old) => old | bits);
// Only these bits (low byte) kept in the flag byte of the object's record.
export const keepRecordFlagBits = (mem, object, bits) =>
  changeRecordByte(mem, object, 'flags', (old) => old & bits);
// The count byte of the object's record set to the low byte of count; guard
// (record, count) may change the count stored (the health cheat, src/game/cheats.mjs).
export const setRecordCount = (mem, object, count, guard = (_record, value) => value) =>
  changeRecordByte(mem, object, 'count', (_old, record) => guard(record, count & BYTE_MASK));

// Armour retains the object table long-index access path.
// The object's armour.
export const objectArmour = (mem, object) => longObjectWord(mem, 'armour', object);
// The object's armour set.
export const storeObjectArmour = (mem, object, armour) =>
  setLongObjectWord(mem, 'armour', object, armour & WORD_MASK);
// Raise or lower armour with word wrap.
export const raiseObjectArmour = (mem, object, amount) =>
  storeObjectArmour(mem, object, objectArmour(mem, object) + amount);
export const lowerObjectArmour = (mem, object, amount) =>
  storeObjectArmour(mem, object, objectArmour(mem, object) - amount);

// Read the object velocities through the existing object-state adapter.
export const objectVelocityX = (mem, object) => objectWord(mem, 'velocityX', object);
export const objectVelocityY = (mem, object) => objectWord(mem, 'velocityY', object);
export const objectVelocityZ = (mem, object) => objectWord(mem, 'velocityZ', object);
// Position and height in coarse box units.
const BOX_SHIFT = 2;
export const objectCoarseX = (mem, object) => objectWord(mem, 'x', object) >>> BOX_SHIFT;
export const objectCoarseY = (mem, object) => objectWord(mem, 'y', object) >>> BOX_SHIFT;
export const objectCoarseHeight = (mem, object) => objectWord(mem, 'height', object) >>> BOX_SHIFT;

// The object's facing direction (low byte).
export const objectDirection = (mem, object) => objectWord(mem, 'direction', object) & BYTE_MASK;
// The object's number.
export const objectNumber = (mem, object) => objectWord(mem, 'number', object);
// The sprite mode bits of the object's depth order word.
export const spriteMode = (mem, object) =>
  objectWord(mem, 'depthOrder', object) & OBJECT_FIELD_RULES.depthMask;
// The sprite mode bits replaced by mode (not masked: other bits it holds are
// Set too); the other depth order bits stay.
export const storeSpriteMode = (mem, object, mode) =>
  setObjectWord(
    mem,
    'depthOrder',
    object,
    (objectWord(mem, 'depthOrder', object) & OBJECT_FIELD_RULES.depthClearMask) | mode,
  );

// Detach the object from its task.
export const clearObjectTask = (mem, object) =>
  setObjectWord(mem, 'task', object, OBJECT_FIELD_RULES.noTask);
// Bind the object to the currently running task (of the task API).
export const bindObjectToCurrentTask = (mem, object, tasks) =>
  setObjectWord(mem, 'task', object, tasks.current());
// Set the object's X, Y and Z velocity.
export const setObjectVelocity = (mem, object, x, y, z) => {
  setObjectWord(mem, 'velocityX', object, x);
  setObjectWord(mem, 'velocityY', object, y);
  setObjectWord(mem, 'velocityZ', object, z);
};
// Stop the object (all three velocities zero).
export const clearObjectVelocity = (mem, object) => setObjectVelocity(mem, object, 0, 0, 0);
// Raise the object's height by four times amount (heights are in quarter
// Units), wrapping in 16 bits.
const QUARTERS = 4;
export const raiseObjectHeight = (mem, object, amount) =>
  setObjectWord(
    mem,
    'height',
    object,
    (((amount * QUARTERS) & WORD_MASK) + objectWord(mem, 'height', object)) & WORD_MASK,
  );

// The dialog record the action glove starts for the object (the original field plus its
// Slot, a long index).
export const setObjectDialog = (mem, object, dialog) =>
  setLongObjectWord(mem, 'dialog', object, dialog);
// Place the object at x, y and height.
export function setObjectPosition(mem, object, x, y, height) {
  setObjectWord(mem, 'x', object, x);
  setObjectWord(mem, 'y', object, y);
  setObjectWord(mem, 'height', object, height);
}
// TRUE (FFFF) when the object has no animation selected (FFFF), else 0.
export const hasNoAnimation = (mem, object) =>
  objectWord(mem, 'selection', object) === WORD_MASK ? WORD_MASK : 0;
// The property word of the object's record set to value unless it has no record.
function setRecordProperty(mem, object, value) {
  const record = objectRecord(mem, object);
  if (record === 0) return;
  scriptRecordState(mem, record).property = value;
}
// The record property set to the first group member's number (the original field).
export const setRecordPropertyFromGroup = (mem, object) =>
  setRecordProperty(mem, object, partyState(mem).member(0).number);
// The record property reset to 1538.
export const resetRecordProperty = (mem, object) =>
  setRecordProperty(mem, object, OBJECT_FIELD_RULES.propertyReset);
// TRUE (FFFF) when the object has a record whose property word is not
// Negative, else 0.
export function hasRecordProperty(mem, object) {
  const record = objectRecord(mem, object);
  return record !== 0 && !(recordProperty(mem, object) & WORD_SIGN) ? WORD_MASK : 0;
}
// Unless the object is hidden, its depth mode from its drawing flags: covered
// Gives both mode bits (8001), else bit 0; the other depth bits stay.
const DEPTH_MODE_FRONT = 1;
export function updateDepthMode(mem, object) {
  const flags = objectWord(mem, 'flags', object);
  if (flags & OBJECT_FIELD_RULES.hidden) return;
  const mode = flags & OBJECT_FIELD_RULES.covered ? OBJECT_FIELD_RULES.depthMask : DEPTH_MODE_FRONT;
  setObjectWord(
    mem,
    'depthOrder',
    object,
    (objectWord(mem, 'depthOrder', object) & OBJECT_FIELD_RULES.depthClearMask) | mode,
  );
}
