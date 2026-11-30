import test from 'node:test';
import assert from 'node:assert/strict';
import { weaponOwner } from '../src/content/weapon-owners.mjs';

test('weapon lookup captures full bank words and reads bonus bytes late with carry', () => {
  const reads = [],
    mem = {
      read16(at) {
        reads.push(['word', at]);
        return at === 0x809718 ? 0x1234 : at === 0x809732 ? 0xffff : 0x127e;
      },
      read8(at) {
        reads.push(['byte', at]);
        return 9;
      },
    };
  const owner = weaponOwner(mem, 0x1234);
  assert.equal(owner.index, 12);
  assert.equal(owner.bank, 0x127e);
  assert.equal(owner.pointer, 0xffff);
  assert.deepEqual(reads, [
    ['word', 0x809718],
    ['word', 0x809732],
    ['word', 0x80974c],
  ]);
  assert.deepEqual([owner.unarmedBonus, owner.rangedBonus, owner.closeBonus], [9, 9, 9]);
  assert.deepEqual(reads.slice(3), [
    ['byte', 0x7f0006],
    ['byte', 0x7f0007],
    ['byte', 0x7f0005],
  ]);
});

test('missing weapon owners stop after exactly one wrapped search', () => {
  const reads = [],
    mem = {
      read16(at) {
        reads.push(at);
        return 0;
      },
    };
  assert.throws(
    () => weaponOwner(mem, 1),
    (error) => error.reason === 'task_native_8860_weapon_search_unbounded',
  );
  assert.equal(reads.length, 0x8000);
  assert.equal(reads[0], 0x809718);
  assert.ok(reads.includes(0x8196fe));
  assert.equal(reads.at(-1), 0x80971a);
});
