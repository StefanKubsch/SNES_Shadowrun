import test from 'node:test';
import assert from 'node:assert/strict';
import { menuBuffer, START_MENU_RESOURCES as R } from '../src/platform/start-menu-buffers.mjs';
import { setTitleAnimationStripes } from '../src/platform/title-animation.mjs';
const fixture = () => {
  const bytes = new Map(),
    writes = [];
  return {
    writes,
    read8: (at) => bytes.get(at) ?? 0,
    write8(at, value) {
      bytes.set(at, value);
      writes.push(at);
    },
  };
};
test('title stripes retain both sheet halves and publish each group before reading the next frame', () => {
  const mem = fixture(),
    state = {
      frame(offset) {
        assert.equal(mem.writes.length, [0, 2, 4, 12][offset / 2]);
        return { value: 0 };
      },
    };
  setTitleAnimationStripes(mem, state);
  assert.deepEqual(
    Array.from({ length: 10 }, (_, n) => menuBuffer(mem, 'stripes').word(n * 2)),
    [0x8018, 0x8c18, 0x18, 0x418, 0x818, 0xc18, 0x3018, 0x3418, 0x3818, 0x3c18],
  );
  assert.deepEqual(
    mem.writes,
    Array.from({ length: 20 }, (_, n) => R.stripes + n),
  );
});
test('title frames are read between stripe groups and preserve published prefixes on failure', () => {
  const mem = fixture(),
    seen = [],
    state = {
      frame(offset) {
        seen.push([offset, mem.writes.length]);
        if (offset === 4) throw Error('frame');
        return { value: offset === 0 ? 0xffff : 0xffe8 };
      },
    };
  assert.throws(() => setTitleAnimationStripes(mem, state), /frame/);
  assert.deepEqual(seen, [
    [0, 0],
    [2, 2],
    [4, 4],
  ]);
  assert.deepEqual(
    [menuBuffer(mem, 'stripes').word(0), menuBuffer(mem, 'stripes').word(2)],
    [0xff98, 0x8018],
  );
  assert.equal(mem.writes.length, 4);
});
