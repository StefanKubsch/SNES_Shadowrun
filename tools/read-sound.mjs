// The sound catalog read from the ROM (tools/extract-sound.mjs, tools/rom-map.mjs): the
// inverse of soundRecords in src/platform/audio/sound-records.mjs, which keeps the format and its codecs.
import { VmFault } from '../src/vm/memory.mjs';
import { decodeBrr } from '../src/platform/audio/brr.mjs';
import { hex, label, wordReader } from '../src/data/rom-bytes.mjs';
import {
  SOUND_POINTERS,
  SOUND_DIRECTORIES,
  LIST_HEADER_BYTES,
  FILL_FLAG,
  FILL_CHUNK_BYTES,
  RAW_CHUNK_BYTES,
  DIRECTORY_FIXED_BYTES,
  ITEM_BYTES,
  CODECS,
  span,
  checkBrr,
  sampleFile,
} from '../src/platform/audio/sound-records.mjs';
import {
  CHUNK_ARGUMENT,
  DIRECTORY_BASE,
  DIRECTORY_ITEMS,
  ITEM_LIST,
  ITEMS_END,
  LIST_DESTINATION,
} from './image-sound.mjs';
import {
  WORD_MASK,
  WORD_SIGN,
  BYTE_MASK,
  BYTE_BITS,
  WORD_BITS,
  BYTE_HEX_DIGITS,
  WORD_HEX_DIGITS,
} from '../src/constants/bits.mjs';
import { ARAM_SIZE } from '../src/platform/audio/spc-io.mjs';
import { TRACK_COUNT } from '../src/platform/audio/sound-driver-memory.mjs';

const FILL_COUNT_MASK = WORD_SIGN - 1;
// Song header: track list pointers from +1, the tempo list pointer at +11.
const SONG_TRACKS = 1,
  SONG_TEMPO = 0x11;
const SOUND_SECTIONS = [
  'directory',
  'samples',
  'header',
  'sounds',
  'vibrato_table',
  'vibrato_pitch',
  'sequence_table',
  'sequences',
  'song_table',
  'songs',
];
const SECTION_FACTORS = [4, 9, 1, 16, 2, 1, 2, 1, 2, 2];
const hexBytes = (bytes) => Array.from(bytes, (v) => hex(v, BYTE_HEX_DIGITS)).join('');

// The section ranges of a base list in ARAM, read as 0x04E1 reads them.
function baseSections(list, aramByte) {
  let q = list.destination;
  const word = () => {
    const w = aramByte(q) | (aramByte(q + 1) << BYTE_BITS);
    q += 2;
    return w;
  };
  return SOUND_SECTIONS.map((name, s) => {
    const n = (word() * SECTION_FACTORS[s]) & WORD_MASK,
      start = q;
    q += n;
    return { name, start, end: q };
  });
}

