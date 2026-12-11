// Matrix tables are validated before worker cloning.
import { MATRIX_ANIMATIONS } from '../data/tables.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { tableAt } from '../content/table-value.mjs';

export const matrixAnimation = (tables, list, step) =>
  tableAt(
    tables.animation,
    (((list & WORD_MASK) + step - (MATRIX_ANIMATIONS & WORD_MASK)) & WORD_MASK) / 2,
  );
// The entry of a table by heading (0 up, 2 diagonal, 4 right, ..., 14) or by a
// word offset: one entry per word.
export const entryOf = (offset) => offset / 2;
