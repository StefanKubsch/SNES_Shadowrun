// Live object picture content: pictures lie in banks 9B and 9C (a picture word with
// bit 15 selects 9C). Records are read through the published picture cursor; their
// encoding and bank carries remain phase 4 content.
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { NIBBLE_BITS, NIBBLE_MASK } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';
import { decodeReference, encodeReference, referenceCodec } from './reference-codec.mjs';

export const PICTURE_BANK = 0x9b;
const LAYOUT_HEADER_BYTES = 3;

// The bank of a picture word (bit 15 adds one).
export const pictureBankOf = (picture) => PICTURE_BANK + (picture >>> (WORD_BITS - 1));

// Picture references (object words pictureChange and picture; reference-codec.mjs): a
// loaded picture's start word ('starts') and layout word ('layouts') hold its index.
const wordOf = (address) =>
  address & (address >>> WORD_BITS === PICTURE_BANK ? WORD_SIGN - 1 : WORD_MASK);
export const pictureReferences = (records) => ({
  starts: referenceCodec(records.map((record) => wordOf(record.address))),
  layouts: referenceCodec(records.map((record) => wordOf(record.layout))),
});
export const pictureReference = (mem, kind, word) =>
  encodeReference(mem.gameContent?.pictureReferences?.[kind], word);
export const pictureWord = (mem, kind, reference) =>
  decodeReference(mem.gameContent?.pictureReferences?.[kind], reference);

// A byte or word of the picture record at a published long cursor address + offset.
export const pictureRecordByte = (mem, address, offset) =>
  mem.read8((address + offset) & LONG_MASK);
export const pictureRecordWord = (mem, address, offset) =>
  pictureRecordByte(mem, address, offset) |
  (pictureRecordByte(mem, address, offset + 1) << BYTE_BITS);

// Resolve the published layout once. Regular drawing traverses named fields and cells.
// A damaged layout keeps the original long byte carry in this isolated fallback.
export function pictureLayout(mem, bank, picture) {
  const address = (bank << WORD_BITS) + picture,
    record = contentRecordAt(mem.gameContent?.pictures, address);
  if (record?.layout === address) return record;
  const byte = (offset) => mem.read8((address + offset) & LONG_MASK),
    size = byte(2);
  return {
    width: byte(0),
    height: byte(1),
    rows: size >>> NIBBLE_BITS,
    columns: size & NIBBLE_MASK,
    cells: new Proxy([], { get: (_, index) => byte(LAYOUT_HEADER_BYTES + Number(index)) }),
  };
}

// Resolve a picture once; upload consumers traverse its tile pairs directly.
export function objectPicture(mem, address) {
  const record = contentRecordAt(mem.gameContent?.pictures, address);
  return record?.address === address ? record : undefined;
}
