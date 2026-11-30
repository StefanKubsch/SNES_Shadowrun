// Shared creation arguments and draw-list adapter. Creation returns through kind;
// item flags/record overlap other callers' workspace and are never copied apart.
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { OBJECT_LIST_FIELDS, writeBankListWord, drawIndexField } from './object-lists.mjs';
export const LAST_CREATION_SLOT = W.OBJECT_LAST_SLOT;
export const CREATION_CLOCK_START = W.ANIMATION_CLOCK_START;
const CREATION_FIELDS = ['kind', 'x', 'y', 'height', 'script', 'itemRecord', 'itemFlags'];
const states = new WeakMap();
export function objectCreationState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram);
  state = Object.defineProperties(
    {
      writeDrawObject(mem, services, offset, slot) {
        // Creation publishes the supplied value without normalizing it first.
        writeBankListWord(mem, services, OBJECT_LIST_FIELDS.draw, offset, slot);
      },
    },
    {
      drawIndex: drawIndexField(wram),
      ...Object.fromEntries(
        CREATION_FIELDS.map((name) => [
          name,
          stateField(raw, OBJECT_WORK_FIELDS, objectWork, name),
        ]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
