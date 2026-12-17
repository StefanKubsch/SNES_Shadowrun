// The game's text font for the standalone menu: the 8 x 8 glyphs of assets/vm-font.bmp
// (src/data/font.mjs) with their widths from glyph_widths (vm-tables.json), and the
// German umlauts of the language asset (vm-texts-de.json, src/data/language.mjs).
// Glyphs sit at the right edge of their cell, bit 7 on the left.
import { readBmp } from '../../src/data/tiles.mjs';
import { fontGlyphs, GLYPH_BYTES } from '../../src/data/font.mjs';
import { UMLAUTS } from '../../src/data/language.mjs';

const ASSETS = new URL('../../assets/', import.meta.url);
const CELL = 8;
// Characters outside the font, drawn as their nearest glyph.
const SUBSTITUTES = new Map([
  ['·', '-'],
  ['–', '-'],
  ['—', '-'],
  ['−', '-'],
  ['×', 'x'],
  ['’', "'"],
  ['‘', "'"],
  ['“', '"'],
  ['”', '"'],
  ['„', '"'],
  ['…', '...'],
  [' ', ' '],
]);
const FALLBACK = '?';

async function read(name) {
  const response = await fetch(new URL(name, ASSETS));
  if (!response.ok) throw Error(`Game data missing: ${name}`);
  return new Uint8Array(await response.arrayBuffer());
}
const json = async (name) => JSON.parse(new TextDecoder().decode(await read(name)));

export async function loadPixelFont() {
  const rows = fontGlyphs(readBmp(await read('vm-font.bmp')));
  const widths = (await json('vm-tables.json')).tables.find(
    (table) => table.name === 'glyph_widths',
  ).values;
  const glyphs = new Map();
  for (let code = 0x20; code < rows.length && code < widths.length; code++)
    if (widths[code] > 0)
      glyphs.set(String.fromCharCode(code), { width: widths[code], rows: rows[code] });
  const german = await json('vm-texts-de.json');
  for (const { char } of UMLAUTS) {
    const glyph = german.glyphs.find((g) => g.char === char);
    if (!glyph) continue;
    const bytes = Uint8Array.from({ length: GLYPH_BYTES }, (_, r) =>
      parseInt(glyph.rows.slice(2 * r, 2 * r + 2), 16),
    );
    glyphs.set(char, { width: glyph.width, rows: bytes });
  }

  // The glyphs of a text, substitutes and fallback applied.
  const glyphsOf = (text) => {
    const out = [];
    for (const char of String(text)) {
      const substitute = SUBSTITUTES.get(char);
      for (const c of substitute ?? char) out.push(glyphs.get(c) ?? glyphs.get(FALLBACK));
    }
    return out;
  };
  return {
    height: CELL,
    measure: (text) => glyphsOf(text).reduce((width, glyph) => width + glyph.width, 0),
    // Draws text into an RGBA image at (x, y), the top left of the first cell.
    draw(image, x, y, text, [r, g, b]) {
      const { width, height, pixels } = image;
      for (const glyph of glyphsOf(text)) {
        for (let row = 0; row < CELL; row++) {
          const bits = glyph.rows[row],
            py = y + row;
          if (!bits || py < 0 || py >= height) continue;
          for (let column = CELL - glyph.width; column < CELL; column++) {
            if (!(bits & (0x80 >> column))) continue;
            const px = x + column - (CELL - glyph.width);
            if (px < 0 || px >= width) continue;
            const at = (py * width + px) * 4;
            pixels[at] = r;
            pixels[at + 1] = g;
            pixels[at + 2] = b;
            pixels[at + 3] = 255;
          }
        }
        x += glyph.width;
      }
      return x;
    },
  };
}
