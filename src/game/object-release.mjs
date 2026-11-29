// Release an object graphics chain and remove its drawn entry in source order.
import { taskStop } from '../system/task-stop.mjs';
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../state/object-lifecycle.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { bankObjectWord, setBankObjectWord, setLongObjectWord } from '../state/objects.mjs';

// A free object kind.
const FREE_KIND = WORD_MASK;
// The draw list search steps one word; a full turn of the 16-bit index.
const ENTRY_BYTES = 2,
  INDEX_TURN = (WORD_MASK + 1) / ENTRY_BYTES;

// Clear graphics and return each tile slot to the shared free-list head.
export function releaseObjectGraphics(mem, a) {
  const state = objectLifecycleState(mem, a);
  const object = state.objectArgument;
  for (const name of ['boxX1', 'boxX2', 'boxY1', 'boxY2', 'boxHeight', 'motionActive'])
    setLongObjectWord(mem, name, object, 0);
  setBankObjectWord(a, 'pictureChange', object, 0);
  setLongObjectWord(mem, 'picture', object, 0);
  setBankObjectWord(a, 'actionDirections', object, 0);
  setBankObjectWord(a, 'selection', object, WORD_MASK);
  setLongObjectWord(mem, 'animationClock', object, LIFECYCLE_FLAGS.animationClockStart);
  setLongObjectWord(mem, 'frameRepeats', object, 1);
  const count = bankObjectWord(a, 'vramSlotCount', object);
  if (count === 0) return;
  state.slotsLeft = count;
  state.freeCount = count + state.freeCount;
  do {
    const slot = bankObjectWord(a, 'vramSlotHead', object);
    setBankObjectWord(a, 'vramSlotHead', object, state.readNext(slot));
    const free = state.freeHead;
    state.freeHead = slot;
    state.writeNext(slot, free);
    state.slotsLeft = state.slotsLeft - 1;
  } while (state.slotsLeft !== 0);
  setBankObjectWord(a, 'vramSlotCount', object, 0);
}

// Free the kind and rotate later draw-list entries over this object.
export function removeObject(mem, a) {
  const state = objectLifecycleState(mem, a);
  releaseObjectGraphics(mem, a);
  setLongObjectWord(mem, 'kind', state.objectArgument, FREE_KIND);
  let index = state.drawIndex;
  state.drawIndex = state.drawIndex - 1;
  state.drawIndex = state.drawIndex - 1;
  // Each entry from the end down moves one word down until the object's entry is
  // overwritten.
  let carried = state.readDraw(index);
  for (let step = 0; carried !== state.objectArgument; step++) {
    if (step === INDEX_TURN) taskStop('draw_list_object_required');
    index = (index - ENTRY_BYTES) & WORD_MASK;
    const entry = state.readDraw(index);
    state.writeDraw(index, carried);
    carried = entry;
  }
}
