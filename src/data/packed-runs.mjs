// Load cloneable literal/reference runs and diagnostics from validated sources.
import { unpackEncoded } from '../system/unpack.mjs';
import { BYTE_BITS, WORD_MASK, WORD_BITS, BANK_SIZE } from '../constants/bits.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';

// keep: the sources whose encoded payload a packed text snapshot relocates.
export function preparePackedRuns(read8, tables, sources, length = null, keep = null) {
  const ram = new Uint8Array(BANK_SIZE),
    mem = {
      gameContent: { tables },
      read8: (at) => (at >>> WORD_BITS === WRAM_BANK ? ram[at & WORD_MASK] : read8(at)),
      write8: (at, value) => {
        ram[at & WORD_MASK] = value;
      },
    },
    plans = new Map();
  for (const source of sources) {
    let at = 0;
    const runs = [],
      state = unpackEncoded(mem, source, WRAM_BANK, 0, length, (position, bytes) => {
        runs.push(position === null ? ram.slice(at, at + bytes) : [position, bytes]);
        at += bytes;
      });
    // Sources that fill or wrap an entire output bank keep their lazy contract.
    if (at >= BANK_SIZE || state.count !== state.cursor) continue;
    const bitEnd = state.bitStream - Math.floor(state.bitsLeft / BYTE_BITS);
    const encodedBytes = Math.max(state.literal, bitEnd);
    plans.set(source, {
      state,
      hasHeader: length === null,
      // The encoded payload without word-fetch lookahead, for snapshot sources only.
      encoded:
        length === null && keep?.has(source)
          ? Uint8Array.from({ length: encodedBytes }, (_, n) => read8(source + n))
          : null,
      runs: runs.slice(),
    });
  }
  return plans;
}
