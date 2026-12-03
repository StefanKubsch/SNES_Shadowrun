// Script requests share the transition owner's room, scene and loop flags.
import { roomTransitionState, TRANSITION_REQUESTS } from '../state/room-transition.mjs';
import { playerControlState } from '../state/player-control.mjs';
import { hitState } from '../state/hits.mjs';
import { partyState } from '../state/party.mjs';
import { dialogState } from '../state/dialog.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
// 80:CC97: enter the room without a scene sequence.
export function requestRoomChange(mem, room) {
  roomTransitionState(mem.wram).room = room;
  roomTransitionState(mem.wram).request = TRANSITION_REQUESTS.roomOnly;
}
// 80:CC33: play the scene sequence with its argument, then enter the room.
export function requestScene(mem, scene, argument, room) {
  roomTransitionState(mem.wram).request = scene;
  roomTransitionState(mem.wram).argument = argument;
  roomTransitionState(mem.wram).room = room;
}
// 80:D016: reload the current room.
export function requestRoomReload(mem) {
  roomTransitionState(mem.wram).reload = WORD_MASK;
}
// 80:D9A0: leave the main loop.
export function requestMainLoopExit(mem) {
  roomTransitionState(mem.wram).exit = WORD_MASK;
}
// 80:CDCF: end the running dialog or menu.
export function endDialog(mem) {
  dialogState(mem).endWord = WORD_MASK;
}
// 80:DE7E: reset the player control for a scene change.
export function resetPlayerControl(mem) {
  partyState(mem).leaderOnly = 0;
  const player = playerControlState(mem);
  player.idle = WORD_MASK;
  player.aimingWeapon = 0;
  player.aimingSpell = 0;
  hitState(mem.wram).frames = 0;
  player.glove.scriptChoice = 0;
}
