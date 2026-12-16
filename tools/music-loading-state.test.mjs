import test from 'node:test';
import assert from 'node:assert/strict';
import { soundState } from '../src/state/sound.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import {
  loadSampleSet,
  loadSoundDirectory,
  setMusicMode,
  startSong,
} from '../src/system/music.mjs';

// A sound set with item 7, which music mode 3 loads, and a player that lists requests.
const fixture = () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  const state = soundState(wram),
    commands = [];
  // The directory pointer holds the loaded set's index from 1.
  state.directory.offset = 1;
  const set = {
    number: 0,
    items: new Map([[7, { sample: 0, slot: 0 }]]),
    modes: [{ mode: 3, item: 7 }],
  };
  const mem = { wram, gameContent: { soundSets: [set] }, read8: () => assert.fail('image read') };
  const sound = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          commands.push([name, ...args]),
    },
  );
  return { state, mem, port: { sound }, commands };
};
test('a sample load requests only items the loaded set has', () => {
  const { mem, port, commands } = fixture();
  loadSampleSet(mem, port, 0x8007);
  loadSampleSet(mem, port, 0x8008);
  loadSampleSet(mem, port, 0x0007);
  assert.deepEqual(commands, [['loadSamples', 7]]);
});
test('music loading keeps full mode publication, live mode matches and stop boundaries', () => {
  const { mem, state, port, commands } = fixture();
  setMusicMode(mem, port, 0x1200);
  assert.equal(state.music, 0x1200);
  assert.deepEqual(commands, [
    ['song', 0],
    ['songLevel', 0x2020],
    ['volumeTarget', 0x7f7f],
  ]);
  startSong(mem, port, 3);
  assert.equal(state.modeByte, 3);
  assert.equal(state.music, 0x1200);
  assert.deepEqual(commands.slice(-3), [
    ['song', 0],
    ['loadSamples', 7],
    ['song', 3],
  ]);
  port.sound = new Proxy(
    {},
    {
      get: () => () => {
        throw new Error('stop failure');
      },
    },
  );
  assert.throws(() => setMusicMode(mem, port, 0xabcd), /stop failure/);
  assert.equal(state.music, 0xabcd);
  assert.equal(state.modeByte, 3);
});
test('a loaded set publishes its index and loads with the arrangement of the picture rate', () => {
  const { mem, state, port, commands } = fixture();
  state.directory.offset = 0;
  loadSoundDirectory(mem, port, 0);
  assert.equal(state.directory.offset, 1);
  assert.deepEqual(commands, [['loadSet', 0, false]]);
  assert.throws(() => loadSoundDirectory(mem, port, 3), /sound_directory_required/);
  state.directory.offset = 2;
  assert.throws(() => loadSampleSet(mem, port, 0x8007), /sound_directory_required/);
});
