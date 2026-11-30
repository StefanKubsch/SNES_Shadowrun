import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { frameControlState } from '../src/state/frame-control.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { sceneListCommands, SCENE_COMMAND_CALLBACK } from '../src/data/scene-commands.mjs';
import { copyPalette, runSceneList } from '../src/system/scene-list.mjs';
import * as W from '../src/data/wram.mjs';
import { heldPad } from '../src/game/credits.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachFrontend(mem.wram);
      detachCameraMaps(mem.wram);
    }
    return { mem, state: frameControlState(mem.wram) };
  };
  test(
    'scene lists keep full callback bank words and partial argument failures (' + detached + ')',
    () => {
      const { mem, state } = fixture(),
        list = 0x7f8000;
      const command = sceneListCommands(mem).findIndex(
        (v) => v.operation === SCENE_COMMAND_CALLBACK,
      );
      assert.ok(command > 0);
      const bytes = [command, 0x34, 0x12, 0x81, 0xab, 0];
      bytes.forEach((v, i) => mem.write8(list + i, v));
      state.callback = 0x998877;
      const read = mem.read8.bind(mem);
      mem.read8 = (at) => {
        if (at === list + 3) {
          assert.equal(state.callbackOffset, 0x1234);
          assert.equal(state.callbackBankWord, 0x99);
        }
        return read(at);
      };
      runSceneList(mem, { video: {} }, {}, list);
      assert.equal(state.callback, 0x811234);
      assert.equal(state.callbackBankWord, 0xab81);
      mem.read8 = (at) => {
        if (at === list + 4) throw new Error('bank byte');
        return read(at);
      };
      state.callback = 0x998877;
      assert.throws(() => runSceneList(mem, { video: {} }, {}, list), /bank byte/);
      assert.equal(state.callback, 0x991234);
      assert.equal(state.callbackBankWord, 0xab99);
      mem.read8 = read;
      mem.write8(list, 0xff);
      assert.throws(
        () => runSceneList(mem, { video: {} }, {}, list),
        (error) => error.reason === 'main_scene_command_frontier',
      );
      assert.equal(state.callback, 0x991234);
    },
  );
  test(
    'scene palettes retain ordered writes before output and partial write failures (' +
      detached +
      ')',
    () => {
      const { mem } = fixture(),
        source = 0x7f8000;
      [0x12, 0x34, 0x56, 0x78].forEach((v, i) => mem.write8(source + i, v));
      const writes = [],
        write = mem.write8.bind(mem);
      mem.write8 = (...args) => {
        writes.push(args);
        write(...args);
      };
      assert.throws(
        () =>
          copyPalette(
            mem,
            {
              video: {
                setColourBytes(first, bytes) {
                  assert.equal(first, 1);
                  assert.deepEqual(bytes, [0x12, 0x34, 0x56, 0x78]);
                  assert.deepEqual(writes, [
                    [W.WRAM + W.PALETTE_SHADOW + 2, 0x12],
                    [W.WRAM + W.PALETTE_SHADOW + 3, 0x34],
                    [W.WRAM + W.PALETTE_SHADOW + 4, 0x56],
                    [W.WRAM + W.PALETTE_SHADOW + 5, 0x78],
                  ]);
                  throw new Error('output');
                },
              },
            },
            source,
            1,
            2,
          ),
        /output/,
      );
      writes.length = 0;
      mem.write8 = (...args) => {
        if (writes.length === 1) throw new Error('write');
        writes.push(args);
        write(...args);
      };
      assert.throws(
        () =>
          copyPalette(
            mem,
            {
              video: {
                setColourBytes() {
                  assert.fail('unexpected output');
                },
              },
            },
            source,
            0,
            2,
          ),
        /write/,
      );
      assert.deepEqual(writes, [[W.WRAM + W.PALETTE_SHADOW + 0, 0x12]]);
      const input = gameFrameState(mem.wram);
      input.padHeld = 0xabcd;
      assert.equal(heldPad(mem.wram), 0xabcd);
    },
  );
  test(
    'zero palette count transfers every byte with distinct source and shadow wrapping (' +
      detached +
      ')',
    () => {
      const { mem } = fixture();
      let reads = 0,
        writes = 0,
        first,
        last;
      mem.read8 = (at) => {
        assert.equal(at, (0xff8000 + reads) & 0xffffff);
        return reads++ & 0xff;
      };
      mem.write8 = (at, value) => {
        if (writes === 0) first = [at, value];
        last = [at, value];
        writes++;
      };
      copyPalette(
        mem,
        {
          video: {
            setColourBytes(start, bytes) {
              assert.equal(start, 0x7fff);
              assert.equal(bytes.length, 65536);
              assert.equal(bytes.at(-1), 255);
            },
          },
        },
        0xff8000,
        0x7fff,
        0,
      );
      assert.equal(reads, 65536);
      assert.equal(writes, 65536);
      assert.deepEqual(first, [W.WRAM + W.PALETTE_SHADOW + 65534, 0]);
      assert.deepEqual(last, [W.WRAM + W.PALETTE_SHADOW + 65533, 255]);
    },
  );
}
