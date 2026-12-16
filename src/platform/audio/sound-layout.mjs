// The SNES sound driver's memory layout of the sound content (docs/SOUND-DRIVER.md;
// docs/READABLE-GAME.md, phase 7 part B, b-song-data).
//
// The content (assets/vm-sound.json) names its records by index: samples, and per
// sound set its instruments, echo setting, sounds, vibratos, note tables, song table,
// songs and the items (song banks and sample sets) its music modes load. This module is
// the SNES player's side: it gives every record its place in the sound processor
// memory and encodes the base list and item lists the driver receives (81:F092 command
// 01, 81:F130 command 10; src/platform/audio/sample-transfer.mjs).
//
// The base list goes to BASE_ADDRESS. The driver reads it as sections (0x04E1 in
// src/platform/audio/sound-driver.mjs), each a count word and its data: the sample
// directory (4-byte entries, DSP DIR, Book I PDF 176/178), the sample blocks (9-byte
// BRR blocks, the samples in load order, then the slots that sample sets fill), the
// echo header (bytes), the sounds (16-byte records), the vibrato pointers (words), the
// vibrato records and note tables (bytes), the sequence pointers and sequences (both
// empty), the song pointers (words) and the base songs (their byte count). Each count
// word is sent as a repeated word of count 1, the slots as zero words. A song bank
// loads SONG_BANK_GAP bytes behind the base list's end; a sample set loads at its slot.
//
// Song pieces (song06A3, list0A9A, events0B1E, tempoList0A1C): a song header (tempo,
// eight track list pointers with 0000 for none, the tempo list pointer, eight voice
// masks, eight volumes left and right, up to 32 sound numbers); a track list of
// pattern pointers ended by 0000; a pattern or tempo list of events ended by FF. The
// content names pieces by their index in the bank; { base: n } names piece n of the
// set's base songs (a bank may reuse their patterns).
import { VmFault } from '../../vm/memory.mjs';
import { BRR_BLOCK, encodeBrr } from './brr.mjs';
import {
  BYTE_MASK,
  BYTE_BITS,
  HEX_RADIX,
  WORD_MASK,
  BYTE_HEX_DIGITS,
  WORD_HEX_DIGITS,
} from '../../constants/bits.mjs';

const BASE_ADDRESS = 0x0efe,
  SONG_BANK_GAP = 2,
  DIRECTORY_ENTRY_BYTES = 4,
  ECHO_HEADER_BYTES = 14,
  SOUND_BYTES = 16,
  VIBRATO_BYTES = 6,
  NOTE_TABLE_WORDS = 12,
  TRACK_COUNT = 8,
  SONG_SOUNDS_MAX = 32,
  EVENT_LIST_END = 0xff;
// The note table word 0000 marks a sound without a note table (fixed pitch).
const NO_NOTES = 0;

const fault = (at) => new VmFault('sound_value_required', at);
const num = (v, max, at) => {
  if (!Number.isInteger(v) || v < 0 || v > max) throw fault(at);
  return v;
};
const hexValue = (text, digits, at) => {
  if (!new RegExp(`^[0-9A-F]{${digits}}$`).test(text ?? '')) throw fault(at);
  return parseInt(text, HEX_RADIX);
};
const wordBytes = (w) => [w & BYTE_MASK, (w >> BYTE_BITS) & BYTE_MASK];

// Event opcodes (events0B1E, tempoList0A1C): waits below WAIT_LIMIT; note, release
// and bend carry the volume nibble or instrument in their low bits; tempo lists set a
// tempo with TEMPO_EVENT and track volumes with VOLUME_EVENT | ramp << RAMP_SHIFT |
// track.
const WAIT_MAX = 0x7f,
  NOTE_EVENT = 0x80,
  RELEASE_EVENT = 0xa0,
  BEND_EVENT = 0xc0,
  INSTRUMENT_MAX = 0x1f,
  TEMPO_EVENT = 0xf8,
  VOLUME_EVENT = 0x80,
  TRACK_MAX = 7,
  RAMP_MAX = 15,
  RAMP_SHIFT = 3,
  NIBBLE_DIGITS = 1;

