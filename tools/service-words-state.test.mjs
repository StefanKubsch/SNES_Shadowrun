import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory, WRAM } from './state-storage-contract.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { serviceWords } from '../src/state/service-words.mjs';
import { cameraScrollingState } from '../src/state/camera-scrolling.mjs';
import { gloveState } from '../src/state/glove.mjs';

// Caller workspaces of single services (decision 2026-12-04, recording format 2).
test('service words start from the bytes there, keep their own aliases and no others', () => {
  const mem = blankMemory();
  detachScratchSlots(mem.wram);
  detachObjectWork(mem.wram);
  mem.write16(WRAM + 0x0e, 0x1234);
  const a = Object.defineProperties({}, serviceWords({ x: 0x0e, odd: 0x0f })(mem.wram)),
    b = Object.defineProperties({}, serviceWords({ x: 0x0e })(mem.wram));
  assert.equal(a.x, 0x1234);
  a.x = 0xabcd;
  assert.equal(a.odd & 0xff, 0xab, 'overlapping words of one service share their byte');
  assert.equal(b.x, 0x1234, 'another service keeps its own word');
  assert.equal(mem.read16(WRAM + 0x0e), 0x1234, 'the scratch slot is not written');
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

test('camera scrolling and glove search no longer share direct page words', () => {
  const mem = blankMemory();
  detachScratchSlots(mem.wram);
  detachObjectWork(mem.wram);
  const scroll = cameraScrollingState(mem.wram),
    search = gloveState(mem.wram).search;
  scroll.column = 0x1111;
  search.screenX = 0x2222;
  assert.deepEqual([scroll.column, search.screenX], [0x1111, 0x2222]);
});
