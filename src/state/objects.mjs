import { STATE_OWNERS } from './state-owners.mjs';
import { workOwner } from './work-owner.mjs';
import { dataBankOf } from '../system/data-bank.mjs';
// The object table: one entry per object slot, each field a named array
// (docs/STATE-MODEL-REBUILD.md, phase 2). Game code reads and writes objects through
// these fields instead of WRAM addresses.
//
// A slot value is what scripts and natives pass around: the slot's byte offset in the
// original word arrays (0, 2, ..., 0x56). index(slot) turns it into the entry number.
//
// The table owns independent typed arrays in every store. The original byte addresses
// remain an explicit compatibility boundary (readStateByte, writeStateByte) for
// overlapping intro, OAM and matrix data and indirect native arguments;
// tools/to-wram.mjs projects the fields for comparisons.
//
// Scripts also pass values that are no slot, above all FFFF for "none". The original
// then reads or writes the word at field + value: through its data bank 80 (the low
// WRAM mirror, so FFFF reaches the word just below the field) or, where it uses a long
// index, in bank 7E (FFFF reaches bank 7F). objectWord and longObjectWord keep that for
// such values; slots go through the arrays.
import { taskStop } from '../system/task-stop.mjs';
import { dataBankWord, setDataBankWord } from '../system/data-bank.mjs';
import {
  MOTION_ACTIVE,
  MOTION_MODE,
  MOTION_X,
  MOTION_Y,
  OBJECT_ACTION_DIRECTIONS,
  OBJECT_ANIMATION_CLOCK,
  OBJECT_ANIMATION_SPEED,
  OBJECT_ARMOUR,
  OBJECT_BOX_HEIGHT,
  OBJECT_BOX_X1,
  OBJECT_BOX_X2,
  OBJECT_BOX_Y1,
  OBJECT_BOX_Y2,
  OBJECT_DEPTH_BIAS,
  OBJECT_DEPTH_ORDER,
  OBJECT_DEPTH_RULE,
  OBJECT_DIAGONAL,
  OBJECT_DIALOG,
  OBJECT_DIRECTION,
  OBJECT_FLAGS,
  OBJECT_FRAME_COUNT,
  OBJECT_FRAME_OFFSET,
  OBJECT_FRAME_REPEATS,
  OBJECT_HEIGHT,
  OBJECT_KIND,
  OBJECT_NUMBER,
  OBJECT_LAST_SLOT,
  OBJECT_PALETTE,
  OBJECT_PICTURE,
  OBJECT_PICTURE_CHANGE,
  OBJECT_RECORD,
  OBJECT_SELECTION,
  OBJECT_TASK,
  OBJECT_VELOCITY_X,
  OBJECT_VELOCITY_Y,
  OBJECT_VELOCITY_Z,
  OBJECT_VRAM_SLOT_COUNT,
  OBJECT_VRAM_SLOT_HEAD,
  OBJECT_X,
  OBJECT_Y,
  OAM_SHADOW,
  OAM_SHADOW_HIGH,
  MENU_ROW_DISABLED,
  MENU_ROW_DISABLED_BYTES,
  INTRO_NEAR_ANIMATIONS,
  INTRO_FAR_ANIMATIONS,
  INTRO_NEAR_X,
  INTRO_FAR_X,
  INTRO_NEAR_Y,
  INTRO_FAR_Y,
  INTRO_NEAR_EVENT,
  INTRO_FAR_EVENT,
  SCENE_ARGUMENT,
  SCENE_ARGUMENT_MOVED,
  SCENE_ANIMATION_STEP,
  SCENE_COUNTER,
  FRONTEND_FRAME_COUNTER,
  MATRIX_COLOUR_CYCLE_A,
  MATRIX_COLOUR_CYCLE_B,
  MATRIX_TEXT_COLUMNS,
  MATRIX_TEXT_COUNT,
  MATRIX_TEXT_PALETTE,
  MATRIX_TEXT_FILL,
  MATRIX_TEXT_LINE,
  MATRIX_TEXT_LINES,
  MATRIX_TEXT_SCROLL,
  MATRIX_TEXT_CURSOR,
  MATRIX_TEXT_CURSOR_SHOWN,
  MATRIX_TEXT_DELAY,
  MATRIX_OBJECT_END,
  MATRIX_OBJECT_TYPE,
  MATRIX_OBJECT_FLAGS,
  MATRIX_OBJECT_PICTURE,
  MATRIX_DIRECTION,
  MATRIX_TURN_TARGET,
  WRAM,
} from '../data/wram.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { OAM_BYTES, OAM_HIGH_TABLE_BYTES } from '../constants/ppu.mjs';

