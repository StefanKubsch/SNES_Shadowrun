import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory } from './cartridge-harness.mjs';
import { frameControlState } from '../src/state/frame-control.mjs';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import {
  SCENE_COMMAND_CALLBACK,
  SCENE_COMMAND_PACKED_PICTURE,
  SCENE_COMMAND_PALETTE,
} from '../src/data/scene-commands.mjs';
import { runSceneList } from '../src/system/scene-list.mjs';
import { copyPalette, PALETTE_SHADOW } from '../src/platform/scene-palette.mjs';
import { heldPad } from '../src/game/credits.mjs';
import { readStateByte, writeStateByte } from '../src/state/objects.mjs';

const fixture = () => {
  const mem = cartridgeMemory(undefined);
  detachFrontend(mem.wram);
  detachCameraMaps(mem.wram);
  return { mem, state: frameControlState(mem.wram) };
};
test('scene lists keep full callback bank words and partial argument failures', () => {
  const { mem, state } = fixture(),
    list = 0x7f8000;
  const command = mem.gameContent.sceneDispatch.entries.findIndex(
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
});
test('packed scene pictures read live arguments before staging the complete upload', () => {
  const { mem } = fixture(),
    list = 0x7f8000,
    source = 0x829000,
    staging = 0x7e46a8,
    command = mem.gameContent.sceneDispatch.entries.findIndex(
      (entry) => entry.operation === SCENE_COMMAND_PACKED_PICTURE,
    ),
    read = mem.read8.bind(mem),
    events = [];
  assert.ok(command > 0);
  mem.gameContent = {
    ...mem.gameContent,
    packedStreams: new Map([
      [source, { hasHeader: true, state: { limit: 2 }, runs: [Uint8Array.of(0x12, 0x34)] }],
    ]),
  };
  [command, 0x78, 0x56, 0x00, 0x90, 0x82, 0xab, 0x02, 0x00, 0x00].forEach((value, i) =>
    mem.write8(list + i, value),
  );
  let badLength = true;
  mem.read8 = (at) => {
    if (at >= list && at <= list + 9) events.push(at - list);
    if (badLength && at === list + 8) throw new Error('upload length');
    return read(at);
  };
  const video = {
    video: {
      transfer(channel, upload, order) {
        events.push('upload');
        assert.equal(channel, 0);
        assert.deepEqual(upload, { to: 'vram', address: 0x5678, bytes: 2, source: staging });
        assert.deepEqual(order, [
          'increment',
          'mode',
          'target',
          'address',
          'bytes',
          'source',
          'bank',
          'start',
        ]);
        assert.deepEqual([read(staging), read(staging + 1)], [0x12, 0x34]);
      },
    },
  };
  assert.throws(() => runSceneList(mem, video, {}, list), /upload length/);
  assert.deepEqual(events, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([read(staging), read(staging + 1)], [0, 0]);
  events.length = 0;
  badLength = false;
  runSceneList(mem, video, {}, list);
  assert.deepEqual(events, [0, 1, 2, 3, 4, 5, 6, 7, 8, 'upload', 9]);
});

test('scene palettes fill the shadow before output and keep partial copies', () => {
  const { mem } = fixture(),
    source = 0x7f8000;
  [0x12, 0x34, 0x56, 0x78].forEach((v, i) => mem.write8(source + i, v));
  const shadow = (offset) => readStateByte(mem.wram, PALETTE_SHADOW + offset);
  assert.throws(
    () =>
      copyPalette(
        mem,
        {
          video: {
            setColourBytes(first, bytes) {
              assert.equal(first, 1);
              assert.deepEqual(bytes, [0x12, 0x34, 0x56, 0x78]);
              assert.deepEqual([2, 3, 4, 5].map(shadow), [0x12, 0x34, 0x56, 0x78]);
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
  // A source read that fails leaves the bytes copied before it in the shadow.
  writeStateByte(mem.wram, PALETTE_SHADOW, 0);
  writeStateByte(mem.wram, PALETTE_SHADOW + 1, 0);
  const read = mem.read8.bind(mem);
  mem.read8 = (at) => {
    if (at === source + 1) throw new Error('read');
    return read(at);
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
    /read/,
  );
  assert.deepEqual([0, 1].map(shadow), [0x12, 0]);
  mem.read8 = read;
  const input = gameFrameState(mem.wram);
  input.padHeld = 0xabcd;
  assert.equal(heldPad(mem.wram), 0xabcd);
});
test('scene list palette reads the second source byte after the first shadow write', () => {
  const { mem } = fixture(),
    list = 0x7f8000,
    source = 0x7e0000 + PALETTE_SHADOW - 1,
    command = mem.gameContent.sceneDispatch.entries.findIndex(
      (entry) => entry.operation === SCENE_COMMAND_PALETTE,
    ),
    read = mem.read8.bind(mem),
    events = [];
  assert.ok(command > 0);
  [command, 1, 0, 0x7e, 0xab, source & 0xff, (source >>> 8) & 0xff, 0].forEach((value, i) =>
    mem.write8(list + i, value),
  );
  mem.write8(source, 0x45);
  mem.write8(source + 1, 0x67);
  mem.read8 = (at) => {
    events.push(at);
    return read(at);
  };
  runSceneList(
    mem,
    {
      video: {
        setColourBytes(first, bytes) {
          events.push('palette');
          assert.equal(first, 0);
          assert.deepEqual(bytes, [0x45, 0x45]);
          assert.equal(read(source + 2), 0x45);
        },
      },
    },
    {},
    list,
  );
  assert.deepEqual(events, [
    ...Array.from({ length: 7 }, (_, i) => list + i),
    source,
    source + 1,
    'palette',
    list + 7,
  ]);
});

test('zero palette count transfers every byte with distinct source and shadow wrapping', () => {
  const { mem } = fixture();
  let reads = 0;
  mem.read8 = (at) => {
    assert.equal(at, (0xff8000 + reads) & 0xffffff);
    return reads++ & 0xff;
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
  // The shadow offset starts at FFFE and wraps; a copy that long runs on past the
  // shadow, over the storage that follows it.
  assert.equal(readStateByte(mem.wram, PALETTE_SHADOW + 65534), 0);
  assert.equal(readStateByte(mem.wram, PALETTE_SHADOW + 65533), 255);
  assert.equal(readStateByte(mem.wram, PALETTE_SHADOW), 2);
});
