// Long pointers that services publish in the direct page, and the scene graphic's
// depth mode word: the room's header, actor list end and script list cursors, which
// room entry sets and the room actors, collision grid and zone gate read in later
// frames (step 266), the scene's object list cursor, which the scene load sets and the
// static collision grid reads (step 267), the room's point and sight list cursors (offset word, bank
// byte), the portrait tile source the frame job sends and the member record cursor of
// the status screen. Every caller reaches them through workspace words or the byte
// boundary, which route these bytes here once the live game detaches them.
import { workOwner } from './work-owner.mjs';
import { ownedField } from './named-fields.mjs';
import { WORD_BITS } from '../constants/bits.mjs';

const word = (base) => Object.freeze({ base, count: 1, bytes: 2, stride: 2 }),
  byte = (base) => Object.freeze({ base, count: 1, bytes: 1, stride: 1 });
const SCENE_OBJECTS = 0x77,
  ROOM_HEADER = 0x86,
  ROOM_ACTORS_END = 0x9a,
  ROOM_SCRIPT_LIST = 0x9d,
  POINTS = 0xf3,
  PORTRAIT = 0xf6,
  MEMBER_RECORD = 0xf9,
  SIGHT = 0xfc;
export const SERVICE_POINTER_FIELDS = Object.freeze({
  sceneObjectsOffset: word(SCENE_OBJECTS),
  sceneObjectsBank: byte(SCENE_OBJECTS + 2),
  roomHeaderOffset: word(ROOM_HEADER),
  roomHeaderBank: byte(ROOM_HEADER + 2),
  roomActorsEndOffset: word(ROOM_ACTORS_END),
  roomActorsEndBank: byte(ROOM_ACTORS_END + 2),
  roomScriptListOffset: word(ROOM_SCRIPT_LIST),
  roomScriptListBank: byte(ROOM_SCRIPT_LIST + 2),
  pointsOffset: word(POINTS),
  pointsBank: byte(POINTS + 2),
  portraitOffset: word(PORTRAIT),
  portraitBank: byte(PORTRAIT + 2),
  memberRecordOffset: word(MEMBER_RECORD),
  memberRecordBank: byte(MEMBER_RECORD + 2),
  sightOffset: word(SIGHT),
  sightBank: byte(SIGHT + 2),
  graphicDepthMode: word(0x0d14),
});
const owner = workOwner(SERVICE_POINTER_FIELDS);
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
