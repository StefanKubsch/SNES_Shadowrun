// Encoded call signatures and entry metadata. The scheduler consumes counts and
// result presence by name; the legacy table layout remains here until data migration.
import * as V from '../vm/layout.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
import { LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
const SCRIPT_HEADER_BYTES = 2;
const sources = new WeakMap();
export function scriptCallContent(mem) {
  let source = sources.get(mem);
  if (source) return source;
  source = {
    scriptArgumentWords: (id) => mem.read8(V.SCRIPT_ARGUMENT_BYTES + id) >>> 1,
    nativeArgumentWords: (id) => mem.read8(V.NATIVE_ARGUMENT_COUNTS + id),
    returnBytes: (native, id) =>
      mem.read8((native ? V.NATIVE_RETURN_BYTES : V.SCRIPT_RETURN_BYTES) + id),
    nativeTarget: (id) => CODE_BANK_BASE | mem.read16(V.NATIVE_POINTERS + 2 * id),
    scriptForCode(code, count) {
      for (let id = 0; id < count; id++) {
        const header =
          (mem.read8(V.SCRIPT_BANKS + id) << WORD_BITS) | mem.read16(V.SCRIPT_POINTERS + 2 * id);
        if (((header + SCRIPT_HEADER_BYTES) & LONG_MASK) === code) return id;
      }
      return null;
    },
  };
  sources.set(mem, source);
  return source;
}
