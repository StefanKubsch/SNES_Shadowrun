// Original text tree and text extraction from the address image. Validated product
// placement and the decoded pairs remain in src/data/texts.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { TEXT_TREE, TEXT_END, NODE_BYTES, LEAF } from '../src/data/texts.mjs';
import { BYTE_BITS } from '../src/constants/bits.mjs';

const CHARACTER_MASK = 0x7f,
  // Guard against a text without an end character: no text is near 4 KiB.
  TEXT_BITS_LIMIT = 0x8000;
const leafText = (v) =>
  String.fromCharCode((v >> BYTE_BITS) & CHARACTER_MASK) +
  (v & CHARACTER_MASK ? String.fromCharCode(v & CHARACTER_MASK) : '');

// Tree from the ROM (read16 reads a word at a CPU address).
export function readTextTree(read16) {
  const nodes = [];
  for (let i = 0, count = 1; i < count; i++) {
    const node = [0, 1].map((b) => read16(TEXT_TREE + NODE_BYTES * i + 2 * b));
    for (const v of node)
      if (!(v & LEAF)) {
        if (v % NODE_BYTES)
          throw new VmFault('text_tree_layout_required', TEXT_TREE + NODE_BYTES * i);
        count = Math.max(count, v / NODE_BYTES + 1);
      }
    nodes.push(node.map((v) => (v & LEAF ? leafText(v) : v / NODE_BYTES)));
  }
  return nodes;
}

// One text at cpu: string without the end character, and the length in bytes.
export function readText(read8, tree, cpu) {
  let text = '',
    bits = 0;
  for (;;) {
    let node = 0,
      child;
    do {
      const byte = read8(cpu + Math.floor(bits / BYTE_BITS)),
        bit = (byte >> (BYTE_BITS - 1 - (bits % BYTE_BITS))) & 1;
      bits++;
      child = tree[node][bit];
      node = child;
      if (bits > TEXT_BITS_LIMIT) throw new VmFault('text_end_required', cpu);
    } while (typeof child === 'number');
    if (child.charCodeAt(0) === TEXT_END) break;
    text += child[0];
    if (child.length > 1) {
      if (child.charCodeAt(1) === TEXT_END) break;
      text += child[1];
    }
  }
  return { text, length: Math.ceil(bits / BYTE_BITS) };
}
