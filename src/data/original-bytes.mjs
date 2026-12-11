// Cartridge bytes the product reads in original form (assets/vm-original-bytes.json,
// user decision 2026-12-08, docs/READABLE-GAME.md): runs of a CPU address and hex
// bytes, recorded by tools/extract-original-bytes.mjs. The product holds only these, by ROM
// offset, and no cartridge image; any other cartridge read reports rom_byte_absent.
import { romOffset, requireRomAddress } from './rom-bytes.mjs';

export const ORIGINAL_BYTES_FILE = 'vm-original-bytes.json';
const HEX_PAIR = 2,
  HEX_RADIX = 16;

// The product's cartridge bytes, read from the loader's source bytes so asset edits stay
// authoritative.
export function originalByteMap(store, { runs }) {
  const bytes = new Map();
  for (const run of runs)
    for (let n = 0, cpu = requireRomAddress(run.address); n < run.hex.length / HEX_PAIR; n++)
      bytes.set(romOffset(cpu + n), store.read8(cpu + n));
  return bytes;
}

// The loader adds them to its source bytes where no stream holds them, before the edits
// and packed-run preparation (word fetches past stream ends).
export function fillOriginalBytes(store, { runs }) {
  for (const run of runs)
    store.fill(
      requireRomAddress(run.address, 'original_bytes_required'),
      Uint8Array.from(run.hex.match(/../g), (pair) => parseInt(pair, HEX_RADIX)),
    );
}
