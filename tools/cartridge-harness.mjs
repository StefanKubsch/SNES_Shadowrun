// Datenpaket statt ROM (docs/ROM-FREE.md): Die Livetests laufen wie das
// Produkt aus assets/vm-cartridge.*; ein Lesezugriff auf fehlenden Code
// endet als rom_byte_absent.
import { readFileSync } from 'node:fs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { ORIGINAL_BYTES_FILE, originalByteMap } from '../src/data/original-bytes.mjs';
import { romOffset } from '../src/data/rom-bytes.mjs';
import { lzBits } from '../src/data/lz.mjs';

export const readAsset = async (name) =>
  new Uint8Array(readFileSync(new URL(`../assets/${name}`, import.meta.url)));
export const cartridge = await loadFullCartridge(readAsset);
// The unpacker bit lengths from the loaded table records, as the loader passes them.
const bitLengths = cartridge.gameContent.tableRecords.get('lz_bit_lengths');
export const bitsFor = lzBits((n) => bitLengths[n]);
// The product view: only the original-form bytes by ROM offset (src/data/original-bytes.mjs).
export const productCartridge = {
  ...cartridge,
  rom: originalByteMap(
    { read8: (cpu) => cartridge.rom[romOffset(cpu)] },
    JSON.parse(new TextDecoder().decode(await readAsset(ORIGINAL_BYTES_FILE))),
  ),
  present: null,
};

// A memory over the package with its loaded content records, as LiveGame builds it.
export const cartridgeMemory = (wram, sram = null) => {
  const mem = new VmMemory(cartridge.rom, wram, sram);
  mem.gameContent = cartridge.gameContent;
  return mem;
};
