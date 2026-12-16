// The sound content read from the ROM (tools/extract-sound.mjs, tools/rom-map.mjs).
// readSound reads the catalog as the ROM holds it: the directories of 98:FFFA, their
// block lists and the data chunks with their sound processor destinations and decoded
// fields. soundAsset turns the catalog into the content records of assets/vm-sound.json,
// which name each other by index; src/platform/audio/sound-layout.mjs is the way back
// (tools/image-sound.mjs writes the ROM bytes from it).
import { VmFault } from '../src/vm/memory.mjs';
import { BRR_BLOCK, decodeBrr } from '../src/platform/audio/brr.mjs';
import { hex, label, wordReader } from '../src/data/rom-bytes.mjs';
import {
  CHUNK_ARGUMENT,
  DIRECTORY_BASE,
  DIRECTORY_FIXED_BYTES,
  DIRECTORY_ITEMS,
  FILL_CHUNK_BYTES,
  FILL_FLAG,
  ITEM_BYTES,
  ITEM_LIST,
  ITEMS_END,
  LIST_DESTINATION,
  LIST_HEADER_BYTES,
  RAW_CHUNK_BYTES,
  SOUND_DIRECTORIES,
  SOUND_POINTERS,
  span,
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
// Song header: track list pointers from +1, the tempo list pointer at +11, the voice
// masks, volumes and sound numbers behind it; at most 0x4B bytes (song06A3).
const SONG_TRACKS = 1,
  SONG_TEMPO = 0x11,
  SONG_VOICES = 0x13,
  SONG_LEFT = 0x1b,
  SONG_RIGHT = 0x23,
  SONG_SOUNDS = 0x2b,
  SONG_HEADER_MAX = 0x4b;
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
const SOUND_BYTES = 16,
  VIBRATO_BYTES = 6,
  NOTE_TABLE_BYTES = 24,
  ECHO_HEADER_BYTES = 14,
  EVENT_LIST_END = 0xff;
const hexBytes = (bytes) => Array.from(bytes, (v) => hex(v, BYTE_HEX_DIGITS)).join('');
const words = (b, k) => b[k] | (b[k + 1] << BYTE_BITS);
const h2 = (v) => hex(v, BYTE_HEX_DIGITS),
  h4 = (v) => hex(v, WORD_HEX_DIGITS);

// Song pieces as event strings (the format of src/platform/audio/sound-layout.mjs).
// Event opcodes (events0B1E, tempoList0A1C): waits below NOTE_EVENT; then notes with
// the volume nibble, releases and bends with the instrument or high bend bits; tempo
// lists set a tempo with TEMPO_EVENT, else VOLUME_EVENT | ramp << 3 | track.
const NOTE_EVENT = 0x80,
  RELEASE_EVENT = 0xa0,
  BEND_EVENT = 0xc0,
  BEND_END = 0xe0,
  LOW_NIBBLE = 0x0f,
  LOW_FIVE_BITS = 0x1f,
  TEMPO_EVENT = 0xf8,
  TRACK_BITS = 7,
  RAMP_BITS = 15,
  ONE_DIGIT = 1,
  WAIT_BYTES = 1,
  PAIR_BYTES = 2,
  TRIPLE_BYTES = 3;
function patternEvent(b, k) {
  const a = b[k];
  if (a < NOTE_EVENT) return [`w ${a}`, WAIT_BYTES];
  if (a < NOTE_EVENT + LOW_NIBBLE + 1)
    return [`n ${h2(b[k + 1])} ${b[k + 2]} ${hex(a & LOW_NIBBLE, ONE_DIGIT)}`, TRIPLE_BYTES];
  if (a >= RELEASE_EVENT && a < BEND_EVENT)
    return [`o ${h2(b[k + 1])} ${a & LOW_FIVE_BITS}`, PAIR_BYTES];
  if (a >= BEND_EVENT && a < BEND_END)
    return [`b ${hex(a & LOW_FIVE_BITS, BYTE_HEX_DIGITS)} ${h2(b[k + 1])}`, PAIR_BYTES];
  return null;
}
function tempoEvent(b, k) {
  const a = b[k];
  if (a < NOTE_EVENT) return [`w ${a}`, WAIT_BYTES];
  if (a === TEMPO_EVENT) return [`t ${b[k + 1]}`, PAIR_BYTES];
  const ramp = Math.floor(a / BYTE_BITS) & RAMP_BITS,
    track = a & TRACK_BITS;
  return [
    ramp ? `r ${ramp} ${track} ${b[k + 1]} ${b[k + 2]}` : `v ${track} ${b[k + 1]} ${b[k + 2]}`,
    TRIPLE_BYTES,
  ];
}
const eventList = (event) => (b, k) => {
  const out = [];
  for (let y = k; y < b.length;) {
    if (b[y] === EVENT_LIST_END) return [out, y + 1 - k];
    const e = event(b, y);
    if (!e || y + e[1] > b.length) return null;
    out.push(e[0]);
    y += e[1];
  }
  return null;
};
// Decoded pieces keep their pointers as sound processor words until soundAsset names
// them by index.
const SONG_PIECES = {
  song: (b, k, limit) => {
    const n = Math.min(SONG_HEADER_MAX, limit - k);
    return n <= SONG_SOUNDS
      ? null
      : [
          {
            tempo: b[k],
            tracks: Array.from({ length: TRACK_COUNT }, (_, t) =>
              words(b, k + SONG_TRACKS + 2 * t),
            ),
            tempo_list: words(b, k + SONG_TEMPO),
            voices: Array.from(b.slice(k + SONG_VOICES, k + SONG_LEFT), h2),
            left: Array.from(b.slice(k + SONG_LEFT, k + SONG_RIGHT)),
            right: Array.from(b.slice(k + SONG_RIGHT, k + SONG_SOUNDS)),
            sounds: Array.from(b.slice(k + SONG_SOUNDS, k + n), h2),
          },
          n,
        ];
  },
  track: (b, k) => {
    const out = [];
    for (let y = k; y + 1 < b.length; y += 2) {
      const w = words(b, y);
      if (!w) return [out, y + 2 - k];
      out.push(w);
    }
    return null;
  },
  tempo: eventList(tempoEvent),
  pattern: eventList(patternEvent),
};
const wordList = (b) =>
  b.length % 2 ? null : { words: Array.from({ length: b.length / 2 }, (_, n) => words(b, 2 * n)) };
// Decoders of the table chunks; null if the bytes do not fit.
// A sound entry (play0776/start07A0): vibrato, volume, pitch, instrument, ADSR1, ADSR2,
// GAIN, release, duration, flags, rank and the note table pointer.
const SOUND_AT = Object.freeze({
  volume: 1,
  pitch: 2,
  instrument: 4,
  adsr1: 5,
  adsr2: 6,
  gain: 7,
  release: 8,
  duration: 9,
  flags: 11,
  rank: 12,
  notes: 14,
});
const soundFields = (r) => ({
  vibrato: r[0],
  volume: r[SOUND_AT.volume],
  pitch: h4(words(r, SOUND_AT.pitch)),
  instrument: r[SOUND_AT.instrument],
  adsr1: h2(r[SOUND_AT.adsr1]),
  adsr2: h2(r[SOUND_AT.adsr2]),
  gain: h2(r[SOUND_AT.gain]),
  release: h2(r[SOUND_AT.release]),
  duration: words(r, SOUND_AT.duration),
  flags: h2(r[SOUND_AT.flags]),
  rank: r[SOUND_AT.rank],
  notes: words(r, SOUND_AT.notes),
});
// Sounds the game requests beyond a set's sound table, by set: the intro requests game
// sound 2E at volume 0 while the title set is loaded (user decision 2026-12-16). The
// driver reads the 16 bytes behind the table there; the record keeps their meaning.
const STRAY_SOUNDS = new Map([[3, [0x2e]]]);
const CODECS = {
  directory: (b) =>
    b.length % 4
      ? null
      : {
          entries: Array.from({ length: b.length / 4 }, (_, n) => ({
            start: words(b, 4 * n),
            loop: words(b, 4 * n + 2),
          })),
        },
  header: (b) =>
    b.length !== ECHO_HEADER_BYTES
      ? null
      : {
          echo: {
            echo_left: b[0],
            echo_right: b[1],
            efb: h2(b[2]),
            esa: h2(b[3]),
            edl: b[4],
            fir: Array.from(b.slice(5, 13), h2),
            flg: h2(b[13]),
          },
        },
  sounds: (b) =>
    b.length % SOUND_BYTES ||
    Array.from({ length: b.length / SOUND_BYTES }, (_, n) => b[SOUND_BYTES * n + 13]).some((v) => v)
      ? null
      : {
          sounds: Array.from({ length: b.length / SOUND_BYTES }, (_, n) =>
            soundFields(b.slice(SOUND_BYTES * n, SOUND_BYTES * n + SOUND_BYTES)),
          ),
        },
  vibrato_table: wordList,
  vibrato_pitch: (b, d) => {
    const v = d.vibratos,
      rest = b.length - VIBRATO_BYTES * v;
    if (
      !Number.isInteger(v) ||
      rest < 0 ||
      rest % NOTE_TABLE_BYTES ||
      Array.from({ length: v }, (_, n) => b[VIBRATO_BYTES * n + 5]).some((x) => x)
    )
      return null;
    return {
      vibratos: Array.from({ length: v }, (_, n) => ({
        phase: h4(words(b, VIBRATO_BYTES * n)),
        rate: h4(words(b, VIBRATO_BYTES * n + 2)),
        depth: b[VIBRATO_BYTES * n + 4],
      })),
      note_tables: Array.from({ length: rest / NOTE_TABLE_BYTES }, (_, n) =>
        Array.from({ length: 12 }, (_, k) =>
          h4(words(b, VIBRATO_BYTES * v + NOTE_TABLE_BYTES * n + 2 * k)),
        ),
      ),
    };
  },
  song_table: wordList,
  songs: (b, d) => {
    const starts = [...(d.kinds?.keys() ?? [])].sort((x, y) => x - y),
      pieces = [];
    if (starts[0] !== 0) return null;
    for (const [n, k] of starts.entries()) {
      const kind = d.kinds.get(k),
        piece = SONG_PIECES[kind](b, k, starts[n + 1] ?? b.length);
      if (!piece || k + piece[1] !== (starts[n + 1] ?? b.length)) return null;
      pieces.push({ [kind]: piece[0] });
    }
    return { pieces, starts };
  },
};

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

// The catalog: directories (address, base list, items, modes), lists (address,
// destination, chunks of { count, word } or { source, length, aram }) and data (address,
// length, role, destinations and decoded fields), plus the decoded PCM per sample file.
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
    return { number: x, address, base: readList(long(address + DIRECTORY_BASE)), items, modes };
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
        c.aram = p;
        p += n;
      }
    };
    lay(d.base);
    const sections = baseSections(d.base, (a) => aram[a & WORD_MASK]),
      soundsAt = sections[SOUND_SECTIONS.indexOf('sounds')].start;
    d.strays = (STRAY_SOUNDS.get(d.number) ?? []).map((sound) => ({
      sound,
      bytes: aram.slice(soundsAt + SOUND_BYTES * sound, soundsAt + SOUND_BYTES * (sound + 1)),
    }));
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
    const bytes = Uint8Array.from({ length: d.length }, (_, i) => read8(d.address + i));
    if (d.role === 'samples') {
      const { pcm, headers, nibbles } = decodeBrr(bytes);
      d.file = `vm-samples/${label(d.address).replace(':', '')}.wav`;
      samples[d.file] = pcm;
      d.blocks = hexBytes(headers);
      if (Object.keys(nibbles).length) d.nibbles = nibbles;
      return;
    }
    const fields = CODECS[d.role]?.(bytes, d);
    if (!fields) throw new VmFault('sound_codec_mismatch', d.address);
    Object.assign(d, fields);
  });
  return { directories, lists: [...lists.values()], data: sorted, samples };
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

