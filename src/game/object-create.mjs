// Initialize the last free object slot and append its optional script. Creation
// arguments and the draw-list write retain their shared compatibility adapter.
import {
  objectCreationState,
  LAST_CREATION_SLOT,
  CREATION_CLOCK_START,
} from '../state/object-creation.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { argumentWords, tasksOf } from '../script/task-api.mjs';
import { KIND_FLAGS_OFFSET, KIND_TABLE } from '../data/kinds.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWordIn, setBankObjectWord, setObjectWordIn } from '../state/objects.mjs';

const LONG_MASK = 0xffffff,
  // A position argument is stored times four.
  POSITION_SHIFT = 2,
  // The kind table has six bytes per kind (kind * 4 + kind * 2).
  KIND_SHIFT = 1;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// Create an object (80:A835) from the direct page arguments.
export function createObject(mem, wram, a) {
  const state = objectCreationState(wram);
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
  const last = (state.drawIndex + 2) & WORD_MASK;
  state.drawIndex = last;
  // The draw list index may be damaged: the entry is written through the data bank.
  state.writeDrawObject(mem, a, last, slot);
  const script = state.script;
  if (script & WORD_SIGN) return;
  const task = tasksOf(a).append(script, argumentWords(mem, script));
  // The slot is read again from the direct page word 00, which the argument copy of
  // the append may have overwritten.
  setBankObjectWord(a, 'task', state.kind, task);
}

// The object creation on the scene runtime of h.
export function createObjectCall(h) {
  const { mem, wram } = sceneRuntime(h);
  createObject(mem, wram, h.a);
}

// Explicit creation arguments and the caller's result, which may differ from the
// allocated slot after task append. Property order preserves the caller's writes;
// getters can defer a dependent read until the preceding arguments are published.
// The compatibility core remains shared with script natives until their task
// argument copying and result publication no longer use overlapping caller words.
export function createObjectAt(mem, a, request) {
  return prepareObjectAt(mem, request).create(a);
}

// Some callers read a facing or random observation after publishing arguments.
// A prepared command consumes the live caller words when create runs, preserving
// those reads and any intervening aliases before slot allocation starts.
export function prepareObjectAt(mem, request) {
  const state = objectCreationState(mem.wram);
  Object.assign(state, request);
  return {
    update(arguments_) {
      Object.assign(state, arguments_);
    },
    get result() {
      return state.kind;
    },
    create(a) {
      createObject(mem, mem.wram, a);
      return state.kind;
    },
  };
}

// Create an actor's item at a position expressed in the creation function's units.
// Compatibility arguments stay here; callers keep coordinates and actor fields by name.
export function createActorItem(mem, a, actor, position) {
  return createObjectAt(mem, a, {
    get itemFlags() {
      return actor.flags;
    },
    get itemRecord() {
      return actor.record;
    },
    get kind() {
      return actor.kind;
    },
    get script() {
      return actor.script;
    },
    get x() {
      return position.x;
    },
    get y() {
      return position.y;
    },
    get height() {
      return position.height;
    },
  });
}
