// Original actor and kind table extraction from the address image. Validated product
// placement remains in src/data/actors.mjs and src/data/kinds.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { hex, wordReader } from '../src/data/rom-bytes.mjs';
import { textPointerLabel } from './read-tables.mjs';
import {
  ACTOR_BYTES,
  ACTOR_RECORD,
  ACTOR_KIND,
  ACTOR_SCRIPT,
  ACTOR_TABLE,
  ACTORS,
  isStateRecord,
} from '../src/data/actors.mjs';
import {
  KIND_BYTES,
  KIND_NO_NAME as NO_NAME,
  KIND_VALUE_OFFSET as KIND_VALUE,
  KIND_FLAGS_OFFSET as KIND_FLAGS,
  KIND_TABLE,
  KINDS,
} from '../src/data/kinds.mjs';
import { BYTE_HEX_DIGITS, WORD_HEX_DIGITS } from '../src/constants/bits.mjs';

export function readActors(read8) {
  const word = wordReader(read8);
  return Array.from({ length: ACTORS }, (_, n) => {
    const at = ACTOR_TABLE + ACTOR_BYTES * n,
      record = word(at + ACTOR_RECORD);
    if (record && !isStateRecord(record)) throw new VmFault('actor_layout_required', at);
    return {
      flags: hex(read8(at), BYTE_HEX_DIGITS),
      record: record ? hex(record, WORD_HEX_DIGITS) : null,
      kind: word(at + ACTOR_KIND),
      script: word(at + ACTOR_SCRIPT),
    };
  });
}

export function readKinds(read8) {
  const word = wordReader(read8);
  return Array.from({ length: KINDS }, (_, k) => {
    const at = KIND_TABLE + KIND_BYTES * k,
      name = word(at);
    return {
      name: name === NO_NAME ? null : textPointerLabel(name),
      value: hex(word(at + KIND_VALUE), WORD_HEX_DIGITS),
      flags: hex(word(at + KIND_FLAGS), WORD_HEX_DIGITS),
    };
  });
}
