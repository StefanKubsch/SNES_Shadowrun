// The sound content as the sequencer plays it (docs/READABLE-GAME.md, phase 7 part B,
// b-sequencer). assets/vm-sound.json names its records by index: samples, and per sound
// set its instruments, echo setting, sounds, vibratos, note tables, song table, songs,
// stray sounds and the items its music modes load. soundSets turns them into runtime
// records: numbers instead of hex text, events instead of event text, song pieces
// resolved to the patterns and tempo lists they name, and the samples as BRR records.
//
// Song pieces: a song header (tempo, eight track lists, the tempo list, eight voice
// masks, eight volumes left and right, the sound of each song instrument); a track list
// of patterns; a pattern of events: "w N" waits N + 1 steps, "n NN I V" plays note NN
// (octave and semitone nibbles) of instrument I at volume nibble V, "o NN I" releases
// note NN of instrument I, "b X YY" bends the pitch by the word X YY / 256 (the low four
// bits of X count); a tempo list of events: "w N" waits N + 1 times four steps, "t N"
// sets tempo N, "v C L R" sets the volumes of track C, "r S C L R" ramps them by steps
// L and R. { base: n } names piece n of the set's base songs.
import { VmFault } from '../vm/memory.mjs';
import { sampleBytes } from '../platform/audio/sound-layout.mjs';
import { BRR_BLOCK } from '../platform/audio/brr.mjs';
import { HEX_RADIX, NIBBLE_MASK, BYTE_BITS } from '../constants/bits.mjs';

const fault = (at) => new VmFault('sound_value_required', at);
const hex = (v, at) => {
  if (!/^[0-9A-F]+$/.test(v ?? '')) throw fault(at);
  return parseInt(v, HEX_RADIX);
};
const TITLE_SET = 3;

// The US title song (docs/VIDEO-STANDARD.md, "Title song arrangement"): per track the
// European list entries it leaves out, and the entries it plays as another pattern.
export const US_TRACK_EDITS = Object.freeze([
  { drop: [18, 19, 20] },
  { drop: [7, 17, 18], replace: { 8: 0, 19: 1 } },
  { drop: [8, 18, 19] },
  { drop: [19, 20, 21] },
  { drop: [17, 18, 19] },
  { drop: [10, 19, 20] },
  { drop: [17, 18, 19] },
  { drop: [17, 18, 19] },
]);
export const US_PATTERNS = Object.freeze([
  ['w 127', 'w 127', 'w 67', 'o 37 0', 'w 59'],
  ['w 127', 'w 127', 'w 73', 'o 34 0', 'w 53'],
]);

function patternEvent(text, at) {
  const [op, ...v] = String(text).split(' ');
  if (op === 'w') return { wait: +v[0] };
  if (op === 'n') return { note: hex(v[0], at), instrument: +v[1], volume: hex(v[2], at) };
  if (op === 'o') return { release: hex(v[0], at), instrument: +v[1] };
  if (op === 'b') return { bend: ((hex(v[0], at) & NIBBLE_MASK) << BYTE_BITS) | hex(v[1], at) };
  throw fault(at);
}
function tempoEvent(text, at) {
  const [op, ...v] = String(text).split(' '),
    [a, b, c, d] = v.map(Number);
  if (op === 'w') return { wait: a };
  if (op === 't') return { tempo: a };
  if (op === 'v') return { track: a, left: b, right: c };
  if (op === 'r') return { track: b, left: c, right: d, ramp: true };
  throw fault(at);
}

