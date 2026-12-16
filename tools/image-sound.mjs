// Sound bytes of the full image for tools (docs/READABLE-GAME.md, step 445): the product
// keeps the loaded sound records (soundRecords) and the driver bytes (spcDriverBytes);
// these placements write the encoded data, block lists, directories with their pointers
// and the driver into the image (tools/full-cartridge.mjs).
import { romWriter } from './image-content.mjs';
import { SPC_DRIVER_ROM, spcDriverBytes } from '../src/platform/audio/spc-driver.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS } from '../src/constants/bits.mjs';
import {
  DIRECTORY_FIXED_BYTES,
  FILL_CHUNK_BYTES,
  FILL_FLAG,
  ITEM_BYTES,
  LIST_HEADER_BYTES,
  RAW_CHUNK_BYTES,
  SOUND_POINTERS,
  soundRecords,
} from '../src/platform/audio/sound-records.mjs';

// Block list: the ARAM destination word after the total, a chunk's argument after its
// count word. Directory: the base list pointer after the length word, then the items
// (number, long list pointer) up to the number FF.
export const LIST_DESTINATION = 2,
  CHUNK_ARGUMENT = 2,
  DIRECTORY_BASE = 2,
  DIRECTORY_ITEMS = 5,
  ITEM_LIST = 1,
  ITEMS_END = 0xff;

// Writes the directories (from soundRecords) with every list and data chunk they name.
// Lists and chunks shared by several owners are written once; any other overlap faults.
export function placeSoundBytes(rom, present, directories) {
  const put = romWriter(rom, present, 'sound_layout_changed'),
    word = (cpu, v) => {
      put(cpu, v & BYTE_MASK);
      put(cpu + 1, (v >> BYTE_BITS) & BYTE_MASK);
    },
    long = (cpu, v) => {
      word(cpu, v);
      put(cpu + 2, (v >> WORD_BITS) & BYTE_MASK);
    },
    written = new Set();
  const list = ({ address, total, destination, chunks }) => {
    if (written.has(address)) return;
    written.add(address);
    word(address, total + 2);
    word(address + LIST_DESTINATION, destination);
    let y = LIST_HEADER_BYTES;
    for (const c of chunks) {
      if (c.bytes) {
        word(address + y, c.bytes.length);
        long(address + y + CHUNK_ARGUMENT, c.source);
        if (!written.has(c.source)) {
          written.add(c.source);
          c.bytes.forEach((v, i) => put(c.source + i, v));
        }
        y += RAW_CHUNK_BYTES;
      } else {
        word(address + y, FILL_FLAG | c.fill);
        word(address + y + CHUNK_ARGUMENT, c.word);
        y += FILL_CHUNK_BYTES;
      }
    }
  };
  for (const { number, address, base, items, modes } of directories) {
    const length = DIRECTORY_FIXED_BYTES + ITEM_BYTES * items.length;
    long(SOUND_POINTERS + number, address);
    word(address, length);
    long(address + DIRECTORY_BASE, base.address);
    list(base);
    items.forEach(({ id, list: record }, k) => {
      put(address + DIRECTORY_ITEMS + ITEM_BYTES * k, id);
      long(address + DIRECTORY_ITEMS + ITEM_LIST + ITEM_BYTES * k, record.address);
      list(record);
    });
    put(address + DIRECTORY_ITEMS + ITEM_BYTES * items.length, ITEMS_END);
    modes.forEach(({ mode, item }, k) => {
      put(address + length + 2 * k, mode);
      put(address + length + 2 * k + 1, item);
    });
    put(address + length + 2 * modes.length, 0);
  }
  return directories;
}
export const placeSound = (rom, present, asset, samples) =>
  placeSoundBytes(rom, present, soundRecords(asset, samples));

// The driver at 97:8000.
export function placeSpcDriverBytes(rom, present, bytes) {
  const put = romWriter(rom, present, 'spc_driver_layout_changed');
  bytes.forEach((v, k) => put(SPC_DRIVER_ROM + k, v));
  return bytes;
}
export const placeSpcDriver = (rom, present, file) =>
  placeSpcDriverBytes(rom, present, spcDriverBytes(file));
