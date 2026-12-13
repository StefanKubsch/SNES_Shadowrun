// Prologue and title animation state, with shared original workspace aliases.
import { objectWork } from './object-work.mjs';
import { frontendPhaseWords } from './frontend-phase.mjs';
import { ownedField } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
const states = new WeakMap();
export function titleState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const prologue = frontendPhaseWords(wram, 'prologue');
  state = Object.defineProperties(
    {},
    {
      prologueRead: prologue.read,
      prologueDelay: prologue.delay,
      prologueScroll: prologue.scroll,
      ...frontendPhaseWords(wram, 'title'),
      tileSlots: ownedField(wram, objectWork, 'freeCount'),
      held: ownedField(wram, frontendState, 'padHeld'),
    },
  );
  states.set(wram, state);
  return state;
}
