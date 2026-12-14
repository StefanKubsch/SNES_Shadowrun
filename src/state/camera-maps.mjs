// Camera state, detached once for the normal live loop.
// Shared scene and frontend layer words live in platform/scene-map-buffers.mjs.
// Tile stack lists live in platform/scene-stack-buffers.mjs.
import { STATE_LAYOUT } from './state-layout.mjs';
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
});
const owner = workOwner(CAMERA_MAP_FIELDS, STATE_LAYOUT.cameraMaps);
export const cameraMaps = owner.table,
  detachCameraMaps = owner.detach,
  cameraMapByte = owner.byte,
  setCameraMapByte = owner.setByte;
