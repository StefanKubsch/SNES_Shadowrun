// Test oracle (moved from src/content, 2026-12-05): encoded script header reads of the
// WRAM heap allocator (task-append.mjs).
// Encoded script header metadata for the remaining task-allocation adapter.
// Reads keep their original widths, address carry and caller memory interface.
import { SCRIPT_BANKS, SCRIPT_POINTERS, SCRIPT_ARGUMENT_BYTES } from '../original-vm-layout.mjs';
import { LONG_MASK, WORD_MASK } from '../../src/constants/bits.mjs';
export const scriptHeaderSource = (mem, script) => ({
  bankWord: () => mem.read16((SCRIPT_BANKS + script) & LONG_MASK),
  argumentBytes: () => mem.read8((SCRIPT_ARGUMENT_BYTES + script) & LONG_MASK),
  pointer: () => mem.read16((SCRIPT_POINTERS + ((script << 1) & WORD_MASK)) & LONG_MASK),
  counts: (header) => mem.read8(header) + mem.read8((header + 1) & LONG_MASK),
});
