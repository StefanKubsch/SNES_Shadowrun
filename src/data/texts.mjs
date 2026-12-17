// Texts (docs/ROM-FREE.md, step 2): dialog and term texts lie in the
// ROM as a Huffman bit stream, decoded by $80:FE69 (proof/replay/native-text-compose.mjs)
// with the bit reader $81:AF04 (proof/system/native-text-prerequisites.mjs):
// - Tree from $9D:8000: node i at offset 4*i, two words for bit 0 and bit 1.
//   A word without bit 15 is the offset of the child node, with bit 15 a leaf:
//   first character in bits 8-14, second in bits 0-6 (0 = none), bit 7 = second
//   character present. FE69 outputs the high character first, then the low one.
// - Text: starts at a byte address in bank $9D or $9E; AF04 reads words
//   and outputs their bits with the highest bit of the first byte first, that is
//   a byte stream in read order. Character 10 ends the text.
// - In the original the texts follow each other without gaps: the next one starts at
//   the byte after the last used bit; the remaining bits are zero, and every
//   character pair with its own leaf is encoded as a pair (encoder below, checked
//   byte for byte for all texts in tools/build-cartridge.mjs).
// Format of assets/vm-texts.json: tree = node list, child = node index or
// leaf as a string (1-2 characters); texts = {address, text} in memory order.
import { VmFault } from '../vm/memory.mjs';
import { BYTE_BITS, HEX_RADIX, WORD_BITS, WORD_MASK, BYTE_SIGN } from '../constants/bits.mjs';

export const TEXT_TREE = 0x9d8000,
  TEXT_END = 10;
// Tree node: two words (bit 0, bit 1). A leaf has bit 15 set, the first
// character in bits 8-14 and the second in bits 0-6 with bit 7 as its flag.
export const NODE_BYTES = 4;
const SECOND_CHARACTER = 0x80;
export const LEAF = 0x8000,
  CHARACTER_MASK = 0x7f,
  CHARACTER_PAIR = (CHARACTER_MASK << BYTE_BITS) | CHARACTER_MASK;
export const leafWord = (s) =>
  LEAF | (s.charCodeAt(0) << BYTE_BITS) | (s.length > 1 ? s.charCodeAt(1) | SECOND_CHARACTER : 0);
// The leaves a text is encoded with, end character included: a greedy character pair
// before a single character.
function leafSegments(leaves, text) {
  const chars = text + String.fromCharCode(TEXT_END),
    segments = [];
  for (let i = 0; i < chars.length;) {
    const pair = chars.slice(i, i + 2),
      leaf = pair.length > 1 && leaves.has(pair) ? pair : chars[i];
    if (!leaves.has(leaf)) throw new VmFault('text_character_required');
    segments.push(leaf);
    i += leaf.length;
  }
  return segments;
}

// Encoder: the bit codes of a text's leaves, packed high bit first. Its pairs method
// gives the character pairs the decoder FE69 reads, in order: the first character in
// the high byte, the second (0 = none) in the low byte; the last pair holds the end.
export function textEncoder(tree) {
  const codes = new Map();
  const walk = (node, prefix) =>
    tree[node].forEach((c, b) =>
      typeof c === 'number' ? walk(c, prefix + b) : codes.set(c, prefix + b),
    );
  walk(0, '');
  const encode = (text, pairs) => {
    const bits = leafSegments(codes, text)
        .map((leaf) => {
          if (pairs) pairs.push(leafWord(leaf) & CHARACTER_PAIR);
          return codes.get(leaf);
        })
        .join(''),
      bytes = new Uint8Array(Math.ceil(bits.length / BYTE_BITS));
    for (let n = 0; n < bits.length; n++)
      if (bits[n] === '1') bytes[Math.floor(n / BYTE_BITS)] |= BYTE_SIGN >> (n % BYTE_BITS);
    return bytes;
  };
  encode.pairs = (text) => leafSegments(codes, text).map((leaf) => leafWord(leaf) & CHARACTER_PAIR);
  return encode;
}

// Writes the tree and texts to rom and marks them in present. Each text
// must start at its address and may not overwrite a byte already in use:
// the pointers to texts sit in scripts and tables and
// are not moved.
// The character pairs of every text by id; encoding checks the layout. Only tools
// write the tree and the encoded texts (tools/image-content.mjs).
export function textPairRecords({ tree, texts }) {
  const encode = textEncoder(tree);
  const records = new Map();
  let next = null;
  for (const { address, text } of texts) {
    const cpu = parseInt(address.replace(':', ''), HEX_RADIX);
    if (next !== null && next >>> WORD_BITS === cpu >>> WORD_BITS && cpu !== next)
      throw new VmFault('text_layout_changed', cpu);
    const pairs = [],
      bytes = encode(text, pairs),
      id = cpu & WORD_MASK & ~LEAF;
    next = cpu + bytes.length;
    records.set(cpu >>> WORD_BITS === TEXT_TREE >>> WORD_BITS ? id : id | LEAF, pairs);
  }
  return records;
}
