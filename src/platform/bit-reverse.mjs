// The bit-reversal table in bank 81 for horizontally mirrored tile bytes. A phase 5
// presentation contract; the caller's value indexes it (a byte, or past it).
import { LOOKUP_TABLES } from '../data/tables.mjs';

const BIT_REVERSE = LOOKUP_TABLES.find((t) => t.name === 'bit_reverse').address;

export const reversedBits = (mem, value) => mem.read8(BIT_REVERSE + value);
