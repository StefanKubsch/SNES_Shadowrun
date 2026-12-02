// Main-loop timer, zone workspace and shared notice/window/sound arguments.
// Zone positions are captured by the caller; list/count aliases stay live.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { roomTransitionState } from './room-transition.mjs';
import { noticeState } from './notices.mjs';
import { windowManagerState } from './windows.mjs';
import { hitState } from './hits.mjs';
const ZONE_FIELDS = { x: 0x0e, y: 0x11, height: 0x14, listIndex: 0x17, count: 0x1a };
const states = new WeakMap();
export function mainLoopState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = {
    room: roomTransitionState(mem.wram),
    notices: noticeState(mem),
    windows: windowManagerState(mem),
    sound: hitState(mem).sound,
    timer: Object.defineProperties(
      {},
      {
        hours: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'timer'),
        frames: stateField(mem, SCENE_ROOM_FIELDS, sceneRoomState, 'timerFrames'),
      },
    ),
    zone: Object.defineProperties(
      {},
      Object.fromEntries(
        Object.entries(ZONE_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
    ),
  };
  states.set(mem, state);
  return state;
}
