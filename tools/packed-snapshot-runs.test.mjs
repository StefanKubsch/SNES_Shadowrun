import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { buildLanguage, installLanguage, translatedStreamPlan } from '../src/data/language.mjs';
import { buildTextEdits, TEXT_EDITS_FORMAT } from '../src/data/text-edits.mjs';
import {
  beginPackedTextEdit,
  endPackedTextEdit,
  PACKED_TEXT_DOMAINS,
} from '../src/data/packed-text-edits.mjs';
import { unpackLong, unpackWithState, UNPACK_7E } from '../src/system/unpack.mjs';
import {
  languageLayout,
  languageSources,
  PACKED_TEXT_BANK,
  readLayouts,
  snapshotLayout,
} from './packed-layouts.mjs';
import { toWram } from './to-wram.mjs';

const asset = JSON.parse(readFileSync('assets/vm-texts-de.json')),
  german = buildLanguage(asset, cartridge.gameContent.tables),
  translatedSources = languageSources(asset);
// The raw address of each stream of a snapshot: an edited text, map and font one after the
// other at the tools-only A2 layout, else the translated layout or the cartridge.
function rawSources(domain, code, layout) {
  if (layout) {
    const plan = (cpu) =>
        code === 'de' ? german.streams.get(cpu) : cartridge.gameContent.packedStreams.get(cpu),
      font = layout.length - 2 - plan(domain.font).encoded.length,
      map = font - plan(domain.map).encoded.length,
      at = (offset) => (PACKED_TEXT_BANK << 16) | (0x8000 + offset);
    return new Map([
      [domain.id, at(0)],
      [domain.map, at(map)],
      [domain.font, at(font)],
    ]);
  }
  const ids = [domain.id, domain.map, domain.font];
  return new Map(ids.map((cpu) => [cpu, code === 'de' ? translatedSources.get(cpu) : cpu]));
}
test('original, translated and edited snapshot triplets survive language switches without retained banks', () => {
  for (const code of ['en', 'de'])
    for (const edited of [false, true])
      for (const domain of PACKED_TEXT_DOMAINS) {
        const edits = { format: TEXT_EDITS_FORMAT, en: [], de: [] };
        if (edited)
          edits[code].push({
            address: domain.id
              .toString(16)
              .toUpperCase()
              .replace(/(..)(....)/, '$1:$2'),
            [domain.field]: Array.from({ length: domain.count[code] }, () =>
              domain.field === 'lines' ? 'Updated' : ['Updated'],
            ),
          });
        const mem = cartridgeMemory(),
          raw = cartridgeMemory();
        for (const side of [mem, raw]) {
          side.textEdits = buildTextEdits(edits, []);
          installLanguage(side, code === 'de' ? german : null);
        }
        // The raw side reads the encoded layouts the product no longer keeps.
        const data = raw.textEdits.packed[code].get(domain.id),
          layout = data ? snapshotLayout(raw, domain, code, data) : null,
          sources = rawSources(domain, code, layout);
        readLayouts(raw, { language: languageLayout(asset), snapshot: layout });
        const read = mem.read8.bind(mem);
        mem.read8 = (at) => {
          assert.ok(at >= 0x7e0000 && at < 0x800000, 'snapshot image read');
          return read(at);
        };
        // Step 479: the snapshot pins its three plans by English address.
        const snapshot = beginPackedTextEdit(mem, domain.id);
        assert.deepEqual(Object.keys(snapshot), ['plans']);
        assert.deepEqual([...snapshot.plans.keys()], [domain.id, domain.map, domain.font]);
        raw.gameContent = { ...raw.gameContent, packedStreams: null };
        installLanguage(mem, code === 'de' ? null : german);
        for (const cpu of [domain.id, domain.map, domain.font]) {
          assert.equal(translatedStreamPlan(mem, cpu), snapshot.plans.get(cpu));
          assert.deepEqual(
            unpackWithState(mem, cpu, 0x7e, 0x2000, null, snapshot.plans.get(cpu)),
            unpackWithState(raw, sources.get(cpu), 0x7e, 0x2000),
          );
          assert.deepEqual(toWram(mem), toWram(raw));
        }
        // The long form publishes after the comparisons.
        assert.ok(unpackLong(mem, domain.id & 65535, domain.id >>> 16, 0x2000, UNPACK_7E));
        endPackedTextEdit(mem, snapshot);
        assert.equal(mem.packedTextSnapshot, null);
        if (edited)
          assert.notEqual(translatedStreamPlan(mem, domain.id), snapshot.plans.get(domain.id));
      }
});
