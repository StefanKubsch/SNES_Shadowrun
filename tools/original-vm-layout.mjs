// Original constants of src/vm/layout.mjs that only tools use (user decision 2026-11-27:
// src keeps no original addresses it does not need). Re-exports the src module.
export * from '../src/vm/layout.mjs';
export const TASK_WAIT = 0x0ba2; // wait mask, $FFFF = waits for a child task
export const TASK_CONTINUATION = 0x02b2; // RTS word to resume, 0 = enter at $F378
export const TASK_NEXT = 0x0312; // next slot in the task or free list
export const TASK_PREVIOUS = 0x0372; // previous slot in the task list
export const TASK_COUNTER = 0x0c02; // frame counter for wait bit 0
export const TASK_EVENTS = 0x0c62; // event bits that ended a wait
export const TASK_LIST_HEAD = 0x024c;
export const TASK_FREE_LIST = 0x024e;
export const TASK_CURSOR = 0x0250; // slot of the current task
export const FRAME_BANK_BYTE = 2;
export const FRAME_PC = 3; // script PC (Y)
export const FRAME_RETURN = 5; // local return pointer
export const FRAME_OPERAND_STACK = 7; // S of the operand stack
export const FRAME_CALL_ID = 9; // script or native ID of the pending call
export const FRAME_RETURN_BASE = 0x11; // $C2C8: initial local return pointer = frame + $11
export const FRAME_LOCALS = 0x13; // $F3A1: local byte at frame + $13 + operand
export const FRAME_FIXED_BYTES = 0x17; // $C2C8: added to the two script header counts
export const FRAME_SIZE = 0x0246; // $C2C8: header bytes + $17
export const FRAME_ARGUMENT_BYTES = 0x0248; // $C2C8: argument bytes of the script
export const HEAP_REQUEST = 0x024a; // $C242: requested block size
export const HEAP_SIZE_WORD = 0x03d2;
export const HEAP_NEXT_WORD = 0x03d4;
export const HEAP_DATA = 0x03d6;
export const HEAP_HEADER_BYTES = 4;
export const HEAP_USED = 0x8000;
export const HEAP_SIZE_MASK = 0x7fff;
export const HEAP_INITIAL_SIZE = 0x07cc; // $C1A6: one free block, ending before TASK_WAIT
export const OPCODE_LOOP = 0xf390; // state between two opcodes
export const SCRIPT_BANKS = 0x82db28; // $C2C8: bank byte per script ID
export const SCRIPT_POINTERS = 0x82ded1; // $C2DB: word per script ID (index 2 * ID)
