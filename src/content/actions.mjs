// Live action content: each kind's action list and the encoded records in the
// action bank. Pointers, bank carries and open-bus bytes remain a phase 4 boundary.
import { ACTION_TABLE } from '../data/actions.mjs';
import { actionRecords } from './action-records.mjs';
import { isOpenBus } from '../system/open-bus.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The bank that holds the action lists and records; callers publish it with cursors.
export const ACTION_BANK = ACTION_TABLE >>> WORD_BITS;
const RECORD_DIRECTIONS = 8,
  BOX_FIELDS = 4,
  BOX_START = 3,
  HEIGHT_FIELD = 7;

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
  actionByte(mem, pointer, offset, openBus) |
  (actionByte(mem, pointer, offset + 1, openBus) << BYTE_BITS);

// Select through named kind lists. Cursor values are published only for the
// diagnostic state; exceptional selections keep the original carry and byte reads.
export function selectedAction(mem, kind, selection, openBus = true) {
  const sum =
      ((selection << 1) & WORD_MASK) + kindActionList(mem, kind) + (selection >>> (WORD_BITS - 1)),
    entry = sum & WORD_MASK,
    selected = actionRecords(mem)?.actions[kind]?.[selection];
  return {
    entry,
    read() {
      const token = selected?.token ?? actionWord(mem, entry, 0, openBus);
      return {
        entry,
        token,
        directions: (token + RECORD_DIRECTIONS + (sum >>> WORD_BITS)) & WORD_MASK,
        header: selected?.header ?? actionHeader(mem, token, openBus),
      };
    },
  };
}

// A selected header. Only exceptional record starts use the isolated byte reader.
export function actionHeader(mem, token, openBus = true) {
  const record = actionRecords(mem)?.headers.get(token);
  if (record) return record;
  const byte = (offset) => actionByte(mem, token, offset, openBus),
    box = [];
  for (let n = 0; n < BOX_FIELDS; n++)
    Object.defineProperty(box, n, { enumerable: true, get: () => byte(BOX_START + n) });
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
      return byte(HEIGHT_FIELD);
    },
  };
}

export const actionDirection = (mem, token, direction) =>
  actionRecords(mem)?.directions.get(token)?.offsets[direction] ??
  actionByte(mem, token, direction);