const SLOT_BYTES = Uint16Array.BYTES_PER_ELEMENT,
  WRAM_BYTES = 0x20000,
  LOW_WRAM_END = 0x2000;
export const OBJECT_SLOTS = OBJECT_LAST_SLOT / SLOT_BYTES + 1;

// Field name: WRAM array of the original. All fields are 16-bit words.
const FIELDS = Object.freeze({
  x: OBJECT_X,
  y: OBJECT_Y,
  height: OBJECT_HEIGHT,
  velocityX: OBJECT_VELOCITY_X,
  velocityY: OBJECT_VELOCITY_Y,
  velocityZ: OBJECT_VELOCITY_Z,
  // (x + y) / 2, the depth sort's key.
  diagonal: OBJECT_DIAGONAL,
  flags: OBJECT_FLAGS,
  // Signed collision box extents in quarter units, from the action record header.
  boxX1: OBJECT_BOX_X1,
  boxX2: OBJECT_BOX_X2,
  boxY1: OBJECT_BOX_Y1,
  boxY2: OBJECT_BOX_Y2,
  boxHeight: OBJECT_BOX_HEIGHT,
  // The motion towards a target: 1 while started, its mode (0 straight, 1 axis by
  // axis) and the target (a point times four, or X 0 and the target object in Y).
  motionActive: MOTION_ACTIVE,
  motionMode: MOTION_MODE,
  motionX: MOTION_X,
  motionY: MOTION_Y,
  // Index into the kind table; bit 15 set marks a free slot.
  kind: OBJECT_KIND,
  number: OBJECT_NUMBER,
  // The task the object belongs to (negative: none) and its record pointer (0: none).
  task: OBJECT_TASK,
  record: OBJECT_RECORD,
  armour: OBJECT_ARMOUR,
  // The dialog record the action glove starts.
  dialog: OBJECT_DIALOG,
  // Low byte: the facing direction.
  direction: OBJECT_DIRECTION,
  // Drawing: depth sort rule, bias and order bits; the animation selection (FFFF none),
  // the action record's direction list, the picture and its pending change, the
  // palette and the VRAM slot chain.
  depthRule: OBJECT_DEPTH_RULE,
  depthBias: OBJECT_DEPTH_BIAS,
  depthOrder: OBJECT_DEPTH_ORDER,
  selection: OBJECT_SELECTION,
  actionDirections: OBJECT_ACTION_DIRECTIONS,
  picture: OBJECT_PICTURE,
  pictureChange: OBJECT_PICTURE_CHANGE,
  palette: OBJECT_PALETTE,
  vramSlotCount: OBJECT_VRAM_SLOT_COUNT,
  vramSlotHead: OBJECT_VRAM_SLOT_HEAD,
  // Animation: speed added to the clock, the repeats left of the frame word, its offset
  // in the frame stream and the frame count.
  animationSpeed: OBJECT_ANIMATION_SPEED,
  animationClock: OBJECT_ANIMATION_CLOCK,
  frameRepeats: OBJECT_FRAME_REPEATS,
  frameOffset: OBJECT_FRAME_OFFSET,
  frameCount: OBJECT_FRAME_COUNT,
});
export const OBJECT_FIELDS = FIELDS;

