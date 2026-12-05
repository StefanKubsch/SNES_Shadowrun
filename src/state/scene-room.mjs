// Scene geometry, room transitions, palettes and the shared saved byte store.
// Wall, grid and record spans stop at their adjacent original owners. Overflows
// retain aliases through the shared byte boundary, without new capacity guards.
// Actor records, leader attributes, topics and script variables keep their fixed
// save format; their live storage is independent of the raw compatibility bytes.
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { taskStop } from '../system/task-stop.mjs';
const field = (count = 1, bytes = 2, stride = bytes) => Object.freeze({ count, bytes, stride });
export const SCENE_ROOM_FIELDS = Object.freeze({
  playerObject: field(),
  request: field(),
  argument: field(),
  room: field(),
  storyStage: field(),
  reload: field(),
  exit: field(),
  timer: field(),
  timerFrames: field(),
  enteredObject: field(),
  enteredFlags: field(),
  paletteUpload: field(),
  paletteCount: field(),
  backdrop: field(),
  tileQuarter: field(),
  paletteEnd: field(),
  paletteRequestPointer: field(),
  paletteRequestSlot: field(),
  objectPaletteBytes: field(),
  colourRequest: field(),
  colourPhase: field(),
  saveHeader: field(),
  karma: field(),
  shapeGrid: field(W.SHAPE_GRID_BYTES / 2),
  record: field(W.COLLISION_BOX_OBJECT - W.SCENE_RECORD, 1),
  wallMap: field(W.WALL_MAP_BYTES / 2),
  wallHeights: field((W.WALL_TILES - W.WALL_HEIGHTS) / 2),
  wallTiles: field((W.TILE_STACK_HEADS - W.WALL_TILES) / 2),
  paletteSlots: field((W.SCENE_PALETTE_LAST + 2) / 2),
  paletteList: field((W.SCENE_PALETTE_UPLOAD - W.SCENE_PALETTE_LIST) / 2),
  tileCompose: field(W.SCENE_PALETTE_LIST - W.TILE_COMPOSE, 1),
  occlusionMasks: field((W.OCCLUSION_TILES - W.OCCLUSION_MASKS) / 2),
  occlusionTiles: field((W.ENTERED_OBJECT - W.OCCLUSION_TILES) / 2),
  paletteStep: field(2),
  paletteProgress: field(2),
  paletteDirection: field(2),
  paletteBytes: field(2),
  paletteTable: field(2),
  cycleCount: field(2),
  paletteIndex: field(2),
  objectPaletteList: field((W.PALETTE_SLOTS - W.PALETTE_UPLOAD_LIST) / 2),
  objectPaletteSlots: field(W.OBJECT_PALETTE_COUNT),
  actorRecords: field(
    W.SCRIPT_VARIABLES - (W.GROUP_POSITIONS + (W.GROUP_NUMBERS - W.GROUP_OBJECTS)),
    1,
  ),
  scriptVariables: field((W.JAKE_BODY - W.SCRIPT_VARIABLES) / 2),
  leaderRecord: field(W.NUYEN - W.JAKE_BODY, 1),
  funds: field(2),
  leaderFlags: field(W.SELECTED_SPELL_LEVEL_POINTER - W.JAKE_ALTERNATE_PORTRAIT, 1),
  spells: field((W.RUNNER_ARMOUR - W.SPELL_LIST) / 2),
  topics: field(W.TOPIC_FLAGS - W.TOPIC_LIST, 1),
  topicFlags: field(W.OAM_BUFFER - W.TOPIC_FLAGS, 1),
});
const owner = workOwner(SCENE_ROOM_FIELDS, STATE_LAYOUT.sceneRoom);
export const sceneRoomState = owner.table,
  detachSceneRoom = owner.detach,
  sceneRoomByte = owner.byte,
  setSceneRoomByte = owner.setByte;

// The Matrix keeps its IC count text ("FOUND X IC!", the count digit and a space at
// byte 8, the terminator at byte 14) in wall map words A0 to A7; no room is built while
// it runs. The Matrix text queue points at it by its original long address. An odd or
// out-of-text offset stops the task.
export const MATRIX_COUNT_TEXT = Object.freeze({
  firstWord: (W.MATRIX_IC_TEXT_BUFFER - W.WALL_MAP) / 2,
  bytes: W.MATRIX_IC_TEXT_END - W.MATRIX_IC_TEXT_BUFFER + 2,
  countByte: W.MATRIX_IC_TEXT_COUNT - W.MATRIX_IC_TEXT_BUFFER,
});
function countTextIndex(offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= MATRIX_COUNT_TEXT.bytes || offset & 1)
    taskStop('state_index_open', { name: 'matrixCountText', index: offset });
  return MATRIX_COUNT_TEXT.firstWord + offset / 2;
}
export const matrixCountTextWord = (wram, offset) =>
  sceneRoomState(wram).wallMap[countTextIndex(offset)];
export function setMatrixCountTextWord(wram, offset, value) {
  sceneRoomState(wram).wallMap[countTextIndex(offset)] = value;
}

// The start menu keeps its two random sequence words in the first two wall map
// words; no room is built while it runs.
const START_MENU_RANDOM = Object.freeze({ low: 0, high: 1 });
export function startMenuRandomWord(wram, part) {
  const index = START_MENU_RANDOM[part];
  return {
    enumerable: true,
    get: () => sceneRoomState(wram).wallMap[index],
    set(value) {
      sceneRoomState(wram).wallMap[index] = value;
    },
  };
}
