import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { glyphWidth, glyphWidthWord, glyphRow } from '../src/content/font.mjs';
import { buildLanguage, installLanguage } from '../src/data/language.mjs';
import { FONT, FONT_GLYPHS } from '../src/data/font.mjs';

test('loaded font rows and metrics match the byte view with address reads disabled', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = new LiveGame({ ...cartridge, gameContent: structuredClone(cartridge.gameContent) })
      .memory;
  mem.read8 = () => {
    throw new Error('address read');
  };
  for (let code = 0; code < 129; code++) {
    assert.equal(glyphWidth(mem, code), glyphWidth(raw, code));
    if (code + 1 < 129) assert.equal(glyphWidthWord(mem, code), glyphWidthWord(raw, code));
  }
  for (let index = 0; index < FONT_GLYPHS * 8; index++)
    assert.equal(glyphRow(mem, index), glyphRow(raw, index));
  assert.throws(() => glyphRow(mem, FONT_GLYPHS * 8), /address read/);
  assert.throws(() => glyphWidth(mem, 129), /address read/);
});

test('font language changes and English restoration use the selected glyph records', async () => {
  const language = buildLanguage(
      JSON.parse(new TextDecoder().decode(await readAsset('vm-texts-de.json'))),
    ),
    mem = new LiveGame({ ...cartridge, gameContent: structuredClone(cartridge.gameContent) })
      .memory,
    raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  const original = language.glyphs.map((glyph) => ({
    code: glyph.code,
    width: glyphWidth(mem, glyph.code),
    rows: Array.from({ length: 8 }, (_, row) => glyphRow(mem, glyph.code * 8 + row)),
  }));
  installLanguage(raw, language);
  installLanguage(mem, language);
  mem.read8 = () => {
    throw new Error('address read');
  };
  for (const glyph of language.glyphs) {
    assert.equal(glyphWidth(mem, glyph.code), raw.read8(0x81ac0c + glyph.code));
    for (let row = 0; row < 8; row++)
      assert.equal(glyphRow(mem, glyph.code * 8 + row), raw.read8(FONT + glyph.code * 8 + row));
  }
  installLanguage(mem, null);
  for (const glyph of original) {
    assert.equal(glyphWidth(mem, glyph.code), glyph.width);
    for (let row = 0; row < 8; row++)
      assert.equal(glyphRow(mem, glyph.code * 8 + row), glyph.rows[row]);
  }
});

test('font asset edits retain their own content identity', () => {
  const gameContent = structuredClone(cartridge.gameContent);
  gameContent.fontGlyphs[65][0] = 123;
  gameContent.tables.find((table) => table.name === 'glyph_widths').values[65] = 3;
  const mem = {
    gameContent,
    read8: () => {
      throw new Error('address read');
    },
  };
  assert.equal(glyphRow(mem, 65 * 8), 123);
  assert.equal(glyphWidth(mem, 65), 3);
});
