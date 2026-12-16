// Sound bytes of the full image for tools (docs/READABLE-GAME.md, step 445). The content
// records of assets/vm-sound.json go through the SNES player's layout
// (src/platform/audio/sound-layout.mjs); the asset's ROM placement (rom) names where
// the directories, block lists and data chunks lie, so the original bytes come back
// (tools/full-cartridge.mjs, tools/build-cartridge.mjs).
import { romWriter } from './image-content.mjs';
import { VmFault } from '../src/vm/memory.mjs';
import { SPC_DRIVER_ROM, spcDriverBytes } from '../src/platform/audio/spc-driver.mjs';
import { soundLayout } from '../src/platform/audio/sound-layout.mjs';
import { requireRomAddress } from '../src/data/rom-bytes.mjs';
import {
  BANK_SIZE,
  BYTE_BITS,
  BYTE_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../src/constants/bits.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';

// 81:F092 takes directory X (0 or 3) from the long pointer at 98:FFFA + X.
export const SOUND_POINTERS = 0x98fffa,
  SOUND_DIRECTORIES = [0, 3];
// Block list: total word (+ 2) and ARAM destination word, then the chunks: a word
// 8000 | n with a fill word (four bytes) or a length word with a long source (five
// bytes). A chunk's argument follows its count word.
export const LIST_HEADER_BYTES = 4,
  LIST_DESTINATION = 2,
  CHUNK_ARGUMENT = 2,
  FILL_FLAG = WORD_SIGN,
  FILL_CHUNK_BYTES = 4,
  RAW_CHUNK_BYTES = 5;
// Directory: length word, long pointer to the base list, then items of four bytes
// (number, long pointer to a block list) up to the number FF, then the mode list of
// byte pairs up to a 00 byte.
export const DIRECTORY_FIXED_BYTES = 6,
  DIRECTORY_BASE = 2,
  DIRECTORY_ITEMS = 5,
  ITEM_BYTES = 4,
  ITEM_LIST = 1,
  ITEMS_END = 0xff;

// Every structure must stay inside its bank (the readers index within it).
export function span(cpu, length) {
  if ((cpu & WORD_MASK) < LOROM_OFFSET || (cpu & WORD_MASK) + length > BANK_SIZE)
    throw new VmFault('sound_bank_crossed', cpu);
  return cpu;
}
export const listBytes = (chunks) =>
  LIST_HEADER_BYTES +
  chunks.reduce((n, c) => n + (c.bytes ? RAW_CHUNK_BYTES : FILL_CHUNK_BYTES), 0);

// The ROM address of a layout chunk's record.
function chunkSource(source, set, rom, at) {
  const text =
    source.sample !== undefined
      ? rom.samples?.[source.sample]
      : source.table !== undefined
        ? set.tables?.[source.table]
        : set.items?.[source.item]?.data;
  return requireRomAddress(text, 'sound_layout_changed', at);
}

// Writes the directories with every list and data chunk they name. Lists and chunks
// shared by several owners are written once; any other overlap faults.
export function placeSound(rom, present, asset, samples) {
  const sets = soundLayout(asset, samples),
    put = romWriter(rom, present, 'sound_layout_changed'),
    word = (cpu, v) => {
      put(cpu, v & BYTE_MASK);
      put(cpu + 1, (v >> BYTE_BITS) & BYTE_MASK);
    },
    long = (cpu, v) => {
      word(cpu, v);
      put(cpu + 2, (v >> WORD_BITS) & BYTE_MASK);
    },
    written = new Set();
  const list = (address, { total, destination, chunks }, place) => {
    span(address, listBytes(chunks));
    if (written.has(address)) return;
    written.add(address);
    word(address, total + 2);
    word(address + LIST_DESTINATION, destination);
    let y = LIST_HEADER_BYTES;
    for (const c of chunks) {
      if (c.bytes) {
        const source = span(chunkSource(c.source, place, asset.rom, address), c.bytes.length);
        word(address + y, c.bytes.length);
        long(address + y + CHUNK_ARGUMENT, source);
        if (!written.has(source)) {
          written.add(source);
          c.bytes.forEach((v, i) => put(source + i, v));
        }
        y += RAW_CHUNK_BYTES;
      } else {
        word(address + y, FILL_FLAG | c.fill);
        word(address + y + CHUNK_ARGUMENT, c.word);
        y += FILL_CHUNK_BYTES;
      }
    }
  };
  if (sets.length !== SOUND_DIRECTORIES.length || asset.rom?.sets?.length !== sets.length)
    throw new VmFault('sound_layout_changed', SOUND_POINTERS);
  sets.forEach(({ number, base, items, modes }, n) => {
    const place = asset.rom.sets[n],
      address = requireRomAddress(place.directory, 'sound_layout_changed', SOUND_POINTERS),
      length = DIRECTORY_FIXED_BYTES + ITEM_BYTES * items.length;
    if (number !== SOUND_DIRECTORIES[n] || place.items?.length !== items.length)
      throw new VmFault('sound_layout_changed', address);
    span(address, length + 2 * modes.length + 1);
    const baseAt = requireRomAddress(place.base, 'sound_layout_changed', address);
    long(SOUND_POINTERS + number, address);
    word(address, length);
    long(address + DIRECTORY_BASE, baseAt);
    list(baseAt, base, place);
    items.forEach(({ id, list: record }, k) => {
      const listAt = requireRomAddress(place.items[k].list, 'sound_layout_changed', address);
      put(address + DIRECTORY_ITEMS + ITEM_BYTES * k, id);
      long(address + DIRECTORY_ITEMS + ITEM_LIST + ITEM_BYTES * k, listAt);
      list(listAt, record, place);
    });
    put(address + DIRECTORY_ITEMS + ITEM_BYTES * items.length, ITEMS_END);
    modes.forEach(({ mode, item }, k) => {
      put(address + length + 2 * k, mode);
      put(address + length + 2 * k + 1, item);
    });
    put(address + length + 2 * modes.length, 0);
  });
  return sets;
}

// The driver at 97:8000.
export function placeSpcDriverBytes(rom, present, bytes) {
  const put = romWriter(rom, present, 'spc_driver_layout_changed');
  bytes.forEach((v, k) => put(SPC_DRIVER_ROM + k, v));
  return bytes;
}
export const placeSpcDriver = (rom, present, file) =>
  placeSpcDriverBytes(rom, present, spcDriverBytes(file));
