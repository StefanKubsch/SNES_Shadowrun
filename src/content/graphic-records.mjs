// Validated scene graphics; published pointers hold the table index from 1 in its bank.
import { bankedReferenceCodec, decodeReference } from './reference-codec.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
export const graphicRecords = (mem) => mem.gameContent?.graphicRecords ?? null;
export const graphicReferences = ({ graphics }) =>
  bankedReferenceCodec(graphics.map((graphic) => graphic.token));
// The loaded graphic a published pointer names, if any.
export function publishedGraphic(mem, pointer) {
  const graphic = graphicRecords(mem)?.graphics[(pointer & WORD_MASK) - 1];
  return graphic && !((graphic.token ^ pointer) & ~WORD_MASK) ? graphic : undefined;
}
// The original address of a published pointer, for exceptional reads.
export const graphicAddress = (mem, pointer) =>
  decodeReference(mem.gameContent?.graphicReferences, pointer);
