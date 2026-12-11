// Object initialization is independent of task argument collection and publication.
import { CREATION_CLOCK_START } from '../state/object-creation.mjs';
import { initialKindFlags } from '../content/kinds.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { findFreeObject } from '../state/object-entries.mjs';

// A position argument is stored times four.
const POSITION_SHIFT = 2;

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
    'tileSlotCount',
    'tileSlotHead',
    'direction',
    'record',
    'depthOrder',
  ])
    object[name] = 0;
  object.selection = WORD_MASK;
  object.number = WORD_MASK;
  object.animationClock = CREATION_CLOCK_START;
  object.frameRepeats = 1;
  publish(slot, (kind * 2) & WORD_MASK);
  object.flags = initialKindFlags(mem, kind);
  return slot;
}