// The object table is resident like every work owner (work-owner.mjs): it holds its
// fields for a store from the first access on, importing the store's bytes once at
// that moment. The live game calls detachObjectStorage at construction to name that
// moment; objectTable is the same function.
const owner = workOwner(
  Object.fromEntries(
    Object.entries(FIELDS).map(([name, base]) => [
      name,
      { base, count: OBJECT_SLOTS, bytes: 2, stride: 2 },
    ]),
  ),
);
export const OBJECT_SCHEMA = owner.schema;
export const objectTable = owner.table;
export const detachObjectStorage = owner.detach;

// Whether a value is a slot of the table.
export const isObjectSlot = (slot) =>
  Number.isInteger(slot) && slot >= 0 && slot <= OBJECT_LAST_SLOT && slot % SLOT_BYTES === 0;

// The word a field holds for the no-object value FFFF, which the original indexes like a
// slot: one byte before the field, it joins the high byte of the preceding field's last
// entry and the low byte of the first entry. Without such a preceding field the task stops.
export const NO_OBJECT = WORD_MASK;
const LAST_ENTRY = OBJECT_SLOTS - 1;
export function noObjectWord(wram, name) {
  const { base } = OBJECT_SCHEMA[name],
    before = Object.keys(OBJECT_SCHEMA).find(
      (field) => OBJECT_SCHEMA[field].base + OBJECT_SLOTS * SLOT_BYTES === base,
    );
  if (!before) taskStop('object_slot_required', { slot: NO_OBJECT, name });
  const table = objectTable(wram);
  return (table[before][LAST_ENTRY] >>> BYTE_BITS) | ((table[name][0] & BYTE_MASK) << BYTE_BITS);
}

// The front end's sprite buffer: the title, start menu, intro, cutscenes, Matrix and
// the scene screen build their 512 bytes of sprite entries and 32 size bytes in the
// object table's storage (height entry 35 to frame count entry 42), where no room
// objects live while they run. The game's own sprite list is sprites.mjs. Offsets
// count from the first sprite entry ('entries') or the first size byte ('sizes') and
// may run on from the entries into the sizes; past the buffer the task stops.
// FRONTEND_SPRITE_SOURCE is the buffer's bus address for the sprite transfer.
export const FRONTEND_SPRITE_SOURCE = WRAM + OAM_SHADOW;
const FRONTEND_SPRITES = Object.freeze({ entries: OAM_SHADOW, sizes: OAM_SHADOW_HIGH });
function frontendSpriteAt(table, offset) {
  const at = FRONTEND_SPRITES[table] + offset;
  if (!Number.isInteger(offset) || at < OAM_SHADOW || at >= OAM_SHADOW + OAM_BYTES)
    taskStop('state_index_open', { name: 'frontendSprites', index: offset });
  return at;
}
export const frontendSpriteByte = (wram, table, offset) =>
  owner.byte(wram, frontendSpriteAt(table, offset));
export const setFrontendSpriteByte = (wram, table, offset, value) =>
  owner.setByte(wram, frontendSpriteAt(table, offset), value & BYTE_MASK);
export const frontendSpriteWord = (wram, table, offset) =>
  frontendSpriteByte(wram, table, offset) |
  (frontendSpriteByte(wram, table, offset + 1) << BYTE_BITS);
