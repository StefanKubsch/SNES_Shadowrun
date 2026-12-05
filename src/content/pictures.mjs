// Live object picture content: pictures lie in banks 9B and 9C (a picture word with
// bit 15 selects 9C). Records are read through the published picture cursor; their
// encoding and bank carries remain phase 4 content.
import { BYTE_BITS, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';
import { pictureRecords, decodedPictureByte } from './picture-records.mjs';

export const PICTURE_BANK = 0x9b;

// The bank of a picture word (bit 15 adds one).
export const pictureBankOf = (picture) => PICTURE_BANK + (picture >>> (WORD_BITS - 1));

// A byte or word of the picture record at a published long cursor address + offset.
export const pictureRecordByte = (mem, address, offset) =>
  decodedPictureByte(mem, (address + offset) & LONG_MASK) ??
  mem.read8((address + offset) & LONG_MASK);
export const pictureRecordWord = (mem, address, offset) =>
  pictureRecordByte(mem, address, offset) |
  (pictureRecordByte(mem, address, offset + 1) << BYTE_BITS);

// Resolve the published layout once. Regular drawing traverses named fields and cells.
// A damaged layout keeps the original long byte carry in this isolated fallback.
export function pictureLayout(mem, bank, picture) {
  const address = (bank << WORD_BITS) + picture,
    record = contentRecordAt(pictureRecords(mem), address);
  if (record?.layout === address) return record;
  const byte = (offset) => mem.read8((address + offset) & LONG_MASK),
    size = byte(2);
  return {
    width: byte(0),
    height: byte(1),
    rows: size >>> 4,
    columns: size & 15,
    cells: new Proxy([], { get: (_, index) => byte(3 + Number(index)) }),
  };
}
