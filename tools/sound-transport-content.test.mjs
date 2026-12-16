// Sound directories and block lists reach the music loader as loaded records that
// match the original directory, list and chunk bytes; the startup upload sends the
// loaded driver bytes (docs/READABLE-GAME.md, steps 428 and 429).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { SOUND_POINTERS } from '../src/platform/audio/sound-records.mjs';

const raw = cartridgeMemory();
raw.gameContent = null;
const word = (at) => raw.read8(at) | (raw.read8(at + 1) << 8),
  long = (at) => word(at) | (raw.read8(at + 2) << 16);

function assertList(list) {
  assert.equal(word(list.address), list.total + 2);
  assert.equal(word(list.address + 2), list.destination);
  let y = 4,
    total = 0;
  for (const chunk of list.chunks) {
    const count = word(list.address + y);
    if (chunk.bytes) {
      assert.equal(count, chunk.bytes.length);
      const source = long(list.address + y + 2);
      chunk.bytes.forEach((value, n) => assert.equal(value, raw.read8(source + n)));
      total += count;
      y += 5;
    } else {
      assert.equal(count, 0x8000 | chunk.fill);
      assert.equal(word(list.address + y + 2), chunk.word);
      total += chunk.fill * 2;
      y += 4;
    }
  }
  assert.equal(total, list.total);
}

test('every loaded sound directory, mode list and block list matches its original bytes', () => {
  const directories = cartridge.gameContent.soundDirectories;
  assert.deepEqual(
    directories.map((d) => d.number),
    [0, 3],
  );
  let lists = 0;
  for (const d of directories) {
    assert.equal(long(SOUND_POINTERS + d.number), d.address);
    assert.equal(word(d.address), 6 + 4 * d.items.length);
    assert.equal(long(d.address + 2), d.base.address);
    assertList(d.base);
    d.items.forEach((item, k) => {
      assert.equal(raw.read8(d.address + 5 + 4 * k), item.id);
      assert.equal(long(d.address + 6 + 4 * k), item.list.address);
      assertList(item.list);
      lists++;
    });
    assert.equal(raw.read8(d.address + 5 + 4 * d.items.length), 0xff);
    const modes = word(d.address);
    d.modes.forEach((m, k) => {
      assert.equal(raw.read8(d.address + modes + 2 * k), m.mode);
      assert.equal(raw.read8(d.address + modes + 2 * k + 1), m.item);
    });
    assert.equal(raw.read8(d.address + modes + 2 * d.modes.length), 0);
  }
  assert.ok(lists > 20);
});

test('the loaded sound driver bytes are the original driver at 97:8000', () => {
  const driver = cartridge.gameContent.soundDriver;
  assert.equal(driver.length, 0xc55);
  driver.forEach((value, n) => assert.equal(value, raw.read8(0x978000 + n)));
});
