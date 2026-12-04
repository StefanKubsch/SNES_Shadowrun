// Animation work pointers, tile-slot free list and queued picture uploads. Each
// guarded access runs in source order; record creation performs no preflight.
import { workspaceWord } from './workspace-words.mjs';
import * as W from '../data/wram.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { uploadRecordWord, setUploadRecordWord, textPointerUpperWord } from './matrix.mjs';
import { ownedField } from './named-fields.mjs';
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
// A queued VRAM upload record's words (matrix.mjs, uploadRecordWord).
const JOB_FIELDS = { source: 'sources', bank: 'banks', address: 'addresses' };
const states = new WeakMap();
export function animationState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const jobs = new Map();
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
        // This encoded content cursor's word includes a byte of the next field.
        // The picture cursor's upper byte is still unowned compatibility storage; its
        // offset lies on the Matrix text pointer's upper word (matrix.mjs).
        bankWord: workspaceWord(wram, OBJECT_WORK_FIELDS[bank].base),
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
      job(index) {
        let job = jobs.get(index);
        if (!job) {
          job = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(JOB_FIELDS).map(([name, list]) => [
                name,
                {
                  enumerable: true,
                  get: () => uploadRecordWord(wram, list, index),
                  set(value) {
                    setUploadRecordWord(wram, list, index, value);
                  },
                },
              ]),
            ),
          );
          jobs.set(index, job);
        }
        return job;
      },
    },
    {
      drawIndex: drawIndexField(wram),
      jobs: objectListWordField(wram, W.NMI_JOB_LISTS),
      ...Object.fromEntries(
        ANIMATION_FIELDS.map((name) => [name, ownedField(wram, objectWork, name)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
