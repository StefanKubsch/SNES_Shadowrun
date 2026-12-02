// Live action content: each kind's action list and the encoded records in the
// action bank. Pointers, bank carries and open-bus bytes remain a phase 4 boundary.
import { ACTION_TABLE } from '../data/actions.mjs';
import { isOpenBus } from '../system/open-bus.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The bank that holds the action lists and records; callers publish it with cursors.
export const ACTION_BANK = ACTION_TABLE >>> WORD_BITS;

// The kind's action-list pointer: the kind doubled (word arithmetic) indexes the
// table, read as two live bytes with the long carry.
export function kindActionList(mem, kind) {
  const at = ACTION_TABLE + ((kind << 1) & WORD_MASK);
  return mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}

// A byte of the action bank at pointer + offset, which may cross into the next bank.
// An open-bus address yields the bank byte, as the last value on the data bus.
export function actionByte(mem, pointer, offset) {
  const address = ((ACTION_BANK << WORD_BITS) + pointer + offset) & LONG_MASK;
  return isOpenBus(address) ? ACTION_BANK : mem.read8(address);
}

export const actionWord = (mem, pointer, offset) =>
  actionByte(mem, pointer, offset) | (actionByte(mem, pointer, offset + 1) << BYTE_BITS);

// The shape pointer word of the action record at the published action cursor (a long
// address), and a byte of the shape at the published shape cursor + offset.
export const actionShapePointer = (mem, address) =>
  mem.read8(address) | (mem.read8((address + 1) & LONG_MASK) << BYTE_BITS);
export const actionShapeByte = (mem, address, offset) => mem.read8((address + offset) & LONG_MASK);
