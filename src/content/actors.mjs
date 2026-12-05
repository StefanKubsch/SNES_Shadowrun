// Actors and kinds read decoded assets in live play. Raw-ROM tools and indices
// outside the catalogue retain the original byte boundary below.
import {
  readActors,
  ACTOR_BYTES,
  ACTOR_TABLE,
  ACTOR_RECORD,
  ACTOR_KIND,
  ACTOR_SCRIPT,
} from '../data/actors.mjs';
import { readKinds, KIND_TABLE } from '../data/kinds.mjs';
import { textPointerWord } from '../data/rom-bytes.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  HEX_RADIX,
  WORD_MASK,
  WORD_BITS,
  LONG_MASK,
} from '../constants/bits.mjs';
const states = new WeakMap();
const textId = (label) => {
  if (!label) return WORD_MASK;
  const [bank, offset] = label.split(':');
  return textPointerWord(bank, offset);
};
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
  if (actor)
    return {
      flags: actor.flags,
      flagsWord: actor.flags | ((actor.record & BYTE_MASK) << BYTE_BITS),
      record: actor.record,
      kind: actor.kind,
      script: actor.script,
    };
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
export function actorContent(mem) {
  if (mem.gameContent) return mem.gameContent;
  let content = states.get(mem);
  if (!content) {
    const actors = readActors((at) => mem.read8(at)).map((actor, index) => ({
      number: index * ACTOR_BYTES,
      flags: parseInt(actor.flags, HEX_RADIX),
      record: actor.record ? parseInt(actor.record, HEX_RADIX) : 0,
      kind: actor.kind,
      script: actor.script,
    }));
    const kinds = readKinds((at) => mem.read8(at)).map((kind) => ({
      name: textId(kind.name),
      value: parseInt(kind.value, HEX_RADIX),
      flags: parseInt(kind.flags, HEX_RADIX),
    }));
    states.set(mem, (content = { actors, kinds }));
  }
  return content;
}
export function actorDetails(mem, number) {
  const index = number / ACTOR_BYTES,
    content = actorContent(mem);
  if (Number.isInteger(index) && index >= 0 && index < content.actors.length)
    return content.actors[index];
  const at = ACTOR_TABLE + number,
    word = (offset) => mem.read16((at + offset) & LONG_MASK);
  return {
    number,
    flags: mem.read8(at & LONG_MASK),
    record: word(ACTOR_RECORD),
    kind: word(ACTOR_KIND),
    script: word(ACTOR_SCRIPT),
  };
}
export function kindDetails(mem, number) {
  const kinds = actorContent(mem).kinds;
  if (Number.isInteger(number) && number >= 0 && number < kinds.length) return kinds[number];
  const twice = (number << 1) & WORD_MASK,
    index = (((twice << 1) & WORD_MASK) + twice + (twice >>> (WORD_BITS - 1))) & WORD_MASK,
    word = (offset) => mem.read16((KIND_TABLE + index + offset) & LONG_MASK);
  return { name: word(0), value: word(2), flags: word(4) };
}
