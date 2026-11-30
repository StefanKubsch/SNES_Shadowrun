import test from 'node:test';
import assert from 'node:assert/strict';
import { soundState } from '../src/state/sound.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import {
  loadSampleSet,
  loadSoundDirectory,
  setMusicMode,
  startSong,
} from '../src/apu/music-mode.mjs';

for (const detached of [false, true]) {
  const fixture = () => {
    const wram = new Uint8Array(0x20000);
    if (detached) detachFrontend(wram);
    const state = soundState(wram),
      data = new Map(),
      writes = [],
      commands = [];
    state.directory.offset = 0x1000;
    state.directory.bank = 0;
    const put = (at, ...bytes) => bytes.forEach((v, i) => data.set(at + i, v));
    put(0x1000, 0x40, 0);
    put(0x1005, 7, 0, 0x20, 0, 0xff);
    // Raw bytes cross the destination low-byte boundary; the repeat follows it.
    put(0x2000, 6, 0, 0xff, 0x12, 2, 0, 0, 0x30, 0, 1, 0x80, 0xcc, 0xdd);
    put(0x3000, 0xaa, 0xbb);
    put(0x1040, 3, 7, 0);
    let parameter;
    const mem = {
      wram,
      read8(at) {
        if (!data.has(at)) throw new Error('missing ' + at.toString(16));
        return data.get(at);
      },
    };
    const port = {
      read() {
        return state.commandToken;
      },
      write(at, value, width) {
        writes.push([at, value, width]);
        if (at === 0x2142 && width === 2) parameter = value;
        if (at === 0x2141 && width === 1 && writes.at(-2)?.[2] === 2)
          commands.push([value, parameter]);
      },
    };
    return { state, mem, port, put, writes, commands };
  };
  test(
    'sample loading keeps raw destination wrapping and repeated pairs (' + detached + ')',
    () => {
      const { mem, state, port, writes } = fixture();
      loadSampleSet(mem, port, 0x8007);
      assert.deepEqual(
        writes.map((v) => v.slice(0, 2)),
        [
          [0x2142, 2],
          [0x2141, 0x10],
          [0x2140, 1],
          [0x2141, 0xff],
          [0x2142, 0x12],
          [0x2140, 2],
          [0x2141, 0xaa],
          [0x2142, 0xbb],
          [0x2140, 3],
          [0x2142, 2],
          [0x2141, 0x10],
          [0x2140, 4],
          [0x2141, 1],
          [0x2142, 0x12],
          [0x2140, 5],
          [0x2141, 0xcc],
          [0x2142, 0xdd],
          [0x2140, 6],
        ],
      );
      assert.equal(state.pairPending, 0);
      assert.equal(state.commandToken, 6);
    },
  );
  test(
    'music loading keeps full mode publication, live mode matches and stop boundaries (' +
      detached +
      ')',
    () => {
      const { mem, state, port, commands } = fixture();
      setMusicMode(mem, port, 0x1200);
      assert.equal(state.music, 0x1200);
      assert.deepEqual(commands, [
        [4, 0],
        [13, 0x2020],
        [2, 0x7f7f],
      ]);
      const read = mem.read8;
      mem.read8 = (at) => {
        if (at === 0x1040) state.modeByte = 9;
        return read(at);
      };
      startSong(mem, port, 3);
      assert.equal(state.modeByte, 9);
      assert.equal(state.music, 0x1200);
      assert.deepEqual(commands.slice(-2), [
        [4, 0],
        [4, 9],
      ]);
      port.write = () => {
        throw new Error('stop failure');
      };
      assert.throws(() => setMusicMode(mem, port, 0xabcd), /stop failure/);
      assert.equal(state.music, 0xabcd);
      assert.equal(state.modeByte, 9);
    },
  );
  test(
    'directory bytes publish individually and the captured directory survives content mutation (' +
      detached +
      ')',
    () => {
      const { mem, state, port, put } = fixture();
      put(0x98fffa, 0x34, 0x12, 0);
      const read = mem.read8;
      mem.read8 = (at) => {
        if (at === 0x98fffb) throw new Error('directory byte');
        return read(at);
      };
      assert.throws(() => loadSoundDirectory(mem, port, 0), /directory byte/);
      assert.equal(state.directory.address, 0x1034);
      state.directory.offset = 0x1000;
      mem.read8 = (at) => {
        if (at === 0x1005) state.directory.offset = 0x5000;
        return read(at);
      };
      loadSampleSet(mem, port, 0x8007);
      assert.equal(state.directory.address, 0x5000);
      assert.equal(state.commandToken, 6);
    },
  );
}
