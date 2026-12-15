// Object tile uploads: the game queues per tile half an upload record of the object
// character to send and the tile slot position to send it to; at the NMI the platform
// resolves the character to its source in banks 8E on and the position to its VRAM word
// (motion_offsets).
import { tableByteWord } from '../data/named-tables.mjs';
import { pictureRecordWord } from '../content/pictures.mjs';
import { setUploadRecordWord } from './transfer-buffers.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// A tile word: the source offset (bits 6 to 15) and the bank above 8E (bits 0 to 5). An
// object character number: the bank above 8E times 400, plus the source offset over 40.
const SOURCE_BANK = 0x3f,
  FIRST_SOURCE_BANK = 0x8e,
  CHARACTER_SHIFT = 6,
  BANK_SHIFT = 10,
  CHARACTER_IN_BANK = 0x3ff,
  // Byte offsets of the two slot-half tables within motion_offsets.
  SLOT_HALVES = [0, 0x10],
  JOB_STEP = 2,
  TILE_STEP = 2;
export const TILE_UPLOAD_JOB_BYTES = JOB_STEP * SLOT_HALVES.length;
const tileCharacter = (tile) => ((tile & SOURCE_BANK) << BANK_SHIFT) | (tile >>> CHARACTER_SHIFT);
const sourceCharacter = ({ source, bank }) =>
  ((bank - FIRST_SOURCE_BANK) << BANK_SHIFT) | (source >>> CHARACTER_SHIFT);
// The long source address of an object character.
export const characterSource = (character) =>
  ((FIRST_SOURCE_BANK + (character >>> BANK_SHIFT)) << WORD_BITS) |
  ((character & CHARACTER_IN_BANK) << CHARACTER_SHIFT);
// The VRAM word address of a tile slot position.
export const slotAddress = (mem, slot) => tableByteWord(mem, 'motion_offsets', slot);

// Queue the two upload jobs of one tile through the guarded upload records: per half the
// character, then the slot. The picture cursor advances per half; the slot list advances
// after the second half. Every read and publication stays live in source order, so a
// damaged list or cursor observes the earlier writes.
export function queueTileUploads(mem, state, cursor, job, tileSlot, pair) {
  for (let n = 0; n < SLOT_HALVES.length; n++) {
    const half = SLOT_HALVES[n],
      source = pair?.[n];
    job = (job + JOB_STEP) & WORD_MASK;
    setUploadRecordWord(
      mem.wram,
      'sources',
      job,
      source ? sourceCharacter(source) : tileCharacter(pictureRecordWord(mem, cursor.address, 0)),
    );
    setUploadRecordWord(mem.wram, 'addresses', job, half + tileSlot);
    if (half === SLOT_HALVES[1]) tileSlot = state.readNext(tileSlot);
    cursor.offset = cursor.offset + TILE_STEP;
  }
  return tileSlot;
}
