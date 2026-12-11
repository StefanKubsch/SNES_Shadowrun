// Source boundaries and glyph aliases: docs/PACKED-TEXT-EDITING.md.
import { VmFault } from '../vm/memory.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import { lzBits, lzEncode } from './lz.mjs';
import { tableEntries } from './named-tables.mjs';
import { label } from './rom-bytes.mjs';
import { packedStreamPlan } from '../content/packed-streams.mjs';
import { preparePackedRuns } from './packed-runs.mjs';

export const PROLOGUE_EDIT = 0x81f5ce;
export const CREDITS_EDIT = 0x81f2bd;
export const PACKED_TEXT_DOMAINS = Object.freeze(
  [
    {
      id: PROLOGUE_EDIT,
      field: 'lines',
      count: { en: 28, de: 29 },
      columns: 32,
      map: 0x81f803,
      font: 0x81f8b8,
      mapBytes: 256,
      fontBytes: { en: 1312, de: 1344 },
    },
    {
      id: CREDITS_EDIT,
      field: 'groups',
      count: { en: 14, de: 14 },
      columns: 31,
      map: 0x85fd38,
      font: 0x85fc15,
      mapBytes: 320,
      fontBytes: { en: 864, de: 896 },
    },
  ].map((domain) =>
    Object.freeze({
      ...domain,
      count: Object.freeze(domain.count),
      fontBytes: Object.freeze(domain.fontBytes),
    }),
  ),
);
// The map and font sources an edited snapshot lays out behind its text: their plans keep
// the encoded payload (src/data/packed-runs.mjs).
export const SNAPSHOT_SOURCES = new Set(PACKED_TEXT_DOMAINS.flatMap((d) => [d.map, d.font]));
const PAGE_LINES = 4,
  SOURCE_READ_AHEAD = 2;
const INTRO_GLYPH = /^[ A-Za-z0-9!"#&'(),.\-:;]$/;
const CREDITS_GLYPH = /^[ A-Za-z0-9!.\-:?]$/;
const UNICODE_ALIASES = Object.freeze({
  intro: { ä: '$', ß: '%' },
  credits: { ä: 'a', Ä: 'a', ü: 'u', Ü: 'u' },
});

function lineBytes(line, domain, language) {
  if (typeof line !== 'string' || line.length > domain.columns)
    throw new VmFault('packed_edit_row_required');
  const credits = domain.id === CREDITS_EDIT;
  if (!credits && !line) throw new VmFault('packed_edit_line_required');
  const bytes = [];
  for (const char of line) {
    let glyph = language === 'de' ? UNICODE_ALIASES[credits ? 'credits' : 'intro'][char] : null;
    if (!glyph) {
      if (!(credits ? CREDITS_GLYPH : INTRO_GLYPH).test(char))
        throw new VmFault('packed_edit_character_required');
      // German lowercase a/u are umlaut slots, so ordinary letters use uppercase.
      glyph = credits ? char.toUpperCase() : char;
    }
    bytes.push(glyph.charCodeAt(0));
  }
  return [...bytes, 0];
}

export function buildPackedTextEdits(asset) {
  const result = { en: new Map(), de: new Map() };
  for (const language of ['en', 'de']) {
    for (const entry of asset[language]) {
      const domain = PACKED_TEXT_DOMAINS.find((d) => entry?.address === label(d.id));
      if (!domain) continue;
      if (result[language].has(domain.id)) throw new VmFault('packed_edit_identity_required');
      if (Object.keys(entry).some((key) => key !== 'address' && key !== domain.field))
        throw new VmFault('packed_edit_shape_required');
      const content = entry[domain.field];
      if (!Array.isArray(content) || (content.length && content.length !== domain.count[language]))
        throw new VmFault('packed_edit_count_required');
      const bytes = [];
      for (const item of content) {
        if (domain.id === PROLOGUE_EDIT) bytes.push(...lineBytes(item, domain, language));
        else {
          if (!Array.isArray(item) || !item.length || item.length > PAGE_LINES)
            throw new VmFault('packed_edit_page_required');
          bytes.push(item.length);
          for (const line of item) bytes.push(...lineBytes(line, domain, language));
        }
      }
      result[language].set(domain.id, Uint8Array.from([...bytes, 0]));
    }
  }
  return result;
}

// Preflight the complete replacement set before publishing any provider state.
// The snapshot pins the owner's three stream plans by English address while they are
// loading. An edited text is laid out with the map and font behind it from 8000, as the
// unpacker's word fetches past each end see them, only to prepare the runs; the layout
// is not retained.
export function beginPackedTextEdit(memory, id) {
  if (!memory) return null;
  if (memory.packedTextSnapshot) throw new VmFault('packed_edit_snapshot_active');
  const edits = memory.textEdits?.packed;
  const language = memory.languageData;
  const domain = PACKED_TEXT_DOMAINS.find((d) => d.id === id);
  if (!domain) throw new VmFault('packed_edit_identity_required');
  let code = language ? 'de' : 'en',
    data = edits?.[code].get(id);
  if (!data && !language?.streams.has(id)) [code, data] = ['en', edits?.en.get(id)];
  const identities = [domain.id, domain.map, domain.font],
    // Pin the records across later language switches.
    plans = new Map(
      identities.map((cpu) => [
        cpu,
        code === 'de' ? language.streams.get(cpu) : packedStreamPlan(memory, cpu),
      ]),
    );
  if (code === 'de' && !data)
    for (const [cpu, plan] of plans)
      if (plan === undefined) throw new VmFault('packed_edit_source_required', cpu);
  if (data) {
    const widths = tableEntries(memory, 'lz_bit_lengths'),
      bits = lzBits((n) => widths[n]),
      packed = lzEncode(data, [], bits),
      parts = [Uint8Array.from([data.length & BYTE_MASK, data.length >> BYTE_BITS, ...packed])];
    for (const [cpu, length] of [
      [domain.map, domain.mapBytes],
      [domain.font, domain.fontBytes[code]],
    ]) {
      const plan = plans.get(cpu);
      if (!plan?.encoded || plan.state.limit !== length)
        throw new VmFault('packed_edit_source_required', cpu);
      parts.push(plan.encoded);
    }
    const size = parts.reduce((n, part) => n + part.length, SOURCE_READ_AHEAD);
    if (size > LOROM_OFFSET) throw new VmFault('packed_edit_bank_full');
    const layout = new Uint8Array(size),
      starts = [];
    let at = LOROM_OFFSET;
    for (const part of parts) {
      starts.push(at);
      layout.set(part, at - LOROM_OFFSET);
      at += part.length;
    }
    const prepared = preparePackedRuns(
      (at) => layout[(at & WORD_MASK) - LOROM_OFFSET],
      memory.gameContent.tables,
      starts,
    );
    identities.forEach((cpu, n) => plans.set(cpu, prepared.get(starts[n])));
  }
  const snapshot = { plans };
  memory.packedTextSnapshot = snapshot;
  return snapshot;
}

export function endPackedTextEdit(memory, snapshot) {
  if (memory?.packedTextSnapshot === snapshot) memory.packedTextSnapshot = null;
}
