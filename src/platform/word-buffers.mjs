// Contiguous presentation word arrays with byte routing for the compatibility
// boundary and diagnostic projection. Retain one range per array, rather than a
// descriptor per byte. Schema and layout are immutable platform definitions.
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const WORD_BYTES = 2;
export function wordBuffers(schema, layout) {
  const tables = new WeakMap(),
    ranges = Object.entries(schema)
      .map(([name, { count }]) => ({
        name,
        start: layout[name],
        end: layout[name] + WORD_BYTES * count,
      }))
      .sort((a, b) => a.start - b.start);
  function table(wram) {
    let value = tables.get(wram);
    if (!value) {
      value = {};
      for (const { name, start } of ranges) {
        const words = new Uint16Array(schema[name].count);
        for (let index = 0; index < words.length; index++) {
          const at = start + WORD_BYTES * index;
          words[index] = wram[at] | (wram[at + 1] << BYTE_BITS);
        }
        value[name] = words;
      }
      tables.set(wram, value);
    }
    return value;
  }
  function range(at) {
    if (!Number.isInteger(at)) return undefined;
    let low = 0,
      high = ranges.length;
    while (low < high) {
      const mid = (low + high) >>> 1,
        entry = ranges[mid];
      if (at < entry.start) high = mid;
      else if (at >= entry.end) low = mid + 1;
      else return entry;
    }
    return undefined;
  }
  return Object.freeze({
    schema,
    layout,
    table,
    detach: table,
    byte(wram, at) {
      const entry = range(at);
      if (!entry) return undefined;
      const offset = at - entry.start;
      return (table(wram)[entry.name][offset >>> 1] >>> ((offset & 1) * BYTE_BITS)) & BYTE_MASK;
    },
    setByte(wram, at, value) {
      const entry = range(at);
      if (!entry) return false;
      const offset = at - entry.start,
        shift = (offset & 1) * BYTE_BITS,
        words = table(wram)[entry.name],
        index = offset >>> 1;
      words[index] = (words[index] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
      return true;
    },
  });
}
