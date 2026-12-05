// The audio transport's work state (7E:1CDE to 1CE7): the current music mode, the
// cached sound set and voice mask, the command/acknowledgement token, the mode-list
// byte and the buffered byte pair; and the sound directory pointer (DP 8C to 8E).
// Only the sound services write them; other callers still reach the bytes through
// the byte boundary, which routes them here.
import { STATE_LAYOUT } from './state-layout.mjs';
import { workOwner } from './work-owner.mjs';

const word = () => Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  byte = () => Object.freeze({ count: 1, bytes: 1, stride: 1 });
export const AUDIO_WORK_FIELDS = Object.freeze({
  // The sound directory's long pointer (direct page 8C to 8E), set when a directory
  // loads and read at later sample loads (step 266).
  directoryOffset: word(),
  directoryBank: byte(),
  music: word(),
  loadedSet: word(),
  voiceMask: word(),
  commandToken: byte(),
  modeByte: byte(),
  pairPending: byte(),
  pairFirstByte: byte(),
});
const owner = workOwner(AUDIO_WORK_FIELDS, STATE_LAYOUT.audio);
export const audioWork = owner.table,
  detachAudioWork = owner.detach,
  audioWorkByte = owner.byte,
  setAudioWorkByte = owner.setByte;