export function setFrontendSpriteWord(wram, table, offset, value) {
  setFrontendSpriteByte(wram, table, offset, value);
  setFrontendSpriteByte(wram, table, offset + 1, value >>> BYTE_BITS);
}
export function clearFrontendSpriteSizes(wram) {
  for (let offset = 0; offset < OAM_HIGH_TABLE_BYTES; offset++)
    setFrontendSpriteByte(wram, 'sizes', offset, 0);
}
// The start menu's disabled-row words (16, by byte offset), likewise in the object
// table's storage (direction entries 6 to 21). An odd offset or one past the 16 words
// stops the task.
function menuRowIndex(offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= MENU_ROW_DISABLED_BYTES || offset & 1)
    taskStop('state_index_open', { name: 'menuRowDisabled', index: offset });
  return (MENU_ROW_DISABLED - OBJECT_DIRECTION + offset) / SLOT_BYTES;
}
export const menuRowDisabled = (wram, offset) => objectTable(wram).direction[menuRowIndex(offset)];
export function setMenuRowDisabled(wram, offset, value) {
  objectTable(wram).direction[menuRowIndex(offset)] = value;
}
export function enableMenuRows(wram) {
  for (let offset = 0; offset < MENU_ROW_DISABLED_BYTES; offset += SLOT_BYTES)
    setMenuRowDisabled(wram, offset, 0);
}
// The intro's object lists and the frontend scene words, by name, likewise in the
// object table's storage between the sprite buffer and the menu rows. The scenes
// that use them never run together, so names may share words: the cutscene argument
// is the intro's first near x, the intro events are the cutscene's animation step
// and counter, and the scene brightness target and brightness are the two bytes of
// the frame counter. A word index past a list stops the task.
const INTRO_LIST_WORDS = 8;
const frontendWord = (base, count = 1) => Object.freeze({ base, count });
export const FRONTEND_WORK = Object.freeze({
  introNearAnimations: frontendWord(INTRO_NEAR_ANIMATIONS, INTRO_LIST_WORDS),
  introFarAnimations: frontendWord(INTRO_FAR_ANIMATIONS, INTRO_LIST_WORDS),
  introNearX: frontendWord(INTRO_NEAR_X, INTRO_LIST_WORDS),
  introFarX: frontendWord(INTRO_FAR_X, INTRO_LIST_WORDS),
  introNearY: frontendWord(INTRO_NEAR_Y, INTRO_LIST_WORDS),
  introFarY: frontendWord(INTRO_FAR_Y, INTRO_LIST_WORDS),
  introNearEvent: frontendWord(INTRO_NEAR_EVENT),
  introFarEvent: frontendWord(INTRO_FAR_EVENT),
  sceneArgument: frontendWord(SCENE_ARGUMENT),
  sceneArgumentMoved: frontendWord(SCENE_ARGUMENT_MOVED),
  sceneAnimationStep: frontendWord(SCENE_ANIMATION_STEP),
  sceneCounter: frontendWord(SCENE_COUNTER),
  frameCounter: frontendWord(FRONTEND_FRAME_COUNTER),
});
// The Matrix keeps its colour cycles, text window words and five of its object
// lists (33 words each, by object) in the object table's storage, likewise named.
// Its x and x speed lists run on into the Matrix owner and resolve per word.
const MATRIX_OBJECTS = MATRIX_OBJECT_END / SLOT_BYTES;
export const MATRIX_WORK = Object.freeze({
  colourCycleA: frontendWord(MATRIX_COLOUR_CYCLE_A),
  colourCycleB: frontendWord(MATRIX_COLOUR_CYCLE_B),
  textColumns: frontendWord(MATRIX_TEXT_COLUMNS),
  textCount: frontendWord(MATRIX_TEXT_COUNT),
  textPalette: frontendWord(MATRIX_TEXT_PALETTE),
  textFill: frontendWord(MATRIX_TEXT_FILL),
  textLine: frontendWord(MATRIX_TEXT_LINE),
  textLines: frontendWord(MATRIX_TEXT_LINES),
  textScroll: frontendWord(MATRIX_TEXT_SCROLL),
  textCursor: frontendWord(MATRIX_TEXT_CURSOR),
  textCursorShown: frontendWord(MATRIX_TEXT_CURSOR_SHOWN),
  textDelay: frontendWord(MATRIX_TEXT_DELAY),
  objectKinds: frontendWord(MATRIX_OBJECT_TYPE, MATRIX_OBJECTS),
  objectFlags: frontendWord(MATRIX_OBJECT_FLAGS, MATRIX_OBJECTS),
  objectPictures: frontendWord(MATRIX_OBJECT_PICTURE, MATRIX_OBJECTS),
  directions: frontendWord(MATRIX_DIRECTION, MATRIX_OBJECTS),
  turnTargets: frontendWord(MATRIX_TURN_TARGET, MATRIX_OBJECTS),
});
// The object field entry that holds a named word of a union table.
function unionEntry(table, name, index) {
  const { base, count } = table[name];
  if (!Number.isInteger(index) || index < 0 || index >= count)
    taskStop('state_index_open', { name, index });
  const at = base + index * SLOT_BYTES,
    field = Object.keys(FIELDS).find(
      (key) => at >= FIELDS[key] && at < FIELDS[key] + OBJECT_SLOTS * SLOT_BYTES,
    );
  if (!field) taskStop('state_index_open', { name, index });
  return { field, entry: (at - FIELDS[field]) / SLOT_BYTES };
}
function unionWord(wram, table, name, index) {
  const { field, entry } = unionEntry(table, name, index);
  return {
    enumerable: true,
    get: () => objectTable(wram)[field][entry],
    set(value) {
      objectTable(wram)[field][entry] = value;
    },
  };
}
// A Matrix word as a property descriptor.
export const matrixWorkWord = (wram, name, index = 0) => unionWord(wram, MATRIX_WORK, name, index);
// A frontend word as a property descriptor.
export const frontendWorkWord = (wram, name, index = 0) =>
  unionWord(wram, FRONTEND_WORK, name, index);
