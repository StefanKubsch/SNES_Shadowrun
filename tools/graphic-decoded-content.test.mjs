import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { graphicRecords, sceneGraphicRecord } from '../src/content/graphic-records.mjs';
import { sceneGraphic } from '../src/content/scenes.mjs';

test('all scene graphic dimensions, cells and depth modes match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  graphicRecords(mem).graphics.forEach((graphic, index) => {
    assert.deepEqual(sceneGraphic(mem, index * 3), sceneGraphic(raw, index * 3));
    assert.equal(sceneGraphicRecord(mem, graphic.token), graphic);
    assert.equal(graphic.rows, (raw.read8(graphic.token) & 15) + 1);
    assert.equal(graphic.columns, (raw.read8(graphic.token) >>> 4) + 1);
    assert.equal(graphic.attribute, raw.read8(graphic.token + 1) & 127);
    assert.equal(graphic.rowDepth, !!(raw.read8(graphic.token + 1) & 128));
    graphic.cells.forEach((cell) => {
      const at = cell.token + (cell.depth === null ? 0 : 1);
      if (cell.depth !== null) assert.equal(cell.depth, raw.read8(cell.token));
      assert.equal(cell.tile, raw.read16(at));
    });
    assert.equal(graphic.cells.length, graphic.rows * graphic.columns);
  });
});

test('graphic tile, depth and palette edits bypass the image; malformed starts do not resolve', () => {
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
    token = gameContent.graphicLayout[0].token,
    record = sceneGraphicRecord(mem, token);
  assert.equal(record.attribute, 37);
  assert.equal(record.cells[0].depth, 7);
  assert.equal(record.cells[0].tile, 0x1234);
  assert.equal(sceneGraphicRecord(mem, token + 1), undefined);
  assert.throws(() => sceneGraphic(mem, 1).offset, /address read/);
});
