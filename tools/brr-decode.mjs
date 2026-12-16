// BRR bytes to the editable form of src/audio/brr.mjs (docs/ROM-FREE.md, step 2:
// samples): the PCM decoded once from silence, the block headers and, for blocks whose
// PCM does not determine the nibbles, those nibbles as hex. encodeBrr is the way back.
import { BRR_BLOCK, BRR_VALUES, brrValue } from '../src/audio/brr.mjs';
import { HEX_RADIX, NIBBLE_BITS, NIBBLE_MASK } from '../src/constants/bits.mjs';

// Block header bits (Book I PDF 179): D7-D4 range, D3/D2 filter.
const BRR_FILTER_MASK = 0x0c,
  BRR_RANGE_SHIFT = 4,
  NIBBLE_VALUES = 1 << NIBBLE_BITS;

// Nibble i of the block at k: two per data byte, the high nibble first.
const nibbleAt = (bytes, k, i) =>
  (bytes[k + 1 + (i >> 1)] >> (i & 1 ? 0 : NIBBLE_BITS)) & NIBBLE_MASK;

// BRR bytes to {pcm, headers, nibbles}: headers as one byte per block,
// nibbles as hex strings for the blocks whose PCM does not determine them.
export function decodeBrr(bytes) {
  const blocks = bytes.length / BRR_BLOCK;
  const pcm = new Int16Array(blocks * BRR_VALUES),
    headers = new Uint8Array(blocks),
    nibbles = {};
  let p1 = 0,
    p2 = 0,
    n = 0;
  for (let b = 0; b < blocks; b++) {
    const k = b * BRR_BLOCK,
      header = (headers[b] = bytes[k]),
      shift = header >> BRR_RANGE_SHIFT,
      filter = header & BRR_FILTER_MASK;
    let ambiguous = false;
    for (let i = 0; i < BRR_VALUES; i++) {
      const value = brrValue(nibbleAt(bytes, k, i), shift, filter, p1, p2);
      let same = 0;
      for (let m = 0; m < NIBBLE_VALUES; m++)
        if (brrValue(m, shift, filter, p1, p2) === value) same++;
      if (same > 1) ambiguous = true;
      p2 = p1;
      p1 = pcm[n++] = value;
    }
    if (ambiguous)
      nibbles[b] = Array.from({ length: BRR_VALUES }, (_, i) =>
        nibbleAt(bytes, k, i).toString(HEX_RADIX).toUpperCase(),
      ).join('');
  }
  return { pcm, headers, nibbles };
}
