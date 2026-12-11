import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  graphicAddress,
  graphicRecords,
  publishedGraphic,
} from '../src/content/graphic-records.mjs';

// The published pointer of graphic n: its bank and its table index from 1.
const published = (graphic, n) => (graphic.token & ~0xffff) | (n + 1);
import { sceneGraphicPointer } from '../src/content/scenes.mjs';

test('all scene graphic dimensions, cells and depth modes match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  graphicRecords(mem).graphics.forEach((graphic, index) => {
    const [bank, word] = sceneGraphicPointer(raw, index * 3);
    assert.deepEqual(sceneGraphicPointer(mem, index * 3), [bank, index + 1]);
    assert.equal(published(graphic, index), (bank << 16) | (index + 1));
    assert.equal(graphicAddress(mem, published(graphic, index)), (bank << 16) | word);
    assert.equal('bank' in graphic || 'offset' in graphic, false);
    assert.equal(publishedGraphic(mem, published(graphic, index)), graphic);
    assert.equal(graphic.rows, (raw.read8(graphic.token) & 15) + 1);
    assert.equal(graphic.columns, (raw.read8(graphic.token) >>> 4) + 1);
    assert.equal(graphic.attribute, raw.read8(graphic.token + 1) & 127);
    assert.equal(graphic.rowDepth, !!(raw.read8(graphic.token + 1) & 128));
    let at = graphic.token + 2,
      depthIndex = 0;
    assert.ok(graphic.depths instanceof Uint8Array);
    assert.ok(graphic.tiles instanceof Uint16Array);
    graphic.tiles.forEach((tile, index) => {
      if (!graphic.rowDepth || index % graphic.columns === 0)
        assert.equal(graphic.depths[depthIndex++], raw.read8(at++));
      assert.equal(tile, raw.read16(at));
      at += 2;
    });
    assert.equal(at, graphic.end);
    assert.equal(depthIndex, graphic.depths.length);
    assert.equal(graphic.tiles.length, graphic.rows * graphic.columns);
  });
});

test('validated graphic edits survive cloning; malformed starts do not resolve', async () => {
  const edited = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-object-graphics.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes)),
      graphic = asset.graphics[0],
      cells = graphic.rows[0].split(' ');
    cells[0] = '07.1234';
    graphic.rows[0] = cells.join(' ');
    graphic.attribute = 37;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(edited.gameContent);
  assert.equal('graphicRows' in gameContent, false);
  assert.equal('graphicLayout' in gameContent, false);
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    pointer = published(gameContent.graphicRecords.graphics[0], 0),
    record = publishedGraphic(mem, pointer);
  assert.equal(record.attribute, 37);
  assert.equal(record.depths[0], 7);
  assert.equal(record.tiles[0], 0x1234);
  assert.equal(publishedGraphic(mem, pointer ^ 0x10000), undefined);
  assert.throws(() => sceneGraphicPointer(mem, 1), /address read/);
});
