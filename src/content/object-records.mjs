// Scene object definitions: named headers, parts and collision boxes. The published
// definition word holds the record's index from 1 (src/content/reference-codec.mjs);
// regular queries never consult cartridge bytes.
import { decodeReference } from './reference-codec.mjs';
import { WORD_BITS } from '../constants/bits.mjs';
export const objectRecords = (mem) => mem.gameContent?.objectRecords ?? null;
export const sceneDefinition = (mem, reference) => objectRecords(mem)?.[reference - 1];
// The original address of a definition cursor, for exceptional byte reads.
export const definitionAddress = (mem, cursor) =>
  (cursor.bank << WORD_BITS) | decodeReference(mem.gameContent?.objectReferences, cursor.offset);
