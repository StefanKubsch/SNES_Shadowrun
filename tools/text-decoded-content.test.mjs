// Block 345 (docs/READABLE-GAME.md, phase 4 text-content): the printer and the width
// measurement take decoded character pairs from the loaded texts. This compares every
// loaded and port text with the encoded bits of the original image. Since step 478 the
// printer and the measure take text references (gameContent.textReferences).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { eachTextPair, textId, textReference } from '../src/content/texts.mjs';
import { eachEncodedPair } from '../src/content/encoded-text.mjs';
import { measure } from '../src/game/text-width.mjs';
import { textDecodingState } from '../src/state/text-decoding.mjs';
import { installPortExtension, PORT_TEXTS, PORT_BASE } from '../src/data/port-extension.mjs';
import { readText } from './read-texts.mjs';
import { maskStateScratch } from '../src/storage/recording-image.mjs';
import { toWram } from './to-wram.mjs';

const TEXT_END = 0x0a;
const memory = (gameContent) => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = gameContent ?? null;
  return mem;
};
const collect = (each) => (mem, id) => {
  const pairs = [];
  each(mem, id, (pair) => {
    pairs.push(pair);
    return pair >>> 8 === TEXT_END || (pair & 0xff) === TEXT_END;
  });
  return pairs;
};
const encoded = collect(eachEncodedPair),
  loaded = collect(eachTextPair);
const content = { gameContent: cartridge.gameContent },
  ids = cartridge.gameContent.texts.map((_, n) => textId(content, n + 1));

test('every loaded text gives the encoded pairs without image reads', () => {
  const raw = memory(),
    mem = memory(cartridge.gameContent);
  mem.read8 = () => assert.fail('text image read');
  assert.equal(ids.length, 1603);
  assert.equal(new Set(ids).size, ids.length);
  for (const [n, id] of ids.entries()) {
    assert.equal(textReference(mem, id), n + 1);
    assert.deepEqual(loaded(mem, n + 1), encoded(raw, id), `text ${id}`);
  }
});

test('port texts give the pairs of their bank bytes without image reads', () => {
  const mem = memory(cartridge.gameContent),
    extension = installPortExtension(mem),
    tree = cartridge.gameContent.textTree;
  mem.read8 = () => assert.fail('port text image read');
  for (const { id } of PORT_TEXTS) {
    const text = loaded(mem, textReference(mem, id))
        .flatMap((pair) => [pair >>> 8, pair & 0xff])
        .filter((code) => code !== 0 && code !== TEXT_END)
        .map((code) => String.fromCharCode(code))
        .join(''),
      bytes = (at) => extension.bytes[at - PORT_BASE];
    assert.equal(text, readText(bytes, tree, extension.texts.get(id)).text);
  }
});

test('width measurement matches the encoded reader in width, pair, state and failure', () => {
  let measured = 0;
  for (const id of ids) {
    const results = [memory(), memory(cartridge.gameContent)].map((mem) => {
      const state = textDecodingState(mem.wram);
      state.widthTextArgument = mem.gameContent ? textReference(mem, id) : id;
      try {
        measure({ a: { mem } });
      } catch (error) {
        // A long text's width sum reaches past the width table into absent bytes.
        return [error.reason, error.address];
      }
      state.widthTextArgument = id;
      return [state.width, state.characterPair, maskStateScratch(toWram(mem))];
    });
    assert.deepEqual(results[1].slice(0, 2), results[0].slice(0, 2), `text ${id}`);
    if (results[0].length < 3) continue;
    measured++;
    assert.ok(Buffer.from(results[1][2]).equals(Buffer.from(results[0][2])), `text ${id}`);
  }
  assert.equal(measured, 991);
});

test('an id that starts no loaded text reads its encoded bits at its address', () => {
  const mem = memory(cartridge.gameContent),
    reads = [];
  const read8 = mem.read8.bind(mem);
  mem.read8 = (at) => (reads.push(at), read8(at));
  const pairs = loaded(mem, textReference(mem, ids[0] + 1));
  assert.ok(pairs.length > 0);
  // The first source word at 9D:(id | 8000), high byte first, then tree words low first.
  assert.deepEqual(reads.slice(0, 2), [0x9d857d, 0x9d857e]);
  assert.ok([0x9d8000, 0x9d8002].includes(reads[2]));
  assert.equal(reads[3], reads[2] + 1);
});

test('worker texts share loaded pairs, observe replacements and give port texts by id', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = memory(content);
  mem.read8 = () => assert.fail('indexed text image read');
  assert.notStrictEqual(content.texts, cartridge.gameContent.texts);
  assert.notStrictEqual(content.texts[0], cartridge.gameContent.texts[0]);
  assert.deepEqual(loaded(mem, 1), cartridge.gameContent.texts[0]);
  content.texts[0] = [0x410a];
  assert.deepEqual(loaded(mem, 1), [0x410a]);
  // A port id starts no loaded text: its reference decodes to the id of its pairs.
  mem.portTextPairs = new Map([[0x100, [0x420a]]]);
  assert.deepEqual(loaded(mem, textReference(mem, 0x100)), [0x420a]);
  let visits = 0;
  eachTextPair(mem, 1, () => {
    visits++;
    return true;
  });
  assert.equal(visits, 1);
});
