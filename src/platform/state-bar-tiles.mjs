// The state bar's partial segment tiles in bank 81, one word per entry (the entry
// doubled within a word). A phase 5 presentation contract.
import { BYTE_BITS, WORD_MASK } from '../constants/bits.mjs';

const PARTIAL_TILES = 0x81b026;

export function partialTile(mem, entry) {
  const at = PARTIAL_TILES + ((entry * 2) & WORD_MASK);
  return mem.read8(at) | (mem.read8(at + 1) << BYTE_BITS);
}
