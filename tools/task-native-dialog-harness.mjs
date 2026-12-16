import { readFileSync } from 'node:fs';
import { inspectRom } from './rom.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { isIoAddress } from '../src/vm/devices.mjs';
import { cartridgeImage } from './cartridge-image.mjs';

// Shared test fixtures: the European ROM, its cartridge image, a memory without a
// device model and a seeded random number generator.
const file = readFileSync(new URL('../Shadowrun (E).smc', import.meta.url));
export const romBytes = inspectRom(file).bytes,
  rom = cartridgeImage(romBytes);

// Memory without a device model: hardware writes have no effect.
export class DialogTestMemory extends VmMemory {
  constructor(wram, sram = null, sourceRom = rom) {
    super(sourceRom, wram, sram);
  }
  write8(address, value) {
    if (isIoAddress(address)) return;
    super.write8(address, value);
  }
}
export function prng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
