import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory, WRAM } from './state-storage-contract.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { serviceWords } from '../src/state/service-words.mjs';
import { cameraScrollingState } from '../src/state/camera-scrolling.mjs';
import { gloveState } from '../src/state/glove.mjs';

// Caller workspaces of single services (decision 2026-12-04, recording format 2).
// Since step 310 a service's words start at zero instead of the bytes there.
test('service words start at zero, keep their own aliases and no others', () => {
  const mem = blankMemory();
  detachScratchSlots(mem.wram);
  detachObjectWork(mem.wram);
  mem.write16(WRAM + 0x23, 0x1234);
  const a = Object.defineProperties({}, serviceWords({ x: 0x23, odd: 0x24 })(mem.wram)),
    b = Object.defineProperties({}, serviceWords({ x: 0x23 })(mem.wram));
  assert.equal(a.x, 0, 'the scratch bytes are not read');
  a.x = 0xabcd;
  assert.equal(a.odd & 0xff, 0xab, 'overlapping words of one service share their byte');
  assert.equal(b.x, 0, 'another service keeps its own word');
  assert.equal(mem.read16(WRAM + 0x23), 0x1234, 'the scratch slot is neither read nor written');
  a.x = 0x1ffff;
  assert.equal(a.x, 0xffff);
});

test('service words outside the state scratch are refused', () => {
  assert.throws(
    () => serviceWords({ x: 0x34 }),
    (stop) => stop.reason === 'service_word_open',
  );
  assert.throws(
    () => serviceWords({ x: 0x33 }),
    (stop) => stop.reason === 'service_word_open',
  );
});

// Words on scratch bytes are each service's own; words on bytes that keep frame state
// stay shared with their owner, as the original writes them there (step 281).
test('camera scrolling and glove search share only words on frame-state bytes', () => {
  const mem = blankMemory();
  detachScratchSlots(mem.wram);
  const work = detachObjectWork(mem.wram);
  const scroll = cameraScrollingState(mem.wram),
    search = gloveState(mem.wram).search;
  scroll.oldColumn = 0x1111;
  search.screenY = 0x2222;
  assert.deepEqual([scroll.oldColumn, search.screenY], [0x1111, 0x2222]);
  scroll.column = 0x3333;
  assert.equal(search.screenX, 0x3333, 'the scratch slot at 0E');
  scroll.row = 0x4444;
  assert.equal(search.objectX, 0x4444);
  assert.equal(work.tileCount[0], 0x4444, 'the object work tile count at 14');
});