// The songs of a bank (or the base songs): each song piece resolved.
function songs(pieces, base, at) {
  const piece = (ref, kind) => {
    const p = ref !== null && typeof ref === 'object' ? base?.[ref.base] : pieces[ref];
    if (!p?.[kind]) throw new VmFault('sound_song_layout_changed', at);
    return p[kind];
  };
  const pattern = new Map();
  const events = (ref) => {
    const p = piece(ref, 'pattern');
    if (!pattern.has(p))
      pattern.set(
        p,
        p.map((e) => patternEvent(e, at)),
      );
    return pattern.get(p);
  };
  return pieces.flatMap((p) => {
    if (!p.song) return [];
    const s = p.song;
    return [
      {
        tempo: s.tempo,
        tracks: s.tracks.map((t) => (t === null ? null : piece(t, 'track').map(events))),
        tempoList: piece(s.tempo_list, 'tempo').map((e) => tempoEvent(e, at)),
        voices: s.voices.map((v) => hex(v, at)),
        left: s.left,
        right: s.right,
        sounds: s.sounds.map((v) => hex(v, at)),
      },
    ];
  });
}

function sound(s, at) {
  return {
    vibrato: s.vibrato,
    volume: s.volume,
    pitch: hex(s.pitch, at),
    instrument: s.instrument,
    adsr1: hex(s.adsr1, at),
    adsr2: hex(s.adsr2, at),
    gain: hex(s.gain, at),
    release: hex(s.release, at),
    duration: s.duration,
    flags: hex(s.flags, at),
    rank: s.rank,
    notes: s.notes,
  };
}

// The US arrangement of a title set's first base song.
function usTitleSong(song) {
  const extra = US_PATTERNS.map((p) => p.map((e) => patternEvent(e, TITLE_SET)));
  return {
    ...song,
    tracks: song.tracks.map((list, track) => {
      const { drop, replace = {} } = US_TRACK_EDITS[track];
      return list
        .map((pattern, n) => (n in replace ? extra[replace[n]] : pattern))
        .filter((_, n) => !drop.includes(n));
    }),
  };
}

// The runtime sets of the content. samples maps each sample file to its PCM (readWav in
// src/platform/audio/brr.mjs).
export function soundSets(asset, samples) {
  if (!Array.isArray(asset?.samples) || !Array.isArray(asset.sets)) throw fault(0);
  const brr = asset.samples.map((s, n) => sampleBytes(s, samples?.[s.file], n));
  return asset.sets.map((set, at) => {
    const base = set.songs ? songs(set.songs, null, at) : [];
    const result = {
      number: set.number,
      samples: brr,
      instruments: (set.instruments ?? []).map((i) => ({
        sample: i.sample ?? null,
        slot: i.slot ?? null,
        loop: BRR_BLOCK * i.loop,
      })),
      slots: (set.slots ?? []).length,
      echo: {
        left: set.echo.echo_left,
        right: set.echo.echo_right,
        feedback: hex(set.echo.efb, at),
        start: hex(set.echo.esa, at),
        delay: set.echo.edl,
        fir: set.echo.fir.map((v) => hex(v, at)),
        flags: hex(set.echo.flg, at),
      },
      sounds: (set.sounds ?? []).map((s) => sound(s, at)),
      strays: new Map((set.stray_sounds ?? []).map((s) => [hex(s.sound, at), sound(s, at)])),
      vibratos: (set.vibratos ?? []).map((v) => ({
        phase: hex(v.phase, at),
        rate: hex(v.rate, at),
        depth: v.depth,
      })),
      noteTables: (set.note_tables ?? []).map((t) => t.map((w) => hex(w, at))),
      songTable: set.song_table ?? [],
      songs: base,
      items: new Map(
        (set.items ?? []).map((item) => [
          hex(item.id, at),
          item.songs
            ? { songs: songs(item.songs, set.songs, at) }
            : { sample: item.sample, slot: item.slot },
        ]),
      ),
      // The music modes: the items each mode loads (81:F1FA).
      modes: (set.modes ?? []).map((m) => ({ mode: hex(m.mode, at), item: hex(m.item, at) })),
    };
    if (set.number === TITLE_SET && base.length)
      result.us = { ...result, songs: [usTitleSong(base[0]), ...base.slice(1)] };
    return result;
  });
}
