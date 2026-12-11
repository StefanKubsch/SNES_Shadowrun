// The full cartridge address image of the tools (tools/full-cartridge.mjs): the bytes by
// ROM offset, given the byte lookup VmMemory reads (src/vm/memory.mjs). A byte the
// presence mask marks absent reads as undefined, which VmMemory reports as
// rom_byte_absent; without a mask every byte is present. The lookup is not enumerable,
// so the image still compares as plain bytes; copies (slice, structuredClone) drop it.
import { ROM_SIZE } from '../src/vm/memory.mjs';

export function cartridgeImage(bytes = new Uint8Array(ROM_SIZE), present = null) {
  const get = present
    ? (offset) => (present[offset] === 0 ? undefined : bytes[offset])
    : (offset) => bytes[offset];
  return Object.defineProperty(bytes, 'get', { value: get });
}
