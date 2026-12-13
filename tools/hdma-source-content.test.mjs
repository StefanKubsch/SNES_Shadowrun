import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';
import { PictureVideo } from '../src/video/picture-video.mjs';

const address = (label) => parseInt(label.replace(':', ''), 16);
function display(mem, source, matrix = false) {
  const video = new PictureVideo(mem);
  video.writeRegister(0x2100, 15);
  video.setBgMode(1);
  if (matrix) video.writeRegister(0x212c, 4);
  video.setUpHdma(0, matrix ? 0 : 1, matrix ? 0x09 : 0x26, source);
  video.enableHdma(1);
  return video;
}

test('all seven immutable display programs produce identical frame rows without image reads', () => {
  const sources = cartridge.gameContent.tables.filter(
    (table) =>
      (table.name.includes('window_edges') || table.name === 'matrix_text_layer_bands') &&
      LOOKUP_TABLES.find((entry) => entry.name === table.name).size === 1,
  );
  assert.equal(sources.length, 7);
  for (const row of sources) {
    const raw = cartridgeMemory(),
      mem = cartridgeMemory();
    raw.gameContent = null;
    mem.gameContent = structuredClone(cartridge.gameContent);
    mem.read8 = () => assert.fail('display program image read');
    const source = address(row.address),
      matrix = row.name === 'matrix_text_layer_bands',
      expected = display(raw, source, matrix),
      actual = display(mem, source, matrix);
    assert.deepEqual(actual.describe(), expected.describe(), row.name);
    assert.deepEqual(actual.channels, expected.channels);
  }
});

test('edited display programs control rows; unusual starts stay loaded and missing tails read live', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const row = mem.gameContent.tables.find((table) => table.name === 'intro_window_edges'),
    source = address(row.address);
  row.values[1] = 123;
  const reads = [];
  mem.read8 = (at) => {
    reads.push(at);
    throw Error('display source absent');
  };
  assert.deepEqual(display(mem, source).describe().rows[0], [
    ['edge', 0, 123],
    ['edge', 1, 0],
  ]);
  // The next frame reads current arrays without an identity-keyed cache.
  mem.gameContent.tables.find((table) => table.name === row.name).values[12] = 1;
  assert.throws(() => display(mem, source).describe(), /display source absent/);
  assert.deepEqual(reads, [source + 13]);
  reads.length = 0;
  // A start inside the table reads its loaded bytes: 123 lines of edges 0 and 56.
  assert.deepEqual(display(mem, source + 1).describe().rows[0], [
    ['edge', 0, 0],
    ['edge', 1, 0x38],
  ]);
  assert.deepEqual(reads, []);
});

test('mutable display programs read their current RAM bytes on every frame', () => {
  const mem = cartridgeMemory(),
    source = 0x7e5000;
  [1, 11, 22, 0].forEach((value, n) => mem.write8(source + n, value));
  const video = display(mem, source);
  assert.deepEqual(video.describe().rows[0], [
    ['edge', 0, 11],
    ['edge', 1, 22],
  ]);
  mem.write8(source + 1, 33);
  assert.deepEqual(video.describe().rows[0], [
    ['edge', 0, 33],
    ['edge', 1, 22],
  ]);
});

test('display frames resolve replacement loaded arrays', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const name = 'intro_window_edges',
    row = mem.gameContent.tables.find((table) => table.name === name),
    source = address(row.address),
    video = display(mem, source);
  mem.read8 = () => assert.fail('image read');
  const values = [1, 21, 22, 0];
  mem.gameContent.tableRecords.set(name, values);
  assert.deepEqual(video.describe().rows[0], [
    ['edge', 0, 21],
    ['edge', 1, 22],
  ]);
  mem.gameContent.tableRecords.set(name, [1, 31, 32, 0]);
  assert.deepEqual(video.describe().rows[0], [
    ['edge', 0, 31],
    ['edge', 1, 32],
  ]);
});
