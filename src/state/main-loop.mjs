// Main-loop timer, zone workspace and shared notice/window/sound arguments.
// Zone positions are captured by the caller; list/count aliases stay live.
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { noticeState } from './notices.mjs';
import { windowManagerState } from './windows.mjs';
import { hitState } from './hits.mjs';
// The zone search words at direct page 0E to 1B: the scratch slots at 0E and 1A and
// three object work words between them (shared with the room start words).
const ZONE_WORDS = Object.freeze({
  x: (wram) => scratchSlotField(wram, 0x0e),
  y: (wram) => ownedField(wram, objectWork, 'pointerOffset'),
  height: (wram) => ownedField(wram, objectWork, 'tileCount'),
  listIndex: (wram) => ownedField(wram, objectWork, 'slotChange'),
  count: (wram) => scratchSlotField(wram, 0x1a),
});
const states = new WeakMap();
export function mainLoopState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = {
    room: roomTransitionState(mem.wram),
    notices: noticeState(mem.wram),
    windows: windowManagerState(mem.wram),
    sound: hitState(mem.wram).sound,
    timer: Object.defineProperties(
      {},
      {
        hours: ownedField(mem.wram, sceneRoomState, 'timer'),
        frames: ownedField(mem.wram, sceneRoomState, 'timerFrames'),
      },
    ),
    zone: Object.defineProperties(
      {},
      Object.fromEntries(Object.entries(ZONE_WORDS).map(([name, word]) => [name, word(mem.wram)])),
    ),
  };
  states.set(mem, state);
  return state;
}
