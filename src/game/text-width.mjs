// Sum glyph widths with the original second-character high-byte index alias.
// The characters come as decoded pairs from the loaded texts (src/content/texts.mjs).
import { textDecodingState } from '../state/text-decoding.mjs';
import { languageTextWidth } from '../data/language.mjs';
import { eachTextPair } from '../content/texts.mjs';
import { glyphWidth } from '../content/font.mjs';
import { BYTE_BITS, BYTE_MASK, HIGH_BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

const TEXT_END = 0x0a;

// The measurement of the width text argument into the width word.
export function measure(h) {
  const { mem } = h.a,
    state = textDecodingState(mem.wram),
    id = state.widthTextArgument;
  state.width = 0;
  let a = 0;
  // The width step (80:FB2A): the character in A indexes the widths, its width is added.
  const step = () => {
    a = (((a & HIGH_BYTE_MASK) | glyphWidth(mem, a)) + state.width) & WORD_MASK;
    state.width = a;
  };
  eachTextPair(mem, id, (pair) => {
    state.characterPair = pair;
    a = pair >>> BYTE_BITS;
    if (a === TEXT_END) return true;
    step();
    a = (a & HIGH_BYTE_MASK) | (pair & BYTE_MASK);
    if ((a & BYTE_MASK) === 0) return false;
    if ((a & BYTE_MASK) === TEXT_END) return true;
    step();
    return false;
  });
  const translated = languageTextWidth(mem, id);
  if (translated !== null) state.width = translated;
}
