// Validated packed assets and their compatibility placement. Graphics come from
// indexed BMP sheets; maps, scenes, text and state records are readable assets.
// Original encoding and source boundaries are documented in ROM-FREE.md and
// PACKED-ASSET-EDITING.md. Runtime consumers execute loaded runs after placement.
import { VmFault } from '../vm/memory.mjs';
import { lzEncode } from './lz.mjs';
import { CHARACTER_FORMATS, sheetsToCharacters } from './character-sheets.mjs';
import { prepareScene } from './scenes.mjs';
import { STATE_BYTES } from './actors.mjs';
import {
  WORD_MASK,
  BYTE_MASK,
  BYTE_BITS,
  BYTE_HEX_DIGITS,
  HEX_RADIX,
  WORD_BITS,
  WORD_HEX_DIGITS,
  LONG_BYTES,
} from '../constants/bits.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';

export const SCENE_TABLE = 0x8bf9e3,
  SCENES = 165;

// State record: state word, count byte, holder word.
const STATE_BASE = 0x7e2e00,
  STATE_DEFAULT = { state: '0000', count: 0, holder: 'FFFF' };

// Loaded sources retain the full bank word observed by scene loading.
export function loadSceneSources(read8) {
  return Array.from({ length: SCENES }, (_, n) => {
    const entry = SCENE_TABLE + LONG_BYTES * n;
    return {
      offset: read8(entry) | (read8(entry + 1) << BYTE_BITS),
      bankWord: read8(entry + 2) | (read8(entry + LONG_BYTES) << BYTE_BITS),
    };
  });
}

const printable = (line) => /^[ -~]*$/.test(line);
const lineBytes = (line) => [...line].map((c) => c.charCodeAt(0)).concat(0);

// Lines ended by 00 from position at; null if a byte is not printable.
function encodeText(items, format, cpu) {
  const lines = format === 'text' ? items : items.flat();
  if (
    !Array.isArray(items) ||
    lines.some((l) => typeof l !== 'string' || !printable(l)) ||
    (format === 'text' && items.some((l) => !l)) ||
    (format === 'credits' &&
      items.some((g) => !Array.isArray(g) || !g.length || g.length > BYTE_MASK))
  )
    throw new VmFault('lz_text_required', cpu);
  return Uint8Array.from(
    format === 'text'
      ? [...items.flatMap(lineBytes), 0]
      : [...items.flatMap((g) => [g.length, ...g.flatMap(lineBytes)]), 0],
  );
}

// The records as {base, count, default, records}: only records that differ
// from the default are listed, with their WRAM address.
function encodeStates(states, cpu) {
  const n = states?.count;
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    STATE_BYTES * n > WORD_MASK ||
    !Array.isArray(states.records)
  )
    throw new VmFault('lz_states_required', cpu);
  const data = new Uint8Array(STATE_BYTES * n),
    put = (k, { state, count, holder }) => {
      const s = parseInt(state, HEX_RADIX),
        h = parseInt(holder, HEX_RADIX);
      if (
        !/^[0-9A-F]{4}$/.test(state ?? '') ||
        !/^[0-9A-F]{4}$/.test(holder ?? '') ||
        !Number.isInteger(count) ||
        count < 0 ||
        count > BYTE_MASK
      )
        throw new VmFault('lz_states_required', cpu);
      data.set(
        [s & BYTE_MASK, s >> BYTE_BITS, count, h & BYTE_MASK, h >> BYTE_BITS],
        STATE_BYTES * k,
      );
    };
  for (let k = 0; k < n; k++) put(k, STATE_DEFAULT);
  for (const r of states.records) {
    const k =
      (parseInt((r.address ?? '').replace(/^7E:/, ''), HEX_RADIX) - (STATE_BASE & WORD_MASK)) /
      STATE_BYTES;
    if (!/^7E:[0-9A-F]{4}$/.test(r.address ?? '') || !Number.isInteger(k) || k < 0 || k >= n)
      throw new VmFault('lz_states_required', cpu);
    put(k, r);
  }
  return data;
}
const parseHex = (text, digits, cpu) => {
  const values = text.join(' ').split(' ').filter(Boolean);
  if (values.some((v) => !new RegExp(`^[0-9A-F]{${digits}}$`).test(v)))
    throw new VmFault('lz_hex_required', cpu);
  return values.map((v) => parseInt(v, HEX_RADIX));
};

// Places the scene table and the length word and packed data of each stream into the
// source bytes (src/data/source-bytes.mjs); a stream keeps its address and bank and
// must not overlap another source (lz_layout_changed).
export function placeLzStreams(sources, { streams }, sheets, { scenes }, bitsFor) {
  const table = new Uint8Array(LONG_BYTES * SCENES);
  const records = new Map(scenes.map((s) => [s.address, s]));
  if (scenes.length !== SCENES || records.size !== SCENES) throw new VmFault('lz_scenes_required');
  if (streams.filter((s) => s.format === 'scene').length !== SCENES)
    throw new VmFault('lz_scene_stream_required');
  scenes.forEach(({ address }, n) => {
    if (streams.find((s) => s.address === address)?.format !== 'scene')
      throw new VmFault('lz_scene_stream_required', n);
    const cpu = parseInt(address.replace(':', ''), HEX_RADIX);
    table.set([cpu & BYTE_MASK, (cpu >> BYTE_BITS) & BYTE_MASK, cpu >>> WORD_BITS], LONG_BYTES * n);
  });
  sources.place(SCENE_TABLE, table, 'lz_layout_changed');
  const graphic = streams.filter((s) => CHARACTER_FORMATS[s.format]);
  const characters = new Map(
    sheetsToCharacters(graphic, sheets).map((bytes, i) => [graphic[i], bytes]),
  );
  const geometry = new Map();
  for (const s of streams) {
    const cpu = parseInt(s.address.replace(':', ''), HEX_RADIX);
    let data;
    if (CHARACTER_FORMATS[s.format]) data = characters.get(s);
    else if (s.format === 'map')
      data = Uint8Array.from(
        parseHex(s.words, WORD_HEX_DIGITS, cpu).flatMap((w) => [w & BYTE_MASK, w >> BYTE_BITS]),
      );
    else if (s.format === 'bytes') data = Uint8Array.from(parseHex(s.bytes, BYTE_HEX_DIGITS, cpu));
    else if (s.format === 'text') data = encodeText(s.lines, 'text', cpu);
    else if (s.format === 'credits') data = encodeText(s.groups, 'credits', cpu);
    else if (s.format === 'states') data = encodeStates(s.states, cpu);
    else if (s.format === 'scene') {
      const prepared = prepareScene(records.get(s.address));
      data = prepared.bytes;
      geometry.set(s.address, prepared.record);
    } else throw new VmFault('lz_format_required', cpu);
    const parse = s.tokens.split(' ').map((t) => t.split(':').map(Number));
    const packed = lzEncode(data, parse, bitsFor),
      end = cpu + packed.length + 1;
    if ((cpu & WORD_MASK) < LOROM_OFFSET || end >>> WORD_BITS !== cpu >>> WORD_BITS)
      throw new VmFault('lz_layout_changed', end);
    sources.place(
      cpu,
      [data.length & BYTE_MASK, data.length >> BYTE_BITS, ...packed],
      'lz_layout_changed',
    );
  }
  return scenes.map((scene) => geometry.get(scene.address));
}
