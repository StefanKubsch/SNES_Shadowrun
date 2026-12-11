// Validated palette, portrait and cycle colours share the loader's sorted ranges.
import { contentRecordAt } from './record-ranges.mjs';
export const paletteRange = (mem, address) =>
  contentRecordAt(mem.gameContent?.paletteRanges, address);

// The loaded colour word at an even cartridge address inside a palette range.
export function paletteColour(mem, address) {
  const record = paletteRange(mem, address);
  if (!record || (address - record.token) % 2) throw Error(`loaded_palette_required:${address}`);
  return record.values[(address - record.token) >>> 1];
}
