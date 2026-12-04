// Independent shared arguments for object services. The schema describes only
// compatibility import/projection; live creation reads the named arrays directly.
// Other callers' overlapping words reach this same owner through the byte boundary.
import { workOwner } from './work-owner.mjs';
import { ownedField } from './named-fields.mjs';
import { windowsText } from './windows-text.mjs';
const field = (base, bytes = 2) => Object.freeze({ base, count: 1, bytes, stride: bytes });
export const OBJECT_WORK_FIELDS = Object.freeze({
  kind: field(0),
  x: field(2),
  y: field(4),
  height: field(6),
  script: field(8),
  directionsBank: field(0x0a),
  pointerOffset: field(0x11),
  pointerBank: field(0x13, 1),
  tileCount: field(0x14),
  slotChange: field(0x17),
  clockSum: field(0x20),
  itemRecord: field(0x29),
  itemFlags: field(0x2c),
  pictureBank: field(0x37, 1),
  pictureBit: field(0x3b),
  streamOffset: field(0x3e),
  streamBank: field(0x40, 1),
  reloadPictureOffset: field(0x41),
  reloadPictureBank: field(0x43, 1),
  reloadTiles: field(0x44),
  uploadIndex: field(0x82),
  blastCentre: field(0xa2),
  blastDamage: field(0xa5),
  freeCount: field(0x0d1c),
  freeHead: field(0x0d1e),
});
const owner = workOwner(OBJECT_WORK_FIELDS);
export const objectWork = owner.table,
  detachObjectWork = owner.detach,
  objectWorkByte = owner.byte,
  setObjectWorkByte = owner.setByte;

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
