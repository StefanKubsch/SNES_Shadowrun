import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { buildLanguage, installLanguage, translatedStreamPlan } from '../src/data/language.mjs';
import { unpackWithState, streamOutputLength } from '../src/system/unpack.mjs';
import { languageLayout, languageSources, readLayouts } from './packed-layouts.mjs';
import { toWram } from './to-wram.mjs';

const asset = JSON.parse(readFileSync('assets/vm-texts-de.json')),
  language = buildLanguage(asset, cartridge.gameContent.tables),
  layout = languageLayout(asset),
  sources = languageSources(asset);

// Step 479: translated runs are selected by their English stream; the raw side reads the
// translated bytes at their tools-only layout address through the encoded parser.
test('all translated sources execute runs prepared at build with exact output and projected state', () => {
  assert.equal(language.streams.size, 7);
  assert.equal(Object.hasOwn(language, 'bank'), false, 'no retained language bank');
  for (const original of language.streams.keys())
    for (const bank of [0x7e, 0x7f]) {
      const raw = readLayouts(cartridgeMemory(), { language: layout }),
        mem = cartridgeMemory();
      installLanguage(mem, structuredClone(language));
      const read = mem.read8.bind(mem);
      mem.read8 = (at) => {
        assert.ok(at >= 0x7e0000 && at < 0x800000, 'encoded source read');
        return read(at);
      };
      // The shared credits graphics stay English outside the credits snapshot.
      const plan = mem.languageData.streams.get(original);
      if (translatedStreamPlan(mem, original))
        assert.equal(streamOutputLength(mem, original), raw.read16(sources.get(original)));
      assert.deepEqual(
        unpackWithState(mem, original, bank, 0xffff, null, plan),
        unpackWithState(raw, sources.get(original), bank, 0xffff),
      );
      assert.deepEqual(toWram(mem), toWram(raw));
    }
});

test('only the snapshot map and font sources keep their encoded payload', () => {
  const kept = (plans) => [...plans].filter(([, plan]) => plan.encoded).map(([source]) => source);
  assert.deepEqual(
    kept(cartridge.gameContent.packedStreams).sort(),
    [0x81f803, 0x81f8b8, 0x85fc15, 0x85fd38],
  );
  assert.equal(kept(language.streams).length, 4);
});

test('switching languages replaces plan ownership and keeps shared credits graphics English', () => {
  const mem = cartridgeMemory();
  installLanguage(mem, language);
  const first = translatedStreamPlan(mem, 0x81f5ce);
  assert.ok(first);
  assert.equal(translatedStreamPlan(mem, 0x85fc15), null);
  assert.equal(translatedStreamPlan(mem, 0x85fd38), null);
  installLanguage(mem, null);
  assert.equal(translatedStreamPlan(mem, 0x81f5ce), null);
  installLanguage(mem, language);
  assert.equal(translatedStreamPlan(mem, 0x81f5ce), first, 'the same prepared plan');
});
