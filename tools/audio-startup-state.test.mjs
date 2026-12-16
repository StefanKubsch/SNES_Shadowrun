import test from 'node:test';
import assert from 'node:assert/strict';
import { soundState } from '../src/state/sound.mjs';
import { gameStartupState } from '../src/state/game-start.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { uploadToApu } from '../src/platform/audio/driver-start.mjs';
import { startAudio } from '../src/system/music.mjs';
import { gameOwnerSequence } from '../src/frontend/game-owner.mjs';
import { attractDemo } from '../src/frontend/title-cycle.mjs';
import { readStateByte } from '../src/state/objects.mjs';

const fixture = () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  detachSceneRoom(wram);
  const state = soundState(wram),
    writes = [],
    reads = [];
  state.commandToken = 0x57;
  let echo = 0xaa;
  const port = {
    read(at, width, site) {
      if (site === 0x81efb1 || site === 0x81efb8) return 0xbb;
      if (site === 0x81efed) return 0xca;
      return echo;
    },
    write(at, value, width, site) {
      writes.push([at, value, width, site]);
      if (at === 0x2140) echo = value;
    },
  };
  const mem = {
    wram,
    gameContent: { soundDriver: new Uint8Array(0xc55) },
    read8(at) {
      reads.push(at);
      return at & 0xff;
    },
  };
  return { wram, state, mem, port, writes, reads };
};
test('driver upload wraps counters, publishes no source and clears token after final output', () => {
  const { wram, state, mem, port, writes, reads } = fixture();
  uploadToApu(
    mem,
    port,
    Uint8Array.from({ length: 257 }, (_, n) => n),
    0x200,
  );
  const data = writes.filter((v) => v[3] === 0x81effa).map((v) => v[1]);
  assert.equal(data.length, 257);
  assert.deepEqual(data.slice(-2), [255, 0]);
  assert.deepEqual(reads, []);
  assert.deepEqual(
    writes
      .filter((v) => v[3] === 0x81effe)
      .slice(-2)
      .map((v) => v[1]),
    [255, 0],
  );
  assert.deepEqual(
    writes.slice(-5).map((v) => v.slice(0, 2)),
    [
      [0x2141, 0],
      [0x2142, 0],
      [0x2143, 2],
      [0x2140, 2],
      [0x2140, 0],
    ],
  );
  assert.equal(state.commandToken, 0);
  // The original's source pointer at 89 to 8B is scratch; no address is published.
  for (const at of [0x89, 0x8a, 0x8b]) assert.equal(readStateByte(wram, at), 0);
});
test('driver failures retain music and old token', () => {
  const { wram, state, mem, port } = fixture();
  const write = port.write;
  port.write = (...args) => {
    if (args[3] === 0x81eff2) throw new Error('final clear');
    write(...args);
  };
  assert.throws(() => uploadToApu(mem, port, [0x56], 0x200), /final clear/);
  assert.equal(state.commandToken, 0x57);
  port.read = () => {
    throw new Error('ready');
  };
  assert.throws(
    () =>
      startAudio({
        wram,
        mem,
        port,
        audio: new Proxy({}, { get: () => () => assert.fail('unexpected command') }),
      }),
    /ready/,
  );
  assert.equal(state.music, 0xffff);
  assert.equal(state.commandToken, 0x57);
});
test('driver start commands follow upload and frontend startup defers shared state writes', () => {
  const { wram, state, mem, port } = fixture(),
    commands = [],
    request = (command, value) => {
      assert.equal(state.music, 0xffff);
      assert.equal(state.commandToken, 0);
      commands.push([command, value]);
    };
  startAudio({
    wram,
    mem,
    port,
    audio: {
      volume: (value) => request(8, value),
      songLevel: (value) => request(13, value),
    },
  });
  assert.deepEqual(commands, [
    [8, 0],
    [13, 0x2020],
  ]);
  const h = { a: { mem } },
    startup = gameStartupState(wram);
  startup.musicOptions = 0x5555;
  const owner = gameOwnerSequence(h, {});
  const prepare = owner.next().value;
  assert.equal(startup.musicOptions, 0x5555);
  prepare();
  assert.equal(startup.musicOptions, 3);
  startup.timer = 0x1234;
  const demo = attractDemo(h, {}),
    stop = demo.next().value;
  assert.equal(startup.timer, 0x1234);
  stop();
  assert.equal(startup.timer, 0xffff);
});
