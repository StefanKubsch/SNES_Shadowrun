// Live action content: each kind's action list and the encoded records in the
// action bank. Pointers, bank carries and open-bus bytes remain a phase 4 boundary.
import { ACTION_TABLE } from '../data/actions.mjs';
import { actionRecords } from './action-records.mjs';
import { isOpenBus } from '../system/open-bus.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The bank that holds the action lists and records; callers publish it with cursors.
export const ACTION_BANK = ACTION_TABLE >>> WORD_BITS;

// The kind's action-list pointer: the kind doubled (word arithmetic) indexes the
// table, read as two live bytes with the long carry.
export function kindActionList(mem, kind) {
  const list = actionRecords(mem)?.kindLists[kind];
  if (list !== undefined) return list;
  const at = ACTION_TABLE + ((kind << 1) & WORD_MASK);
  return mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}

// A byte of the action bank at pointer + offset, which may cross into the next bank.
// An open-bus address yields the bank byte, as the last value on the data bus.
export function actionByte(mem, pointer, offset, openBus = true) {
  const address = ((ACTION_BANK << WORD_BITS) + pointer + offset) & LONG_MASK;
  return openBus && isOpenBus(address) ? ACTION_BANK : mem.read8(address);
}

export const actionWord = (mem, pointer, offset, openBus = true) =>
  actionRecords(mem)?.lists.get(pointer + offset) ??
  actionByte(mem, pointer, offset, openBus) |
    (actionByte(mem, pointer, offset + 1, openBus) << BYTE_BITS);

// A selected header. Only exceptional record starts use the isolated byte reader.
export function actionHeader(mem, token, openBus = true) {
  const record = actionRecords(mem)?.headers.get(token);
  if (record) return record;
  const byte = (offset) => actionByte(mem, token, offset, openBus),
    box = [];
  for (let n = 0; n < 4; n++)
    Object.defineProperty(box, n, { enumerable: true, get: () => byte(3 + n) });
  return {
    get speed() {
      return byte(0);
    },
    get frameCount() {
      return byte(1);
    },
    get palette() {
      return byte(2);
    },
    box,
    get height() {
      return byte(7);
    },
  };
}

export const actionDirection = (mem, token, direction) =>
  actionRecords(mem)?.directions.get(token)?.offsets[direction] ??
  actionByte(mem, token, direction);
