// Shake the player while the hit countdown runs; the last frame stops movement.
import { hitState } from '../state/hits.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { lowObjectWord, setLowObjectWord } from '../state/objects.mjs';

const SPEED = 4;

// Shake the hit player figure (80:DE94). Returns the player's slot, the X the
// original leaves.
export function shakeHitPlayer(wram) {
  const state = hitState(workspaceMemory(wram)),
    slot = state.player;
  if (slot & WORD_SIGN) return slot;
  const frames = state.frames;
  if (!frames) return slot;
  state.frames = frames - 1;
  // The original's data bank 80 reaches the object tables only below 2000.
  const x = frames === 1 ? 0 : frames & 1 ? -SPEED : SPEED;
  lowObjectWord(wram, 'velocityY', slot);
  setLowObjectWord(wram, 'velocityX', slot, x & WORD_MASK);
  setLowObjectWord(wram, 'velocityY', slot, -x & WORD_MASK);
  return slot;
}
