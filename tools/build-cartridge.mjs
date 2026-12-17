// Data package without the ROM (docs/ROM-FREE.md). Step 1 kept every ROM
// byte except the code executed in Mesen in its original format. Now the
// code of every class (analysis/vm-rom-map.json) is absent, except the code
// bytes a data reader touches, and every data class has a decoded source; the
// manifest assets/vm-cartridge.json names where they are (last original
// bytes: assets/vm-raw.json, tools/image-raw.mjs; scripts: assets/scripts.json,
// src/data/scripts.mjs; texts: assets/vm-texts.json, src/data/texts.mjs;
// room tiles: assets/vm-tiles.json and vm-tiles-XX.bmp, src/data/tiles.mjs;
// palettes: assets/vm-palettes.json, src/data/palettes.mjs; VRAM characters:
// assets/vm-vram.json and vm-vram-<format>.bmp, src/data/character-sheets.mjs;
// packed streams: assets/vm-lz.json and vm-lz-<format>.bmp,
// src/data/lz-streams.mjs; scene records: assets/vm-scenes.json,
// src/data/scenes.mjs; tilesets: assets/vm-tilesets.json,
// src/data/tilesets.mjs; object types: assets/vm-objects.json,
// src/data/object-types.mjs; part graphics: assets/vm-object-graphics.json,
// src/data/object-graphics.mjs; scene command lists:
// assets/vm-scene-lists.json, src/data/scene-lists.mjs; menu texts:
// assets/vm-menu-texts.json, src/data/menu-texts.mjs; palette cycles:
// assets/vm-palette-cycles.json, src/data/palette-cycles.mjs; rooms:
// assets/vm-rooms.json, src/data/rooms.mjs; actor table:
// assets/vm-actors.json, src/data/actors.mjs; kind table:
// assets/vm-kinds.json, src/data/kinds.mjs; action lists:
// assets/vm-actions.json, src/data/actions.mjs; object pictures:
// assets/vm-pictures.json, src/data/pictures.mjs; dialog topics:
// assets/vm-topics.json, src/data/topics.mjs; sound data: assets/vm-sound.json
// and the WAVs in assets/vm-samples/, tools/sound-layout.mjs and src/audio/brr.mjs;
// dialog portraits: assets/vm-portraits.json,
// src/data/portraits.mjs; dialog records: assets/vm-dialogs.json,
// src/data/dialogs.mjs; runner table: assets/vm-runners.json,
// src/data/runners.mjs; SPC700 sound driver: assets/vm-spc-driver.json,
// tools/spc-driver.mjs; lookup tables: assets/vm-tables.json,
// src/data/tables.mjs; matrix texts: assets/vm-matrix-texts.json,
// src/data/matrix-texts.mjs; text font: assets/vm-font.bmp,
// src/data/font.mjs; cartridge header: assets/vm-header.json,
// tools/image-header.mjs; unreferenced scripts: assets/vm-orphan-scripts.json,
// tools/image-orphan-scripts.mjs; filler bytes: assets/vm-fillers.json,
// tools/image-fillers.mjs). The builder assembles the address view as the
// product does (src/data/cartridge.mjs) and stops when a present byte
// differs from the ROM or a byte is present or absent against its class.
import { readFile, writeFile } from 'node:fs/promises';
import { inspectRom, cpuToOffset } from './rom.mjs';
import { HEX_RADIX } from '../src/constants/bits.mjs';
import { inspectScriptTables, europeanTables } from './scripts.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { RAW_KINDS } from './image-raw.mjs';
import { ROM_CODE_CLASSES as CODE, isDataToCodeBoundary } from './rom-code-retention.mjs';

const ROM_SHA256 = '91dbfecf9017264b01885e065cf015840223b8e8d2f95dfa62c4c0d654c2f690';
const { bytes, metadata } = inspectRom(await readFile(process.argv[2] ?? 'Shadowrun (E).smc'));
if (metadata.rom_sha256 !== ROM_SHA256)
  throw new Error('ROM differs from the researched European revision');
