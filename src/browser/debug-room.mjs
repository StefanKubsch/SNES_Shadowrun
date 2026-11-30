// The matchbox's hidden "Open" action saves the current room before entering the
// debug room. Its invisible exit returns to that saved entry (docs/TCRF-NOTES.md).
// The shortcut runs only while Jake is freely controlled with no pending scene.
import { roomTransitionState, TRANSITION_REQUESTS } from '../state/room-transition.mjs';
import { savedScriptVariables } from '../state/saved-script-variables.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

export const DEBUG_ROOM_EVENT = 'debug-room-warp',
  DEBUG_ROOM_ENTRY = 0xd2;
export function debugRoomReachable(game) {
  const wram = game.memory.wram;
  return (
    game.controlNmi >= 0 &&
    game.nmis - game.controlNmi <= 1 &&
    !game.choosing &&
    roomTransitionState(wram).request === TRANSITION_REQUESTS.none
  );
}
export function warpToDebugRoom(wram) {
  const room = roomTransitionState(wram);
  savedScriptVariables(workspaceMemory(wram)).debugReturnRoom = room.room;
  room.room = DEBUG_ROOM_ENTRY;
  room.request = TRANSITION_REQUESTS.roomOnly;
}
// Recordings from the first version of the button (2026-11-01) hold 'debug-room': it only
// unlocked the matchbox's "Open" action.
export const DEBUG_ROOM_UNLOCK_EVENT = 'debug-room';
export function unlockDebugRoom(wram) {
  savedScriptVariables(workspaceMemory(wram)).debugRoomUnlocked = WORD_MASK;
}
