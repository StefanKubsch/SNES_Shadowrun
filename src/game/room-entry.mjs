import { resetFormationTrail } from './formation-trail.mjs';
import {
  roomTransitionState,
  ROOM_CAMERA_LIMITS,
  EMPTY_ROOM_FIGHT_LIST,
} from '../state/room-transition.mjs';
// Enter a room, place its actors/camera and restore the game screen. Encoded room
// headers and lists remain content bridges; upload and fade protocols are unchanged.
import { tasksOf } from '../script/task-api.mjs';
import { waitForCounterWord } from '../system/frame-wait.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { setMusicMode } from '../apu/music-mode.mjs';
import { APU_COMMAND_VOLUME_TARGET } from '../constants/sound-commands.mjs';
import { resetObjectSlots } from './game-screen.mjs';
import { resetFixedColour } from './fixed-colour.mjs';
import { createGroupSequence, placeRoomActorsSequence } from './room-actors.mjs';
import { clampToCameraBox } from './camera-box.mjs';
import { buildCollisionGrid } from './collision-grid.mjs';
import { uploadSceneTilesSequence } from './scene-tiles.mjs';
import { updateTileBuffers, uploadMapEdges } from './camera-scroll.mjs';
import { loadSceneSequence } from './scene-load.mjs';
import { drawWindowListSequence } from './window-list.mjs';
import { putGloveAwaySequence, releaseNoticeWindowsSequence } from './window-release.mjs';
import {
  ROOM_BANK,
  ROOM_ENTRY_DIRECTION,
  ROOM_ENTRY_POSITION,
  ROOM_HEADER_CAMERA,
  ROOM_HEADER_MUSIC,
  ROOM_TABLE,
} from '../data/rooms.mjs';
import { INIDISP_FORCED_BLANK } from '../constants/ppu.mjs';
import { LOROM_OFFSET } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const NONE = WORD_MASK,
  LONG_MASK = 0xffffff;
// A room table entry is nine bytes; the original forms room * 9 as room * 8 + room
// with the carry of the last shift (bit 13 of the room).
const ENTRY_SHIFT = 3,
  ENTRY_CARRY_BIT = 13;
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
// The room lists after the script list: boxes with a data word (14 bytes) and points
// (6 bytes); a list is skipped as its count byte plus count * (2 << shifts) - count * 2.
const BOX_DATA_SHIFTS = 3,
  POINT_SHIFTS = 2;
const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// The header's bank (80:A44D): bit 15 of the header word selects the second room
// bank; the header, the camera box and the room lists all lie in it.
function setRoomBanks(wram, header) {
  const state = roomTransitionState(wram),
    bank = ROOM_BANK + (header >>> (WORD_BITS - 1));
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
// Stop the fade and blank the screen (81:B0BD).
export function forceBlank(wram) {
  const state = roomTransitionState(wram);
  state.fade = 0;
  state.brightness = INIDISP_FORCED_BLANK;
}
// No fighters, no removal, nothing unread, no harmless hits (80:8511).
function resetFightList(wram) {
  const state = roomTransitionState(wram);
  state.fightIndex = EMPTY_ROOM_FIGHT_LIST;
  state.firstRemoval = 0;
  state.fightUnread = 0;
  state.harmlessHits = 0;
}
// The word at offset of the room header, read through its direct page pointer.
const headerWord = (mem, wram, offset) =>
  readWord(mem, roomTransitionState(wram).header.address + offset);
// The music byte of the room header, or with FF the music before the fight.
function roomMusic(mem, wram) {
  const state = roomTransitionState(wram);
  const music = headerWord(mem, wram, ROOM_HEADER_MUSIC) & BYTE_MASK;
  return music === NO_ROOM_MUSIC ? state.fightMusic : music;
}
// Keep the music only when the option allows it, no fight runs and the room has the
// same music or none.
function keepsMusic(mem, wram) {
  const state = roomTransitionState(wram);
  if (!state.restoreMusic) return false;
  if (!(state.fightIndex & WORD_SIGN)) return false;
  const music = headerWord(mem, wram, ROOM_HEADER_MUSIC) & BYTE_MASK;
  return music === NO_ROOM_MUSIC || music === state.currentMusic;
}
// The room lists after the script list: the exit list and the point list follow the
// boxes, the sight list follows the points.
function findRoomLists(mem, wram) {
  const state = roomTransitionState(wram);
  for (const [from, shifts, to] of [
    [state.scriptList, BOX_DATA_SHIFTS, state.points],
    [state.points, BOX_DATA_SHIFTS, state.points],
    [state.points, POINT_SHIFTS, state.sight],
  ]) {
    const twice = (mem.read8(from.address) << 1) & WORD_MASK,
      bytes = ((twice << shifts) - twice) & WORD_MASK;
    to.offset = from.offset + bytes + 1;
  }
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

// Enter room (80:A4BF), composed directly for the live frame model. Game state only
// (user decision 2026-11-17): no callee reads a register on entry, so the scene in A
// and the table offset the original keeps in X and on the stack (PHX, PLX) are locals.
export function* enterRoomSequence(h, events, room) {
  const m = sceneRuntime(h),
    { mem, wram, video } = m,
    state = roomTransitionState(wram);
  let entry;
  yield () => {
    state.room = room;
    entry = ((room << ENTRY_SHIFT) + room + ((room >>> ENTRY_CARRY_BIT) & 1)) & WORD_MASK;
    const header = readWord(mem, ROOM_TABLE + entry);
    setRoomBanks(wram, header);
    state.header.offset = header | LOROM_OFFSET;
    startBrightnessFade(wram, FADE_OUT);
  };
  yield* putGloveAwaySequence(h, events);
  yield () => tasksOf(h.a).reset();
  if (!keepsMusic(mem, wram)) yield () => stopMusic(m);
  let scene;
  yield () => {
    state.cameraBox = headerWord(mem, wram, ROOM_HEADER_CAMERA) - 1;
    scene = headerWord(mem, wram, 0) & BYTE_MASK;
  };
  yield* loadSceneSequence(h, scene);
  yield () => forceBlank(wram);
  yield* waitForCounterWord(h, events);
  yield () => resetFixedColour(m);
  yield* releaseNoticeWindowsSequence(h, events);
  yield () => {
    resetObjectSlots(wram, video);
    state.startDirection = mem.read8(ROOM_TABLE + ROOM_ENTRY_DIRECTION + entry);
    ['startX', 'startY', 'startHeight'].forEach((name, n) => {
      state[name] = readWord(mem, ROOM_TABLE + ROOM_ENTRY_POSITION + 2 * n + entry);
    });
  };
  // The group and the actors call the object creation (object-create.mjs) and the
  // group the turn (object-turn.mjs). The return words of the original's JSRs to them
  // lie only in free stack bytes and are not reproduced (game state only, user decision
  // 2026-11-17).
  yield* createGroupSequence(h);
  yield* placeRoomActorsSequence(h);
  yield () => placeCameraAtStart(mem, wram);
  yield* uploadSceneTilesSequence(h);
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