// One byte (0 low, 1 high) of a frontend word as a property descriptor.
export function frontendWorkByte(wram, name, byte, index = 0) {
  const { field, entry } = unionEntry(FRONTEND_WORK, name, index),
    shift = byte * BYTE_BITS;
  return {
    enumerable: true,
    get: () => (objectTable(wram)[field][entry] >>> shift) & BYTE_MASK,
    set(value) {
      const words = objectTable(wram)[field];
      words[entry] = (words[entry] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
    },
  };
}

// The entry number of a slot; anything but a slot of the table stops the task. For loops
// over the table and slots the game made itself.
export function objectIndex(slot) {
  if (!isObjectSlot(slot)) taskStop('object_slot_required', { slot });
  return slot / SLOT_BYTES;
}

// A field of the object a script names: the entry for a slot, else the original's word
// through the data bank 80.
export function objectWord(mem, name, slot) {
  if (isObjectSlot(slot)) return objectTable(mem.wram)[name][slot / SLOT_BYTES];
  return dataBankWord(mem, FIELDS[name], slot);
}
export function setObjectWord(mem, name, slot, value) {
  if (isObjectSlot(slot)) objectTable(mem.wram)[name][slot / SLOT_BYTES] = value;
  else setDataBankWord(mem, FIELDS[name], slot, value & WORD_MASK);
}
// The same on the WRAM alone: a value that is no slot reaches WRAM at field + value,
// wrapping at the end of WRAM.
const wramAt = (name, slot) => (FIELDS[name] + slot) % WRAM_BYTES;
export function objectWordIn(wram, name, slot) {
  if (isObjectSlot(slot)) return objectTable(wram)[name][slot / SLOT_BYTES];
  const at = wramAt(name, slot);
  return readStateByte(wram, at) | (readStateByte(wram, (at + 1) % WRAM_BYTES) << BYTE_BITS);
}
export function setObjectWordIn(wram, name, slot, value) {
  if (isObjectSlot(slot)) {
    objectTable(wram)[name][slot / SLOT_BYTES] = value;
    return;
  }
  const at = wramAt(name, slot);
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, (at + 1) % WRAM_BYTES, (value >>> BYTE_BITS) & BYTE_MASK);
}
// A field through the original's data bank 80 where only the low WRAM mirror is safe:
// a value whose word lies at or above 2000 stops the task.
export function lowObjectWord(wram, name, slot) {
  const base = FIELDS[name];
  if (base + slot + 1 >= LOW_WRAM_END) taskStop('object_slot_required', { base, index: slot });
  return objectWordIn(wram, name, slot);
}
export function setLowObjectWord(wram, name, slot, value) {
  const base = FIELDS[name];
  if (base + slot + 1 >= LOW_WRAM_END) taskStop('object_slot_required', { base, index: slot });
  setObjectWordIn(wram, name, slot, value);
}
// A field through the caller's explicit data bank, or its compatibility register,
// for values that are no slot.
const bankAddress = (a, name, slot) =>
  ((dataBankOf(a) << WORD_BITS) + FIELDS[name] + slot) & LONG_MASK;
