// Decode validated assets once, before the game starts. Text names retain the
// printer's text identifiers until the text subsystem migrates in phase 4.
import { textPointerWord } from '../data/rom-bytes.mjs';
import { ACTOR_BYTES } from '../data/actors.mjs';
import { HEX_RADIX, WORD_MASK } from '../constants/bits.mjs';

export function entityRecords(actors, kinds) {
  return {
    actors: actors.map((actor, index) => ({
      number: index * ACTOR_BYTES,
      flags: parseInt(actor.flags, HEX_RADIX),
      record: actor.record === null ? 0 : parseInt(actor.record, HEX_RADIX),
      kind: actor.kind,
      script: actor.script,
    })),
    kinds: kinds.map((kind) => {
      const name = kind.name === null ? null : kind.name.split(':');
      return {
        name: name === null ? WORD_MASK : textPointerWord(...name),
        value: parseInt(kind.value, HEX_RADIX),
        flags: parseInt(kind.flags, HEX_RADIX),
      };
    }),
  };
}
