// Object initialization is independent of task argument collection and publication.
import { LAST_CREATION_SLOT, CREATION_CLOCK_START } from '../state/object-creation.mjs';
import { KIND_FLAGS_OFFSET, KIND_TABLE } from '../data/kinds.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWordIn, setObjectWordIn } from '../state/objects.mjs';

const LONG_MASK = 0xffffff,
  // A position argument is stored times four.
  POSITION_SHIFT = 2,
  // The kind table has six bytes per kind (kind * 4 + kind * 2).
  KIND_SHIFT = 1;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// Initialize the last free slot. Read each live input at its original boundary;
// publish the allocated slot before the kind-content read. No task is started here.
export function initializeObject(mem, wram, state) {
  let slot = LAST_CREATION_SLOT;
  while (!(objectWordIn(wram, 'kind', slot) & WORD_SIGN)) {
    slot -= 2;
    if (slot < 0) return;
  }
  const kind = state.kind;
  setObjectWordIn(wram, 'kind', slot, kind);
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
    setObjectWordIn(wram, name, slot, 0);
  const x = (state.x << POSITION_SHIFT) & WORD_MASK,
    y = (state.y << POSITION_SHIFT) & WORD_MASK;
  setObjectWordIn(wram, 'x', slot, x);
  setObjectWordIn(wram, 'y', slot, y);
  setObjectWordIn(wram, 'diagonal', slot, ((x + y) & WORD_MASK) >>> 1);
  setObjectWordIn(wram, 'height', slot, state.height << POSITION_SHIFT);
  for (const name of [
    'actionDirections',
    'vramSlotCount',
    'vramSlotHead',
    'direction',
    'record',
    'depthOrder',
  ])
    setObjectWordIn(wram, name, slot, 0);
  setObjectWordIn(wram, 'selection', slot, WORD_MASK);
  setObjectWordIn(wram, 'number', slot, WORD_MASK);
  setObjectWordIn(wram, 'animationClock', slot, CREATION_CLOCK_START);
  setObjectWordIn(wram, 'frameRepeats', slot, 1);
  state.kind = slot;
  // kind * 6 as kind * 4 + kind * 2, with the bit shifted out of kind * 2 as carry.
  const twice = (kind << KIND_SHIFT) & WORD_MASK,
    entry = ((twice << KIND_SHIFT) + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK;
  state.x = twice;
  setObjectWordIn(wram, 'flags', slot, readWord(mem, KIND_TABLE + KIND_FLAGS_OFFSET + entry));
  return slot;
}
