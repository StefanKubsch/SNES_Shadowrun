import { resetFormationTrail } from './formation-trail.mjs';
import {
  roomTransitionState,
  ROOM_CAMERA_LIMITS,
  EMPTY_ROOM_FIGHT_LIST,
} from '../state/room-transition.mjs';
// Enter a room, place its actors/camera and restore the game screen.
// Loaded headers and lists keep diagnostic cursors at their compatibility boundary.
import { tasksOf } from '../script/task-api.mjs';
import { waitForCounterWord } from '../system/frame-wait.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { setMusicMode } from '../apu/music-mode.mjs';
import { APU_COMMAND_VOLUME_TARGET } from '../constants/sound-commands.mjs';
import { resetObjectSlots } from './game-screen.mjs';
import { resetFixedColour } from '../platform/fixed-colour.mjs';
import { createGroupSequence, placeRoomActorsSequence } from './room-actors.mjs';
import { clampToCameraBox } from './camera-box.mjs';
import { buildCollisionGrid } from './collision-grid.mjs';
import { uploadSceneTilesSequence } from '../platform/scene-tiles.mjs';
import { updateTileBuffers } from './camera-scroll.mjs';
import { uploadMapEdges } from '../platform/map-edges.mjs';
import { loadSceneSequence } from './scene-load.mjs';
import { drawWindowListSequence } from './window-list.mjs';
import { putGloveAwaySequence, releaseNoticeWindowsSequence } from './window-release.mjs';
import { roomEntryContent, roomEntryHeader, roomHeaderContent } from '../content/room-entry.mjs';
import { setGameScreenOff } from '../platform/display.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { nextRoomListCursor } from '../content/room-lists.mjs';
import { roomCameraBox } from '../content/camera-bounds.mjs';

const NONE = WORD_MASK;
// Brightness fades of 81:B0AC: speed -2 (out) and +2 (in); a step every |speed| + 8
// frames.
const FADE_OUT = 0xfffe,
  FADE_IN = 2,
  FADE_FRAMES_BASE = 8;
// The room's music byte FF: none (the music before a fight comes back instead).
const NO_ROOM_MUSIC = BYTE_MASK;
// 80:A464: the camera starts at ((0488 - x - y) / 2) * 4 and (0100 + y - x) * 4, its
// Y raised by 0100 minus four times the start height.
const CAMERA_ROW_BASE = 0x488,
  CAMERA_COLUMN_BASE = 0x100,
  CAMERA_HEIGHT_BASE = 0x100,
  CAMERA_SHIFT = 2;
// Lists carry six limit words, an optional data word, or three point words.
const ZONE_BYTES = 14,
  POINT_BYTES = 6;

// The header's bank (80:A44D): bit 15 of the header word selects the second room
// bank; the header, the camera box and the room lists all lie in it.
function setRoomBanks(wram, bank) {
  const state = roomTransitionState(wram);
  state.header.bank = bank;
  state.cameraBoxBank = bank;
  state.scriptList.bank = bank;
  state.actorsEnd.bank = bank;
  state.points.bank = bank;
  state.sight.bank = bank;
}
// Start a brightness fade at speed (negative: out) (81:B0AC).
function startBrightnessFade(wram, speed) {
  const state = roomTransitionState(wram);
  state.fade = speed;
  const frames = speed & WORD_SIGN ? -speed & WORD_MASK : speed;
  state.fadeFrames = frames + FADE_FRAMES_BASE;
}
// Stop the fade and turn the screen off (81:B0BD).
export function forceBlank(wram) {
  const state = roomTransitionState(wram);
  state.fade = 0;
  setGameScreenOff(wram);
}
// No fighters, no removal, nothing unread, no harmless hits (80:8511).
function resetFightList(wram) {
  const state = roomTransitionState(wram);
  state.fightIndex = EMPTY_ROOM_FIGHT_LIST;
  state.firstRemoval = 0;
  state.fightUnread = 0;
  state.harmlessHits = 0;
}
// The music byte of the room header, or with FF the music before the fight.
function roomMusic(mem, wram) {
  const state = roomTransitionState(wram);
  const music = roomHeaderContent(mem, state.header.address).music;
  return music === NO_ROOM_MUSIC ? state.fightMusic : music;
}
// Keep the music only when the option allows it, no fight runs and the room has the
// same music or none.
function keepsMusic(mem, wram) {
  const state = roomTransitionState(wram);
  if (!state.restoreMusic) return false;
  if (!(state.fightIndex & WORD_SIGN)) return false;
  const music = roomHeaderContent(mem, state.header.address).music;
  return music === NO_ROOM_MUSIC || music === state.currentMusic;
}
// The room lists after the script list: the exit list and the point list follow the
// boxes, the sight list follows the points.
export function findRoomLists(mem, wram) {
  const state = roomTransitionState(wram);
  for (const [from, bytes, to] of [
    [state.scriptList, ZONE_BYTES, state.points],
    [state.points, ZONE_BYTES, state.points],
    [state.points, POINT_BYTES, state.sight],
  ])
    to.offset = nextRoomListCursor(mem, from.address, bytes);
}
// The camera at the start position (80:A464), clamped by the camera box (81:8A05)
// and the camera limits.
function placeCameraAtStart(mem, wram) {
  const state = roomTransitionState(wram);
  const x = state.startX,
    y = state.startY,
    // SEC, SBC x, SBC y: a borrow of the first subtraction takes one more.
    first = CAMERA_ROW_BASE - x,
    row = (first - y - (first < 0 ? 1 : 0)) & WORD_MASK,
    cameraY = ((row >>> 1) << CAMERA_SHIFT) & WORD_MASK,
    cameraX = ((CAMERA_COLUMN_BASE + y - x) << CAMERA_SHIFT) & WORD_MASK;
  state.camera.y = cameraY;
  state.camera.x = cameraX;
  state.camera.projectedX = cameraX;
  state.camera.projectedY = cameraY;
  clampToCameraBox(mem, wram);
  const height = (state.startHeight << CAMERA_SHIFT) & WORD_MASK;
  state.startHeight = height;
  state.camera.projectedY =
    (((state.camera.projectedY + CAMERA_HEIGHT_BASE) & WORD_MASK) - height) & WORD_MASK;
  for (const [axis, value] of [
    ['x', state.camera.projectedX],
    ['y', state.camera.projectedY],
  ]) {
    state.camera[axis] = value & WORD_SIGN ? 0 : Math.min(value, ROOM_CAMERA_LIMITS[axis]);
  }
}

