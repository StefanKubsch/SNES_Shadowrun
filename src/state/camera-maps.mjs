// Camera and tile map storage, detached once for the normal live loop.
// Frontend fonts, palettes, intro maps and menu maps alias these same fields.
// Wall data and shape construction remain part of the later scene subsystem.
import { STATE_LAYOUT } from './state-layout.mjs';
import { SCENE_LAYER_BYTES, TILE_STACK_LAST, TILE_STACK_HEAD_LAST } from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';

const words = (count = 1) => Object.freeze({ count, bytes: 2 });
export const CAMERA_MAP_FIELDS = Object.freeze({
  x: words(),
  y: words(),
  speedX: words(),
  speedY: words(),
  box: Object.freeze({ count: 3, bytes: 1 }),
  columnPending: words(),
  rowPending: words(),
  uploadHeld: words(),
  columnTile: words(),
  rowTile: words(),
  layerHigh: words(SCENE_LAYER_BYTES / 2),
  layerLow: words(SCENE_LAYER_BYTES / 2),
  stackFirst: words((TILE_STACK_LAST + 2) / 2),
  stackSecond: words((TILE_STACK_LAST + 2) / 2),
  stackThird: words((TILE_STACK_LAST + 2) / 2),
  stackNext: words((TILE_STACK_LAST + 2) / 2),
  stackPrevious: words((TILE_STACK_LAST + 2) / 2),
  stackUses: words((TILE_STACK_LAST + 2) / 2),
  stackFree: words((TILE_STACK_LAST + 2) / 2),
  stackHeads: words((TILE_STACK_HEAD_LAST + 2) / 2),
});
const owner = workOwner(CAMERA_MAP_FIELDS, STATE_LAYOUT.cameraMaps);
export const cameraMaps = owner.table,
  detachCameraMaps = owner.detach,
  cameraMapByte = owner.byte,
  setCameraMapByte = owner.setByte;
