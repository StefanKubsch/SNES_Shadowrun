// Record references (user decision 2026-12-08): a published word naming a loaded record holds
// its index from 1; 0 and FFFF keep their meaning. Other words keep their value unless it equals
// an index: those and the record words that are no index swap in order, so each word keeps one
// meaning. When the swaps undo themselves, one map serves both directions.
import { WORD_MASK } from '../constants/bits.mjs';
export function referenceCodec(words, index = (word, n) => n + 1) {
  const encode = new Map(),
    decode = new Map(),
    set = (word, reference) => encode.set(word, reference) && decode.set(reference, word),
    references = words.map(index);
  words.forEach((word, n) => set(word, references[n]));
  const spare = words.filter((word) => !decode.has(word));
  references.forEach((reference) => encode.has(reference) || set(reference, spare.shift()));
  return { encode, decode: [...encode].every(([w, r]) => decode.get(w) === r) ? encode : decode };
}
// Long pointers whose words repeat across banks: their references keep the bank.
export const bankedReferenceCodec = (longs) =>
  referenceCodec(longs, (long, n) => (long & ~WORD_MASK) | (n + 1));
export const encodeReference = (codec, word) => codec?.encode.get(word) ?? word;
export const decodeReference = (codec, reference) => codec?.decode.get(reference) ?? reference;
