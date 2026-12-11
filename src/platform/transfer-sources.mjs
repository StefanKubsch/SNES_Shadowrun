// Forward transfers encode loaded pixels, palette words and table bytes (the fill
// bytes of fixed-source DMA) at the presentation boundary; mutable memory and
// exceptional sources retain their live reads.
import { paletteRange } from '../content/palette-records.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { contentRecordAt } from '../content/record-ranges.mjs';
import { tableSourceByte } from '../data/named-tables.mjs';
export function transferSourceByte(mem, address) {
  if (address < CODE_BANK_BASE) return mem.read8(address);
  const record = contentRecordAt(mem.gameContent?.characterSources, address);
  return record
    ? record.bytes[address - record.token]
    : (tableSourceByte(mem, address) ?? paletteSourceByte(mem, address));
}

export function paletteSourceByte(mem, address) {
  const record = paletteRange(mem, address);
  if (!record) return mem.read8(address);
  const colour = record.values[(address - record.token) >>> 1];
  return (address - record.token) % 2 ? colour >>> BYTE_BITS : colour & BYTE_MASK;
}
