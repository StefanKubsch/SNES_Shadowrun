// Start-menu labels are named strings from loaded records. Source addresses stay
// behind the compatibility and language/edit adapters. Packed presentation sources
// below still retain their transitional content tokens.
import { WORD_MASK } from '../constants/bits.mjs';
import { MENU_TEXT_ADDRESSES } from '../data/menu-texts.mjs';
import { romAddress } from '../data/rom-bytes.mjs';
import { languageMenuText } from '../data/language.mjs';

export const MENU_TEXTS = Object.freeze(
  Object.fromEntries(Object.keys(MENU_TEXT_ADDRESSES).map((name) => [name, name])),
);
const addressOf = (text) => (typeof text === 'number' ? text : MENU_TEXT_ADDRESSES[text]);
const cache = new WeakMap();
function textsOf(mem) {
  const content = mem.gameContent;
  if (!content?.menuTexts) return null;
  let texts = cache.get(content);
  if (!texts) {
    texts = new Map(content.menuTexts.map((row) => [romAddress(row.address), row.text]));
    cache.set(content, texts);
  }
  return texts;
}
export const menuTextTranslation = (mem, text) => languageMenuText(mem, addressOf(text));

// A label's character or terminator. Numeric callers and out-of-text positions
// keep the original offset wrap; ordinary menu drawing stops at the terminator.
export function menuTextByte(mem, text, i) {
  const address = addressOf(text),
    value = textsOf(mem)?.get(address);
  if (value !== undefined && Number.isInteger(i) && i >= 0 && i <= value.length)
    return i === value.length ? 0 : value.charCodeAt(i);
  return mem.read8((address & ~WORD_MASK) | ((address + i) & WORD_MASK));
}

// The prologue font, text and scene list; the title's pan and scroll lists; the menu font.
export const PROLOGUE_FONT_STREAM = 0x81f803,
  PROLOGUE_TEXT_STREAM = 0x81f5ce,
  PROLOGUE_SCENE_LIST = 0x81f768,
  TITLE_PAN_LIST = 0x81f6df,
  TITLE_SCROLL_LIST = 0x81f6e5,
  MENU_FONT_STREAM = 0x84daf2;
