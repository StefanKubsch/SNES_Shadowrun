import test from 'node:test';
import assert from 'node:assert/strict';
import { WramTasks } from './task-oracle/wram-tasks.mjs';
import { compatibilityTaskState } from './task-oracle/compatibility-tasks.mjs';

function fixture() {
  const words = new Map(),
    accesses = [];
  const mem = {
    read16(at) {
      accesses.push(['read', at]);
      return words.get(at) ?? 0;
    },
    write16(at, value) {
      accesses.push(['write', at, value]);
      words.set(at, value);
    },
    read8(at) {
      accesses.push(['byte', at]);
      return 0x82;
    },
  };
  const a = { mem, dataBank: 0x81 };
  return { mem, a, words, accesses, tasks: new WramTasks(a) };
}

test('task table calls retain the fixed long path, masking and validation before access', () => {
  const { mem, a, words, accesses, tasks } = fixture();
  const state = compatibilityTaskState(mem);
  assert.equal(state, compatibilityTaskState(mem));
  tasks.setWait(94, 0x12345);
  tasks.setEvents(0, -2);
  assert.equal(words.get(0x7e0c00), 0x2345);
  assert.equal(words.get(0x7e0c62), 0xfffe);
  a.dataBank = 0x7f;
  words.set(0x7e0250, 94);
  assert.equal(tasks.current(), 94);
  assert.equal(tasks.wait(94), 0x2345);
  assert.equal(tasks.events(0), 0xfffe);
  for (const task of [-1, 1, 96, 0xffff, NaN]) {
    accesses.length = 0;
    assert.throws(() => tasks.setWait(task, 1), { reason: 'task_slot_required' });
    assert.equal(accesses.length, 0);
  }
});

test('frame code keeps word access and carried bank-byte access', () => {
  const { mem, accesses, words } = fixture();
  words.set(0x7effff, 0x1234);
  assert.equal(compatibilityTaskState(mem).code(0xffff), 0x821234);
  assert.deepEqual(accesses, [
    ['read', 0x7effff],
    ['byte', 0x7f0001],
  ]);
});

test('task reset retains old waits/events and stops at the failing free-list link', () => {
  const { mem, words, accesses, tasks } = fixture();
  words.set(0x7e0ba2, 0x1234);
  words.set(0x7e0c62, 0x5678);
  words.set(0x7e03d2, 0x4321);
  const write = mem.write16;
  mem.write16 = (at, value) => {
    if (at === 0x7e036e) throw new Error('link');
    write(at, value);
  };
  assert.throws(() => tasks.reset(), /link/);
  assert.deepEqual(accesses, [
    ['write', 0x7e024e, 0],
    ['write', 0x7e024c, 0xffff],
    ['write', 0x7e0250, 0xffff],
    ['write', 0x7e0372, 0xffff],
    ['write', 0x7e0370, 0xffff],
  ]);
  assert.equal(words.get(0x7e03d2), 0x4321);
  assert.equal(words.get(0x7e0ba2), 0x1234);
  assert.equal(words.get(0x7e0c62), 0x5678);
});