// Pattern events: "w N" waits N + 1 steps; "n NN I V" note NN (octave and semitone
// nibbles) of instrument I at volume nibble V; "o NN I" releases note NN of
// instrument I; "b X YY" bends the pitch by the word X YY / 256.
const PATTERN_EVENTS = {
  w: ([n], at) => [num(+n, WAIT_MAX, at)],
  n: ([note, instrument, volume], at) => [
    NOTE_EVENT | hexValue(volume, NIBBLE_DIGITS, at),
    hexValue(note, BYTE_HEX_DIGITS, at),
    num(+instrument, BYTE_MASK, at),
  ],
  o: ([note, instrument], at) => [
    RELEASE_EVENT | num(+instrument, INSTRUMENT_MAX, at),
    hexValue(note, BYTE_HEX_DIGITS, at),
  ],
  b: ([high, low], at) => [
    BEND_EVENT | num(hexValue(high, BYTE_HEX_DIGITS, at), INSTRUMENT_MAX, at),
    hexValue(low, BYTE_HEX_DIGITS, at),
  ],
};
const PATTERN_ARITY = { w: 1, n: 3, o: 2, b: 2 };
// Tempo list events: "w N" waits N + 1 times four steps; "t N" sets tempo N; "v C L R"
// sets the volumes of track C; "r S C L R" ramps them by steps L and R.
const TEMPO_EVENTS = {
  w: ([n], at) => [num(n, WAIT_MAX, at)],
  t: ([n], at) => [TEMPO_EVENT, num(n, BYTE_MASK, at)],
  v: ([track, left, right], at) => [
    VOLUME_EVENT | num(track, TRACK_MAX, at),
    num(left, BYTE_MASK, at),
    num(right, BYTE_MASK, at),
  ],
  r: ([ramp, track, left, right], at) => {
    const a = VOLUME_EVENT | (num(ramp, RAMP_MAX, at) << RAMP_SHIFT) | num(track, TRACK_MAX, at);
    if (!ramp || a === TEMPO_EVENT || a === EVENT_LIST_END) throw fault(at);
    return [a, num(left, BYTE_MASK, at), num(right, BYTE_MASK, at)];
  },
};
const TEMPO_ARITY = { w: 1, t: 1, v: 3, r: 4 };
const events = (table, arity, numeric) => (list, at) => {
  if (!Array.isArray(list)) throw fault(at);
  return [
    ...list.flatMap((e) => {
      const [op, ...v] = String(e).split(' ');
      if (!Object.hasOwn(table, op) || v.length !== arity[op]) throw fault(at);
      return table[op](numeric ? v.map(Number) : v, at);
    }),
    EVENT_LIST_END,
  ];
};
export const encodePattern = events(PATTERN_EVENTS, PATTERN_ARITY, false);
const encodeTempoList = events(TEMPO_EVENTS, TEMPO_ARITY, true);

