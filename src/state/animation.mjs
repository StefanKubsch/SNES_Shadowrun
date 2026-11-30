// Animation work pointers, tile-slot free list and queued picture uploads. Each
// guarded access runs in source order; record creation performs no preflight.
import * as W from '../data/wram.mjs';
import { workspaceMemory, scratchWord, scratchByte } from './workspace.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
import { OBJECT_LIST_FIELDS, readBankDrawBytes, drawIndexField } from './object-lists.mjs';
import { taskStop } from '../system/task-stop.mjs';
const ANIMATION_FIELDS = {
  tileCount: 0x14,
  slotChange: 0x17,
  clockSum: 0x20,
  pictureBit: 0x3b,
  uploadIndex: W.DP_VRAM_UPLOAD_INDEX,
  freeCount: OBJECT_LIST_FIELDS.freeCount,
  freeHead: OBJECT_LIST_FIELDS.freeHead,
  reloadTiles: 0x44,
  jobs: W.NMI_JOB_LISTS,
};
const POINTERS = { pointer: 0x11, picture: 0x35, stream: 0x3e, reloadPicture: 0x41 },
  LOW_MIRROR_END = 0x2000;
const JOB_FIELDS = {
  source: W.VRAM_UPLOAD_SOURCES,
  bank: W.VRAM_UPLOAD_BANKS,
  address: W.VRAM_UPLOAD_ADDRESSES,
};
const states = new WeakMap();
export function animationState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    jobs = new Map();
  const guarded = (base, index) => {
    if (base + index + 1 >= LOW_MIRROR_END)
      taskStop('object_slot_required', { field: base, index });
    return base + index;
  };
  const pointer = (at) => {
    const value = Object.defineProperties(
      {},
      {
        offset: scratchWord(raw, at),
        bank: scratchByte(wram, at + 2),
        bankWord: scratchWord(raw, at + 2),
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
        return readBankDrawBytes(mem, services, index);
      },
      ...Object.fromEntries(Object.entries(POINTERS).map(([name, at]) => [name, pointer(at)])),
      readNext: (index) => raw.read16Bank0(guarded(OBJECT_LIST_FIELDS.nextTile, index)),
      writeNext(index, value) {
        raw.write16Bank0(guarded(OBJECT_LIST_FIELDS.nextTile, index), value);
      },
      job(index) {
        let job = jobs.get(index);
        if (!job) {
          job = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(JOB_FIELDS).map(([name, base]) => [
                name,
                {
                  enumerable: true,
                  get: () => raw.read16Bank0(guarded(base, index)),
                  set(value) {
                    raw.write16Bank0(guarded(base, index), value);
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
      ...Object.fromEntries(
        Object.entries(ANIMATION_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
