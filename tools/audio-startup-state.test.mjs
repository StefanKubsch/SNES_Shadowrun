import test from 'node:test';
import assert from 'node:assert/strict';
import { soundState } from '../src/state/sound.mjs';
import { gameStartupState } from '../src/state/game-start.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { startAudio } from '../src/system/music.mjs';
import { gameOwnerSequence } from '../src/frontend/game-owner.mjs';
import { attractDemo } from '../src/frontend/title-cycle.mjs';

test('the player starts before the start requests and frontend startup defers shared state writes', () => {
  const wram = new Uint8Array(0x20000);
  detachFrontend(wram);
  detachSceneRoom(wram);
  const state = soundState(wram),
    commands = [],
    request = (name) => (value) => {
      assert.equal(state.music, 0xffff);
      commands.push(value === undefined ? [name] : [name, value]);
    };
  startAudio({
    wram,
    mem: { wram },
    audio: { start: request('start'), volume: request('volume'), songLevel: request('songLevel') },
  });
  assert.deepEqual(commands, [['start'], ['volume', 0], ['songLevel', 0x2020]]);
  const h = { a: { mem: { wram } } },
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
