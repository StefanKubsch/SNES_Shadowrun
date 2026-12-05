// Live object picture content: pictures lie in banks 9B and 9C (a picture word with
// bit 15 selects 9C). Records are read through the published picture cursor; their
// encoding and bank carries remain phase 4 content.
import { BYTE_BITS, HEX_RADIX, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

export const PICTURE_BANK = 0x9b;

// The bank of a picture word (bit 15 adds one).
export const pictureBankOf = (picture) => PICTURE_BANK + (picture >>> (WORD_BITS - 1));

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

// Resolve a picture once; upload consumers traverse its tile pairs directly.
export function objectPicture(mem, address) {
  const record = contentRecordAt(pictureRecords(mem), address);
  return record?.address === address ? record : undefined;
}

// Picture format and upload-source encoding: src/data/pictures.mjs.
const TILE_PAIR_BYTES = 4,
  LAYOUT_HEADER_BYTES = 3;
const cache = new WeakMap();
export function pictureRecords(mem) {
  const content = mem.gameContent;
  if (!content?.pictures) return null;
  let records = cache.get(content);
  if (!records) {
    records = content.pictures
      .map((picture) => {
        const address = parseInt(picture.address.replace(':', ''), HEX_RADIX),
          layout = address + 1 + TILE_PAIR_BYTES * picture.tiles.length,
          tiles = picture.tiles.map((pair) =>
            pair.map((label) => {
              const [bank, source] = label.split(':');
              return { source: parseInt(source, HEX_RADIX), bank: parseInt(bank, HEX_RADIX) };
            }),
          );
        return {
          ...picture,
          address,
          layout,
          tiles,
          token: address - (picture.shadow === null ? 0 : 1),
          end: layout + LAYOUT_HEADER_BYTES + picture.cells.length,
        };
      })
      .sort((a, b) => a.token - b.token);
    cache.set(content, records);
  }
  return records;
}
