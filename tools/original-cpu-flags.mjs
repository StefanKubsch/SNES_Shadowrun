// Original constants of src/constants/cpu-flags.mjs that only tools use (user decision 2026-11-27:
// src keeps no original addresses it does not need). Re-exports the src module.
export * from '../src/constants/cpu-flags.mjs';
export const FLAG_INDEX_8BIT = 0x10;
export const FLAG_OVERFLOW = 0x40;
