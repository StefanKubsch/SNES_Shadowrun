// Object initialization is independent of task argument collection and publication.
import { CREATION_CLOCK_START } from '../state/object-creation.mjs';
import { KIND_FLAGS_OFFSET, KIND_TABLE } from '../data/kinds.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { findFreeObject } from '../state/object-entries.mjs';

const LONG_MASK = 0xffffff,
  // A position argument is stored times four.
  POSITION_SHIFT = 2,
  // The kind table has six bytes per kind (kind * 4 + kind * 2).
  KIND_SHIFT = 1;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// Initialize the last free slot. Read each live input at its original boundary;
// publish the allocated slot before the kind-content read. No task is started here.
export function initializeObject(mem, request, publish) {
  const object = findFreeObject(mem.wram);
  if (!object) return;
  const slot = object.slot,
    kind = request.kind;
  object.kind = kind;
  for (const name of [
    'velocityX',
    'velocityY',
    'velocityZ',
    'depthRule',
    'boxX1',
    'boxX2',
    'boxY1',
    'boxY2',
    'boxHeight',
    'armour',
    'dialog',
    'motionActive',
    'pictureChange',
    'picture',
  ])
    object[name] = 0;
  const x = (request.x << POSITION_SHIFT) & WORD_MASK,
    y = (request.y << POSITION_SHIFT) & WORD_MASK;
  object.x = x;
  object.y = y;
  object.diagonal = ((x + y) & WORD_MASK) >>> 1;
  object.height = request.height << POSITION_SHIFT;
  for (const name of [
    'actionDirections',
    'vramSlotCount',
    'vramSlotHead',
    'direction',
    'record',
    'depthOrder',
  ])
    object[name] = 0;
  object.selection = WORD_MASK;
  object.number = WORD_MASK;
  object.animationClock = CREATION_CLOCK_START;
  object.frameRepeats = 1;
  // kind * 6 as kind * 4 + kind * 2, with the bit shifted out of kind * 2 as carry.
  const twice = (kind << KIND_SHIFT) & WORD_MASK,
    entry = ((twice << KIND_SHIFT) + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK;
  publish(slot, twice);
  object.flags = readWord(mem, KIND_TABLE + KIND_FLAGS_OFFSET + entry);
  return slot;
}
