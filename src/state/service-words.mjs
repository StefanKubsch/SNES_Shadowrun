// Caller workspaces of single services, as owners of their own. The original keeps a
// service's locals and call arguments in direct page scratch that other services reuse
// in turn. Since recording format 2 (decision 2026-12-04) those bytes are scratch for
// every comparison (STATE_SCRATCH in src/storage/recording-image.mjs), so a service
// whose words lie there can hold them apart from every other service.
//
// A service names its words by the original direct page address of each (the layout is
// the service's own record, not shared memory). Its bytes are created on a store's
// first access from the bytes there, so a word read before it is written holds what the
// original would read, and words of one service that overlap keep their alias.
import { readStateByte } from './objects.mjs';
import { STATE_SCRATCH } from '../storage/recording-image.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const WORD_BYTES = 2;
const inScratch = (at) => STATE_SCRATCH.some(([from, to]) => at >= from && at < to);

// Property descriptors for the named words of one service; layout is { name: address }.
// Every byte must lie in STATE_SCRATCH.
export function serviceWords(layout) {
  const addresses = Object.values(layout),
    first = Math.min(...addresses),
    span = Math.max(...addresses) + WORD_BYTES - first;
  for (const at of addresses)
    if (!inScratch(at) || !inScratch(at + 1)) taskStop('service_word_open', { at });
  const stores = new WeakMap();
  const bytes = (wram) => {
    let values = stores.get(wram);
    if (!values) {
      values = new Uint8Array(span);
      for (let offset = 0; offset < span; offset++)
        values[offset] = readStateByte(wram, first + offset);
      stores.set(wram, values);
    }
    return values;
  };
  return (wram) =>
    Object.fromEntries(
      Object.entries(layout).map(([name, at]) => {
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
