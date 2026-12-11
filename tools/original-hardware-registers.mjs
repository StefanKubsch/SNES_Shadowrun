// Original constants of src/constants/hardware-registers.mjs that only tools use (user decision 2026-11-27:
// src keeps no original addresses it does not need). Re-exports the src module.
export * from '../src/constants/hardware-registers.mjs';
export const BG2SC = 0x2108;
export const A1T0L = 0x4302; // A-bus address, low byte
export const A1B0 = 0x4304; // A-bus bank
export const DMAP4 = 0x4340;
export const BBAD4 = 0x4341;