// The pieces of a song bank at address; pointer(ref, kind) gives the address of a
// referenced piece. Returns the bytes and the piece addresses with their kinds.
function songBank(pieces, at) {
  if (!Array.isArray(pieces) || !pieces.length) throw fault(at);
  const sizes = pieces.map((p) => pieceBytes(p, () => 0, at).length);
  return (address, pointer) => {
    const starts = [];
    let k = address;
    for (const size of sizes) {
      starts.push(k);
      k += size;
    }
    const own = (ref, kind) => {
      if (ref !== null && typeof ref === 'object') return pointer(ref, kind);
      if (Object.keys(pieces[num(ref, pieces.length - 1, at)])[0] !== kind)
        throw new VmFault('sound_song_layout_changed', at);
      return starts[ref];
    };
    const bytes = pieces.flatMap((p) => pieceBytes(p, own, at));
    return { bytes: Uint8Array.from(bytes), starts, kinds: pieces.map((p) => Object.keys(p)[0]) };
  };
}
function pieceBytes(piece, pointer, at) {
  const kinds = Object.keys(piece ?? {});
  if (kinds.length !== 1) throw fault(at);
  const [kind] = kinds,
    value = piece[kind];
  if (kind === 'song') {
    if (
      value?.tracks?.length !== TRACK_COUNT ||
      value.voices?.length !== TRACK_COUNT ||
      value.left?.length !== TRACK_COUNT ||
      value.right?.length !== TRACK_COUNT ||
      !(value.sounds?.length >= 1 && value.sounds.length <= SONG_SOUNDS_MAX)
    )
      throw fault(at);
    return [
      num(value.tempo, BYTE_MASK, at),
      ...value.tracks.flatMap((t) => wordBytes(t === null ? 0 : pointer(t, 'track'))),
      ...wordBytes(pointer(value.tempo_list, 'tempo')),
      ...value.voices.map((v) => hexValue(v, BYTE_HEX_DIGITS, at)),
      ...value.left.map((v) => num(v, BYTE_MASK, at)),
      ...value.right.map((v) => num(v, BYTE_MASK, at)),
      ...value.sounds.map((v) => hexValue(v, BYTE_HEX_DIGITS, at)),
    ];
  }
  if (kind === 'track') {
    if (!Array.isArray(value)) throw fault(at);
    return [...value.flatMap((p) => wordBytes(pointer(p, 'pattern'))), 0, 0];
  }
  if (kind === 'tempo') return encodeTempoList(value, at);
  if (kind === 'pattern') return encodePattern(value, at);
  throw fault(at);
}

// Echo header ($12, read by 0x0366): echo volume factors left and right, then EFB, ESA,
// EDL, FIR C0 to C7 and FLG (Book I PDF 175-177).
function echoBytes(e, at) {
  if (e?.fir?.length !== TRACK_COUNT) throw fault(at);
  return [
    num(e.echo_left, BYTE_MASK, at),
    num(e.echo_right, BYTE_MASK, at),
    hexValue(e.efb, BYTE_HEX_DIGITS, at),
    hexValue(e.esa, BYTE_HEX_DIGITS, at),
    num(e.edl, BYTE_MASK, at),
    ...e.fir.map((v) => hexValue(v, BYTE_HEX_DIGITS, at)),
    hexValue(e.flg, BYTE_HEX_DIGITS, at),
  ];
}
// Sound ($14 + 16 n, play0776/start07A0): vibrato number (0 none, else vibrato n - 1),
// volume, pitch word, instrument (SRCN), ADSR1, ADSR2, GAIN, release, duration word,
// flags, rank, an unread zero byte and the note table pointer.
function soundBytes(s, notes, at) {
  return [
    num(s?.vibrato, BYTE_MASK, at),
    num(s.volume, BYTE_MASK, at),
    ...wordBytes(hexValue(s.pitch, WORD_HEX_DIGITS, at)),
    num(s.instrument, BYTE_MASK, at),
    hexValue(s.adsr1, BYTE_HEX_DIGITS, at),
    hexValue(s.adsr2, BYTE_HEX_DIGITS, at),
    hexValue(s.gain, BYTE_HEX_DIGITS, at),
    hexValue(s.release, BYTE_HEX_DIGITS, at),
    ...wordBytes(num(s.duration, WORD_MASK, at)),
    hexValue(s.flags, BYTE_HEX_DIGITS, at),
    num(s.rank, BYTE_MASK, at),
    0,
    ...wordBytes(s.notes === null ? NO_NOTES : notes(s.notes)),
  ];
}
// Vibrato record (start07A0): phase word, rate word, depth and an unread zero byte.
const vibratoBytes = (v, at) => [
  ...wordBytes(hexValue(v?.phase, WORD_HEX_DIGITS, at)),
  ...wordBytes(hexValue(v.rate, WORD_HEX_DIGITS, at)),
  num(v.depth, BYTE_MASK, at),
  0,
];
function noteTableBytes(t, at) {
  if (t?.length !== NOTE_TABLE_WORDS) throw fault(at);
  return t.flatMap((w) => wordBytes(hexValue(w, WORD_HEX_DIGITS, at)));
}

