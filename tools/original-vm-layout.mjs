// Original constants of src/vm/layout.mjs that only tools use (user decision 2026-11-27:
// src keeps no original addresses it does not need). Re-exports the src module.
export * from '../src/vm/layout.mjs';
export const FRAME_CALL_ID = 9; // script or native ID of the pending call
export const FRAME_RETURN_BASE = 0x11; // $C2C8: initial local return pointer = frame + $11
export const FRAME_LOCALS = 0x13; // $F3A1: local byte at frame + $13 + operand
export const FRAME_FIXED_BYTES = 0x17; // $C2C8: added to the two script header counts
export const OPCODE_LOOP = 0xf390; // state between two opcodes
export const SCRIPT_BANKS = 0x82db28; // $C2C8: bank byte per script ID
export const SCRIPT_POINTERS = 0x82ded1; // $C2DB: word per script ID (index 2 * ID)
