// Named text composition workspace. Byte views preserve neighbouring scratch bytes;
// mask and text buffer indexes outside their buffers stop the task.
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { ownedField, indexedField } from './named-fields.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';
import { lowByte, highByte } from './service-words.mjs';
import { textWords } from './text-decoding.mjs';
// The words at A8, AB, AE and D2 keep frame state (the scratch probe, step 263) and
// stay shared with the window argument; the other drawing words are the text
// service's own (textWords in text-decoding.mjs).
const DRAWING_SCRATCH = { linePixels: 0xa8, pendingBytes: 0xab, windowArgument: 0 };
const SLOT_SCRATCH = { style: 0xae, characterIndex: 0xd2 };
const BYTE_SCRATCH = { styleByte: 0xae };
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
  Object.assign(descriptors, scratchSlotFields(wram, SLOT_SCRATCH));
  for (const [name, at] of Object.entries(BYTE_SCRATCH))
    descriptors[name] = workspaceByte(wram, at);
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
