// Script variable operations share the named service boundary.
import { scriptServiceState } from '../state/script-services.mjs';
// 80:CC07: the script variable at the byte offset.
export function scriptVariable(mem, offset) {
  return scriptServiceState(mem).readVariable(offset);
}
// 80:CC10: the script variable at the byte offset set to value.
export function storeScriptVariable(mem, offset, value) {
  scriptServiceState(mem).writeVariable(offset, value);
}
// 80:CC19: bits set in the script variable at the byte offset.
export const setVariableBits = (mem, offset, bits) =>
  storeScriptVariable(mem, offset, scriptVariable(mem, offset) | bits);
// 80:CC26: only these bits kept in the script variable at the byte offset.
export const keepVariableBits = (mem, offset, bits) =>
  storeScriptVariable(mem, offset, scriptVariable(mem, offset) & bits);
