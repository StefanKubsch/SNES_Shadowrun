import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { mainLoopState } from '../src/state/main-loop.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import {
  startTimeLimit,
  stopTimeLimit,
  timeLimitRunning,
  timeLimitSequence,
} from '../src/game/time-limit.mjs';
import { playerZonesSequence } from '../src/game/player-zones.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`timer and zones retain stopped and captured-position behaviour (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = mainLoopState(mem),
      a = { mem },
      h = { a };
    startTimeLimit(mem);
    assert.deepEqual([state.timer.hours, state.timer.frames], [29, 0xdd4]);
    stopTimeLimit(mem);
    assert.equal(timeLimitRunning(mem), 0xffff);
    for (const step of timeLimitSequence(h, [])) step();
    assert.equal(state.timer.frames, 0xdd4);
    state.timer.hours = 0;
    state.timer.frames = 3;
    for (const step of timeLimitSequence(h, [])) step();
    assert.equal(state.timer.frames, 2);
    state.timer.frames = 0;
    assert.equal(timeLimitRunning(mem), 0);
    state.room.playerObject = 0;
    setObjectWord(mem, 'x', 0, 4);
    state.room.scriptList.offset = 0x6000;
    state.room.scriptList.bank = 0x7e;
    mem.write8(W.WRAM + 0x6000, 2);
    for (let n = 0; n < 2; n++) {
      for (const [i, value] of [0, 0, 0, 1, 1, 1, n].entries())
        mem.write16(W.WRAM + 0x6001 + n * 14 + i * 2, value);
    }
    mem.write8(W.WRAM + 0x601d, 0);
    const scripts = [];
    a.tasks = {
      append(script) {
        scripts.push(script);
        setObjectWord(mem, 'x', 0, 400);
        state.zone.x = 100;
        return 0;
      },
    };
    const zones = {};
    for (const step of playerZonesSequence(h, [], zones)) step();
    assert.deepEqual(scripts, [0, 1]);
    assert.equal(zones.changed, false);
    assert.equal(state.zone.count, 0xffff);
    assert.equal(state.zone.listIndex, 2);
  });
