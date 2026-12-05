import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectPicture, pictureLayout, pictureRecords } from '../src/content/pictures.mjs';
import { queueTileUploads } from '../src/platform/object-tile-uploads.mjs';

const noImage = (gameContent) => ({
  gameContent,
  read8: () => {
    throw new Error('address read');
  },
});
test('all object pictures traverse loaded layouts, tile pairs and shadows without image reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = noImage(structuredClone(cartridge.gameContent));
  for (const picture of pictureRecords(mem)) {
    assert.equal(objectPicture(mem, picture.address), picture);
    assert.equal(picture.tiles.length, raw.read8(picture.address));
    if (picture.shadow !== null)
      assert.equal(picture.shadow, (raw.read8(picture.address - 1) ^ 128) - 128);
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
    picture.tiles.forEach((pair, n) =>
      pair.forEach((source, half) => {
        const word = raw.read16(picture.address + 1 + n * 4 + half * 2);
        assert.deepEqual(source, { source: word & 0xffc0, bank: 0x8e + (word & 63) });
      }),
    );
  }
});

test('picture edits use loaded records and keep exact start and layout identities', () => {
  const gameContent = structuredClone(cartridge.gameContent);
  gameContent.pictures[0].width = 17;
  gameContent.pictures[0].tiles[0][0] = '8F:9000';
  const mem = noImage(gameContent),
    record = pictureRecords(mem)[0];
  assert.equal(pictureLayout(mem, record.layout >>> 16, record.layout & 0xffff).width, 17);
  assert.deepEqual(objectPicture(mem, record.address).tiles[0][0], { source: 0x9000, bank: 0x8f });
  assert.equal(objectPicture(mem, record.address + 1), undefined);
  assert.equal(objectPicture(mem, record.layout), undefined);
});

test('tile uploads traverse the supplied pair while publishing each job and advancing the cursor', () => {
  const jobs = {},
    reads = [],
    cursor = { offset: 0x8001, address: 0x9b8001 },
    pair = [
      { source: 0x9000, bank: 0x8f },
      { source: 0xa040, bank: 0x90 },
    ],
    state = { job: (n) => (jobs[n] ??= {}), readNext: (n) => n + 2 },
    mem = {
      read8: (at) => {
        reads.push(at);
        assert.ok(at >= 0x80aeb4 && at <= 0x80aec5);
        return at & 255;
      },
    };
  assert.deepEqual(queueTileUploads(mem, state, cursor, 0, 0, pair), { job: 4, tileSlot: 2 });
  assert.deepEqual(jobs, {
    2: { ...pair[0], address: 0xb5b4 },
    4: { ...pair[1], address: 0xc5c4 },
  });
  assert.equal(cursor.offset, 0x8005);
  assert.deepEqual(reads, [0x80aeb4, 0x80aeb5, 0x80aec4, 0x80aec5]);
});
