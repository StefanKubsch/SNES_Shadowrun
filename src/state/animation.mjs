import { frameRequests } from '../platform/frame-requests.mjs';
// Animation work pointers and the tile-slot free list (queued picture uploads publish through
// platform/transfer-buffers.mjs). Each
// guarded access runs in source order; record creation performs no preflight.
import { objectWork } from './object-work.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { textPointerUpperWord } from './matrix.mjs';
import { joinedWord, ownedByte, ownedField } from './named-fields.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
import {
  OBJECT_LIST_FIELDS,
  objectDrawList,
  drawIndexField,
  objectListWordField,
  tileEntryInLowMirror,
} from './object-lists.mjs';
import { taskStop } from '../system/task-stop.mjs';
const ANIMATION_FIELDS = [
  'tileCount',
  'slotChange',
  'clockSum',
  'pictureBit',
  'uploadIndex',
  'freeCount',
  'freeHead',
  'reloadTiles',
];
const POINTERS = ['pointer', 'picture', 'stream', 'reloadPicture'];
// The byte after each cursor's bank byte, which the original writes with the bank as a
// word: the tile count's low byte (14), the scratch slot at 38, the reload picture
// offset's low byte (41) and the reload tile count's low byte (44).
const BANK_WORD_HIGH = Object.freeze({
  pointer: (wram) => ownedByte(wram, objectWork, 'tileCount', 0, 0),
  picture: (wram) => ownedByte(wram, scratchSlots, 'run38', 0, 0),
  stream: (wram) => ownedByte(wram, objectWork, 'reloadPictureOffset', 0, 0),
  reloadPicture: (wram) => ownedByte(wram, objectWork, 'reloadTiles', 0, 0),
});
const states = new WeakMap();
export function animationState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const guarded = (base, index) => {
    if (!tileEntryInLowMirror(base, index))
      taskStop('object_slot_required', { field: base, index });
    return base + index;
  };
  const pointer = (name) => {
    const bank = name + 'Bank';
    const value = Object.defineProperties(
      {},
      {
        offset:
          name === 'picture'
            ? textPointerUpperWord(wram)
            : ownedField(wram, objectWork, name + 'Offset'),
        bank: ownedField(wram, objectWork, bank),
        // This encoded content cursor's word includes the byte after the bank. The
        // picture cursor's offset lies on the Matrix text pointer's upper word
        // (matrix.mjs).
        bankWord: joinedWord(ownedField(wram, objectWork, bank), BANK_WORD_HIGH[name](wram)),
      },
    );
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (value.bank << WORD_BITS),
    });
    return value;
  };
  state = Object.defineProperties(
    {
      readDrawObject(mem, services, index) {
        return objectDrawList(wram).readBankBytes(mem, services, index);
      },
      ...Object.fromEntries(POINTERS.map((name) => [name, pointer(name)])),
      readNext: (index) =>
        objectListWordField(wram, guarded(OBJECT_LIST_FIELDS.nextTile, index)).get(),
      writeNext(index, value) {
        objectListWordField(wram, guarded(OBJECT_LIST_FIELDS.nextTile, index)).set(value);
      },
    },
    {
      drawIndex: drawIndexField(wram),
      jobs: ownedField(wram, frameRequests, 'jobs'),
      ...Object.fromEntries(
        ANIMATION_FIELDS.map((name) => [name, ownedField(wram, objectWork, name)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
