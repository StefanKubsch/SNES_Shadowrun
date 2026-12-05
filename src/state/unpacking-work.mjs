// The unpacker's published work words (direct page DB to F2): stream limits, cursor,
// source pointer and bit reader state after a successful decode. Only the unpacking
// service writes them; scripts and natives may still read them through the byte
// boundary, which routes these bytes here.
import { STATE_LAYOUT } from './state-layout.mjs';
import { workOwner } from './work-owner.mjs';

const word = () => Object.freeze({ count: 1, bytes: 2, stride: 2 });
export const UNPACKING_FIELDS = Object.freeze({
  limit: word(),
  start: word(),
  cursor: word(),
  source: word(),
  sourceBankWord: word(),
  bitStream: word(),
  literal: word(),
  count: word(),
  lastRun: word(),
  literalWords: word(),
  bitsLeft: word(),
  bits: word(),
});
const owner = workOwner(UNPACKING_FIELDS, STATE_LAYOUT.unpacking);
export const unpackingWork = owner.table,
  detachUnpackingWork = owner.detach,
  unpackingWorkByte = owner.byte,
  setUnpackingWorkByte = owner.setByte;
