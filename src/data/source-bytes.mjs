// Source bytes by CPU address (docs/READABLE-GAME.md, step 451): the streams, the scene
// table and the original bytes behind them, all that loading reads, without an image.
// tools/image-content.mjs (imageSources) offers the same reads and writes over an image.
import { VmFault } from '../vm/memory.mjs';

export function sourceBytes() {
  const segments = [];
  // The first segment that ends after cpu, and the segment holding cpu or null.
  const after = (cpu, lo = 0, hi = segments.length) => {
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (segments[mid].start + segments[mid].bytes.length <= cpu) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const holder = (cpu) => {
    const segment = segments[after(cpu)];
    return segment?.start <= cpu ? segment : null;
  };
  const find = (cpu) => {
    const segment = holder(cpu);
    if (!segment) throw new VmFault('rom_byte_absent', cpu);
    return segment;
  };
  // A new segment; a byte already present means the asset no longer fits its layout.
  const place = (start, bytes, fault) => {
    const at = after(start);
    if (segments[at]?.start < start + bytes.length) throw new VmFault(fault, segments[at].start);
    segments.splice(at, 0, { start, bytes: Uint8Array.from(bytes) });
  };
  return {
    segments,
    place,
    // Bytes only where no segment holds them yet (the original bytes behind streams).
    fill: (start, bytes) =>
      bytes.forEach((value, n) => holder(start + n) || place(start + n, [value])),
    read8(cpu) {
      const segment = find(cpu);
      return segment.bytes[cpu - segment.start];
    },
    // Replaces bytes that are already present (edits keep their slots).
    write: (start, bytes) =>
      bytes.forEach((value, n) => {
        const segment = find(start + n);
        segment.bytes[start + n - segment.start] = value;
      }),
  };
}
