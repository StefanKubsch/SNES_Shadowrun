import test from 'node:test';
import assert from 'node:assert/strict';
import { writeSceneWallCell } from '../src/platform/scene-wall-tiles.mjs';
import { sceneBuildingState } from '../src/state/scene-building.mjs';
import { tileStacksState } from '../src/platform/tile-stack-state.mjs';

test('wall cells retain empty tails, palette stripping and every common flip', () => {
  for (const flip of [0, 0x4000, 0x8000, 0xc000])
    for (const count of [1, 2, 3]) {
      const wram = new Uint8Array(0x20000),
        state = sceneBuildingState(wram),
        tiles = tileStacksState(wram),
        calls = [];
      tiles.entry(2).second = count > 1 ? 0x4321 : 0;
      tiles.entry(2).third = count > 2 ? 0x8765 : 0;
      state.walls.tiles.write(2, 0xaaaa);
      state.walls.tiles.write(4, 0xbbbb);
      writeSceneWallCell(wram, state, tiles, 0, 1 | flip | 0x3c00, () => {
        calls.push([tiles.first, tiles.second]);
        return calls.length + 10;
      });
      assert.equal(state.walls.tiles.read(0), 1 | flip);
      assert.equal(state.draw.flip, flip);
      assert.deepEqual(
        calls,
        count === 1
          ? []
          : count === 2
            ? [[0x4321 ^ flip, 0]]
            : [
                [0x4321 ^ flip, 0x8765 ^ flip],
                [0x8765 ^ flip, 0],
              ],
      );
      assert.equal(state.walls.tiles.read(2), count > 1 ? 11 : 0xaaaa);
      assert.equal(state.walls.tiles.read(4), count > 2 ? 12 : 0xbbbb);
    }
});

test('wall interning reads pending words after the observer, and empty cells touch only their head', () => {
  const wram = new Uint8Array(0x20000),
    state = sceneBuildingState(wram),
    tiles = tileStacksState(wram);
  tiles.entry(2).second = 7;
  tiles.entry(2).third = 8;
  let calls = 0;
  writeSceneWallCell(wram, state, tiles, 0, 1, () => {
    if (++calls === 1) tiles.second = 9;
    else assert.equal(tiles.first, 9);
    return calls;
  });
  assert.equal(calls, 2);
  state.draw.flip = 0x1234;
  writeSceneWallCell(wram, state, tiles, 0, 0, () => assert.fail('empty cell must not intern'));
  assert.deepEqual([0, 2, 4].map(state.walls.tiles.read), [0, 1, 2]);
  assert.equal(state.draw.flip, 0x1234);
});
