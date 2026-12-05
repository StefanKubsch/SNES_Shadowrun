// Palette-cycle metadata and colour arrays retained by the asset loader.
import { BYTE_BITS, BYTE_MASK, HEX_RADIX, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Four header words precede the colours (src/data/palette-cycles.mjs).
const HEADER_BYTES = 8;
const cache = new WeakMap();
export function cycleRecords(mem) {
  const content = mem.gameContent;
  if (!content?.cycleLayout) return null;
  let catalogue = cache.get(content);
  if (!catalogue) {
    const entries = [],
      records = new Map(),
      colours = [];
    content.cycleRows.forEach((row, index) => {
      const address = content.cycleLayout[index],
        token = address & WORD_MASK,
        values = row.colors.map((value) => parseInt(value, HEX_RADIX));
      entries.push({ palette: parseInt(row.palette, HEX_RADIX), token });
      records.set(token, {
        direction: parseInt(row.first, HEX_RADIX) | (row.reverse ? WORD_SIGN : 0),
        bytes: parseInt(row.length, HEX_RADIX),
        step: parseInt(row.speed, HEX_RADIX),
        count: row.steps,
        colours: token + HEADER_BYTES,
      });
      colours.push({
        token: address + HEADER_BYTES,
        end: address + HEADER_BYTES + values.length * 2,
        values,
      });
    });
    catalogue = { entries, records, colours };
    cache.set(content, catalogue);
  }
  return catalogue;
}
export function cycleColourByte(mem, address) {
  const record = contentRecordAt(cycleRecords(mem)?.colours, address);
  if (!record) return undefined;
  const offset = address - record.token,
    value = record.values[offset >>> 1];
  return offset % 2 ? value >>> BYTE_BITS : value & BYTE_MASK;
}
