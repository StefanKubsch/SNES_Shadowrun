import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { objectPicture, pictureLayout } from '../src/content/pictures.mjs';
import { characterSource, queueTileUploads } from '../src/platform/object-tile-uploads.mjs';
import { uploadRecordWord } from '../src/platform/transfer-buffers.mjs';

const noImage = (gameContent) => ({
  gameContent,
  read8: () => {
    throw new Error('address read');
  },
});
test('all object pictures traverse loaded layouts, tile pairs and shadows without image reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = noImage(structuredClone(cartridge.gameContent));
  for (const picture of mem.gameContent.pictures) {
    assert.equal(objectPicture(mem, picture.address), picture);
    assert.equal(picture.tiles.length, raw.read8(picture.address));
    if (picture.shadow !== null)
      assert.equal(picture.shadow, (raw.read8(picture.address - 1) ^ 128) - 128);
    const layout = pictureLayout(mem, picture.layout >>> 16, picture.layout & 0xffff);
    assert.equal(layout, picture);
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

test('picture edits use loaded records and keep exact start and layout identities', async () => {
  const edited = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-pictures.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.pictures[0].width = 17;
    asset.pictures[0].tiles[0][0] = '8F:9000';
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(edited.gameContent);
  const mem = noImage(gameContent),
    record = gameContent.pictures[0];
  assert.equal(pictureLayout(mem, record.layout >>> 16, record.layout & 0xffff).width, 17);
  assert.deepEqual(objectPicture(mem, record.address).tiles[0][0], { source: 0x9000, bank: 0x8f });
  assert.equal(objectPicture(mem, record.address + 1), undefined);
  assert.equal(objectPicture(mem, record.layout), undefined);
});

test('tile uploads traverse the supplied pair while publishing each job and advancing the cursor', () => {
  const reads = [],
    cursor = { offset: 0x8001, address: 0x9b8001 },
    pair = [
      { source: 0x9000, bank: 0x8f },
      { source: 0xa040, bank: 0x90 },
    ],
    state = { readNext: (n) => n + 2 },
    mem = { wram: cartridgeMemory().wram, read8: (at) => reads.push(at) };
  assert.equal(queueTileUploads(mem, state, cursor, 0, 0, pair), 2);
  // Object characters 640 and A81; the second half goes to slot position 10.
  const word = (list, job) => uploadRecordWord(mem.wram, list, job);
  assert.deepEqual(
    [2, 4].map((job) => [word('sources', job), word('addresses', job)]),
    [
      [0x640, 0],
      [0xa81, 0x10],
    ],
  );
  assert.deepEqual(
    [2, 4].map((job) => characterSource(word('sources', job))),
    pair.map(({ source, bank }) => (bank << 16) | source),
  );
  assert.equal(cursor.offset, 0x8005);
  assert.deepEqual(reads, [], 'a supplied pair reads no picture bytes');
});
