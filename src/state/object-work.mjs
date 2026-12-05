// Independent shared arguments for object services. The schema describes only
// compatibility import/projection; live creation reads the named arrays directly.
// Other callers' overlapping words reach this same owner through the byte boundary.
import { STATE_LAYOUT } from './state-layout.mjs';
import { workOwner } from './work-owner.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { windowsText } from './windows-text.mjs';
const field = (bytes = 2) => Object.freeze({ count: 1, bytes, stride: bytes });
export const OBJECT_WORK_FIELDS = Object.freeze({
  kind: field(),
  x: field(),
  y: field(),
  height: field(),
  script: field(),
  directionsBank: field(),
  pointerOffset: field(),
  pointerBank: field(1),
  tileCount: field(),
  slotChange: field(),
  clockSum: field(),
  itemRecord: field(),
  itemFlags: field(),
  pictureBank: field(1),
  pictureBit: field(),
  streamOffset: field(),
  streamBank: field(1),
  reloadPictureOffset: field(),
  reloadPictureBank: field(1),
  reloadTiles: field(),
  uploadIndex: field(),
  blastCentre: field(),
  blastDamage: field(),
  freeCount: field(),
  freeHead: field(),
});
const owner = workOwner(OBJECT_WORK_FIELDS, STATE_LAYOUT.objectWork);
export const objectWork = owner.table,
  detachObjectWork = owner.detach,
  objectWorkByte = owner.byte,
  setObjectWorkByte = owner.setByte;

// The caller arguments: services pass up to six word arguments in the first object work
// words (direct page 0 to 0B), by position. A layout names a service's arguments by
// position ({ name: position }); a byte view takes the low (0) or high (1) byte.
const ARGUMENT_FIELDS = Object.freeze(['kind', 'x', 'y', 'height', 'script', 'directionsBank']);
const argumentField = (position) =>
  ARGUMENT_FIELDS[position] ?? taskStop('argument_position_open', { position });
export const argumentWord = (wram, position) =>
  ownedField(wram, objectWork, argumentField(position));
export const argumentByte = (wram, position, byte) =>
  ownedByte(wram, objectWork, argumentField(position), 0, byte);
export const argumentWords = (wram, layout) =>
  Object.fromEntries(
    Object.entries(layout).map(([name, position]) => [name, argumentWord(wram, position)]),
  );

// The object services' sign words (negativeX at A8, negativeY at AB) lie on the text
// drawing's line pixels and pending bytes, which keep frame state (windows-text.mjs,
// step 270); the services use them within a frame.
const TEXT_WORDS = Object.freeze({ negativeX: 'textLinePixels', negativeY: 'textPendingBytes' });
// A named object work word, including the two sign words on the text's storage.
export function objectWorkField(wram, name) {
  return Object.hasOwn(TEXT_WORDS, name)
    ? ownedField(wram, windowsText, TEXT_WORDS[name])
    : ownedField(wram, objectWork, name);
}

// Scene screens (the scene screen start and the screens that set it) keep their
// clear colour in the free object count word: no object lists are kept while a
// scene screen starts.
export function clearColourWord(wram) {
  return {
    enumerable: true,
    get: () => objectWork(wram).freeCount[0],
    set(value) {
      objectWork(wram).freeCount[0] = value;
    },
  };
}
