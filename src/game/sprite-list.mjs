// Sort and draw the visible objects, keeping sprite zero for the glove, then hide
// unused entries and queue the frame. Per-object occlusion remains a separate layer.
import { spritePassState, SPRITE_NOT_DRAWN } from '../state/sprite-pass.mjs';
import { sortDrawListInPlace } from './depth-sort.mjs';
import { paletteSlotInPlace } from './palette-slots.mjs';
import { clearPaletteSlots } from './game-screen.mjs';
import { enterObjectSpritesInPlace } from './object-sprites.mjs';
import { pictureWord } from '../content/pictures.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { lowObjectWord, objectWordIn } from '../state/objects.mjs';

const FIRST_OBJECT_SPRITE = 1;

// Build the sprite list (80:B8DE) on the access h of the caller (data bank 80), for
// lifted callers without the JSR frame (its own JSR and JSL calls keep theirs).
export function buildSpritesInPlace(h) {
  const { wram } = h.a.mem,
    state = spritePassState(wram);
  sortDrawListInPlace(h);
  // The palette slots reset 81:A840, without its JSL frame.
  clearPaletteSlots(wram);
  // The OAM high table fill 81:A7FC, without its JSL frame (the return word lies only
  // in free stack bytes).
  state.resetSizes();
  const player = state.player;
  if (!(player & WORD_SIGN)) {
    const palette = lowObjectWord(wram, 'palette', player);
    paletteSlotInPlace(wram, palette);
  }
  // Sprite 0 stays reserved (the glove sprite of the game NMI).
  state.spriteIndex = FIRST_OBJECT_SPRITE;
  let index = state.lastIndex;
  while (!(index & WORD_SIGN)) {
    const slot = state.readObject(index),
      flags = lowObjectWord(wram, 'flags', slot);
    if (!(flags & SPRITE_NOT_DRAWN)) {
      // The picture word is read in bank 7E (a long read).
      const picture = objectWordIn(wram, 'picture', slot);
      if (picture) enterObjectSpritesInPlace(h, slot, pictureWord(h.a.mem, 'layouts', picture));
    }
    index = (index - 2) & WORD_MASK;
  }
  state.hideRemaining();
  state.jobs = (state.jobs + 1) & WORD_MASK;
}
