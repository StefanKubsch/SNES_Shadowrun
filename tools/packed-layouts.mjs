// Raw byte views of the streams that src/ keeps only as runs, selected by their English
// address (docs/PACKED-TEXT-EDITING.md): tools lay the translated streams out from A1:8000
// and an edited snapshot's text, map and font from A2:8000, each followed by the two bytes
// the unpacker's last word fetch may read. Raw comparisons read them through the encoded
// parser at these tools-only addresses.
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';
import { lzBits, lzEncode } from '../src/data/lz.mjs';
import { packedStreamPlan } from '../src/content/packed-streams.mjs';

export const LANGUAGE_BANK = 0xa1,
  PACKED_TEXT_BANK = 0xa2;
const READ_AHEAD = [0, 0];

// The raw address of each translated stream in the language layout, by English address.
export function languageSources(asset) {
  let at = LOROM_OFFSET;
  return new Map(
    asset.streams.map(({ english, bytes }) => {
      const source = (LANGUAGE_BANK << WORD_BITS) | at;
      at += bytes.length / 2;
      return [parseInt(english.replace(':', ''), 16), source];
    }),
  );
}

export const languageLayout = (asset) =>
  Uint8Array.from([
    ...Buffer.concat(asset.streams.map(({ bytes }) => Buffer.from(bytes, 'hex'))),
    ...READ_AHEAD,
  ]);

// The layout of an edited snapshot of domain: data (the edited text bytes) packed, then
// the encoded map and font of the language code, as memory selects them before the edit.
export function snapshotLayout(memory, domain, code, data) {
  const widths = memory.gameContent.tables.find((row) => row.name === 'lz_bit_lengths').values,
    plan = (cpu) =>
      code === 'de' ? memory.languageData.streams.get(cpu) : packedStreamPlan(memory, cpu);
  return Uint8Array.from([
    data.length & BYTE_MASK,
    data.length >> BYTE_BITS,
    ...lzEncode(
      data,
      [],
      lzBits((n) => widths[n]),
    ),
    ...plan(domain.map).encoded,
    ...plan(domain.font).encoded,
    ...READ_AHEAD,
  ]);
}

// Serve the layouts at their token banks through memory's byte reads.
export function readLayouts(memory, { language = null, snapshot = null }) {
  const read8 = memory.read8.bind(memory),
    banks = new Map([
      [LANGUAGE_BANK, language],
      [PACKED_TEXT_BANK, snapshot],
    ]);
  memory.read8 = (at) => {
    const layout = banks.get(at >>> WORD_BITS),
      offset = (at & WORD_MASK) - LOROM_OFFSET;
    return layout && offset >= 0 && offset < layout.length ? layout[offset] : read8(at);
  };
  memory.read16 = (at) => memory.read8(at) | (memory.read8(at + 1) << BYTE_BITS);
  return memory;
}

// The output of a plan's runs.
export function planOutput(plan) {
  const out = [];
  for (const run of plan.runs)
    if (run instanceof Uint8Array) out.push(...run);
    else for (let n = 0; n < run[1]; n++) out.push(out[run[0] + n]);
  return Uint8Array.from(out);
}
