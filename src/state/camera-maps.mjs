// Camera and tile map storage, detached once for the normal live loop.
// Frontend fonts, palettes, intro maps and menu maps alias these same fields.
// Wall data and shape construction remain part of the later scene subsystem.
import {
  CAMERA_X,
  CAMERA_Y,
  CAMERA_SPEED_X,
  CAMERA_SPEED_Y,
  CAMERA_BOX,
  MAP_COLUMN_UPLOAD,
  MAP_ROW_UPLOAD,
  MAP_UPLOAD_HELD,
  MAP_COLUMN_VRAM_BG1,
  MAP_COLUMN_VRAM_BG2,
  MAP_ROW_VRAM_BG1,
  MAP_ROW_VRAM_BG2,
  MAP_COLUMN_BG1,
  MAP_COLUMN_BG2,
  MAP_ROW_BG1,
  MAP_ROW_BG2,
  MAP_LINE_BYTES,
  SCENE_LAYER_HIGH,
  SCENE_LAYER_LOW,
  SCENE_LAYER_BYTES,
  TILE_STACK_FIRST,
  TILE_STACK_SECOND,
  TILE_STACK_THIRD,
  TILE_STACK_NEXT,
  TILE_STACK_PREVIOUS,
  TILE_STACK_USES,
  TILE_STACK_FREE,
  TILE_STACK_LAST,
  TILE_STACK_HEADS,
  TILE_STACK_HEAD_LAST,
  PROLOGUE_TILEMAP,
  INTRO_MAP,
  INTRO_WINDOW_HDMA,
  WRAM,
} from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const words = (base, count = 1) => Object.freeze({ base, count, bytes: 2 });
export const CAMERA_MAP_FIELDS = Object.freeze({
  x: words(CAMERA_X),
  y: words(CAMERA_Y),
  speedX: words(CAMERA_SPEED_X),
  speedY: words(CAMERA_SPEED_Y),
  box: Object.freeze({ base: CAMERA_BOX, count: 3, bytes: 1 }),
  columnPending: words(MAP_COLUMN_UPLOAD),
  rowPending: words(MAP_ROW_UPLOAD),
  uploadHeld: words(MAP_UPLOAD_HELD),
  columnVramBg1: words(MAP_COLUMN_VRAM_BG1),
  columnVramBg2: words(MAP_COLUMN_VRAM_BG2),
  rowVramBg1: words(MAP_ROW_VRAM_BG1),
  rowVramBg2: words(MAP_ROW_VRAM_BG2),
  columnBg1: words(MAP_COLUMN_BG1, MAP_LINE_BYTES / 2),
  columnBg2: words(MAP_COLUMN_BG2, MAP_LINE_BYTES / 2),
  rowBg1: words(MAP_ROW_BG1, MAP_LINE_BYTES / 2),
  rowBg2: words(MAP_ROW_BG2, MAP_LINE_BYTES / 2),
  layerHigh: words(SCENE_LAYER_HIGH, SCENE_LAYER_BYTES / 2),
  layerLow: words(SCENE_LAYER_LOW, SCENE_LAYER_BYTES / 2),
  stackFirst: words(TILE_STACK_FIRST, (TILE_STACK_LAST + 2) / 2),
  stackSecond: words(TILE_STACK_SECOND, (TILE_STACK_LAST + 2) / 2),
  stackThird: words(TILE_STACK_THIRD, (TILE_STACK_LAST + 2) / 2),
  stackNext: words(TILE_STACK_NEXT, (TILE_STACK_LAST + 2) / 2),
  stackPrevious: words(TILE_STACK_PREVIOUS, (TILE_STACK_LAST + 2) / 2),
  stackUses: words(TILE_STACK_USES, (TILE_STACK_LAST + 2) / 2),
  stackFree: words(TILE_STACK_FREE, (TILE_STACK_LAST + 2) / 2),
  stackHeads: words(TILE_STACK_HEADS - 0x7e0000, (TILE_STACK_HEAD_LAST + 2) / 2),
});
const owner = workOwner(CAMERA_MAP_FIELDS);
export const cameraMaps = owner.table,
  detachCameraMaps = owner.detach,
  cameraMapByte = owner.byte,
  setCameraMapByte = owner.setByte;

// The title, prologue and intro keep their buffers in the scene layer storage, which a
// room builds only later: the prologue map in the high layer, the intro map and the
// intro window table in the low layer. One owner holds both uses in turn. A buffer
// byte is its layer word's low or high byte; past the layer the task stops.
const FRONTEND_BUFFERS = Object.freeze({
  prologueMap: { layer: 'layerHigh', start: PROLOGUE_TILEMAP - WRAM - SCENE_LAYER_HIGH },
  introMap: { layer: 'layerLow', start: INTRO_MAP - WRAM - SCENE_LAYER_LOW },
  introWindow: { layer: 'layerLow', start: INTRO_WINDOW_HDMA - WRAM - SCENE_LAYER_LOW },
});
function bufferAt(buffer, offset) {
  const { layer, start } = FRONTEND_BUFFERS[buffer],
    at = start + offset;
  if (!Number.isInteger(offset) || offset < 0 || at >= SCENE_LAYER_BYTES)
    taskStop('state_index_open', { name: buffer, index: offset });
  return { layer, index: at >>> 1, shift: (at & 1) * BYTE_BITS };
}
export function frontendBufferByte(wram, buffer, offset) {
  const { layer, index, shift } = bufferAt(buffer, offset);
  return (owner.table(wram)[layer][index] >>> shift) & BYTE_MASK;
}
export function setFrontendBufferByte(wram, buffer, offset, value) {
  const { layer, index, shift } = bufferAt(buffer, offset),
    words = owner.table(wram)[layer];
  words[index] = (words[index] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
}
export const frontendBufferWord = (wram, buffer, offset) =>
  frontendBufferByte(wram, buffer, offset) |
  (frontendBufferByte(wram, buffer, offset + 1) << BYTE_BITS);
export function setFrontendBufferWord(wram, buffer, offset, value) {
  setFrontendBufferByte(wram, buffer, offset, value);
  setFrontendBufferByte(wram, buffer, offset + 1, value >>> BYTE_BITS);
}
