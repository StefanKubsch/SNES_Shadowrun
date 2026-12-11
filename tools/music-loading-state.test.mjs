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

const fixture = () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  const state = soundState(wram),
    writes = [],
    commands = [];
  // The directory pointer holds the loaded directory's index from 1.
  state.directory.offset = 1;
  state.directory.bank = 0;
  // Raw bytes cross the destination low-byte boundary; the repeat follows it.
  const list = {
      address: 0x2000,
      total: 4,
      destination: 0x12ff,
      chunks: [{ bytes: Uint8Array.of(0xaa, 0xbb) }, { fill: 1, word: 0xddcc }],
    },
    directory = {
      number: 0,
      address: 0x1000,
      base: list,
      items: [{ id: 7, list }],
      modes: [{ mode: 3, item: 7 }],
    };
  let parameter;
  const mem = {
    wram,
    gameContent: { soundDirectories: [directory] },
    read8: () => assert.fail('image read'),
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
  return { state, mem, port, writes, commands };
};
test('sample loading keeps raw destination wrapping and repeated pairs', () => {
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
});
test('music loading keeps full mode publication, live mode matches and stop boundaries', () => {
  const { mem, state, port, commands } = fixture();
  setMusicMode(mem, port, 0x1200);
  assert.equal(state.music, 0x1200);
  assert.deepEqual(commands, [
    [4, 0],
    [13, 0x2020],
    [2, 0x7f7f],
  ]);
  startSong(mem, port, 3);
  assert.equal(state.modeByte, 3);
  assert.equal(state.music, 0x1200);
  assert.deepEqual(commands.at(-1), [4, 3]);
  port.write = () => {
    throw new Error('stop failure');
  };
  assert.throws(() => setMusicMode(mem, port, 0xabcd), /stop failure/);
  assert.equal(state.music, 0xabcd);
  assert.equal(state.modeByte, 3);
});
test('a loaded directory publishes its index and bank and uploads its base list', () => {
  const { mem, state, port, commands } = fixture();
  mem.gameContent.soundDirectories[0].address = 0x981000;
  state.directory.offset = 0;
  loadSoundDirectory(mem, port, 0);
  assert.deepEqual([state.directory.offset, state.directory.bank], [1, 0x98]);
  assert.deepEqual(commands[0], [1, 4]);
  // The command and three full pairs; the closing zero byte waits as a half pair.
  assert.equal(state.commandToken, 4);
  assert.throws(() => loadSoundDirectory(mem, port, 3), /sound_directory_required/);
  state.directory.offset = 2;
  assert.throws(() => loadSampleSet(mem, port, 0x8007), /sound_directory_required/);
});