// The content records of the catalog (format of src/platform/audio/sound-layout.mjs)
// and the ROM placement that tools/image-sound.mjs needs for the way back.
export function soundAsset({ directories, data }) {
  const sampleChunks = data.filter((d) => d.role === 'samples'),
    sampleIndex = new Map(sampleChunks.map((d, n) => [d.address, n])),
    chunk = (c) => data.find((d) => d.address === c.source);
  const fail = (at) => {
    throw new VmFault('sound_layout_changed', at);
  };
  const sets = [],
    romSets = [];
  for (const dir of directories) {
    const placed = dir.base.chunks.map((c) => ({
      ...c,
      data: c.source === undefined ? null : chunk(c),
    }));
    const role = (name) => placed.filter((c) => c.data?.role === name);
    const one = (name) => (role(name).length > 1 ? fail(dir.address) : role(name)[0]);
    const baseEnd = placed.at(-1).aram + (placed.at(-1).length ?? 2 * placed.at(-1).count);
    const loaded = role('samples');
    const sampleAt = new Map(loaded.map((c) => [c.aram, sampleIndex.get(c.source)]));
    const slotAt = [
      ...new Set(
        dir.items
          .filter((i) => chunk(i.list.chunks[0]).role === 'samples')
          .map((i) => i.list.destination),
      ),
    ].sort((a, b) => a - b);
    const reserved = placed.find((c) => c.source === undefined && c.count > 1);
    const reservedEnd = reserved ? reserved.aram + 2 * reserved.count : 0;
    if (slotAt.length && slotAt[0] !== reserved?.aram) fail(dir.address);
    const slots = slotAt.map((at, s) => ((slotAt[s + 1] ?? reservedEnd) - at) / BRR_BLOCK);
    if (!slots.every(Number.isInteger)) fail(dir.address);
    const instruments = one('directory').data.entries.map(({ start, loop }) => {
      const blocks = (loop - start) / BRR_BLOCK;
      if (!Number.isInteger(blocks) || blocks < 0) fail(dir.address);
      if (sampleAt.has(start)) return { sample: sampleAt.get(start), loop: blocks };
      if (slotAt.includes(start)) return { slot: slotAt.indexOf(start), loop: blocks };
      return fail(dir.address);
    });
    const vibratoChunk = one('vibrato_pitch'),
      vp = vibratoChunk.data,
      notesAt = vibratoChunk.aram + VIBRATO_BYTES * vp.vibratos.length;
    if (
      one('vibrato_table').data.words.join() !==
      vp.vibratos.map((_, v) => vibratoChunk.aram + VIBRATO_BYTES * v).join()
    )
      fail(dir.address);
    const sounds = one('sounds').data.sounds.map((s) => {
      const table = (s.notes - notesAt) / NOTE_TABLE_BYTES;
      if (s.notes && (!Number.isInteger(table) || table < 0 || table >= vp.note_tables.length))
        fail(dir.address);
      return { ...s, notes: s.notes ? table : null };
    });
    const baseSongs = one('songs'),
      bankAt = baseEnd + 2,
      starts = (c) => new Map(c.data.starts.map((k, p) => [c.aram + k, p]));
    const baseStarts = baseSongs ? starts(baseSongs) : new Map();
    const baseSongOrder = baseSongs
      ? baseSongs.data.pieces.flatMap((p, n) => (p.song ? [n] : []))
      : [];
    const songTable = one('song_table').data.words.map((w) => {
      if (w === bankAt) return 'bank';
      const song = baseSongOrder.indexOf(baseStarts.get(w));
      return song < 0 ? fail(dir.address) : song;
    });
    const items = dir.items.map((item) => {
      const c = { ...item.list.chunks[0], data: chunk(item.list.chunks[0]) };
      if (item.list.chunks.length !== 1) fail(item.list.address);
      const id = h2(item.id);
      if (c.data.role === 'songs') {
        if (item.list.destination !== bankAt) fail(item.list.address);
        return { id, songs: pieceRecords(c.data.pieces, starts(c), baseStarts, fail) };
      }
      return {
        id,
        slot: slotAt.indexOf(item.list.destination),
        sample: sampleIndex.get(c.source),
      };
    });
    sets.push({
      number: dir.number,
      bank: dir.address >>> WORD_BITS,
      samples: loaded.map((c) => sampleIndex.get(c.source)),
      slots,
      instruments,
      echo: one('header').data.echo,
      sounds,
      vibratos: vp.vibratos,
      note_tables: vp.note_tables,
      song_table: songTable,
      ...(baseSongs ? { songs: pieceRecords(baseSongs.data.pieces, baseStarts, null, fail) } : {}),
      ...(dir.strays.length ? { stray_sounds: dir.strays.map(strayRecord) } : {}),
      items,
      modes: dir.modes.map((m) => ({ mode: h2(m.mode), item: h2(m.item) })),
    });
    const table = (name) => (one(name) ? { [name]: label(one(name).source) } : {});
    romSets.push({
      directory: label(dir.address),
      base: label(dir.base.address),
      tables: Object.assign(
        {},
        ...[
          'directory',
          'header',
          'sounds',
          'vibrato_table',
          'vibrato_pitch',
          'song_table',
          'songs',
        ].map(table),
      ),
      items: dir.items.map((i) => ({
        list: label(i.list.address),
        data: label(i.list.chunks[0].source),
      })),
    });
  }
  return {
    samples: sampleChunks.map((d) => ({
      name: label(d.address).replace(':', ''),
      file: d.file,
      blocks: d.blocks,
      ...(d.nibbles ? { nibbles: d.nibbles } : {}),
    })),
    sets,
    rom: { sets: romSets, samples: sampleChunks.map((d) => label(d.address)) },
  };
}

// A stray sound: the fields of the bytes behind the table. Its vibrato, instrument and
// note table bytes name no record of the set: it has no vibrato, plays no sample (a
// silent voice) and, with its fixed pitch flag, needs no note table.
function strayRecord({ sound, bytes }) {
  return { sound: h2(sound), ...soundFields(bytes), vibrato: 0, instrument: null, notes: null };
}

// Song pieces with their pointers named by piece index; a pointer into the base songs
// of the set becomes { base: n }.
function pieceRecords(pieces, own, base, fail) {
  const ref = (w) => (own.has(w) ? own.get(w) : base?.has(w) ? { base: base.get(w) } : fail(w));
  return pieces.map((p) => {
    if (p.song)
      return {
        song: {
          ...p.song,
          tracks: p.song.tracks.map((w) => (w ? ref(w) : null)),
          tempo_list: ref(p.song.tempo_list),
        },
      };
    if (p.track) return { track: p.track.map(ref) };
    return p;
  });
}
