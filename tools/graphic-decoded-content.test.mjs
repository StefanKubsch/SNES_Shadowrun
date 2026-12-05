import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { graphicRecords } from '../src/content/graphic-records.mjs';
import { sceneGraphic, sceneCursorByte, sceneCursorWord } from '../src/content/scenes.mjs';

test('all scene graphic cells and depth modes match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  graphicRecords(mem).graphics.forEach((graphic, index) => {
    assert.deepEqual(sceneGraphic(mem, index * 3), sceneGraphic(raw, index * 3));
    for (let at = graphic.token; at < graphic.end; at++) {
      assert.equal(sceneCursorByte(mem, at, 0), raw.read8(at));
      if (at + 1 < graphic.end) assert.equal(sceneCursorWord(mem, at, 0), raw.read16(at));
    }
  });
});

test('graphic tile, depth and palette edits bypass the image; odd table indices do not', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    graphic = gameContent.graphicRows[0],
    cells = graphic.rows[0].split(' ');
  cells[0] = '07.1234';
  graphic.rows[0] = cells.join(' ');
  graphic.attribute = 37;
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    token = gameContent.graphicLayout[0].token;
  assert.equal(sceneCursorByte(mem, token, 1), 37 | (graphic.depth === 'row' ? 128 : 0));
  assert.equal(sceneCursorByte(mem, token, 2), 7);
  assert.equal(sceneCursorWord(mem, token, 3), 0x1234);
  assert.throws(() => sceneGraphic(mem, 1).offset, /address read/);
});
