// Long pointers that services publish in the direct page, and the scene graphic's
// depth mode word: the room's header, actor list end and script list cursors, which
// room entry sets and the room actors, collision grid and zone gate read in later
// frames (step 266), the scene's object list cursor, which the scene load sets and the
// static collision grid reads (step 267), the room's point and sight list cursors (offset word, bank
// byte), the portrait tile source the frame job sends and the member record cursor of
// the status screen. Every caller reaches them through workspace words or the byte
// boundary, which route these bytes here once the live game detaches them.
import { STATE_LAYOUT } from './state-layout.mjs';
import { workOwner } from './work-owner.mjs';
import { ownedField } from './named-fields.mjs';
import { WORD_BITS } from '../constants/bits.mjs';

const word = () => Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  byte = () => Object.freeze({ count: 1, bytes: 1, stride: 1 });
export const SERVICE_POINTER_FIELDS = Object.freeze({
  sceneObjectsOffset: word(),
  sceneObjectsBank: byte(),
  roomHeaderOffset: word(),
  roomHeaderBank: byte(),
  roomActorsEndOffset: word(),
  roomActorsEndBank: byte(),
  roomScriptListOffset: word(),
  roomScriptListBank: byte(),
  pointsOffset: word(),
  pointsBank: byte(),
  portraitOffset: word(),
  portraitBank: byte(),
  memberRecordOffset: word(),
  memberRecordBank: byte(),
  sightOffset: word(),
  sightBank: byte(),
  graphicDepthMode: word(),
});
const owner = workOwner(SERVICE_POINTER_FIELDS, STATE_LAYOUT.servicePointers);
export const servicePointers = owner.table,
  detachServicePointers = owner.detach,
  servicePointerByte = owner.byte,
  setServicePointerByte = owner.setByte;

// A long pointer of this owner by name (name + 'Offset', name + 'Bank'): offset, bank
// and the long address.
export function servicePointer(wram, name) {
  const pointer = Object.defineProperties(
    {},
    {
      offset: ownedField(wram, servicePointers, name + 'Offset'),
      bank: ownedField(wram, servicePointers, name + 'Bank'),
    },
  );
  Object.defineProperty(pointer, 'address', {
    get: () => pointer.offset | (pointer.bank << WORD_BITS),
  });
  return pointer;
}
