// The lookup tables and Matrix animation lists for the full tools image
// (docs/READABLE-GAME.md, step 449): the product keeps the validated values
// (src/data/tables.mjs tableRecords) and the encoders take the bit lengths from them.
import { BYTE_BITS, BYTE_MASK } from '../src/constants/bits.mjs';
import { LOOKUP_TABLES, MATRIX_ANIMATIONS, byteSize } from '../src/data/tables.mjs';
import { sharedWriter } from './image-content.mjs';

export function placeTableBytes(rom, present, { tables, animationWords }) {
  const put = sharedWriter(rom, present, 'table_layout_changed');
  LOOKUP_TABLES.forEach(({ address, size }, n) => {
    const width = byteSize(size);
    tables[n].values.forEach((v, k) => {
      for (let b = 0; b < width; b++)
        put(address + width * k + b, Math.floor(v / 2 ** (BYTE_BITS * b)) & BYTE_MASK);
    });
  });
  animationWords.forEach((v, k) => {
    put(MATRIX_ANIMATIONS + 2 * k, v & BYTE_MASK);
    put(MATRIX_ANIMATIONS + 2 * k + 1, v >> BYTE_BITS);
  });
}
