import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { randomState } from '../src/state/random.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import {
  randomWord,
  rangeMask,
  randomBelow,
  drawBelowInDirectPage,
} from '../src/system/random.mjs';
import { randomBelowNative, randomByteNative } from '../src/script/native-script-leaves.mjs';
import * as W from '../src/data/wram.mjs';
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachFrontend(mem.wram);
      detachSceneRoom(mem.wram);
    }
    return { mem, state: randomState(mem.wram) };
  };
  test(
    'random byte retains live counter phases, late repeat check and adjacent state (' +
      detached +
      ')',
    () => {
      for (const native of [false, true]) {
        const { mem, state } = fixture(),
          reads = [];
        mem.write16(W.WRAM + W.RANDOM_BYTE, 0x9a00);
        const read = (address, width, site) => {
          reads.push([address, width, site]);
          if (address === 0x2137) {
            state.lastByte = 3;
            state.frame.counter = 0x1234;
            return 0;
          }
          if (address === 0x213c) {
            state.frame.counterHigh = 0xab;
            return 0x55;
          }
          state.lastByte = 0xff;
          state.frame.counter = 0x7777;
          return 0x39;
        };
        const value = native ? randomByteNative({ mem, busRead: read }) : randomWord(mem, { read });
        // The source permutation gives byte[3]=26h and byte[47h]=6Dh.
        assert.equal(value, 0xc612);
        assert.equal(state.lastByte, 0);
        assert.equal(state.frame.counter, 0x7777);
        assert.equal(mem.read8(W.WRAM + W.RANDOM_BYTE + 1), 0x9a);
        assert.deepEqual(reads, [
          [0x2137, 1, 0x80c566],
          [0x213c, 1, 0x80c572],
          [0x213d, 1, 0x80c57f],
        ]);
      }
    },
  );
  test(
    'random rejection and caller publication retain their distinct timing (' + detached + ')',
    () => {
      for (const entry of ['service', 'caller', 'native']) {
        const { mem, state } = fixture(),
          counter = { draws: 5 };
        state.draw = 3;
        state.range = 0x1111;
        state.mask = 0x2222;
        let attempts = 0;
        const read = (address) => {
          if (address === 0x2137) {
            assert.deepEqual(
              [state.draw, state.range, state.mask],
              entry === 'native' ? [3, 3, 3] : [3, 0x1111, 0x2222],
            );
            assert.ok(attempts < 2);
            state.lastByte = 0;
            state.frame.counter = 0x1a ^ [3, 2][attempts++];
          }
          return 0;
        };
        if (entry === 'service') {
          assert.equal(randomBelow(mem, { read }, 3, counter), 2);
          assert.equal(counter.draws, 7);
          assert.deepEqual([state.draw, state.range, state.mask], [3, 0x1111, 0x2222]);
        } else if (entry === 'caller') {
          assert.equal(drawBelowInDirectPage(mem, { read }, 3), 2);
          assert.deepEqual([state.draw, state.range, state.mask], [2, 3, 3]);
        } else {
          assert.deepEqual(randomBelowNative({ mem, busRead: read }), {
            zeroLimit: false,
            attempts: 2,
            mask: 3,
          });
          assert.deepEqual([state.draw, state.range, state.mask], [2, 3, 3]);
        }
        assert.equal(attempts, 2);
      }
    },
  );
  test(
    'random zero and failed observations preserve caller workspace boundaries (' + detached + ')',
    () => {
      const { mem, state } = fixture(),
        read = () => {
          throw new Error('observation failed');
        };
      state.draw = 7;
      state.range = 0x1111;
      state.mask = 0x2222;
      const counter = { draws: 5 };
      assert.equal(randomBelow(mem, { read }, 0, counter), 0);
      assert.equal(counter.draws, 5);
      assert.equal(drawBelowInDirectPage(mem, { read }, 0), 0);
      assert.deepEqual(randomBelowNative({ mem, busRead: read }), {
        zeroLimit: true,
        attempts: 0,
        mask: null,
      });
      assert.deepEqual([state.draw, state.range, state.mask], [0, 0x1111, 0x2222]);
      assert.throws(() => drawBelowInDirectPage(mem, { read }, 3), /observation failed/);
      assert.deepEqual([state.draw, state.range, state.mask], [3, 0x1111, 0x2222]);
      assert.throws(() => randomBelowNative({ mem, busRead: read }), /observation failed/);
      assert.deepEqual([state.draw, state.range, state.mask], [3, 3, 3]);
      assert.deepEqual(
        [1, 2, 3, 0x8000, 0xffff].map((range) => rangeMask(mem, range)),
        [1, 3, 3, 0xffff, 0xffff],
      );
    },
  );
}
