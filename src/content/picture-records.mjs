// Decoded object pictures. Saved cursor tokens locate records and sections until
// their phase 4 consumers stop publishing the original identifiers.
import { BYTE_BITS, BYTE_MASK, HEX_RADIX, NIBBLE_BITS } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Picture format and upload-source encoding: src/data/pictures.mjs.
const TILE_PAIR_BYTES = 4,
  LAYOUT_HEADER_BYTES = 3,
  FIRST_SOURCE_BANK = 0x8e;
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

export function pictureTileSource(mem, address) {
  const record = contentRecordAt(pictureRecords(mem), address);
  if (!record || address <= record.address || address >= record.layout) return undefined;
  const offset = address - record.address - 1;
  if (offset % 2) return undefined;
  return record.tiles[Math.floor(offset / TILE_PAIR_BYTES)][(offset % TILE_PAIR_BYTES) / 2];
}

export function decodedPictureByte(mem, address) {
  const record = contentRecordAt(pictureRecords(mem), address);
  if (!record) return undefined;
  if (address < record.address) return record.shadow & BYTE_MASK;
  if (address === record.address) return record.tiles.length;
  if (address < record.layout) {
    const offset = address - record.address - 1,
      source =
        record.tiles[Math.floor(offset / TILE_PAIR_BYTES)][
          Math.floor((offset % TILE_PAIR_BYTES) / 2)
        ],
      word = source.source | (source.bank - FIRST_SOURCE_BANK);
    return offset % 2 ? word >>> BYTE_BITS : word & BYTE_MASK;
  }
  const offset = address - record.layout;
  if (offset === 0) return record.width;
  if (offset === 1) return record.height;
  if (offset === 2) return (record.rows << NIBBLE_BITS) | record.columns;
  return record.cells[offset - LAYOUT_HEADER_BYTES];
}
