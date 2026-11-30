// Shared saved actor layout at the compatibility boundary. A script's property
// means holder; the scene record's older property name means tagAndFlags.
// Adapters supply their own byte/word access so bus widths and storage ownership
// remain explicit. The countWord view deliberately overlaps the holder's low byte.
const byte = (offset) => Object.freeze({ offset, bytes: 1 }),
  word = (offset) => Object.freeze({ offset, bytes: 2 });
export const ACTOR_RECORD_SCHEMA = Object.freeze({
  firstByte: byte(0),
  tagAndFlags: word(0),
  flags: byte(1),
  count: byte(2),
  countWord: word(2),
  holder: word(3),
});
export function actorRecordField(name, byte, word) {
  const field = ACTOR_RECORD_SCHEMA[name];
  return field.bytes === 1 ? byte(field.offset) : word(field.offset);
}
