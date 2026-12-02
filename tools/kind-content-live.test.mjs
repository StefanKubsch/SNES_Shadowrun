import test from 'node:test';
import assert from 'node:assert/strict';
import { initialKindFlags, kindName, kindValue, kindFlags } from '../src/content/kinds.mjs';
import { actorKindValue, actorKindFlags } from '../src/game/kind-values.mjs';
import { KIND_TABLE } from '../src/data/kinds.mjs';
import { ACTOR_TABLE, ACTOR_KIND } from '../src/data/actors.mjs';

test('live kind offsets preserve the full word range and the second doubling carry', () => {
  let address;
  const mem = {
    read16(at) {
      address = at;
      return 0x1234;
    },
  };
  for (let kind = 0; kind <= 0xffff; kind++) {
    assert.equal(kindValue(mem, kind), 0x1234);
    // Independent arithmetic form: six times the kind, with source bit 14 added.
    const offset = (6 * kind + (kind & 0x4000 ? 1 : 0)) & 0xffff;
    assert.equal(address, (KIND_TABLE + offset + 2) & 0xffffff, kind.toString(16));
  }
});

test('kind fields retain live byte reads, isolated word reads and partial failures', () => {
  const reads = [];
  let high = 0x12,
    fail = false;
  const mem = {
    read8(at) {
      reads.push(['byte', at]);
      if (at & 1) {
        if (fail) throw new Error('high byte');
        return high;
      }
      return 0x34;
    },
    read16(at) {
      reads.push(['word', at]);
      return 0x5678;
    },
  };
  assert.equal(kindName(mem, 5), 0x1234);
  high = 0xab;
  assert.equal(kindName(mem, 5), 0xab34);
  assert.equal(initialKindFlags(mem, 5), 0xab34);
  assert.equal(kindValue(mem, 5), 0x5678);
  assert.equal(kindFlags(mem, 5), 0x5678);
  assert.deepEqual(reads, [
    ['byte', KIND_TABLE + 30],
    ['byte', KIND_TABLE + 31],
    ['byte', KIND_TABLE + 30],
    ['byte', KIND_TABLE + 31],
    ['byte', KIND_TABLE + 34],
    ['byte', KIND_TABLE + 35],
    ['word', KIND_TABLE + 32],
    ['word', KIND_TABLE + 34],
  ]);
  reads.length = 0;
  fail = true;
  assert.throws(() => initialKindFlags(mem, 5), /high byte/);
  assert.deepEqual(reads, [
    ['byte', KIND_TABLE + 34],
    ['byte', KIND_TABLE + 35],
  ]);
});

for (const query of [actorKindValue, actorKindFlags])
  test(`actor kind queries retain the actor word read before the requested field (${query.name})`, () => {
    const reads = [],
      actor = 0xffff;
    const mem = {
      read16(at) {
        reads.push(at);
        return reads.length === 1 ? 0x4000 : 0xabcd;
      },
    };
    assert.equal(query(mem, actor), 0xabcd);
    assert.deepEqual(reads, [
      (ACTOR_TABLE + ACTOR_KIND + actor) & 0xffffff,
      KIND_TABLE + 0x8001 + (query === actorKindValue ? 2 : 4),
    ]);
  });
