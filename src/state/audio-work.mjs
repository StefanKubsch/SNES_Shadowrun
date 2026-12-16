// The audio work state (7E:1CDE to 1CE5): the current music mode, the cached sound set
// and voice mask and the mode-list byte; and the sound set index (DP 8C/8D). The port
// transport's token, buffered byte pair and directory bank left with the port
// (docs/READABLE-GAME.md, part B rule 2).
// Only the sound services write them; other callers still reach the bytes through
// the byte boundary, which routes them here.
import { STATE_LAYOUT } from './state-layout.mjs';
import { workOwner } from './work-owner.mjs';

const word = () => Object.freeze({ count: 1, bytes: 2, stride: 2 }),
  byte = () => Object.freeze({ count: 1, bytes: 1, stride: 1 });
export const AUDIO_WORK_FIELDS = Object.freeze({
  // The loaded sound set's index from 1 (direct page 8C), set when a set loads and read
  // at later sample loads (step 266).
  directoryOffset: word(),
  music: word(),
  loadedSet: word(),
  voiceMask: word(),
  modeByte: byte(),
});
const owner = workOwner(AUDIO_WORK_FIELDS, STATE_LAYOUT.audio);
export const audioWork = owner.table,
  detachAudioWork = owner.detach,
  audioWorkByte = owner.byte,
  setAudioWorkByte = owner.setByte;
