// Fixed addresses the event interpreter and scheduler share with the original.
// WRAM offsets are relative to DBR $80 (bank 0 mirror); ROM tables are long
// addresses read by the original routines named beside them.

// Task tables, indexed by X = 2 * slot (48 slots), see proof/vm/scheduler.mjs.
export const TASK_FRAME = 0x0252; // D of the task (heap data address)

// Task frame header at D (TASK_FRAME), written by $C2C8, $F460 and $F4CB:
// bytes 0-2 bytecode pointer with bank, then the fields below.

// Scheduler scratch words.

// Heap from $03D2: block header [size | $8000 used, next block], data from +4.

// Interpreter work area.
export const STATUS_FLAGS_FIRST = 0x01be; // $F927: bit 2 = negative index
export const STATUS_FLAGS_SECOND = 0x01c0; // $F927: bit 2 = index 1

// Interpreter entry and exit points in bank $80.

// ROM tables in bank $82 (read sites listed in tools/scripts.mjs).
export const SCRIPT_ARGUMENT_BYTES = 0x82e9cc; // $C2CE and $F460: byte per script ID
export const SCRIPT_RETURN_BYTES = 0x82e623; // $F495: byte != 0 pushes the result
export const NATIVE_POINTERS = 0x82d7b8; // $F4F6: word per native ID (index 2 * ID)
export const NATIVE_ARGUMENT_COUNTS = 0x82da4c; // $F4CB: argument words per native ID
export const NATIVE_RETURN_BYTES = 0x82d970; // $F509: byte != 0 pushes the result
