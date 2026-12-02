// The audio transport's work state (7E:1CDE to 1CE7): the current music mode, the
// cached sound set and voice mask, the command/acknowledgement token, the mode-list
// byte and the buffered byte pair. Only the sound services write them; other callers
// still reach the bytes through the byte boundary, which routes them here.
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';

const word = (base) => Object.freeze({ base, count: 1, bytes: 2, stride: 2 }),
  byte = (base) => Object.freeze({ base, count: 1, bytes: 1, stride: 1 });
export const AUDIO_WORK_FIELDS = Object.freeze({
  music: word(W.MUSIC),
  loadedSet: word(W.SOUND_LOADED_SET),
  voiceMask: word(W.SOUND_VOICE_MASK),
  commandToken: byte(W.APU_COMMAND_TOKEN),
  modeByte: byte(W.MUSIC_MODE_BYTE),
  pairPending: byte(W.APU_PAIR_PENDING),
  pairFirstByte: byte(W.APU_PAIR_FIRST_BYTE),
});
const owner = workOwner(AUDIO_WORK_FIELDS);
export const audioWork = owner.table,
  detachAudioWork = owner.detach,
  audioWorkByte = owner.byte,
  setAudioWorkByte = owner.setByte;
