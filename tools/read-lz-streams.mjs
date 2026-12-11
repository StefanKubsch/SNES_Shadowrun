// Extract decoded packed-stream assets from the original source. Product placement
// and source boundaries remain in src/data/lz-streams.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { lzBits, lzDecode } from '../src/data/lz.mjs';
import { CHARACTER_FORMATS, planes } from '../src/data/character-sheets.mjs';
import { charactersToSheets } from './tile-sheets.mjs';
import { STATE_BYTES } from '../src/data/actors.mjs';
import {
  BYTE_BITS,
  BYTE_HEX_DIGITS,
  HEX_RADIX,
  WORD_HEX_DIGITS,
  WORD_MASK,
} from '../src/constants/bits.mjs';
import { TILE_SIZE } from '../src/constants/ppu.mjs';
import { decodeScene } from './read-scenes.mjs';
import { SCENES, SCENE_TABLE } from '../src/data/lz-streams.mjs';
export const readSceneTable = (read8) =>
  Array.from({ length: SCENES }, (_, n) => {
    const entry = SCENE_TABLE + 3 * n;
    return (read8(entry + 2) << 16) | read8(entry) | (read8(entry + 1) << 8);
  });
// Additional sources identified by their output consumers, beyond the live probe.
export const FIXED_SOURCES = [
  [0x81f2bd, 'credits'],
  [0x81f5ce, 'text'],
  [0x81f803, 'map'],
  [0x81ff40, 'map'],
  [0x85fd38, 'map'],
  [0x89e14e, 'map'],
  [0x89eb4b, 'map'],
  [0x89ec1b, 'map'],
  [0x8bfbd2, 'states'],
];
const STATE_BASE = 0x7e2e00,
  STATE_DEFAULT = { state: '0000', count: 0, holder: 'FFFF' },
  STATE_COUNT = 2,
  STATE_HOLDER = 3,
  MAP_WORDS_PER_LINE = 32,
  BYTES_PER_LINE = 32;
const hexBytes = (bytes) =>
  [...bytes].map((b) => b.toString(HEX_RADIX).toUpperCase().padStart(BYTE_HEX_DIGITS, '0'));
const printable = (line) => /^[ -~]*$/.test(line);
function readLine(data, at) {
  let end = at;
  while (end < data.length && data[end]) end++;
  const line = String.fromCharCode(...data.slice(at, end));
  return end < data.length && printable(line) ? [line, end + 1] : null;
}
function decodeText(data, format, cpu) {
  const out = [];
  let at = 0;
  for (;;) {
    if (format === 'text') {
      if (!data[at]) break;
      const found = readLine(data, at);
      if (!found) break;
      out.push(found[0]);
      at = found[1];
    } else {
      const count = data[at++];
      if (!count) break;
      const group = [];
      for (let n = 0; n < count; n++) {
        const found = at < data.length && readLine(data, at);
        if (!found) throw new VmFault('lz_text_layout_required', cpu);
        group.push(found[0]);
        at = found[1];
      }
      out.push(group);
    }
  }
  if (format === 'text') at++;
  if (at !== data.length) throw new VmFault('lz_text_layout_required', cpu);
  return out;
}
function decodeStates(data, cpu) {
  if (data.length % STATE_BYTES) throw new VmFault('lz_states_length_required', cpu);
  const records = [];
  for (let n = 0; n < data.length / STATE_BYTES; n++) {
    const r = data.subarray(STATE_BYTES * n, STATE_BYTES * (n + 1));
    const record = {
      state: hex4(r[0] | (r[1] << BYTE_BITS)),
      count: r[STATE_COUNT],
      holder: hex4(r[STATE_HOLDER] | (r[STATE_HOLDER + 1] << BYTE_BITS)),
    };
    if (
      record.state !== STATE_DEFAULT.state ||
      record.count !== STATE_DEFAULT.count ||
      record.holder !== STATE_DEFAULT.holder
    )
      records.push({
        address: `7E:${hex4((STATE_BASE + STATE_BYTES * n) & WORD_MASK)}`,
        ...record,
      });
  }
  return { count: data.length / STATE_BYTES, records };
}
const hex4 = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(WORD_HEX_DIGITS, '0');

const lines = (items, per) =>
  Array.from({ length: Math.ceil(items.length / per) }, (_, i) =>
    items.slice(i * per, (i + 1) * per).join(' '),
  );

// From the ROM view (read8 at CPU addresses): one stream per [cpu, format].
export function readLzStreams(read8, sources) {
  const bitsFor = lzBits((n) => read8(0x80a033 + n));
  const streams = sources.map(([cpu, format]) => {
    const length = read8(cpu) | (read8(cpu + 1) << BYTE_BITS);
    const found = lzDecode((n) => read8(cpu + 2 + n), length, bitsFor);
    const data = Uint8Array.from(found.data.slice(0, length));
    if (
      (CHARACTER_FORMATS[format] && length % (planes(format) * TILE_SIZE)) ||
      (format === 'map' && length & 1)
    )
      throw new VmFault('lz_format_length_required', cpu);
    return { cpu, format, data, tokens: found.tokens.map((t) => t.join(':')).join(' ') };
  });
  const graphic = streams.filter((s) => CHARACTER_FORMATS[s.format]);
  const { tiles, sheets } = charactersToSheets(
    graphic.map((s) => ({ format: s.format, bytes: s.data })),
  );
  graphic.forEach((s, i) => {
    s.tiles = tiles[i];
  });
  for (const s of streams) {
    if (s.format === 'map')
      s.words = lines(
        Array.from({ length: s.data.length / 2 }, (_, i) =>
          (s.data[2 * i] | (s.data[2 * i + 1] << BYTE_BITS))
            .toString(HEX_RADIX)
            .toUpperCase()
            .padStart(WORD_HEX_DIGITS, '0'),
        ),
        MAP_WORDS_PER_LINE,
      );
    else if (s.format === 'bytes') s.bytes = lines(hexBytes(s.data), BYTES_PER_LINE);
    else if (s.format === 'text') s.lines = decodeText(s.data, 'text', s.cpu);
    else if (s.format === 'credits') s.groups = decodeText(s.data, 'credits', s.cpu);
    else if (s.format === 'states') s.states = decodeStates(s.data, s.cpu);
    else if (s.format === 'scene') s.scene = decodeScene(s.data);
    else if (!CHARACTER_FORMATS[s.format]) throw new VmFault('lz_format_required', s.cpu);
  }
  return { streams, sheets };
}