// A sample's BRR bytes (Book I PDF 178/179): 9-byte blocks, the end bit only in the
// last block. pcm is the decoded WAV, the record keeps the block headers and the
// nibbles the PCM does not determine (src/platform/audio/brr.mjs).
export function sampleBytes(record, pcm, at) {
  if (!/^([0-9A-F]{2})+$/.test(record?.blocks ?? '')) throw fault(at);
  if (!pcm) throw new VmFault('sound_bytes_required', at);
  const headers = Uint8Array.from(record.blocks.match(/../g), (v) => parseInt(v, HEX_RADIX)),
    bytes = encodeBrr(pcm, headers, record.nibbles ?? {}, at);
  for (let k = 0; k < bytes.length; k += BRR_BLOCK)
    if ((bytes[k] & 1) !== (k + BRR_BLOCK === bytes.length ? 1 : 0))
      throw new VmFault('sound_brr_required', at);
  return bytes;
}

// The driver lists of every sound set. samples maps each sample file to its PCM
// (readWav in brr.mjs). A list is { destination, total, chunks }; a chunk is
// { bytes, source } (source names the record: { sample: n }, { table: role } or
// { item: k }) or { fill, word }. Returns per set its number, the base list, the items
// ({ id, list }) and the mode list.
export function soundLayout(asset, samples) {
  if (!Array.isArray(asset?.samples) || !Array.isArray(asset.sets)) throw fault(0);
  const sampleData = asset.samples.map((s, n) => sampleBytes(s, samples?.[s.file], n));
  return asset.sets.map((set, n) => setLayout(set, n, sampleData));
}

