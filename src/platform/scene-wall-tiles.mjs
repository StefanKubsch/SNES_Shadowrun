// Wall presentation triples (81:940A). The game selects the wall cell and layer
// position; the platform decodes its stack and common flip. Keep reads after
// interning live: the audit observer and shared pending words can change them.
import { TILE_FLIP_BITS, TILE_NAME_MASK } from '../constants/ppu.mjs';

const LAST_WALL_TILE = 4;
export function writeSceneWallCell(wram, state, tiles, cell, tile, intern) {
  if (!tile) {
    state.walls.tiles.write(cell, tile);
    return;
  }
  state.walls.tiles.write(cell, tile & (TILE_FLIP_BITS | TILE_NAME_MASK));
  const flip = tile & TILE_FLIP_BITS;
  state.draw.flip = flip;
  const stack = (tile & TILE_NAME_MASK) << 1,
    second = tiles.entry(stack).second;
  if (second) {
    tiles.first = second ^ flip;
    const third = tiles.entry(stack).third;
    tiles.second = third ? third ^ flip : 0;
    state.walls.tiles.write(cell + 2, intern(wram));
    const next = tiles.second;
    if (next) {
      tiles.first = next;
      tiles.second = 0;
      state.walls.tiles.write(cell + LAST_WALL_TILE, intern(wram));
    }
  }
}
