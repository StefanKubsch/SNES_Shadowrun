// Named text composition workspace. Byte views preserve neighbouring scratch bytes;
// mask and text buffer indexes outside their buffers stop the task.
import { workspaceWord } from './workspace-words.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { ownedField, ownedByte, indexedField } from './named-fields.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';
import { lowByte, highByte } from './service-words.mjs';
import { textWords } from './text-decoding.mjs';
// The line pixels (A8), pending bytes (AB), style (AE) and character (D2) keep frame
// state and are the text owner's (windows-text.mjs, steps 268 and 270); the window
// argument stays shared; the other drawing words are the text service's own
// (textWords in text-decoding.mjs).
const DRAWING_SCRATCH = { windowArgument: 0 };
const OWN_WORDS = [
  'initialMask',
  'wordState',
  'glyphRow',
  'glyphBits',
  'pixelOffset',
  'workWord',
  'lineWidth',
  'linePosition',
];
const states = new WeakMap();
export function textDrawingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {};
  for (const [name, at] of Object.entries(DRAWING_SCRATCH))
    descriptors[name] = workspaceWord(wram, at);
  descriptors.linePixels = ownedField(wram, windowsText, 'textLinePixels');
  descriptors.pendingBytes = ownedField(wram, windowsText, 'textPendingBytes');
  descriptors.style = ownedField(wram, windowsText, 'textStyle');
  descriptors.characterIndex = ownedField(wram, windowsText, 'textCharacter');
  descriptors.styleByte = ownedByte(wram, windowsText, 'textStyle', 0, 0);
  const words = textWords(wram);
  for (const name of OWN_WORDS) descriptors[name] = words[name];
  descriptors.wordStateByte = lowByte(words.wordState);
  descriptors.glyphRowByte = lowByte(words.glyphRow);
  descriptors.glyphBitsByte = lowByte(words.glyphBits);
  descriptors.glyphHighByte = highByte(words.glyphBits);
  descriptors.workLowByte = lowByte(words.workWord);
  for (const [name, field] of Object.entries({
    readbackRequest: 'bufferReadback',
    uploadRequest: 'bufferUpload',
    uploadAddress: 'bufferAddress',
    uploadBytes: 'bufferBytes',
  }))
    descriptors[name] = ownedField(wram, windowsText, field);
  state = Object.defineProperties(
    {
      buffer: windowManagerState(wram),
      record: (handle) => windowState(wram, handle),
    },
    descriptors,
  );
  const bytes = new Map(),
    byte = (index) => {
      let field = bytes.get(index);
      if (!field) {
        field = indexedField(wram, WINDOW_TEXT_FIELDS, windowsText, 'mask', index);
        bytes.set(index, field);
      }
      return field;
    };
  state.readMaskByte = (index) => byte(index).get();
  state.writeMaskByte = (index, value) => byte(index).set(value);
  state.readMaskWord = (index) => byte(index).get() | (byte(index + 1).get() << BYTE_BITS);
  state.writeMaskWord = (index, value) => {
    byte(index).set(value);
    byte(index + 1).set(value >>> BYTE_BITS);
  };
  states.set(wram, state);
  return state;
}
