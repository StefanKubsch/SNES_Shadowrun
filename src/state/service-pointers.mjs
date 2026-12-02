// Long pointers that services publish in the direct page tail, and the scene graphic's
// depth mode word: the room's point and sight list cursors (offset word, bank byte),
// the portrait tile source the frame job sends and the member record cursor of the
// status screen. Every caller reaches them through workspace words or the byte
// boundary, which route these bytes here once the live game detaches them.
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';

const word = (base) => Object.freeze({ base, count: 1, bytes: 2, stride: 2 }),
  byte = (base) => Object.freeze({ base, count: 1, bytes: 1, stride: 1 });
const POINTS = W.DP_POINT_LIST,
  PORTRAIT = 0xf6,
  MEMBER_RECORD = 0xf9,
  SIGHT = 0xfc;
export const SERVICE_POINTER_FIELDS = Object.freeze({
  pointsOffset: word(POINTS),
  pointsBank: byte(POINTS + 2),
  portraitOffset: word(PORTRAIT),
  portraitBank: byte(PORTRAIT + 2),
  memberRecordOffset: word(MEMBER_RECORD),
  memberRecordBank: byte(MEMBER_RECORD + 2),
  sightOffset: word(SIGHT),
  sightBank: byte(SIGHT + 2),
  graphicDepthMode: word(W.GRAPHIC_DEPTH_MODE),
});
const owner = workOwner(SERVICE_POINTER_FIELDS);
export const servicePointers = owner.table,
  detachServicePointers = owner.detach,
  servicePointerByte = owner.byte,
  setServicePointerByte = owner.setByte;
