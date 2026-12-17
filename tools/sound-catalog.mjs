// Catalogue of the sound data the CPU loads into the sound driver (tools only).
// The source is the read path of the original routines, not an assumed format:
// F092: directory = 24-bit pointer at 98:FFFA+X; base list through [directory+2]
//       with driver command 01. F130: entries from directory+5, 4 bytes each (number,
//       24-bit pointer) up to number FF, transferred with driver command 10.
// Block list: WORD total length+2, WORD ARAM destination, then sections until the
// remaining length is 0: WORD n < 8000 with a 24-bit source (n raw bytes) or
// WORD 8000|n with a WORD fill value (n words, F1B9/F1E8).
import { readFileSync } from 'node:fs';

const romFile = new URL('../Shadowrun (E).smc', import.meta.url);
export function romReader(rom = readFileSync(romFile)) {
  const offset = (address) => {
    const bank = (address >>> 16) & 0x7f,
      low = address & 0xffff;
    if (low < 0x8000) throw Error('sound_catalog_rom_address_required ' + address.toString(16));
    return bank * 0x8000 + (low - 0x8000);
  };
  const byte = (address) => rom[offset(address)];
  return {
    byte,
    word: (address) => byte(address) | (byte(address + 1) << 8),
    long: (address) => byte(address) | (byte(address + 1) << 8) | (byte(address + 2) << 16),
    bytes: (address, length) => Uint8Array.from({ length }, (_, n) => byte(address + n)),
  };
}
// The list pointer is a long pointer; offsets advance inside its bank (LDA [$89],Y).
function readBlockList(r, list) {
  const at = (n) => (list & 0xff0000) | ((list + n) & 0xffff);
  let remaining = r.word(at(0)) - 2,
    y = 2;
  const destination = r.word(at(y));
  y += 2;
  const chunks = [];
  while (remaining !== 0) {
    if (remaining < 0) throw Error('sound_catalog_length_mismatch ' + list.toString(16));
    const head = r.word(at(y));
    if (head & 0x8000) {
      const count = head & 0x7fff,
        word = r.word(at(y + 2));
      chunks.push({ kind: 'fill', count, word, bytes: count * 2 });
      remaining -= count * 2;
      y += 4;
    } else {
      const source = r.long(at(y + 2));
      chunks.push({ kind: 'raw', source, bytes: head });
      remaining -= head;
      y += 5;
    }
  }
  return { list, destination, chunks, bytes: chunks.reduce((n, c) => n + c.bytes, 0) };
}
export function soundCatalog(rom) {
  const r = romReader(rom),
    directories = [];
  for (let x = 0; x <= 3; x += 3) {
    const directory = r.long(0x98fffa + x);
    const base = readBlockList(r, r.long((directory & 0xff0000) | ((directory + 2) & 0xffff)));
    const items = [];
    for (let y = 5; ; y += 4) {
      const id = r.byte((directory & 0xff0000) | ((directory + y) & 0xffff));
      if (id === 0xff) break;
      items.push({
        id,
        ...readBlockList(r, r.long((directory & 0xff0000) | ((directory + y + 1) & 0xffff))),
      });
    }
    directories.push({ x, directory, base, items });
  }
  return directories;
}
