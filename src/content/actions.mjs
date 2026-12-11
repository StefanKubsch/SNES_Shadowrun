// Loaded kind lists and action records. Published entry and record cursors, exceptional
// bank carries and open-bus bytes retain their compatibility contracts.
import { ACTION_TABLE } from '../data/actions.mjs';
import { isOpenBus } from '../system/open-bus.mjs';
import { decodeReference, encodeReference } from './reference-codec.mjs';
import { BYTE_BITS, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The bank that holds the action lists and records; callers publish it with cursors.
export const ACTION_BANK = ACTION_TABLE >>> WORD_BITS;
const RECORD_DIRECTIONS = 8,
  BOX_FIELDS = 4,
  BOX_START = 3,
  HEADER_FIELDS = { speed: 0, frameCount: 1, palette: 2, height: 7 };

// The kind's action-list pointer: the kind doubled (word arithmetic) indexes the
// table, read as two live bytes with the long carry.
export function kindActionList(mem, kind) {
  const list = mem.gameContent?.motionRecords?.kindLists[kind];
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
export function selectedAction(mem, kind, selection) {
  const selected = mem.gameContent?.motionRecords?.actions[kind]?.[selection];
  return selected?.header
    ? selected
    : ((selection << 1) & WORD_MASK) + kindActionList(mem, kind) + (selection >>> (WORD_BITS - 1));
}
export const actionEntry = (selected) => selected.entry ?? selected & WORD_MASK;
// Exceptional selections carry their full sum until the deferred record read.
export function actionRecord(mem, selected, openBus = true) {
  if (typeof selected !== 'number') return selected;
  const entry = selected & WORD_MASK,
    token = actionWord(mem, entry, 0, openBus),
    directions = (token + RECORD_DIRECTIONS + (selected >>> WORD_BITS)) & WORD_MASK;
  return {
    entry,
    token,
    directions: directionsReference(mem, directions),
    header: actionHeader(mem, token, openBus),
  };
}
// Directions references (object word actionDirections; src/content/reference-codec.mjs)
// name a loaded record by index; directionsAddress derives the bank 8C cursor.
export const directionsRecord = (mem, index) => mem.gameContent?.motionRecords?.records[index];
export const directionsReference = (mem, address) =>
  encodeReference(mem.gameContent?.motionRecords?.directions, address);
export const directionsAddress = (mem, reference) =>
  decodeReference(mem.gameContent?.motionRecords?.directions, reference);
// A selected header. Only exceptional record starts use the isolated byte reader.
export function actionHeader(mem, token, openBus = true) {
  const record = mem.gameContent?.motionRecords?.headers.get(token);
  if (record) return record;
  const header = { box: [] },
    lazy = (target, key, offset) =>
      Object.defineProperty(target, key, {
        enumerable: true,
        get: () => actionByte(mem, token, offset, openBus),
      });
  for (const [field, offset] of Object.entries(HEADER_FIELDS)) lazy(header, field, offset);
  for (let n = 0; n < BOX_FIELDS; n++) lazy(header.box, n, BOX_START + n);
  return header;
}
