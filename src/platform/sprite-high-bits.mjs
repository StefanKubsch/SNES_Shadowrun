// Loaded sprite patterns for X bit 8 and small wall sprites. Exceptional indices
// retain their original byte reads; presentation still owns their bit encodings.
import { tableByte } from '../data/named-tables.mjs';
export const highXBits = (mem, index) => tableByte(mem, 'obj_x_high_bits', index);
export const smallSpriteBits = (mem, index) => tableByte(mem, 'obj_size_clear_masks', index);
