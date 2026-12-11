// Loaded call signatures; exceptional indices retain original read widths/order.
import * as V from '../vm/layout.mjs';
import { CODE_BANK_BASE } from '../constants/memory-map.mjs';
const row = (mem, native, id) =>
  Number.isInteger(id) && id >= 0
    ? mem.gameContent?.callSignatures?.[native ? 'natives' : 'scripts']?.[id]
    : undefined;
export const scriptArgumentWords = (mem, id) =>
  row(mem, false, id)?.argumentWords ?? mem.read8(V.SCRIPT_ARGUMENT_BYTES + id) >>> 1;
export const nativeArgumentWords = (mem, id) =>
  row(mem, true, id)?.argumentWords ?? mem.read8(V.NATIVE_ARGUMENT_COUNTS + id);
export const returnBytes = (mem, native, id) =>
  row(mem, native, id)?.returnBytes ??
  mem.read8((native ? V.NATIVE_RETURN_BYTES : V.SCRIPT_RETURN_BYTES) + id);
export const nativeTarget = (mem, id) =>
  row(mem, true, id)?.target ?? CODE_BANK_BASE | mem.read16(V.NATIVE_POINTERS + 2 * id);
