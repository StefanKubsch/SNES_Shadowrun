// Selected language records override English display content while scripts and
// saves keep their identities. Packed translations are decoded at installation.
import { VmFault } from '../vm/memory.mjs';
import { textPointerWord } from './rom-bytes.mjs';
import { TEXT_END } from './texts.mjs';
import { preparePackedRuns } from './packed-runs.mjs';
import { SNAPSHOT_SOURCES } from './packed-text-edits.mjs';
import { BYTE_SIGN, WORD_MASK, HEX_RADIX } from '../constants/bits.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import { resolveFrontendTextEdits } from './frontend-text-edits.mjs';
import { resolveMatrixTextEdits } from './matrix-text-edits.mjs';
import { glyphWidth as contentGlyphWidth } from '../content/font.mjs';
import { textId, textOfNumber } from '../content/texts.mjs';

// Bytes past the last stream that the unpacker's word fetch may read.
const STREAM_READ_AHEAD = 2;
export const LANGUAGE_FORMAT = 'shadowrun-texts-de-v1';
// Text languages: English is the cartridge itself; others come from an asset.
export const ENGLISH = 'en',
  GERMAN = 'de';
export const LANGUAGES = Object.freeze([ENGLISH, GERMAN]);
const LANGUAGE_ASSETS = Object.freeze({ [GERMAN]: 'vm-texts-de.json' });

// Reads the asset of a language (readFile as for loadCartridge,
// src/data/cartridge.mjs); the result goes to buildLanguage.
export async function loadLanguageAsset(readFile, code) {
  const name = LANGUAGE_ASSETS[code];
  if (!name) throw new VmFault('language_required');
  return JSON.parse(new TextDecoder().decode(await readFile(name)));
}
const GLYPH_ROWS = 8;
// Umlauts: the German ROM writes "^" and a letter (escape); code is the free
// English character code that carries the glyph in the port.
export const UMLAUTS = Object.freeze(
  [
    ['ä', 'g', 0x13],
    ['ö', 'f', 0x14],
    ['ü', 'q', 0x15],
    ['ß', 'h', 0x16],
    ['Ä', 'v', 0x17],
    ['Ö', 'w', 0x18],
    ['Ü', 'u', 0x19],
  ].map(([char, escape, code]) => Object.freeze({ char, escape, code })),
);
const CODES = new Map(UMLAUTS.map((u) => [u.char, u.code]));
// Port texts (src/data/port-extension.mjs) in German, following the
// cartridge's wording for the first two bed save labels.
const PORT_TEXTS = new Map([
  [0x0100, 'Spiel 3 sichern'],
  [0x0101, 'Spiel 4 sichern'],
]);

// A text word as FE69 receives it (bit 15 selects bank 9E).
const textWord = (address) => {
  const m = /^(9D|9E):([89A-F][0-9A-F]{3})$/.exec(address ?? '');
  if (!m) throw new VmFault('language_text_address_required');
  return textPointerWord(m[1], m[2]);
};

// Character codes of a text: ASCII and the umlaut codes; never the end
// character or zero, which end the text in the buffer.
export function encodeLanguageText(text) {
  const codes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = CODES.get(text[i]) ?? text.charCodeAt(i);
    if (c === 0 || c === TEXT_END || c >= BYTE_SIGN)
      throw new VmFault('language_character_required');
    codes[i] = c;
  }
  return codes;
}

