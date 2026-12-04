import { scriptCallState } from '../state/script-calls.mjs';
// The script natives' arguments and result for lifted callees (game state only, user
// decision 2026-11-17). Register-level test callers add the native's RTS with leafRts
// (tools/register-forms/leaf-return.mjs).
// No ROM instructions are decoded or dispatched by this module.

// Script arguments arrive by position (script-calls.mjs names the words).
export const FIRST_ARGUMENT = 0;
export const SECOND_ARGUMENT = 1;
export const THIRD_ARGUMENT = 2;
export const FOURTH_ARGUMENT = 3;

// For lifted script natives (game state only): a script argument word by position,
// and the result word in place of the first argument.
export function leafArgument(a, position) {
  return scriptCallState(a.mem).argument(position);
}
export function setLeafResult(a, value) {
  setLeafWord(a, FIRST_ARGUMENT, value);
}
// An argument word replaced (as some natives leave one).
export function setLeafWord(a, position, value) {
  scriptCallState(a.mem).setArgument(position, value);
}
// The end of a native: script calls return their result through the shared argument
// word; there is no CPU context or return word to consume.
export function finishLeaf(a) {
  return leafArgument(a, FIRST_ARGUMENT);
}
