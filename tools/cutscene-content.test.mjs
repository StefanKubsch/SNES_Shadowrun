import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsceneSceneList } from '../src/content/cutscenes.mjs';
import { introWindowByte } from '../src/platform/intro-window.mjs';
import { copyPalette } from '../src/platform/scene-palette.mjs';
import { sceneListByte } from '../src/content/scene-lists.mjs';
import { packedStreamByte, packedStreamWord } from '../src/content/packed-streams.mjs';
import { usableKind } from '../src/video/object-markers.mjs';
import { KIND_TABLE, KIND_FLAGS_OFFSET } from '../src/data/kinds.mjs';

let kindFlagsAt = -1;

const recorder = (value = (at) => at & 0xff) => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), value(at)) } };
};

test('cutscene scene lists are words in bank 81 indexed by the doubled scene', () => {
  const { reads, mem } = recorder();
  assert.equal(cutsceneSceneList(mem, 3), 0x819493);
  assert.deepEqual(reads, [0x81f493, 0x81f494]);
});

test('the intro window table is read byte by byte from its place', () => {
  const { reads, mem } = recorder();
  introWindowByte(mem, 13);
  assert.deepEqual(reads, [0x81d694]);
});

test('scene list bytes and palette sources wrap their long addresses', () => {
  const { reads, mem } = recorder();
  sceneListByte(mem, 0xfffffe, 3);
  mem.wram = new Uint8Array(0x20000);
  copyPalette(mem, { video: { setColourBytes() {} } }, 0x81ffff, 0, 1);
  assert.deepEqual(reads, [0x000001, 0x81ffff, 0x820000]);
});

test('object markers name a kind usable by its name and flags', () => {
  const memory = { read8: () => 0, read16: (at) => (at === kindFlagsAt ? 0xa000 : 0) };
  assert.equal(usableKind(memory, 0x10), true);
  assert.equal(usableKind(memory, 0x18), false);
  kindFlagsAt = KIND_TABLE + 6 * 0x10 + KIND_FLAGS_OFFSET;
  assert.equal(usableKind(memory, 0x10), false);
});

test('packed stream bytes and words wrap their long source addresses', () => {
  const { reads, mem } = recorder();
  packedStreamByte(mem, 0xffffff, 1);
  packedStreamWord(mem, 0x81fffe, 1);
  assert.deepEqual(reads, [0x000000, 0x81ffff, 0x820000]);
});
