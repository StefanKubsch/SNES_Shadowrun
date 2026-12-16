// Frame callback, interrupt mask and scene-screen workspace.
// The callback stays an opaque compatibility token. Its two bus read paths retain
// their original access widths; scene sprites go to the front end's sprite buffer.
import { joinedWord, ownedField, ownedByte } from './named-fields.mjs';
import { scratchSlots, lowPageWord } from './scratch-slots.mjs';
import { frontendState } from './frontend.mjs';
import { clearColourWord } from './object-work.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
const CLEARED_SCENE_WORD = 0x2e;
// The interrupt mask's bits: the frame interrupt after each picture and the automatic
// controller read, in the original's byte layout (src/platform/interrupts.mjs).
export const FRAME_INTERRUPT = 0x80,
  AUTO_CONTROLLER_READ = 0x01;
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
      // The scene start clears the word at 2E (two scratch slot bytes).
      clearedSceneWord: lowPageWord(wram, CLEARED_SCENE_WORD),
    },
  );
  states.set(wram, state);
  return state;
}
