// Caller workspaces of single services, as owners of their own. The original keeps a
// service's locals and call arguments in direct page scratch that other services reuse
// in turn. Since recording format 2 (decision 2026-12-04) those bytes are scratch for
// every comparison (STATE_SCRATCH in src/storage/recording-image.mjs), so a service
// whose words lie there can hold them apart from every other service.
//
// A service names its words by the original direct page address of each (the layout is
// the service's own record, not shared memory). Its bytes start at zero for each store;
// words of one service that overlap keep their alias. Until 2026-12-05 they were taken
// from the bytes there on first access, so a word read before written held the
// original's scratch residue; a read-before-write probe over all golden traces and the
// live recording, save, combat and credits tests found no such read of a used byte
// (docs/READABLE-GAME.md, step 310). Such a read now gives zero.
//
// A word on a byte that keeps frame state (outside STATE_SCRATCH, step 281) stays
// shared: it is the word of that byte's owner, as the original writes it there.
import { ownedField } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlotField, lowPageWord } from './scratch-slots.mjs';
import { STATE_SCRATCH } from '../storage/recording-image.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const WORD_BYTES = 2;
const inScratch = (at) => STATE_SCRATCH.some(([from, to]) => at >= from && at < to);
// The shared words of services on bytes the scratch probe found keeping frame state:
// object work arguments, scratch slots and the slot word over the interrupt mask.
const SHARED_WORDS = Object.freeze({
  0x0e: (wram) => scratchSlotField(wram, 0x0e),
  0x14: (wram) => ownedField(wram, objectWork, 'tileCount'),
  0x17: (wram) => ownedField(wram, objectWork, 'slotChange'),
  0x1d: (wram) => scratchSlotField(wram, 0x1d),
  0x2f: (wram) => lowPageWord(wram, 0x2f),
});

// Property descriptors for the named words of one service; layout is { name: address }.
// Every byte must lie in STATE_SCRATCH, or the word must be one of SHARED_WORDS.
export function serviceWords(layout) {
  const own = Object.entries(layout).filter(([, at]) => !Object.hasOwn(SHARED_WORDS, at)),
    addresses = own.map(([, at]) => at),
    first = Math.min(...addresses),
    span = Math.max(...addresses) + WORD_BYTES - first;
  for (const at of addresses)
    if (!inScratch(at) || !inScratch(at + 1)) taskStop('service_word_open', { at });
  const stores = new WeakMap();
  const bytes = (wram) => {
    let values = stores.get(wram);
    if (!values) {
      values = new Uint8Array(span);
      stores.set(wram, values);
    }
    return values;
  };
  return (wram) =>
    Object.fromEntries(
      Object.entries(layout).map(([name, at]) => {
        if (Object.hasOwn(SHARED_WORDS, at)) return [name, SHARED_WORDS[at](wram)];
        const offset = at - first;
        return [
          name,
          {
            enumerable: true,
            get() {
              const values = bytes(wram);
              return values[offset] | (values[offset + 1] << BYTE_BITS);
            },
            set(value) {
              const values = bytes(wram);
              values[offset] = value & BYTE_MASK;
              values[offset + 1] = (value >>> BYTE_BITS) & BYTE_MASK;
            },
          },
        ];
      }),
    );
}

// Byte views of a service word descriptor; a write keeps the word's other byte.
const HIGH_BYTE = BYTE_MASK << BYTE_BITS;
export const lowByte = (word) => ({
  enumerable: true,
  get: () => word.get() & BYTE_MASK,
  set: (value) => word.set((word.get() & HIGH_BYTE) | (value & BYTE_MASK)),
});
export const highByte = (word) => ({
  enumerable: true,
  get: () => word.get() >>> BYTE_BITS,
  set: (value) => word.set((word.get() & BYTE_MASK) | ((value & BYTE_MASK) << BYTE_BITS)),
});
