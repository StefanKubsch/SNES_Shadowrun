// Mirrored tile bytes use the loaded reversal table; exceptional indices stay byte reads.
import { tableByte } from '../data/named-tables.mjs';
export const reversedBits = (mem, value) => tableByte(mem, 'bit_reverse', value);