function setLayout(set, at, sampleData) {
  const chunks = [];
  let address = BASE_ADDRESS;
  const count = (word) => {
      chunks.push({ fill: 1, word: num(word, WORD_MASK, at) });
      address += 2;
    },
    data = (bytes, source) => {
      if (!bytes.length) return address;
      chunks.push({ bytes, source });
      address += bytes.length;
      return address - bytes.length;
    };
  const loaded = (set.samples ?? []).map((n) => sampleData[num(n, sampleData.length - 1, at)]);
  if (!loaded.every(Boolean) || !Array.isArray(set.slots)) throw fault(at);
  const slotBlocks = set.slots.reduce((sum, b) => sum + num(b, WORD_MASK, at), 0),
    sampleBlocks = loaded.reduce((sum, b) => sum + b.length / BRR_BLOCK, 0);
  // The sample directory names sample addresses, which follow it.
  const instruments = set.instruments ?? [],
    directoryAt = address + 2,
    samplesAt = directoryAt + DIRECTORY_ENTRY_BYTES * instruments.length + 2,
    sampleAt = [];
  let k = samplesAt;
  for (const bytes of loaded) {
    sampleAt.push(k);
    k += bytes.length;
  }
  const slotAt = set.slots.map((blocks, s) => k + BRR_BLOCK * sumTo(set.slots, s));
  const directory = instruments.flatMap((entry) => {
    const start =
      entry?.slot !== undefined
        ? slotAt[num(entry.slot, slotAt.length - 1, at)]
        : sampleAt[(set.samples ?? []).indexOf(num(entry?.sample, sampleData.length, at))];
    if (start === undefined) throw fault(at);
    return [...wordBytes(start), ...wordBytes(start + BRR_BLOCK * num(entry.loop, WORD_MASK, at))];
  });
  count(instruments.length);
  data(Uint8Array.from(directory), { table: 'directory' });
  count(sampleBlocks + slotBlocks);
  loaded.forEach((bytes, s) => data(bytes, { sample: set.samples[s] }));
  if ((BRR_BLOCK * slotBlocks) % 2) throw fault(at);
  if (slotBlocks) {
    chunks.push({ fill: (BRR_BLOCK * slotBlocks) / 2, word: 0 });
    address += BRR_BLOCK * slotBlocks;
  }
  count(ECHO_HEADER_BYTES);
  data(Uint8Array.from(echoBytes(set.echo, at)), { table: 'header' });
  // The vibrato section follows the sounds, its pointer table and count words.
  const sounds = set.sounds ?? [],
    vibratos = set.vibratos ?? [],
    noteTables = set.note_tables ?? [],
    soundsAt = address + 2,
    vibratoTableAt = soundsAt + SOUND_BYTES * sounds.length + 2,
    vibratoAt = vibratoTableAt + 2 * vibratos.length + 2,
    notesAt = vibratoAt + VIBRATO_BYTES * vibratos.length;
  count(sounds.length);
  data(
    Uint8Array.from(
      sounds.flatMap((s) =>
        soundBytes(
          s,
          (t) => notesAt + 2 * NOTE_TABLE_WORDS * num(t, noteTables.length - 1, at),
          at,
        ),
      ),
    ),
    { table: 'sounds' },
  );
  count(vibratos.length);
  data(Uint8Array.from(vibratos.flatMap((_, v) => wordBytes(vibratoAt + VIBRATO_BYTES * v))), {
    table: 'vibrato_table',
  });
  const vibratoSection = [
    ...vibratos.flatMap((v) => vibratoBytes(v, at)),
    ...noteTables.flatMap((t) => noteTableBytes(t, at)),
  ];
  count(vibratoSection.length);
  data(Uint8Array.from(vibratoSection), { table: 'vibrato_pitch' });
  // Sequence pointers and sequences: none.
  count(0);
  count(0);
  // The song pointers name base songs or the loaded song bank.
  const songTable = set.song_table ?? [],
    songTableAt = address + 2,
    baseSongsAt = songTableAt + 2 * songTable.length + 2,
    base = set.songs ? songBank(set.songs, at)(baseSongsAt, () => fault(at)) : null,
    baseEnd = baseSongsAt + (base?.bytes.length ?? 0),
    bankAt = baseEnd + SONG_BANK_GAP,
    songStarts = base ? base.starts.filter((_, p) => base.kinds[p] === 'song') : [];
  count(songTable.length);
  data(
    Uint8Array.from(
      songTable.flatMap((ref) =>
        wordBytes(ref === 'bank' ? bankAt : songStarts[num(ref, songStarts.length - 1, at)]),
      ),
    ),
    { table: 'song_table' },
  );
  count(base?.bytes.length ?? 0);
  if (base) data(base.bytes, { table: 'songs' });
  const basePointer = (ref, kind) => {
    const p = num(ref?.base, (base?.starts.length ?? 0) - 1, at);
    if (base.kinds[p] !== kind) throw new VmFault('sound_song_layout_changed', at);
    return base.starts[p];
  };
  const items = (set.items ?? []).map((item, k) => {
    if (!/^[0-9A-F]{2}$/.test(item?.id ?? '') || item.id === 'FF') throw fault(at);
    const id = parseInt(item.id, HEX_RADIX);
    if (item.songs) {
      const { bytes } = songBank(item.songs, at)(bankAt, basePointer);
      return { id, list: list(bankAt, [{ bytes, source: { item: k } }]) };
    }
    const sample = num(item.sample, sampleData.length - 1, at),
      bytes = sampleData[sample],
      slot = num(item.slot, slotAt.length - 1, at);
    if (bytes.length > BRR_BLOCK * set.slots[slot]) throw fault(at);
    return { id, list: list(slotAt[slot], [{ bytes, source: { sample } }]) };
  });
  const modes = (set.modes ?? []).map((m) => {
    if (!/^[0-9A-F]{2}$/.test(m?.mode ?? '') || m.mode === '00' || !/^[0-9A-F]{2}$/.test(m.item))
      throw fault(at);
    return { mode: parseInt(m.mode, HEX_RADIX), item: parseInt(m.item, HEX_RADIX) };
  });
  if (directoryAt !== BASE_ADDRESS + 2) throw fault(at);
  return {
    number: num(set.number, BYTE_MASK, at),
    bank: num(set.bank, BYTE_MASK, at),
    base: list(BASE_ADDRESS, chunks),
    items,
    modes,
  };
}
const sumTo = (values, end) => values.slice(0, end).reduce((s, v) => s + v, 0);
function list(destination, chunks) {
  const total = chunks.reduce((n, c) => n + (c.bytes ? c.bytes.length : 2 * c.fill), 0);
  if (total + 2 > WORD_MASK) throw fault(destination);
  return { destination, total, chunks };
}
