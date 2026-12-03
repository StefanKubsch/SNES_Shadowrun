// Frame callback, interrupt control and scene-screen workspace.
// The callback stays an opaque compatibility token. Its two bus read paths retain
// their original access widths; scene sprites go to the front end's sprite buffer.
import { ownedField, ownedByte } from './named-fields.mjs';
import { frontendState } from './frontend.mjs';
import { clearColourWord } from './object-work.mjs';
import { FRONTEND_SPRITE_SOURCE, setFrontendSpriteWord } from './objects.mjs';
import * as W from '../data/wram.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
const CLEARED_SCENE_WORD = 0x2e;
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
      readCallback: (mem) =>
        mem.read16(W.WRAM + W.NMI_CALLBACK) |
        (mem.read8(W.WRAM + W.NMI_CALLBACK_BANK) << WORD_BITS),
      readCallbackBankZero: (mem) =>
        mem.read16Bank0(W.NMI_CALLBACK) | (mem.read8(W.NMI_CALLBACK_BANK) << WORD_BITS),
      // The frame counter (the random state word) steps once per frame job.
      advanceCounter() {
        frontendState(wram).randomState[0] = frontendState(wram).randomState[0] + 1;
      },
      writeSceneSpriteWord: (offset, value) =>
        setFrontendSpriteWord(wram, 'entries', offset, value),
      writeSceneColourByte: (mem, offset, value) =>
        mem.write8(W.WRAM + W.PALETTE_SHADOW + offset, value),
    },
    {
      callback: {
        get: () => pointer.get() | (bank.get() << WORD_BITS),
        set(value) {
          pointer.set(value & WORD_MASK);
          bank.set(value >>> WORD_BITS);
        },
      },
      interruptMask: workspaceByte(wram, W.NMITIMEN_SHADOW),
      callbackOffset: pointer,
      callbackBankWord: workspaceWord(wram, W.NMI_CALLBACK_BANK),
      counter: ownedField(wram, frontendState, 'randomState'),
      counterByte: ownedByte(wram, frontendState, 'randomState', 0, 0),
      counterHigh: ownedByte(wram, frontendState, 'randomState', 0, 1),
      clearColour: clearColourWord(wram),
      clearedSceneWord: workspaceWord(wram, CLEARED_SCENE_WORD),
    },
  );
  states.set(wram, state);
  return state;
}
