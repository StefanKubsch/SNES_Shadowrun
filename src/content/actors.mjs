// Actors and kinds read decoded assets in live play. Raw-ROM tools and indices
// outside the catalogue retain the original byte boundary below.
import {
  ACTOR_BYTES,
  ACTOR_TABLE,
  ACTOR_RECORD,
  ACTOR_KIND,
  ACTOR_SCRIPT,
} from '../data/actors.mjs';
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
const decodedActor = (mem, number) => {
  const index = number / ACTOR_BYTES;
  return Number.isInteger(index) && index >= 0 ? mem.gameContent?.actors[index] : undefined;
};
// Script and runner callers request one field. The compatibility path must not
// construct the whole catalogue: it retains byte reads and partial failures.
export function actorRecordReference(mem, number) {
  const actor = decodedActor(mem, number);
  if (actor) return actor.record;
  const at = (ACTOR_TABLE + ACTOR_RECORD + number) & LONG_MASK;
  return mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
}
export const actorKindReference = (mem, number) =>
  decodedActor(mem, number)?.kind ?? mem.read16((ACTOR_TABLE + ACTOR_KIND + number) & LONG_MASK);
// Placement reads decoded fields. Without a matching record, read only the
// requested field, with two byte reads for every word as in the original.
export function actorPlacementContent(mem, number) {
  const actor = decodedActor(mem, number);
  if (actor) return actor;
  const at = ACTOR_TABLE + number,
    word = (offset) =>
      mem.read8((at + offset) & LONG_MASK) |
      (mem.read8((at + offset + 1) & LONG_MASK) << BYTE_BITS);
  return {
    get flags() {
      return mem.read8(at & LONG_MASK);
    },
    // Scene addition reads the flags as a word; its high byte is the record's
    // low byte, which the depth order discards.
    get flagsWord() {
      return word(0);
    },
    get record() {
      return actorRecordReference(mem, number);
    },
    get kind() {
      return word(ACTOR_KIND);
    },
    get script() {
      return word(ACTOR_SCRIPT);
    },
  };
}
