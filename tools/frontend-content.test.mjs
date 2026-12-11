import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_TEXTS, menuTextByte, menuTextTranslation } from '../src/content/frontend.mjs';
import { MENU_TEXT_RUNS, MENU_TEXT_ADDRESSES } from '../src/data/menu-texts.mjs';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';

test('menu text bytes wrap their offset within the text bank', () => {
  const reads = [],
    mem = { read8: (at) => (reads.push(at), 0) };
  menuTextByte(mem, MENU_TEXTS.copyright, 3);
  menuTextByte(mem, 0x81ffff, 2);
  assert.deepEqual(reads, [0x81d585, 0x810001]);
});

test('menu callers use names and the source adapter owns their original addresses', () => {
  const values = Object.values(MENU_TEXTS);
  assert.equal(values.length, 15);
  for (const name of values) {
    assert.equal(MENU_TEXTS[name], name);
    assert.equal(MENU_TEXT_ADDRESSES[name] >>> 16, 0x81);
  }
  assert.ok(MENU_TEXT_RUNS.length > 0);
});

test('all named menu strings and their terminators come from decoded records', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
    };
  for (const name of Object.values(MENU_TEXTS)) {
    for (let i = 0; ; i++) {
      const expected = menuTextByte(raw, name, i);
      assert.equal(menuTextByte(mem, name, i), expected, `${name}, ${i}`);
      if (!expected) break;
    }
  }
  assert.throws(() => menuTextByte(mem, MENU_TEXTS.copyright, 999), /address read/);
});

test('named labels retain edit and language precedence including empty strings', () => {
  const name = MENU_TEXTS.startNewGame,
    address = MENU_TEXT_ADDRESSES[name],
    translated = { codes: [65], shift: 2 },
    edit = { codes: [], shift: 0 },
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      languageData: { menus: new Map([[address, translated]]) },
    };
  mem.gameContent.menuTexts.set(address, 'EDIT');
  assert.equal(menuTextByte(mem, name, 0), 69);
  assert.equal(menuTextTranslation(mem, name), translated);
  mem.frontendTextEdits = { texts: new Map([[address, edit]]) };
  assert.equal(menuTextTranslation(mem, name), edit);
  assert.equal(menuTextTranslation(mem, address), edit, 'numeric compatibility caller');
});

test('menu validation publishes edited labels directly before worker cloning', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-menu-texts.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    const row = asset.texts.find((row) => row.address === '81:E3B2');
    row.text = 'E' + row.text.slice(1);
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(loaded.gameContent),
    raw = new VmMemory(loaded.rom, undefined, null),
    mem = { gameContent, read8: () => assert.fail('image read') };
  assert.ok(gameContent.menuTexts instanceof Map);
  assert.equal(gameContent.menuTexts.size, Object.keys(MENU_TEXTS).length);
  assert.equal(menuTextByte(mem, 'startNewGame', 0), 69);
  for (const [address, text] of gameContent.menuTexts) {
    for (let index = 0; index <= text.length; index++)
      assert.equal(menuTextByte(mem, address, index), raw.read8(address + index));
  }
  assert.throws(() => menuTextByte(mem, 'startNewGame', -1), /image read/);
});
