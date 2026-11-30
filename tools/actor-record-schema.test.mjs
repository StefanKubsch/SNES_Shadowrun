import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { actorRecordState } from '../src/state/actor-records.mjs';
import { scriptRecordState } from '../src/state/object-records.mjs';
import { gameplayRecordState } from '../src/state/saved-services.mjs';

for (const detached of [false, true]) {
  test(`actor record adapters share field meanings and overlapping words (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachSceneRoom(mem.wram);
    const bus = [],
      a = {
        read: (at) => {
          bus.push(['byte', at]);
          return mem.read8(at);
        },
        readWord: (at) => {
          bus.push(['word', at]);
          return mem.read16(at);
        },
        write: (at, value) => {
          bus.push(['byte', at, value]);
          mem.write8(at, value);
        },
        writeWord: (at, value) => {
          bus.push(['word', at, value]);
          mem.write16(at, value);
        },
      },
      scene = actorRecordState(mem, 0x2e00),
      script = scriptRecordState(mem, 0x2e00),
      policy = gameplayRecordState(a).record(0x2e00);
    assert.deepEqual(bus, [], 'constructing all adapters performs no access');
    scene.property = 0x1234;
    assert.equal(script.firstByte, 0x34);
    assert.equal(script.flags, 0x12);
    assert.equal(policy.tagAndFlags, 0x1234);
    assert.deepEqual(bus.pop(), ['word', 0x7e2e00]);
    scene.countWord = 0xabcd;
    assert.equal(script.count, 0xcd);
    assert.equal(script.property, 0xab);
    policy.holder = 0x5678;
    assert.equal(scene.holder, 0x5678);
    assert.equal(scene.countWord, 0x78cd);
    script.property = 0x9abc;
    assert.equal(policy.holder, 0x9abc);
    policy.flags = 0x1ef;
    assert.equal(scene.property, 0xef34);
    assert.deepEqual(bus, [
      ['word', 0x7e2e03, 0x5678],
      ['word', 0x7e2e03],
      ['byte', 0x7e2e01, 0x1ef],
    ]);
  });
  test(`script record stores retain carried partial bytes and distinct whole-word writes (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) detachSceneRoom(mem.wram);
    const scene = actorRecordState(mem, 0xffff),
      script = scriptRecordState(mem, 0xffff),
      write = mem.write8.bind(mem),
      failure = new Error('high byte failed');
    scene.holder = 0x1234;
    mem.write8 = (at, value) => {
      if (at === 0x7f0003) throw failure;
      write(at, value);
    };
    assert.throws(
      () => {
        script.property = 0x5678;
      },
      (error) => error === failure,
    );
    assert.equal(scene.holder, 0x1278);
    const writes = [];
    mem.write8 = (at, value) => {
      writes.push(['byte', at, value]);
    };
    mem.write16 = (at, value) => {
      writes.push(['word', at, value]);
    };
    script.writeCount(0x100);
    script.writePropertyWord(0x12345678);
    assert.deepEqual(writes, [
      ['byte', 0x7f0001, 0x100],
      ['word', 0x7f0002, 0x12345678],
    ]);
  });
}
