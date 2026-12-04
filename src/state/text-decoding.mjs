// Shared decoder and width workspace. The source bank word deliberately overlaps
// the source pointer; byte fields preserve the other byte of their word aliases.
// The decoder's and the text drawing's locals are one service's own words
// (service-words.mjs, textWords); the character pair at D2 is the text owner's
// (windows-text.mjs) and the caller arguments stay shared.
import { argumentWords } from './object-work.mjs';
import { serviceWords, highByte } from './service-words.mjs';
import { windowManagerState } from './windows.mjs';
import { windowsText } from './windows-text.mjs';
import { ownedField } from './named-fields.mjs';
// The caller arguments by position.
const DECODER_ARGUMENTS = { textArgument: 1, widthTextArgument: 0 };
// The text service's own words; the drawing's work word at BA is the decoder's width.
export const textWords = serviceWords({
  initialMask: 0xa2,
  wordState: 0xa5,
  glyphRow: 0xb1,
  glyphBits: 0xb4,
  pixelOffset: 0xb7,
  workWord: 0xba,
  lineWidth: 0xbd,
  linePosition: 0xc0,
  sourcePointer: 0xcf,
  sourceBankWord: 0xd0,
});
const states = new WeakMap();
export function textDecodingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {},
    words = textWords(wram);
  Object.assign(descriptors, argumentWords(wram, DECODER_ARGUMENTS));
  descriptors.sourcePointer = words.sourcePointer;
  descriptors.sourceBankWord = words.sourceBankWord;
  descriptors.width = words.workWord;
  descriptors.characterPair = ownedField(wram, windowsText, 'textCharacter');
  for (const name of ['bitsRemaining', 'bitBuffer'])
    descriptors[name] = ownedField(wram, windowsText, name);
  descriptors.sourceBank = highByte(words.sourceBankWord);
  state = Object.defineProperties({ buffer: windowManagerState(wram) }, descriptors);
  states.set(wram, state);
  return state;
}
