// The unpacker's published work words (direct page DB to F2): stream limits, cursor,
// source pointer and bit reader state after a successful decode. Only the unpacking
// service writes them; scripts and natives may still read them through the byte
// boundary, which routes these bytes here.
import { workOwner } from './work-owner.mjs';

const word = (base) => Object.freeze({ base, count: 1, bytes: 2, stride: 2 });
export const UNPACKING_FIELDS = Object.freeze({
  limit: word(0xdb),
  start: word(0xdd),
  cursor: word(0xdf),
  source: word(0xe1),
  sourceBankWord: word(0xe3),
  bitStream: word(0xe5),
  literal: word(0xe7),
  count: word(0xe9),
  lastRun: word(0xeb),
  literalWords: word(0xed),
  bitsLeft: word(0xef),
  bits: word(0xf1),
});
const owner = workOwner(UNPACKING_FIELDS, { resident: true });
export const unpackingWork = owner.table,
  detachUnpackingWork = owner.detach,
  unpackingWorkByte = owner.byte,
  setUnpackingWorkByte = owner.setByte;
