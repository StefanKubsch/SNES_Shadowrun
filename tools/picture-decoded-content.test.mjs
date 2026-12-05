import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { pictureRecordByte, pictureRecordWord, pictureLayout } from '../src/content/pictures.mjs';
import { pictureRecords, pictureTileSource } from '../src/content/picture-records.mjs';

test('all object pictures, layouts, tile sources and shadows match without image reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  for (const picture of pictureRecords(mem)) {
    const layout = pictureLayout(mem, picture.layout >>> 16, picture.layout & 0xffff);
    assert.equal(layout.width, raw.read8(picture.layout));
    assert.equal(layout.height, raw.read8(picture.layout + 1));
    assert.equal(layout.rows, raw.read8(picture.layout + 2) >>> 4);
    assert.equal(layout.columns, raw.read8(picture.layout + 2) & 15);
    assert.deepEqual(
      layout.cells,
      Array.from({ length: layout.rows * layout.columns }, (_, n) =>
        raw.read8(picture.layout + 3 + n),
      ),
    );
    for (let at = picture.token; at < picture.end; at++) {
      assert.equal(pictureRecordByte(mem, at, 0), raw.read8(at));
      if (at + 1 < picture.end) assert.equal(pictureRecordWord(mem, at, 0), raw.read16(at));
    }
    for (let at = picture.address + 1; at < picture.layout; at += 2) {
      const word = raw.read16(at);
      assert.deepEqual(pictureTileSource(mem, at), {
        source: word & 0xffc0,
        bank: 0x8e + (word & 63),
      });
    }
  }
});

test('picture edits and empty cells are independent of the compatibility image', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    picture = gameContent.pictures[0];
  picture.width = 17;
  const mem = {
      gameContent,
      read8: () => {
        throw new Error('address read');
      },
    },
    record = pictureRecords(mem)[0];
  assert.equal(pictureRecordByte(mem, record.layout, 0), 17);
  assert.equal(pictureTileSource(mem, record.layout), undefined);
  assert.equal(pictureTileSource(mem, record.address + 2), undefined);
});
