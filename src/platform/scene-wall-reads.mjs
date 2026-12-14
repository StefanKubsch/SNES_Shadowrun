// Object occlusion retains live wall reads, including original-index overlaps.
// Keep byte-boundary reads outside the owner module to avoid a registry cycle.
import { SCENE_WALL_FIELDS, SCENE_WALL_LAYOUT, sceneWalls } from './scene-wall-buffers.mjs';
import { readStateWord } from '../state/objects.mjs';
import { taskStop } from '../system/task-stop.mjs';
const WORD_BYTES = 2;

export function readSceneWallTile(wram, offset) {
  const index = offset / WORD_BYTES;
  if (Number.isInteger(index) && index >= 0 && index < SCENE_WALL_FIELDS.wallTiles.count)
    return sceneWalls(wram).wallTiles[index];
  const at = SCENE_WALL_LAYOUT.wallTiles + offset;
  if (at + 1 >= wram.length) taskStop('state_index_open', { name: 'wallTiles', index: offset });
  return readStateWord(wram, at);
}
