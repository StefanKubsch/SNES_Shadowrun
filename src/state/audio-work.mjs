// The audio transport's work state (7E:1CDE to 1CE7): the current music mode, the
// cached sound set and voice mask, the command/acknowledgement token, the mode-list
// byte and the buffered byte pair. Only the sound services write them; other callers
// still reach the bytes through the byte boundary, which routes them here.
import { workOwner } from './work-owner.mjs';

const word = (base) => Object.freeze({ base, count: 1, bytes: 2, stride: 2 }),
  byte = (base) => Object.freeze({ base, count: 1, bytes: 1, stride: 1 });
export const AUDIO_WORK_FIELDS = Object.freeze({
  music: word(0x1cde),
  loadedSet: word(0x1ce0),
  voiceMask: word(0x1ce2),
  commandToken: byte(0x1ce4),
  modeByte: byte(0x1ce5),
  pairPending: byte(0x1ce6),
  pairFirstByte: byte(0x1ce7),
});
const owner = workOwner(AUDIO_WORK_FIELDS, { resident: true });
export const audioWork = owner.table,
  detachAudioWork = owner.detach,
  audioWorkByte = owner.byte,
  setAudioWorkByte = owner.setByte;
