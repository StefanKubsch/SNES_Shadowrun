// Validate script assets and return byte-normalized call signatures. The bytecode and
// its tables are cartridge bytes the product never reads (tools/image-scripts.mjs).
import { VmFault } from '../vm/memory.mjs';
import { BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';
import { CODE_BANK } from '../constants/memory-map.mjs';

export function scriptCallSignatures({ scriptAddresses, nativeAddresses }, bundle) {
  const scripts = bundle.scripts,
    natives = bundle.nativeFunctions,
    fail = () => {
      throw new VmFault('cartridge_scripts_required');
    };
  if (scripts.length !== scriptAddresses.length || natives.length !== nativeAddresses.length)
    fail();
  return {
    scripts: scripts.map((s, id) => {
      if (s.id !== id) fail();
      return {
        argumentWords: (s.argumentBytes & BYTE_MASK) >>> 1,
        returnBytes: s.returnBytes & BYTE_MASK,
      };
    }),
    natives: natives.map((n, id) => {
      const cpu = nativeAddresses[id];
      // The native pointers are 16 bits; the dispatch $80:F52F jumps into bank $80.
      if (n.id !== id || cpu >>> WORD_BITS !== CODE_BANK) fail();
      return {
        argumentWords: n.argumentWords & BYTE_MASK,
        returnBytes: n.returnBytes & BYTE_MASK,
        target: cpu >>> 0,
      };
    }),
  };
}
