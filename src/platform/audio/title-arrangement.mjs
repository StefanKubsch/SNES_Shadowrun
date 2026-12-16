// The title song at 60 Hz (docs/VIDEO-STANDARD.md, "Title song arrangement"): the US
// cartridge plays the same patterns as the European one, but its track lists leave
// out three entries each (mostly rest bars) and two patterns of track 1 release their
// note earlier, so the song fits the shorter title at 60 Hz. At 60 Hz the title's
// base list goes to the driver with these track lists; the European bytes stay as
// they are for 50 Hz.
import { SONG_PIECES } from '../../data/sound.mjs';
import { BYTE_BITS, BYTE_MASK } from '../../constants/bits.mjs';
import { VmFault } from '../../vm/memory.mjs';

// Song 1 of the title directory: its header (tempo, eight track list pointers, the
// tempo list pointer) in the driver's memory.
const TITLE_SONG_HEADER = 0x767c,
  TRACK_LISTS = 8,
  TEMPO_LIST_ENTRY = 1 + 2 * TRACK_LISTS;
// Per track the European list entries the US list leaves out, and the entries it
// plays as another pattern (new patterns below).
const US_TRACK_EDITS = [
  { drop: [18, 19, 20] },
  { drop: [7, 17, 18], replace: { 8: 0, 19: 1 } },
  { drop: [8, 18, 19] },
  { drop: [19, 20, 21] },
  { drop: [17, 18, 19] },
  { drop: [10, 19, 20] },
  { drop: [17, 18, 19] },
  { drop: [17, 18, 19] },
];
const US_PATTERNS = [
  ['w 127', 'w 127', 'w 67', 'o 37 0', 'w 59'],
  ['w 127', 'w 127', 'w 73', 'o 34 0', 'w 53'],
];

const arranged = new WeakMap();
// The base list with the US track lists of the title song (cached per list).
export function usTitleArrangement(base) {
  if (!arranged.has(base)) arranged.set(base, arrange(base));
  return arranged.get(base);
}

function arrange(base) {
  let at = base.destination;
  const chunks = base.chunks.map((c) => ({ ...c })),
    song = chunks.find((c) => {
      const start = at;
      at += c.bytes ? c.bytes.length : 2 * c.fill;
      return c.bytes && TITLE_SONG_HEADER >= start && TITLE_SONG_HEADER < at;
    });
  if (!song) throw new VmFault('title_song_required', TITLE_SONG_HEADER);
  const start = TITLE_SONG_HEADER - (at - song.bytes.length),
    bytes = (song.bytes = song.bytes.slice()),
    aram = (offset) => offset - start + TITLE_SONG_HEADER,
    offset = (address) => address - TITLE_SONG_HEADER + start,
    word = (k) => bytes[k] | (bytes[k + 1] << BYTE_BITS),
    patterns = US_PATTERNS.map((p) => SONG_PIECES.pattern.encode(p, TITLE_SONG_HEADER)),
    lists = US_TRACK_EDITS.map(({ drop, replace = {} }, track) => {
      const entries = [];
      for (let k = offset(word(start + 1 + 2 * track)); word(k); k += 2) entries.push(word(k));
      return entries
        .map((pattern, n) => (n in replace ? -1 - replace[n] : pattern))
        .filter((_, n) => !drop.includes(n));
    });
  // The lists, then the new patterns, from the first European list on; they must end
  // before the tempo list, as the European lists do.
  let k = Math.min(...lists.map((_, t) => offset(word(start + 1 + 2 * t))));
  const patternAt = [],
    end = offset(word(start + TEMPO_LIST_ENTRY)),
    put = (w) => {
      bytes[k++] = w & BYTE_MASK;
      bytes[k++] = w >> BYTE_BITS;
    },
    listsAt = k,
    listBytes = lists.reduce((n, l) => n + 2 * (l.length + 1), 0);
  let p = listsAt + listBytes;
  for (const pattern of patterns) {
    patternAt.push(aram(p));
    bytes.set(pattern, p);
    p += pattern.length;
  }
  if (p > end) throw new VmFault('title_song_space_required', TITLE_SONG_HEADER);
  lists.forEach((list, track) => {
    const listAt = aram(k);
    bytes[start + 1 + 2 * track] = listAt & BYTE_MASK;
    bytes[start + 2 + 2 * track] = listAt >> BYTE_BITS;
    for (const entry of list) put(entry < 0 ? patternAt[-1 - entry] : entry);
    put(0);
  });
  return { ...base, chunks };
}