// 81:8BD9: the camera jumps by 0400 in x (back when it is at 0400 or more), then
// scrolls there in 32 steps of 20 with the camera box off and the map uploads held
// back once more; each step fills the tile buffers (81:8A91) and sends the map edges
// and the scroll (81:8954), both lifted in camera-scroll.mjs. The camera box and
// step count are locals; the counter wait composes directly without a CPU frame.
const CAMERA_JUMP = 0x400,
  CAMERA_JUMP_STEP = 0x20,
  CAMERA_JUMP_STEPS = 0x20;
function* jumpCameraSequence(h, events) {
  const { wram, video } = sceneRuntime(h),
    state = roomTransitionState(wram);
  let boxHigh;
  yield () => {
    forceBlank(wram);
  };
  yield* waitForCounterWord(h, events);
  yield () => {
    state.mapUploadHeld = state.mapUploadHeld - 1;
    boxHigh = state.cameraBoxHigh;
    state.cameraBoxHigh = 0;
    state.camera.speedY = 0;
    const x = state.camera.x,
      back = x >= CAMERA_JUMP;
    state.camera.x = back ? x - CAMERA_JUMP : x + CAMERA_JUMP;
    state.camera.speedX = back ? CAMERA_JUMP_STEP : -CAMERA_JUMP_STEP;
  };
  for (let step = CAMERA_JUMP_STEPS; step > 0; step--) {
    yield () => {
      updateTileBuffers(wram);
      uploadMapEdges(wram, video);
    };
  }
  yield () => {
    state.camera.speedX = 0;
    state.cameraBoxHigh = boxHigh;
    state.mapUploadHeld = state.mapUploadHeld + 1;
  };
}

// The music stop (81:EF94): no music, the volume target 0.
function stopMusic(m) {
  const state = roomTransitionState(m.wram);
  state.currentMusic = NONE;
  m.sound(APU_COMMAND_VOLUME_TARGET, 0);
}

// Enter room (80:A4BF) through loaded content and the live frame services.
// Scene selection and the entrance record remain local to this transition.
export function* enterRoomSequence(h, events, room) {
  const m = sceneRuntime(h),
    { mem, wram, video } = m,
    state = roomTransitionState(wram);
  let entry;
  yield () => {
    state.room = room;
    entry = roomEntryContent(mem, room);
    const header = roomEntryHeader(mem, room);
    setRoomBanks(wram, header >>> WORD_BITS);
    state.header.offset = header & WORD_MASK;
    startBrightnessFade(wram, FADE_OUT);
  };
  yield* putGloveAwaySequence(h, events);
  yield () => tasksOf(h.a).reset();
  if (!keepsMusic(mem, wram)) yield () => stopMusic(m);
  let scene;
  yield () => {
    state.cameraBox = roomCameraBox(mem, state.header.address);
    scene = roomHeaderContent(mem, state.header.address).scene;
  };
  yield* loadSceneSequence(h, scene);
  yield () => forceBlank(wram);
  yield* waitForCounterWord(h, events);
  yield () => resetFixedColour(m);
  yield* releaseNoticeWindowsSequence(h, events);
  yield () => {
    resetObjectSlots(wram, video);
    state.startDirection = entry.direction;
    state.startX = entry.x;
    state.startY = entry.y;
    state.startHeight = entry.height;
  };
  // Create the party and room actors through their shared creation and turning paths.
  yield* createGroupSequence(h);
  yield* placeRoomActorsSequence(h);
  yield () => placeCameraAtStart(mem, wram);
  yield* uploadSceneTilesSequence(mem, video);
  yield () => (state.paletteUpload = state.paletteUpload + 1);
  yield* jumpCameraSequence(h, events);
  // Without the option the music mode 0 starts; with it the room's music, only when
  // none plays.
  const restore = state.restoreMusic;
  if (!restore || state.currentMusic === NONE) {
    const mode = () => (restore ? roomMusic(mem, wram) : 0);
    yield () => setMusicMode(mem, m.port, mode());
  }
  yield () => buildCollisionGrid(mem, wram);
  yield () => {
    resetFightList(wram);
    findRoomLists(mem, wram);
    resetFormationTrail(mem);
    state.dialogWindow = 0;
  };
  yield* drawWindowListSequence(h, events);
  yield () => {
    state.dialogWindow = NONE;
    startBrightnessFade(wram, FADE_IN);
  };
}
