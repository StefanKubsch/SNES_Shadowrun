import { frameRequests } from '../platform/frame-requests.mjs';
// Named text composition workspace. Byte views preserve neighbouring scratch bytes;
// mask and text buffer indexes outside their buffers stop the task.
import { argumentWords } from './object-work.mjs';
import { windowState, windowManagerState } from './windows.mjs';
import { windowsText } from './windows-text.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { lowByte } from './service-words.mjs';
import { textWords } from './text-decoding.mjs';
// The line pixels (A8), pending bytes (AB), style (AE) and character (D2) keep frame
// state and are the text owner's (windows-text.mjs, steps 268 and 270); the window
// argument stays shared; the other drawing words are the text service's own
// (textWords in text-decoding.mjs).
const DRAWING_SCRATCH = { windowArgument: 0 };
const OWN_WORDS = ['wordState', 'pixelOffset', 'workWord', 'lineWidth', 'linePosition'];
const states = new WeakMap();
export function textDrawingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {};
  Object.assign(descriptors, argumentWords(wram, DRAWING_SCRATCH));
  descriptors.linePixels = ownedField(wram, windowsText, 'textLinePixels');
  descriptors.pendingBytes = ownedField(wram, windowsText, 'textPendingBytes');
  descriptors.style = ownedField(wram, windowsText, 'textStyle');
  descriptors.characterIndex = ownedField(wram, windowsText, 'textCharacter');
  descriptors.styleByte = ownedByte(wram, windowsText, 'textStyle', 0, 0);
  const words = textWords(wram);
  for (const name of OWN_WORDS) descriptors[name] = words[name];
  descriptors.wordStateByte = lowByte(words.wordState);
  descriptors.workLowByte = lowByte(words.workWord);
  descriptors.uploadTile = ownedField(wram, frameRequests, 'bufferTile');
  descriptors.uploadBytes = ownedField(wram, frameRequests, 'bufferBytes');
  state = Object.defineProperties(
    {
      buffer: windowManagerState(wram),
      record: (handle) => windowState(wram, handle),
    },
    descriptors,
  );
  // The pending mask in rows of the drawing's tiles; the field keeps the original's
  // byte count (two bytes per row, src/platform/text-masks.mjs).
  Object.defineProperty(state, 'pendingRows', {
    get: () => state.pendingBytes >>> 1,
    set(rows) {
      state.pendingBytes = rows * 2;
    },
  });
  states.set(wram, state);
  return state;
}
