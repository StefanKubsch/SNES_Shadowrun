import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory, cartridge } from './cartridge-harness.mjs';
import { PictureVideo } from '../src/video/picture-video.mjs';
import {
  beginPortraitWindow,
  beginMemberPortraitWindow,
} from '../src/platform/portrait-window.mjs';
import { introWindowByte } from '../src/platform/scene-window.mjs';
import { toWram } from './to-wram.mjs';

test('both portrait windows initialize from loaded edge records with identical state and setup', () => {
  for (const initialize of [beginPortraitWindow, beginMemberPortraitWindow]) {
    const raw = cartridgeMemory(),
      mem = cartridgeMemory();
    raw.gameContent = null;
    mem.gameContent = structuredClone(cartridge.gameContent);
    mem.read8 = () => {
      throw Error('window edge image read');
    };
    const results = [raw, mem].map((memory) => {
      const video = new PictureVideo(memory);
      initialize({ a: { mem: memory, video } });
      return { state: toWram(memory), channels: video.channels, settings: video.settings() };
    });
    assert.deepEqual(results[1], results[0]);
  }
});

test('all intro edge bytes and edited portrait edges are authoritative', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const tables = mem.gameContent.tables;
  tables.find((t) => t.name === 'dialog_window_edges').values[15] = 123;
  tables.find((t) => t.name === 'portrait_window_edges').values[12] = 234;
  mem.read8 = () => {
    throw Error('window edge image read');
  };
  for (let n = 0; n < 13; n++) assert.equal(introWindowByte(mem, n), raw.read8(0x81d687 + n));
  const h = { a: { mem, video: new PictureVideo(mem) } };
  beginPortraitWindow(h);
  beginMemberPortraitWindow(h);
  assert.equal(toWram(mem)[0x144 + 15], 123);
  assert.equal(toWram(mem)[0x1f3f + 12], 234);
  assert.throws(() => introWindowByte(mem, 13), /window edge image read/);
});