// The language from the asset: texts by FE69 text word, the glyphs and the packed
// streams as runs. tables: the loaded lookup tables (the unpacker's bit lengths).
export function buildLanguage(asset, tables) {
  if (
    asset?.format !== LANGUAGE_FORMAT ||
    !Array.isArray(asset.texts) ||
    !Array.isArray(asset.glyphs)
  )
    throw new VmFault('language_format_required');
  const texts = new Map();
  for (const { address, text } of asset.texts)
    texts.set(textWord(address), encodeLanguageText(text));
  for (const [id, text] of PORT_TEXTS) texts.set(id, encodeLanguageText(text));
  const glyphs = {};
  for (const { char, code } of UMLAUTS) {
    const glyph = asset.glyphs.find((g) => g.char === char);
    if (!glyph || !/^[0-9A-F]{16}$/.test(glyph.rows ?? '') || !Number.isInteger(glyph.width))
      throw new VmFault('language_glyph_required');
    const rows = Uint8Array.from({ length: GLYPH_ROWS }, (_, r) =>
      parseInt(glyph.rows.slice(2 * r, 2 * r + 2), HEX_RADIX),
    );
    glyphs[code] = { code, width: glyph.width, rows };
  }
  // Notice windows the German version resized: all seven English argument
  // words of the call -> German [height, width].
  const notices = new Map(
    (asset.notices ?? []).map(({ english, german }) => [english.join(','), german]),
  );
  // Menu texts of bank 81 (81:D531): ASCII by English text address, with the
  // tilemap shift of the German position.
  const menus = new Map(
    (asset.menus ?? []).map(({ address, text, shift }) => {
      if (!/^[ -~]+$/.test(text ?? '') || !Number.isInteger(shift))
        throw new VmFault('language_menu_required');
      return [
        labelAddress(address),
        { codes: Uint8Array.from(text, (c) => c.charCodeAt(0)), shift },
      ];
    }),
  );
  // Packed streams by English address, laid out one after the other from 8000 only to
  // prepare their runs; the layout is not retained. Each English stream selects its runs.
  const starts = new Map(),
    parts = [];
  let size = 0;
  for (const { english, bytes } of asset.streams ?? []) {
    if (!/^([0-9A-F]{2})+$/.test(bytes ?? '')) throw new VmFault('language_stream_required');
    const data = Uint8Array.from(bytes.match(/../g), (h) => parseInt(h, HEX_RADIX));
    starts.set(labelAddress(english), LOROM_OFFSET + size);
    parts.push(data);
    size += data.length;
  }
  // The native unpacker (80:9E65) fetches its bits a word at a time and so
  // reads one byte past the end of a stream; in the ROM that is the next byte,
  // behind the last stream of the layout it needs padding. The decoded output does
  // not use these bits (tools/language.test.mjs decodes each stream exactly).
  if (size + STREAM_READ_AHEAD > LOROM_OFFSET) throw new VmFault('language_bank_full');
  const layout = new Uint8Array(size + STREAM_READ_AHEAD);
  parts.reduce((at, data) => (layout.set(data, at), at + data.length), 0);
  const read8 = (at) => layout[(at & WORD_MASK) - LOROM_OFFSET],
    keep = new Set([...SNAPSHOT_SOURCES].map((cpu) => starts.get(cpu)));
  const plans = preparePackedRuns(read8, tables, starts.values(), null, keep);
  // Translated sources exist only as runs.
  if (plans.size !== starts.size) throw new VmFault('language_stream_required');
  const streams = new Map([...starts].map(([cpu, at]) => [cpu, plans.get(at)]));
  // The arrow before the chosen menu entry (81:E32F) moves with the texts.
  const menuArrowShift = asset.menuArrowShift ?? 0;
  if (!Number.isInteger(menuArrowShift)) throw new VmFault('language_menu_required');
  const language = { texts, glyphs, notices, menus, menuArrowShift, streams };
  return Object.freeze(language);
}

// A "BB:AAAA" label as a CPU address.
const labelAddress = (label) => {
  if (!/^[0-9A-F]{2}:[0-9A-F]{4}$/.test(label ?? ''))
    throw new VmFault('language_address_required');
  return parseInt(label.replace(':', ''), HEX_RADIX);
};

// Notice windows (80:FEC1 with the window allocation 80:F963): a window of
// height h and width w in tiles holds h - 2 lines of (w - 2) * 8 pixels; all
// English notice texts fit that rule. The German version widened or heightened
// its windows for the longer texts. A call it resized keeps the German size;
// any other window that its German text does not fit grows wider, then
// higher. F963 keeps the window on screen (x <= 1F - w, y <= 1B - h).
const WINDOW_BORDER = 2,
  TILE_PIXELS = 8,
  MAX_NOTICE_WIDTH = 30,
  MAX_NOTICE_HEIGHT = 26,
  SPACE = 0x20,
  BOLD = 0x7c,
  BOLD_PLACEHOLDER = 0x1a;

// Lines of a text as FB39 wraps it: words between spaces; a word as wide as
// the rest of the line or wider starts a new one (measure compares the word
// width with DP A8, carry on >=); "|" makes the rest of the word
// bold, one pixel wider per character. glyphWidth reads 81:AC0C.
export function wrappedLines(codes, pixels, glyphWidth) {
  const { lines, tooWide } = wrapTextLines(codes, pixels, glyphWidth);
  // FB39 cannot split a word to fit a notice. Counting only its rows would
  // falsely accept e.g. a one-row window narrower than the purchase prompt.
  return tooWide ? Infinity : lines.length;
}

