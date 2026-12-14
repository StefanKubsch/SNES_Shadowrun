import { clearSceneTileCache, findSceneTile } from '../platform/scene-tile-cache.mjs';
import { tileStacksState, TILE_STACK_LAYOUT } from '../platform/tile-stack-state.mjs';
import { sceneTileCacheState } from '../state/scene-tile-cache.mjs';
// Compose scene tile stacks through a 64-entry least-recently-used cache.
// A missing four-tile stream loads its fixed 128-byte record. Compatibility
// cache/unpacking publications remain exact until presentation transport retires.
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { copySceneTile, overlaySceneTile } from '../platform/scene-tile-composition.mjs';
import {
  sendEmptySceneTile,
  sendSceneTile,
  startSceneTiles,
} from '../platform/scene-screen-video.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';

const STACK_END = TILE_STACK_LAYOUT.lastOffset + 2;

// Resolve the cache before handing the tile's encoded planes to the platform.
function overlayStackTile(wram, mem, id) {
  const cache = sceneTileCacheState(wram);
  const offset = findSceneTile(wram, mem, id);
  overlaySceneTile(mem, cache, offset, id);
}

// Show the composed scene tiles (81:9AE6), a sequence, one step
// per stack entry.
export function* uploadSceneTilesSequence(h) {
  const { mem, wram, video } = sceneRuntime(h),
    cache = sceneTileCacheState(wram),
    stacks = tileStacksState(wram);
  yield () => {
    clearSceneTileCache(wram);
    startSceneTiles(video);
  };
  for (let x = 0; x !== STACK_END; x = cache.stackOffset + 2) {
    cache.stackOffset = x;
    if (stacks.entry(x).uses & WORD_SIGN) {
      yield () => {
        sendEmptySceneTile(video);
      };
      continue;
    }
    yield () => {
      const first = stacks.entry(x).first,
        offset = findSceneTile(wram, mem, first);
      copySceneTile(mem, cache, offset, first);
      const second = stacks.entry(cache.stackOffset).second;
      if (second) {
        overlayStackTile(wram, mem, second);
        const third = stacks.entry(cache.stackOffset).third;
        if (third) overlayStackTile(wram, mem, third);
      }
      sendSceneTile(video, cache);
    };
  }
}
