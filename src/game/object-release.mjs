// Release an object graphics chain and remove its drawn entry in source order.
import { taskStop } from '../system/task-stop.mjs';
import { objectLifecycleState, LIFECYCLE_FLAGS } from '../state/object-lifecycle.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// A free object kind.
const FREE_KIND = WORD_MASK;
// The draw list search steps one word; a full turn of the 16-bit index.
const ENTRY_BYTES = 2,
  INDEX_TURN = (WORD_MASK + 1) / ENTRY_BYTES;

// Clear graphics and return each tile slot to the shared free-list head.
export function releaseObjectGraphics(mem, a, slot) {
  const state = objectLifecycleState(mem, a),
    object = state.object(slot);
  for (const name of ['boxX1', 'boxX2', 'boxY1', 'boxY2', 'boxHeight', 'motionActive'])
    object[name] = 0;
  object.pictureChange = 0;
  object.picture = 0;
  object.actionDirections = 0;
  object.selection = WORD_MASK;
  object.animationClock = LIFECYCLE_FLAGS.animationClockStart;
  object.frameRepeats = 1;
  const count = object.vramSlotCount;
  if (count === 0) return;
  state.slotsLeft = count;
  state.freeCount = count + state.freeCount;
  do {
    const slot = object.vramSlotHead;
    object.vramSlotHead = state.readNext(slot);
    const free = state.freeHead;
    state.freeHead = slot;
    state.writeNext(slot, free);
    state.slotsLeft = state.slotsLeft - 1;
  } while (state.slotsLeft !== 0);
  object.vramSlotCount = 0;
}

// Free the kind and rotate later draw-list entries over this object.
export function removeObject(mem, a, removal) {
  const state = objectLifecycleState(mem, a);
  releaseObjectGraphics(mem, a, removal.object);
  state.object(removal.object).kind = FREE_KIND;
  let index = state.drawIndex;
  state.drawIndex = state.drawIndex - 1;
  state.drawIndex = state.drawIndex - 1;
  // Each entry from the end down moves one word down until the object's entry is
  // overwritten.
  let carried = state.readDraw(index);
  for (let step = 0; carried !== removal.object; step++) {
    if (step === INDEX_TURN) taskStop('draw_list_object_required');
    index = (index - ENTRY_BYTES) & WORD_MASK;
    const entry = state.readDraw(index);
    state.writeDraw(index, carried);
    carried = entry;
  }
}
