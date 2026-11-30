import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { savedServiceState, gameplayRecordState } from '../src/state/saved-services.mjs';
import { partyResourcesState } from '../src/state/party-resources.mjs';
import {
  unlockBulletproofVest,
  preparePushkinTopics,
  keepVampireDefeated,
} from '../src/game/bugfixes.mjs';
import { payNuyenNative, setActorStateHolderNative } from '../src/script/native-script-leaves.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      bus = [];
    if (detached) detachSceneRoom(mem.wram);
    const a = {
      mem,
      vm: { gameplay: { bugfixes: true, preventExploits: true } },
      read(address) {
        bus.push(['byte', address]);
        return mem.read8(address);
      },
      readWord(address) {
        bus.push(['word', address]);
        return mem.read16(address);
      },
      write(address, value) {
        bus.push(['storeByte', address, value]);
        mem.write8(address, value);
      },
      writeWord(address, value) {
        bus.push(['storeWord', address, value]);
        mem.write16(address, value);
      },
    };
    return { mem, bus, a };
  };
  test(
    'vest policy retains short-circuit widths and byte-only flag release (' + detached + ')',
    () => {
      for (const [enabled, tag, count, holder, expected] of [
        [false, 0x100, 0, 0xffff, []],
        [true, 0x101, 0, 0xffff, ['word']],
        [true, 0x100, 1, 0xffff, ['word', 'byte']],
        [true, 0x100, 0, 0, ['word', 'byte', 'word']],
        [true, 0x100, 0, 0xffff, ['word', 'byte', 'word', 'storeByte']],
      ]) {
        const { mem, a, bus } = fixture();
        gameplayRecordState(a);
        assert.deepEqual(bus, []);
        mem.write16(0x7e381e, tag);
        mem.write8(0x7e3820, count);
        mem.write16(0x7e3821, holder);
        a.vm.gameplay.bugfixes = enabled;
        const readWord = a.readWord;
        a.readWord = (address) => {
          const value = readWord(address);
          if (address === 0x7e3821) mem.write8(0x7e381e, 0x7b);
          return value;
        };
        unlockBulletproofVest(a);
        assert.deepEqual(
          bus.map(([kind]) => kind),
          expected,
        );
        if (expected.includes('storeByte')) {
          assert.deepEqual(bus.at(-1), ['storeByte', 0x7e381f, 0]);
          assert.equal(mem.read16(0x7e381e), 0x7b);
        }
      }
    },
  );
  test(
    'defeat preservation keeps gates, zero records, carried words and captured eligibility (' +
      detached +
      ')',
    () => {
      const { mem, a, bus } = fixture();
      for (const [enabled, object, value] of [
        [false, 0x188, 0],
        [true, 0x189, 0],
        [true, 0x188, 1],
      ]) {
        a.vm.gameplay.preventExploits = enabled;
        assert.equal(keepVampireDefeated(a, object, value, 0), false);
      }
      assert.deepEqual(bus, []);
      for (const id of [0, 0xffff]) {
        a.vm.gameplay.preventExploits = true;
        mem.write8(0x7e0001 + id, 0);
        assert.equal(keepVampireDefeated(a, 0x188, 0, id), false);
        mem.write8(0x7e0001 + id, 0x40);
        const read = a.read;
        a.read = (address) => {
          a.vm.gameplay.preventExploits = false;
          return read(address);
        };
        bus.length = 0;
        assert.equal(keepVampireDefeated(a, 0x188, 0, id), true);
        assert.deepEqual(bus, [
          ['byte', 0x7e0001 + id],
          ['storeWord', 0x7e0003 + id, 0x1538],
        ]);
        a.read = read;
      }
    },
  );
  test(
    'topic policy preserves shift order, duplicate flags and capacity guards (' + detached + ')',
    () => {
      const { mem, a, bus } = fixture(),
        base = W.WRAM + W.TOPIC_LIST,
        flags = W.WRAM + W.TOPIC_FLAGS,
        topics = gameplayRecordState(a).topics;
      [10, 30, 0xff].forEach((value, index) => mem.write8(base + index, value));
      mem.write8(flags, 0xa1);
      mem.write8(flags + 1, 0xb2);
      preparePushkinTopics(a, 67);
      assert.deepEqual(
        bus.filter(([kind]) => kind === 'storeByte'),
        [
          ['storeByte', base + 2, 30],
          ['storeByte', flags + 2, 0xb2],
          ['storeByte', base + 3, 0xff],
          ['storeByte', base + 1, 20],
          ['storeByte', flags + 1, 0],
        ],
      );
      bus.length = 0;
      mem.write8(flags + 1, 0xff);
      preparePushkinTopics(a, 67);
      assert.deepEqual(
        bus.filter(([kind]) => kind === 'storeByte'),
        [['storeByte', flags + 1, 0]],
      );
      for (const end of [49, 50, topics.capacity]) {
        for (let index = 0; index < topics.capacity; index++)
          mem.write8(base + index, index === end ? 0xff : 1);
        bus.length = 0;
        if (end === 49) {
          preparePushkinTopics(a, 67);
          assert.equal(mem.read8(base + 50), 0xff);
        } else {
          assert.throws(
            () => preparePushkinTopics(a, 67),
            (error) =>
              error.reason ===
              (end === 50 ? 'gameplay_topic_list_full' : 'gameplay_topic_list_required'),
          );
          assert.ok(bus.every(([kind]) => kind !== 'storeByte'));
        }
      }
      bus.length = 0;
      preparePushkinTopics(a, 66);
      a.vm.gameplay.bugfixes = false;
      preparePushkinTopics(a, 67);
      assert.deepEqual(bus, []);
    },
  );
  test(
    'saved native callers retain payment result and captured actor/holder values (' +
      detached +
      ')',
    () => {
      const { mem, a } = fixture(),
        state = savedServiceState(mem.wram),
        resources = partyResourcesState(mem);
      resources.fundsLow = 1;
      resources.fundsHigh = 0;
      state.payment = 2;
      state.holder = 0x2222;
      assert.equal(payNuyenNative(a), 0);
      assert.deepEqual([resources.fundsLow, resources.fundsHigh, state.holder], [1, 0, 0x2222]);
      resources.fundsHigh = 1;
      state.payment = 2;
      assert.equal(payNuyenNative(a), 0xffff);
      assert.deepEqual([resources.fundsLow, resources.fundsHigh], [0xffff, 0]);
      const read = mem.read8.bind(mem);
      for (const record of [0, 0xffff]) {
        state.actor = 0;
        state.holder = 0x1234;
        mem.write16(0x7f0002, 0xabcd);
        mem.read8 = (address) => {
          if (address === 0x8db020) {
            state.actor = 7;
            state.holder = 0x5678;
            return record & 0xff;
          }
          return address === 0x8db021 ? record >>> 8 : read(address);
        };
        assert.equal(setActorStateHolderNative(a), 7);
        assert.equal(state.holder, 0x5678);
        assert.equal(mem.read16(0x7f0002), record === 0 ? 0xabcd : 0x1234);
      }
    },
  );
}