const map = JSON.parse(await readFile('analysis/vm-rom-map.json', 'utf8'));
if (map.rom_sha256 !== ROM_SHA256) throw new Error('ROM map belongs to another ROM');
const DECODED = new Set([
  'script',
  'script_table',
  'text_tree',
  'text',
  'tile_table',
  'tile_lz',
  'palette',
  'vram_tile',
  'lz_stream',
  'scene_table',
  'tileset',
  'object_type',
  'object_graphic',
  'scene_list',
  'menu_text',
  'palette_cycle',
  'room_table',
  'room',
  'actor',
  'kind',
  'action',
  'picture',
  'topic',
  'sound',
  'portrait',
  'dialog',
  'runner',
  'spc_driver',
  'lookup_table',
  'matrix_text',
  'font',
  'header',
  'filler',
  'orphan_script',
]);

// Data with no known reader (class unknown), kept in original form under a name.
const UNREAD = {
  '80:FFB5': {
    name: 'header_residue',
    note: 'Eleven bytes between the sound data and the title of the cartridge header (80:FFC0); the extended header would need 00 at FFB6 to FFBC. No reader is established; preserve the bytes (docs/ROM-UNREAD-AUDIT.md).',
  },
  '8B:FD61': {
    name: 'zero_word_pointers',
    note: 'Five words 8B:FD6B to FD73, each pointing to a zero word right behind the table, before the palette cycle table 8B:FD75. No owning reader is established (docs/ROM-UNREAD-AUDIT.md).',
  },
  '8D:8080': {
    name: 'topic_trailing_values',
    note: 'Sixty-four bytes with values 00 to 3F behind the 64 topic words of 8D:8000 and before the dialog records. Their meaning is unknown; out-of-range topic IDs can index them (docs/ROM-UNREAD-AUDIT.md).',
  },
};
// The established readers of retained code bytes (docs/ROM-CODE-AUDIT.md, "Established
// CPU readers"), by run address. Every recorded read needs one; a data margin without
// one is a word read that may cross the end of the data range named in `after`.
const READERS = {
  '80:98FE':
    '80:A989 CMP $1038,Y: the action selection (80:A985) indexes bank-80 ROM instead of the WRAM mirror with the leader action pointer (docs/BUGFIXES.md).',
  '80:9A5E':
    '80:A9BA LDY $1198,X: the same index then reads the direction-table pointer from bank-80 ROM.',
  '81:CDF8': '81:EC1E LDA [$28],Y: word read of the scene-command terminator at 81:CDF7.',
  '81:D02A':
    '81:D008 LDA $D022,Y: word read of the last of eight byte displacement entries, then AND #0003.',
  '81:D10D':
    '81:D0D4 LDA $D0FD,Y: word read of the last of sixteen byte displacement entries, then AND #0007.',
  '81:D59E': '81:D531 LDA $0000,Y: word read of the menu-text terminator, then AND #00FF.',
  '81:E3DA': '81:D531 LDA $0000,Y: word read of the menu-text terminator, then AND #00FF.',
  '81:E446': '81:D531 LDA $0000,Y: word read of the menu-text terminator, then AND #00FF.',
  '81:E50C':
    '81:D531 LDA $0000,Y: word read of the options-text terminator at 81:E50B, then AND #00FF.',
  '81:D694':
    '81:D64E LDA $81D687,X: the byte copy loop copies fourteen bytes of the thirteen-byte intro window table.',
};
const cpu = (offset) => ((0x80 + (offset >> 15)) << 16) | 0x8000 | (offset & 0x7fff);
const label = (offset) => {
  const c = cpu(offset);
  return `${(c >> 16).toString(16).toUpperCase()}:${(c & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
};
const classOf = new Array(bytes.length);
for (const range of map.ranges)
  classOf.fill(
    range.class,
    parseInt(range.rom_offset, 16),
    parseInt(range.rom_offset, 16) + range.length,
  );
const readSet = new Uint8Array(bytes.length);
for (const [offset, length] of JSON.parse(await readFile('analysis/rom-reads.json', 'utf8')).ranges)
  readSet.fill(1, offset, offset + length);
// The lookup tables and the matrix animation lists by ROM offset, to name the data
// range a retained run follows.
const lookupData = JSON.parse(await readFile('assets/vm-tables.json', 'utf8'));
const tableAt = new Map(
  [
    ...lookupData.tables,
    ...lookupData.animations.map(({ address }) => ({ name: 'matrix_animations', address })),
  ].map(({ name, address }) => [
    cpuToOffset(parseInt(address.replace(':', ''), HEX_RADIX), bytes.length),
    name,
  ]),
);
// The overread contract of a retained code run at offset o of `length` bytes: the
// data it follows (the last lookup table of that range, otherwise its class and start),
// the evidence (a read in the product's live runs or a data margin) and the reader.
function contract(o, length) {
  const previous = classOf[o - 1],
    out = {};
  if (!CODE.has(previous)) {
    let start = o - 1;
    while (start > 0 && classOf[start - 1] === previous) start--;
    let table = null;
    for (let at = start; at < o; at++) table = tableAt.get(at) ?? table;
    out.after = table ?? `${previous} ${label(start)}`;
  }
  out.evidence = readSet.subarray(o, o + length).some(Boolean) ? 'recorded_read' : 'data_margin';
  const reader = READERS[label(o)];
  if (reader) out.reader = reader;
  if (out.evidence === 'recorded_read' && !reader)
    throw new Error(`Recorded read at ${label(o)} has no reader in build-cartridge.mjs`);
  if (!out.after && !reader)
    throw new Error(`Retained code at ${label(o)} follows code and has no reader`);
  return out;
}
// A code byte stays when it is code_kept, read, or the first code byte behind a data byte.
const keep = (o) =>
  classOf[o] === 'code_kept' || readSet[o] === 1 || isDataToCodeBoundary(classOf, o);
const raw = { code_bytes: [], unread: [] },
  wanted = new Uint8Array(bytes.length);
let absent = 0,
  decoded = 0;
for (let o = 0; o < bytes.length;) {
  const c = classOf[o];
  let e = o + 1;
  if (CODE.has(c)) {
    const kept = keep(o);
    while (e < bytes.length && CODE.has(classOf[e]) && keep(e) === kept && e % 0x8000) e++;
    if (kept) {
      raw.code_bytes.push({
        address: label(o),
        hex: bytes.subarray(o, e).toString('hex').toUpperCase(),
        ...contract(o, e - o),
      });
      wanted.fill(1, o, e);
    } else absent += e - o;
  } else {
    while (e < bytes.length && classOf[e] === c && e % 0x8000) e++;
    wanted.fill(1, o, e);
    if (DECODED.has(c)) decoded += e - o;
    else if (c === 'unknown') {
      if (!UNREAD[label(o)])
        throw new Error(
          `Unknown bytes at ${label(o)} (${e - o}) have no note in build-cartridge.mjs`,
        );
      raw.unread.push({
        address: label(o),
        hex: bytes.subarray(o, e).toString('hex').toUpperCase(),
        ...UNREAD[label(o)],
      });
    } else throw new Error(`Class ${c} at ${label(o)} has no decoded source`);
  }
  o = e;
}
const rawBytes = RAW_KINDS.reduce(
  (n, k) => n + raw[k].reduce((m, r) => m + r.hex.length / 2, 0),
  0,
);
const inventory = inspectScriptTables(bytes);
const scripts = {
  file: 'scripts.json',
  tables: Object.fromEntries(
    Object.entries(europeanTables).map(([name, offset]) => [name, cpu(offset)]),
  ),
  scriptAddresses: inventory.scripts.map((s) => cpu(parseInt(s.rom_offset, 16))),
  nativeAddresses: inventory.native_functions.map((n) => cpu(parseInt(n.rom_offset, 16))),
};
const rawFile = {
  format: 'shadowrun-raw-v1',
  scope:
    'The last ROM bytes in original form (tools/image-raw.mjs), each run a named contract: code_bytes are code bytes a data reader touches (the first code byte behind each data range and every code byte the live runs read), with the data they follow (after), the evidence (recorded_read in the live runs or data_margin) and the established reader; unread are data ranges with no known reader, each with a name and a note. Runs as address and hex bytes.',
  source_rom_sha256: ROM_SHA256,
  ...raw,
};
const manifest = {
  format: 'shadowrun-cartridge-data-v2',
  scope:
    'Game data of the European ROM without the 65816 code. Decoded content in its own files at the addresses given here; the last bytes in original form in vm-raw.json.',
  source_rom_sha256: ROM_SHA256,
  rom_size: bytes.length,
  absent_code_bytes: absent,
  decoded_bytes: decoded,
  raw_bytes: rawBytes,
  raw: { file: 'vm-raw.json' },
  scripts,
  texts: { file: 'vm-texts.json' },
  tiles: { file: 'vm-tiles.json' },
  palettes: { file: 'vm-palettes.json' },
  vram: { file: 'vm-vram.json' },
  lz: { file: 'vm-lz.json' },
  scenes: { file: 'vm-scenes.json' },
  tilesets: { file: 'vm-tilesets.json' },
  objects: { file: 'vm-objects.json' },
  object_graphics: { file: 'vm-object-graphics.json' },
  scene_lists: { file: 'vm-scene-lists.json' },
  menu_texts: { file: 'vm-menu-texts.json' },
  palette_cycles: { file: 'vm-palette-cycles.json' },
  rooms: { file: 'vm-rooms.json' },
  actors: { file: 'vm-actors.json' },
  kinds: { file: 'vm-kinds.json' },
  actions: { file: 'vm-actions.json' },
  pictures: { file: 'vm-pictures.json' },
  topics: { file: 'vm-topics.json' },
  sound: { file: 'vm-sound.json' },
  portraits: { file: 'vm-portraits.json' },
  dialogs: { file: 'vm-dialogs.json' },
  runners: { file: 'vm-runners.json' },
  spc_driver: { file: 'vm-spc-driver.json' },
  tables: { file: 'vm-tables.json' },
  matrix_texts: { file: 'vm-matrix-texts.json' },
  font: { file: 'vm-font.bmp' },
  header: { file: 'vm-header.json' },
  orphan_scripts: { file: 'vm-orphan-scripts.json' },
  fillers: { file: 'vm-fillers.json' },
};

// Self-check through the product's loader.
const rawText = JSON.stringify(rawFile, null, 1) + '\n';
const files = {
  'vm-cartridge.json': Buffer.from(JSON.stringify(manifest)),
  'vm-raw.json': Buffer.from(rawText),
};
const { rom, present } = await loadFullCartridge(
  async (name) => new Uint8Array(files[name] ?? (await readFile(`assets/${name}`))),
);
for (let o = 0; o < bytes.length; o++) {
  if (present[o] !== wanted[o])
    throw new Error(`Presence of ROM byte ${o.toString(16)} wrong (${classOf[o]})`);
  if (wanted[o] && rom[o] !== bytes[o])
    throw new Error(`ROM byte ${o.toString(16)} differs after loading (${classOf[o]})`);
}

await writeFile('assets/vm-raw.json', rawText);
await writeFile('assets/vm-cartridge.json', JSON.stringify(manifest) + '\n');
console.log(
  `${raw.code_bytes.length} code byte runs and ${raw.unread.length} unread ranges (${rawBytes} bytes) in original form, ${decoded} bytes from decoded sources, ${absent} code bytes left out`,
);
