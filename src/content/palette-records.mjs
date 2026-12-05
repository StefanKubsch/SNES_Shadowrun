// Loaded palette colours and cycle colours share named word arrays. Source tokens
// remain at the presentation boundary until colour transfers retire them.
import { decodeOnce } from '../data/named-tables.mjs';
import { cycleRecords } from './cycle-records.mjs';
import { contentRecordAt } from './record-ranges.mjs';
import { HEX_RADIX } from '../constants/bits.mjs';
export function paletteRange(mem, address) {
  if (!mem.gameContent) return undefined;
  const ranges = decodeOnce(mem, 'palette_colours', ({ gameContent }) =>
    [
      ...(gameContent.paletteRows ?? []).map((row) => {
        const token = parseInt(row.address.replace(':', ''), HEX_RADIX),
          values = row.colors.map((colour) => parseInt(colour, HEX_RADIX));
        return { token, end: token + values.length * 2, values };
      }),
      ...(cycleRecords(mem)?.colours ?? []),
    ].sort((a, b) => a.token - b.token),
  );
  return contentRecordAt(ranges, address);
}