export function readSound(read8) {
  const word = wordReader(read8);
  const long = (cpu) => word(cpu) | (read8(cpu + 2) << WORD_BITS);
  const lists = new Map(),
    data = new Map();
  const readList = (address) => {
    if (lists.has(address)) return lists.get(address);
    let remaining = word(address) - 2,
      y = LIST_HEADER_BYTES;
    const list = { address, destination: word(address + LIST_DESTINATION), chunks: [] };
    while (remaining) {
      if (remaining < 0) throw new VmFault('sound_list_length', address);
      const head = word(address + y);
      if (head & FILL_FLAG) {
        list.chunks.push({
          count: head & FILL_COUNT_MASK,
          word: word(address + y + CHUNK_ARGUMENT),
        });
        remaining -= 2 * (head & FILL_COUNT_MASK);
        y += FILL_CHUNK_BYTES;
      } else {
        const source = span(long(address + y + CHUNK_ARGUMENT), head);
        if (data.has(source) && data.get(source).length !== head)
          throw new VmFault('sound_data_length', source);
        if (!data.has(source)) data.set(source, { address: source, length: head, uses: [] });
        list.chunks.push({ source, length: head });
        remaining -= head;
        y += RAW_CHUNK_BYTES;
      }
    }
    list.length = y;
    span(address, y);
    lists.set(address, list);
    return list;
  };
  const directories = SOUND_DIRECTORIES.map((x) => {
    const address = long(SOUND_POINTERS + x),
      items = [];
    for (let y = DIRECTORY_ITEMS; read8(address + y) !== ITEMS_END; y += ITEM_BYTES)
      items.push({ id: read8(address + y), list: readList(long(address + y + ITEM_LIST)) });
    const length = DIRECTORY_FIXED_BYTES + ITEM_BYTES * items.length;
    span(address, length);
    if (word(address) !== length) throw new VmFault('sound_directory_length', address);
    const modes = [];
    for (let y = length; read8(address + y); y += 2)
      modes.push({ mode: read8(address + y), item: read8(address + y + 1) });
    span(address, length + 2 * modes.length + 1);
    return { address, base: readList(long(address + DIRECTORY_BASE)), items, modes };
  });

  // Roles: lay every list of a directory into its ARAM and name the section.
  for (const d of directories) {
    const aram = new Uint8Array(ARAM_SIZE);
    const lay = (list) => {
      let p = list.destination;
      for (const c of list.chunks) {
        const n = c.source === undefined ? 2 * c.count : c.length;
        for (let i = 0; i < n; i++)
          aram[(p + i) & WORD_MASK] =
            c.source === undefined
              ? i & 1
                ? c.word >> BYTE_BITS
                : c.word & BYTE_MASK
              : read8(c.source + i);
        if (c.source !== undefined) c.aram = p;
        p += n;
      }
    };
    lay(d.base);
    const sections = baseSections(d.base, (a) => aram[a & WORD_MASK]);
    for (const list of [d.base, ...d.items.map((i) => i.list)]) {
      if (list !== d.base) lay(list);
      for (const c of list.chunks) {
        if (c.source === undefined) continue;
        const s =
          c.aram >= sections.at(-1).start
            ? { name: 'songs' }
            : sections.find((s) => c.aram >= s.start && c.aram + c.length <= s.end);
        if (!s) throw new VmFault('sound_section_required', c.source);
        const entry = data.get(c.source);
        if (entry.role && entry.role !== s.name) throw new VmFault('sound_role_conflict', c.source);
        entry.role = s.name;
        if (s.name === 'vibrato_pitch') {
          const table = sections[SOUND_SECTIONS.indexOf('vibrato_table')];
          entry.vibratos = (table.end - table.start) / 2;
        }
        if (!entry.uses.includes(c.aram)) entry.uses.push(c.aram);
      }
    }
    // Songs: parse every song of the table with the base and each item
    // loaded, so a song may use patterns of another chunk (807D of
    // directory 3 uses patterns of 98:C666).
    const songChunks = (list) =>
      list.chunks.filter((c) => c.source !== undefined && data.get(c.source).role === 'songs');
    const table = d.base.chunks.find(
      (c) => c.source !== undefined && data.get(c.source).role === 'song_table',
    );
    const heads = table
      ? Array.from({ length: table.length / 2 }, (_, n) => word(table.source + 2 * n))
      : [];
    for (const items of [[], ...d.items.map((i) => songChunks(i.list)).filter((s) => s.length)]) {
      const set = [...songChunks(d.base), ...items];
      if (set.length) parseSongs(set, heads, data, read8);
    }
  }
  const sorted = [...data.values()].sort((a, b) => a.address - b.address),
    samples = {};
  sorted.forEach((d, n) => {
    if (n && d.address < sorted[n - 1].address + sorted[n - 1].length)
      throw new VmFault('sound_data_overlap', d.address);
  });
  return {
    directories: directories.map((d) => ({
      address: label(d.address),
      base: label(d.base.address),
      items: d.items.map((i) => ({ id: hex(i.id, BYTE_HEX_DIGITS), list: label(i.list.address) })),
      modes: d.modes.map((m) => ({
        mode: hex(m.mode, BYTE_HEX_DIGITS),
        item: hex(m.item, BYTE_HEX_DIGITS),
      })),
    })),
    lists: [...lists.values()]
      .sort((a, b) => a.address - b.address)
      .map((l) => ({
        address: label(l.address),
        destination: hex(l.destination, WORD_HEX_DIGITS),
        chunks: l.chunks.map((c) =>
          c.source === undefined
            ? { fill: c.count, word: hex(c.word, WORD_HEX_DIGITS) }
            : { data: label(c.source) },
        ),
      })),
    data: sorted.map((d) => {
      const entry = {
        address: label(d.address),
        role: d.role,
        aram: d.uses.map((a) => hex(a, WORD_HEX_DIGITS)),
      };
      const bytes = Array.from({ length: d.length }, (_, i) => read8(d.address + i));
      const codec = CODECS[d.role];
      if (!codec) {
        if (d.role !== 'samples') throw new VmFault('sound_codec_required', d.address);
        checkBrr(bytes, d.address);
        const { pcm, headers, nibbles } = decodeBrr(Uint8Array.from(bytes));
        const file = sampleFile(d.address);
        samples[file] = pcm;
        return {
          ...entry,
          file,
          blocks: hexBytes(headers),
          ...(Object.keys(nibbles).length ? { nibbles } : {}),
        };
      }
      const fields = codec.decode(bytes, d);
      if (!fields) throw new VmFault('sound_codec_mismatch', d.address, { decode: true });
      const again = codec.encode({ ...entry, ...fields }, d.address);
      if (again.join() !== bytes.join())
        throw new VmFault('sound_codec_mismatch', d.address, {
          first: again.findIndex((v, i) => v !== bytes[i]),
          length: again.length,
          expected: bytes.length,
        });
      return { ...entry, ...fields };
    }),
    samples,
  };
}

// Marks the piece starts of all songs whose header lies in the chunks of
// set (list chunks with their ARAM address): song headers, track lists,
// tempo lists and patterns, as song06A3, list0A9A and tempoList0A1C reach
// them. A start must keep one kind.
function parseSongs(set, heads, data, read8) {
  const find = (a) => set.find((c) => a >= c.aram && a < c.aram + c.length);
  const at = (a) => {
    const c = find(a);
    if (!c) throw new VmFault('sound_song_outside', a);
    return c;
  };
  const byte = (a) => read8(at(a).source + a - at(a).aram);
  const word = (a) => byte(a) | (byte(a + 1) << BYTE_BITS);
  const mark = (a, kind) => {
    const c = at(a),
      entry = data.get(c.source),
      k = a - c.aram;
    entry.kinds ??= new Map();
    if (entry.kinds.has(k) && entry.kinds.get(k) !== kind)
      throw new VmFault('sound_song_kind', c.source + k);
    entry.kinds.set(k, kind);
  };
  for (const s of heads) {
    if (!find(s)) continue;
    mark(s, 'song');
    mark(word(s + SONG_TEMPO), 'tempo');
    for (let t = 0; t < TRACK_COUNT; t++) {
      const list = word(s + SONG_TRACKS + 2 * t);
      if (!list) continue;
      mark(list, 'track');
      for (let p = list; word(p); p += 2) mark(word(p), 'pattern');
    }
  }
}
