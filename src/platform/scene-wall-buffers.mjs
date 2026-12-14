// Wall presentation triples share one live array between scene building, object
// occlusion and the interned stack end's odd back link. Geometry and wall heights
// remain game state. Out-of-table reads retain the original bank-7F overlap.
import { WALL_TILES, TILE_STACK_HEADS, WRAM } from '../data/wram.mjs';
import { wordBuffers } from './word-buffers.mjs';

const WORD_BYTES = 2;
export const SCENE_WALL_FIELDS = Object.freeze({
  wallTiles: Object.freeze({
    count: (TILE_STACK_HEADS - WALL_TILES) / WORD_BYTES,
    bytes: WORD_BYTES,
  }),
});
export const SCENE_WALL_LAYOUT = Object.freeze({ wallTiles: WALL_TILES - WRAM });
const owner = wordBuffers(SCENE_WALL_FIELDS, SCENE_WALL_LAYOUT);
export const sceneWalls = owner.table,
  detachSceneWalls = owner.detach;
export const SCENE_WALL_OWNER = Object.freeze({ name: 'sceneWalls', ...owner });