// The lines of wrappedLines with their character codes (a space between the words
// of a line), and whether a word is wider than a line.
export function wrapTextLines(codes, pixels, glyphWidth) {
  const lines = [[]];
  let x = 0,
    word = [],
    wordWidth = 0,
    bold = false,
    tooWide = false;
  const place = () => {
    if (wordWidth >= pixels) tooWide = true;
    const space = x ? glyphWidth(SPACE) : 0;
    if (x && x + space + wordWidth >= pixels) {
      lines.push(word);
      x = wordWidth;
    } else {
      const line = lines[lines.length - 1];
      if (x) line.push(SPACE);
      line.push(...word);
      x += space + wordWidth;
    }
    word = [];
    wordWidth = 0;
    bold = false;
  };
  for (const c of codes) {
    if (c === SPACE) {
      place();
      continue;
    }
    word.push(c);
    if (c === BOLD) {
      bold = true;
      wordWidth += glyphWidth(BOLD_PLACEHOLDER) + 1;
    } else wordWidth += glyphWidth(c) + (bold ? 1 : 0);
  }
  place();
  return { lines, tooWide };
}

// Pages of a notice whose complete text exceeds the text tiles left (see
// fitNoticeWindow): the window keeps its width and shows the same number of lines
// on each page; returns { size, pages } or null when not even one line fits.
export function pagedNotice(codes, width, glyphWidth, tiles) {
  const columns = width - WINDOW_BORDER,
    { lines } = wrapTextLines(codes, columns * TILE_PIXELS, glyphWidth),
    maximum = Math.min(Math.floor(tiles / columns), MAX_NOTICE_HEIGHT - WINDOW_BORDER);
  if (maximum < 1) return null;
  const rows = Math.ceil(lines.length / Math.ceil(lines.length / maximum)),
    pages = [];
  for (let at = 0; at < lines.length; at += rows)
    pages.push(lines.slice(at, at + rows).flatMap((line, i) => (i ? [SPACE, ...line] : line)));
  return { size: [rows + WINDOW_BORDER, width], pages };
}

// The German [height, width] of a notice, or null to keep the English one.
// args: the seven argument words as the script pushed them (text number second).
// tiles: the text tiles F963 can still allocate without wrapping onto the first
// window's tiles; a size past them takes the smallest text area that fits both.
export function noticeSize(language, args, codes, glyphWidth, tiles = Infinity) {
  const known = language.notices.get(args.join(','));
  const [height, width] = known ?? [args[3], args[4]]; // magic-number-ok: argument positions of height and width
  const size = preferredNoticeSize(height, width, codes, glyphWidth);
  const chosen = size ?? [height, width];
  if (textTiles(chosen) <= tiles) return size ?? known ?? null;
  return smallestNotice(width, codes, glyphWidth, tiles) ?? size ?? known ?? null;
}

const textTiles = ([h, w]) => (h - WINDOW_BORDER) * (w - WINDOW_BORDER);
const noticeLines = (codes, w, glyphWidth) =>
  wrappedLines(codes, (w - WINDOW_BORDER) * TILE_PIXELS, glyphWidth);

// The size for the complete text, or null when the given one already fits.
function preferredNoticeSize(height, width, codes, glyphWidth) {
  const fits = (h, w) => noticeLines(codes, w, glyphWidth) <= h - WINDOW_BORDER;
  // Cartridge dimensions can truncate their own translation, too. Validate
  // the entire text before accepting them, including single-row notices.
  if (fits(height, width)) return null;
  for (let w = width + 1; w <= MAX_NOTICE_WIDTH; w++) if (fits(height, w)) return [height, w];
  const w = Math.max(width, MAX_NOTICE_WIDTH),
    lines = noticeLines(codes, w, glyphWidth);
  return [Math.min(MAX_NOTICE_HEIGHT, lines + WINDOW_BORDER), w];
}

// The complete text's size with the fewest text tiles within the budget, from the
// requested width up (the narrowest of equal areas), or null.
function smallestNotice(width, codes, glyphWidth, tiles) {
  let best = null;
  for (let w = width; w <= MAX_NOTICE_WIDTH; w++) {
    const h = noticeLines(codes, w, glyphWidth) + WINDOW_BORDER;
    if (h > MAX_NOTICE_HEIGHT || textTiles([h, w]) > tiles) continue;
    if (!best || textTiles([h, w]) < textTiles(best)) best = [h, w];
  }
  return best;
}

// Switches the text language of a game's memory (null: English). Glyph rows and widths
// of the language take precedence at query time (src/content/font.mjs).
export function installLanguage(memory, language) {
  // Precedence: selected-language edits, selected-language translation,
  // edited English, original Huffman content. Empty strings remain overrides.
  const edits = memory.textEdits;
  if (edits?.en?.size || (language && edits?.de?.size)) {
    memory.language = new Map([
      ...(edits.en ?? []),
      ...(language?.texts ?? []),
      ...(language ? (edits.de ?? []) : []),
    ]);
  } else memory.language = language?.texts ?? null;
  memory.languageData = language ?? null;
  memory.frontendTextEdits = resolveFrontendTextEdits(edits?.menus, language);
  memory.matrixTextEdits = resolveMatrixTextEdits(edits?.matrix, language);
}

