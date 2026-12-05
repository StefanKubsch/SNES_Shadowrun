// Object tile upload jobs: the encoded picture words name a source in the object
// graphics banks; each graphics slot's two halves have their VRAM targets in a
// bank 80 table. Both encodings are presentation contracts for phase 5.
import { BYTE_BITS, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { pictureTileSource } from '../content/picture-records.mjs';

// A tile word: the source offset (bits 6 to 15) and the bank above 8E (bits 0 to 5).
const SOURCE_OFFSET = 0xffc0,
  SOURCE_BANK = 0x3f,
  FIRST_SOURCE_BANK = 0x8e,
  // The VRAM addresses of each slot's two halves in bank 80.
  SLOT_HALVES = [0x80aeb4, 0x80aec4],
  JOB_STEP = 2,
  TILE_STEP = 2;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// Queue the two upload jobs of one tile. The picture cursor advances per half; the
// slot list advances after the second half. Every read and publication stays live
// in source order, so a damaged list or cursor observes the earlier writes.
export function queueTileUploads(mem, state, cursor, job, tileSlot) {
  for (const half of SLOT_HALVES) {
    job = (job + JOB_STEP) & WORD_MASK;
    const source = pictureTileSource(mem, cursor.address),
      tile = source ? null : readWord(mem, cursor.address),
      upload = state.job(job);
    upload.source = source ? source.source : tile & SOURCE_OFFSET;
    upload.bank = source ? source.bank : (tile & SOURCE_BANK) + FIRST_SOURCE_BANK;
    upload.address = readWord(mem, half + tileSlot);
    if (half === SLOT_HALVES[1]) tileSlot = state.readNext(tileSlot);
    cursor.offset = cursor.offset + TILE_STEP;
  }
  return { job, tileSlot };
}