export function bankObjectWord(a, name, slot) {
  if (isObjectSlot(slot)) return objectTable(a.mem.wram)[name][slot / SLOT_BYTES];
  return a.mem.read16(bankAddress(a, name, slot));
}
export function setBankObjectWord(a, name, slot, value) {
  if (isObjectSlot(slot)) objectTable(a.mem.wram)[name][slot / SLOT_BYTES] = value;
  else a.mem.write16(bankAddress(a, name, slot), value & WORD_MASK);
}
// The same with the original's long index in bank 7E for values that are no slot.
const longAddress = (name, slot) => (WRAM + FIELDS[name] + slot) & LONG_MASK;
export function longObjectWord(mem, name, slot) {
  if (isObjectSlot(slot)) return objectTable(mem.wram)[name][slot / SLOT_BYTES];
  return mem.read16(longAddress(name, slot));
}
export function setLongObjectWord(mem, name, slot, value) {
  if (isObjectSlot(slot)) objectTable(mem.wram)[name][slot / SLOT_BYTES] = value;
  else mem.write16(longAddress(name, slot), value & WORD_MASK);
}

// Route each legacy byte straight to its owner. Unowned workspace takes the raw
// path without probing every subsystem's WeakMap on each native read or write.
const byteReaders = [],
  byteWriters = [];
for (const { schema, byte: read, setByte: write } of [owner, ...STATE_OWNERS])
  for (const { base, count, bytes = 2, stride = bytes } of Object.values(schema))
    for (let index = 0; index < count; index++)
      for (let byte = 0; byte < bytes; byte++) {
        byteReaders[base + index * stride + byte] = read;
        byteWriters[base + index * stride + byte] = write;
      }
// A diagnostic observer of accesses that reach the old byte image because no owner
// holds the byte (tests use it to prove live play needs no raw workspace); null in play.
let rawWorkspaceObserver = null;
export function observeRawWorkspace(observer) {
  const previous = rawWorkspaceObserver;
  rawWorkspaceObserver = observer;
  return () => {
    rawWorkspaceObserver = previous;
  };
}
export function readStateByte(wram, at) {
  const read = byteReaders[at],
    value = read ? read(wram, at) : undefined;
  if (value !== undefined) return value;
  if (rawWorkspaceObserver !== null) rawWorkspaceObserver(wram, at, false);
  return wram[at];
}
export function writeStateByte(wram, at, value) {
  const write = byteWriters[at];
  if (!write || !write(wram, at, value)) {
    if (rawWorkspaceObserver !== null) rawWorkspaceObserver(wram, at, true);
    wram[at] = value;
  }
  return value;
}
export const readStateWord = (wram, at) =>
  readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
export function writeStateWord(wram, at, value) {
  writeStateByte(wram, at, value);
  writeStateByte(wram, at + 1, value >>> BYTE_BITS);
}
export function fillStateBytes(wram, value, start, end) {
  for (let at = start; at < end; at++) writeStateByte(wram, at, value);
}
