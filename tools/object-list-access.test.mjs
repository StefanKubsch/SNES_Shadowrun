import test from 'node:test';
import assert from 'node:assert/strict';
import { animationState } from '../src/state/animation.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { objectLifecycleState } from '../src/state/object-lifecycle.mjs';
import * as W from '../src/data/wram.mjs';

test('object lists retain captured byte-read banks, live word banks and store widths', () => {
  const calls = [],
    wram = new Uint8Array(0x20000);
  const services = { dataBank: 0xff };
  const mem = {
    wram,
    read8(at) {
      calls.push(['byte', at]);
      services.dataBank = 0x7e;
      return at & 1 ? 0x12 : 0x34;
    },
    write16: (at, value) => calls.push(['creation', at, value]),
    read16: () => assert.fail('lifecycle must use the accessor memory'),
  };
  services.mem = {
    read16: (at) => {
      calls.push(['word', at]);
      return 0x5678;
    },
    write16: (at, value) => calls.push(['lifecycle', at, value]),
  };
  const offset = 0xffff - W.DRAW_LIST;
  assert.equal(animationState(wram).readDrawObject(mem, services, offset), 0x3412);
  assert.deepEqual(calls.splice(0), [
    ['byte', 0xffffff],
    ['byte', 0],
  ]);
  objectCreationState(wram).writeDrawObject(mem, services, offset, 0x12345);
  const lifecycle = objectLifecycleState(mem, services);
  assert.equal(lifecycle.readDraw(offset), 0x5678);
  services.dataBank = 0x7f;
  lifecycle.writeDraw(offset, 0x12345);
  assert.deepEqual(calls, [
    ['creation', 0x7effff, 0x12345],
    ['word', 0x7effff],
    ['lifecycle', 0x7fffff, 0x2345],
  ]);
});
