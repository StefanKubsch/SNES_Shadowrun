// Compose initialization, draw publication and optional task creation in source order.
import { objectCreationState } from '../state/object-creation.mjs';
import { initializeObject } from './object-initialize.mjs';
import { argumentWords, tasksOf } from '../script/task-api.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { setBankObjectWord } from '../state/objects.mjs';

// Create an object (80:A835) from live caller inputs. The allocated slot stays local;
// draw publication and task append can independently replace the caller result.
export function createObject(mem, wram, a) {
  const state = objectCreationState(wram);
  const slot = initializeObject(mem, wram, state);
  if (slot === undefined) return;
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
