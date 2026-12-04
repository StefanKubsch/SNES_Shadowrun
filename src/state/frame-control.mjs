// Frame callback, interrupt control and scene-screen workspace.
// The callback stays an opaque compatibility token. Its two bus read paths retain
// their original access widths; scene sprites go to the front end's sprite buffer.
import { joinedWord, ownedField, ownedByte } from './named-fields.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { frontendState } from './frontend.mjs';
import { clearColourWord } from './object-work.mjs';
import { FRONTEND_SPRITE_SOURCE, setFrontendSpriteWord, writeStateByte } from './objects.mjs';
import * as W from '../data/wram.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
// The slot tail at 2E is the fourth of the tails from 25.
const CLEARED_SCENE_TAIL = 3;
export const SCENE_SPRITE_BUFFER = FRONTEND_SPRITE_SOURCE;
export const SCENE_LIST_BUFFER = Object.freeze({
  offset: W.SCENE_LAYER_HIGH,
  source: W.WRAM + W.SCENE_LAYER_HIGH,
});
const states = new WeakMap();
export function frameControlState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const pointer = ownedField(wram, frontendState, 'nmiCallback'),
    bank = ownedField(wram, frontendState, 'nmiCallbackBank');
  state = Object.defineProperties(
    {
      // The frame counter (the random state word) steps once per frame job.
      advanceCounter() {
        frontendState(wram).randomState[0] = frontendState(wram).randomState[0] + 1;
      },
      writeSceneSpriteWord: (offset, value) =>
        setFrontendSpriteWord(wram, 'entries', offset, value),
      // The palette shadow (from 0D1E) by byte offset. A long copy runs on past its 512
      // bytes into the object storage that follows, as the original's does.
      writeSceneColourByte: (offset, value) =>
        writeStateByte(wram, W.PALETTE_SHADOW + offset, value & BYTE_MASK),
    },
    {
      callback: {
        get: () => pointer.get() | (bank.get() << WORD_BITS),
        set(value) {
          pointer.set(value & WORD_MASK);
          bank.set(value >>> WORD_BITS);
        },
      },
      interruptMask: ownedField(wram, frontendState, 'interruptMask'),
      callbackOffset: pointer,
      // The scene list writes the bank as a word: its high byte is the first byte of
      // the scratch run at direct page 71 (step 280).
      callbackBankWord: joinedWord(bank, ownedByte(wram, scratchSlots, 'run71', 0, 0)),
      counter: ownedField(wram, frontendState, 'randomState'),
      counterByte: ownedByte(wram, frontendState, 'randomState', 0, 0),
      counterHigh: ownedByte(wram, frontendState, 'randomState', 0, 1),
      clearColour: clearColourWord(wram),
      // The scene start clears the word at 2E: two scratch slot bytes (2E and 2F).
      clearedSceneWord: joinedWord(
        ownedField(wram, scratchSlots, 'tails25', CLEARED_SCENE_TAIL),
        ownedField(wram, scratchSlots, 'tail2f'),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
