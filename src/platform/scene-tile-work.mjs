// The encoded composed tile and its quarter cursor are presentation workspace.
// Cache stream bytes remain in collision storage, reused by the subsequent grid.
import { workOwner } from '../state/work-owner.mjs';

const TILE_BYTES = 32;
export const SCENE_TILE_WORK_FIELDS = Object.freeze({
  tileQuarter: Object.freeze({ count: 1, bytes: 2 }),
  tileCompose: Object.freeze({ count: TILE_BYTES, bytes: 1 }),
});
export const SCENE_TILE_WORK_LAYOUT = Object.freeze({
  tileQuarter: 0x0d16,
  tileCompose: 0x0cde,
});
const owner = workOwner(SCENE_TILE_WORK_FIELDS, SCENE_TILE_WORK_LAYOUT);
export const sceneTileWork = owner.table,
  detachSceneTileWork = owner.detach;
export const SCENE_TILE_WORK_OWNER = Object.freeze({ name: 'sceneTileWork', ...owner });
