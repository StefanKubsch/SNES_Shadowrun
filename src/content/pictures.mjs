// Live object picture content: pictures lie in banks 9B and 9C (a picture word with
// bit 15 selects 9C). Records are read through the published picture cursor; their
// encoding and bank carries remain phase 4 content.
import { BYTE_BITS, LONG_MASK, WORD_BITS } from '../constants/bits.mjs';
import { decodedPictureByte } from './picture-records.mjs';

export const PICTURE_BANK = 0x9b;

// The bank of a picture word (bit 15 adds one).
export const pictureBankOf = (picture) => PICTURE_BANK + (picture >>> (WORD_BITS - 1));

// A byte or word of the picture record at bank:picture + offset, with the long carry.
export const pictureByte = (mem, bank, picture, offset) =>
  pictureRecordByte(mem, (bank << WORD_BITS) + picture, offset);
export const pictureWord = (mem, bank, picture, offset) =>
  pictureByte(mem, bank, picture, offset) |
  (pictureByte(mem, bank, picture, offset + 1) << BYTE_BITS);

// A byte or word of the picture record at a published long cursor address + offset.
export const pictureRecordByte = (mem, address, offset) =>
  decodedPictureByte(mem, (address + offset) & LONG_MASK) ??
  mem.read8((address + offset) & LONG_MASK);
export const pictureRecordWord = (mem, address, offset) =>
  pictureRecordByte(mem, address, offset) |
  (pictureRecordByte(mem, address, offset + 1) << BYTE_BITS);