// The menu text that replaces the English one at cpu (81:D531), or null.
export const languageMenuText = (memory, cpu) =>
  memory?.frontendTextEdits?.texts.get(cpu) ?? memory?.languageData?.menus.get(cpu) ?? null;

// The character codes that replace the text of FE69's text reference, or null; languages
// and edits keep their original text ids. A paged notice (80:FEC1) shows one page of its
// text at a time (memory.noticePage).
export const languageText = (memory, reference) =>
  (memory?.noticePage?.id === reference ? memory.noticePage.codes : null) ??
  (memory?.language ? memory.language.get(textId(memory, reference)) : null) ??
  null;

// The last tile window allocation leaves unwrapped.
const LAST_TEXT_TILE = 0x3ff;
// Fit the named notice arguments before the window allocates its text tiles.
//
// F963 gives a window the text tiles after the last window's, up to 2400, and
// wraps one past them to 2027, the first window's tiles: in the status screen
// (window 1E x 1A, 672 tiles) with its translated menu and item list, a long
// German item description such as text number 561 drew over the status window.
// A notice whose complete text exceeds the tiles left therefore takes the
// smallest size that holds it within them, or else shows it in pages of equal
// height: returns { id, pages } for the caller to print page by page, or null.
export function fitNoticeWindow(memory, state) {
  const language = memory?.languageData;
  if (!memory?.language) return null;
  const opening = state.opening,
    args = [
      state.frames,
      state.textNumber,
      opening.attributes,
      opening.rows,
      opening.columns,
      opening.top,
      opening.left,
    ];
  // The loaded text number table (the product image holds only original bytes).
  const id = textOfNumber(memory, args[1]);
  const codes = languageText(memory, id);
  if (!codes) return null;
  // Cartridge-specific German dimensions apply only to the unchanged text.
  const sizing =
    language?.texts.get(textId(memory, id)) === codes ? language : { notices: new Map() };
  const glyphWidth = (c) => contentGlyphWidth(memory, c),
    tiles = LAST_TEXT_TILE - state.windows.nextTile;
  let size = noticeSize(sizing, args, codes, glyphWidth, tiles),
    paged = null;
  const [height, width] = size ?? [args[3], args[4]]; // magic-number-ok: argument positions of height and width
  if (textTiles([height, width]) > tiles) {
    paged = pagedNotice(codes, width, glyphWidth, tiles);
    if (paged) size = paged.size;
  }
  if (size) {
    opening.rows = size[0];
    opening.columns = size[1];
  }
  return paged && paged.pages.length > 1 ? { id, pages: paged.pages } : null;
}

// Width of effective display content, or null to keep FADD's original sum.
// FB39 replaces a bold marker with a styled placeholder, then resets bold
// at a space. Include that placeholder's advance in layout measurements.
export function languageTextWidth(memory, id) {
  const codes = languageText(memory, id);
  if (!codes) return null;
  let width = 0,
    bold = false;
  for (const c of codes) {
    if (c === BOLD) {
      bold = true;
      width += contentGlyphWidth(memory, BOLD_PLACEHOLDER) + 1;
      continue;
    }
    if (c === SPACE) bold = false;
    width += contentGlyphWidth(memory, c) + (bold ? 1 : 0);
  }
  return width;
}

// CDB2/C3CA also use these credits sources for Matrix graphics and gauges.
// Only the credits owner's snapshot may select their translated versions.
const SHARED_CREDITS_GRAPHICS = new Set([0x85fc15, 0x85fd38]);
// The runs that replace the English stream at cpu for the unpacker 80:9F49 (the pinned
// edit snapshot's, else the language's), or null for the English runs (also used by
// the lifted unpacker, src/system/unpack.mjs).
export function translatedStreamPlan(memory, cpu) {
  const pinned = memory?.packedTextSnapshot?.plans.get(cpu);
  if (pinned || SHARED_CREDITS_GRAPHICS.has(cpu)) return pinned ?? null;
  return memory?.languageData?.streams.get(cpu) ?? null;
}

// A displayed menu keeps its arrow column across language switches until
// D555 rebuilds its labels. Otherwise navigation could erase a label tile.
export function beginFrontendMenu(memory) {
  if (memory)
    memory.frontendMenuArrowShift =
      memory.frontendTextEdits?.arrowShift ?? memory.languageData?.menuArrowShift ?? 0;
}
// Tilemap shift of the menu arrow (81:E32F), 0 in unedited English.
export const languageMenuArrowShift = (memory) =>
  memory?.frontendMenuArrowShift ??
  memory?.frontendTextEdits?.arrowShift ??
  memory?.languageData?.menuArrowShift ??
  0;
