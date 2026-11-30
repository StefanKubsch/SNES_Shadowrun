import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { playOptionsState, JAKE_STATE_RECORD } from '../src/state/play-options.mjs';
import { applyCheats } from '../src/game/cheats.mjs';
import { CHEAT_MASK, CHEAT } from '../src/game/cheat-settings.mjs';
import { saveAnywhereReachable } from '../src/game/save-anywhere.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachMatrix } from '../src/state/matrix.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { toWram } from './to-wram.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  const fixture = (mask = CHEAT_MASK) => {
    const memory = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(memory.wram);
      detachCombat(memory.wram);
      detachMatrix(memory.wram);
      detachFrontend(memory.wram);
    }
    return { memory, vm: { cheats: mask }, controlNmi: 10, nmis: 11, choosing: false };
  };
  test(`play options preserve matrix gating, dead health and spent magic (${detached})`, () => {
    for (const [callback, record, live] of [
      [0x81bec3, JAKE_STATE_RECORD, true],
      [0x80bec3, JAKE_STATE_RECORD, true],
      [0x81bec2, JAKE_STATE_RECORD, true],
      [0x81bec3, 0x3400, true],
      [0x81bec3, JAKE_STATE_RECORD, false],
    ]) {
      const game = fixture(),
        mem = game.memory,
        state = playOptionsState(mem.wram),
        jake = jakeState(mem);
      state.storyStage = 1;
      jake.body = 3;
      jake.maxHealth = 30;
      state.health = live ? 5 : 0;
      state.deckerRecord = record;
      state.deckerHealth = 17;
      state.computerSkill = 0x7b;
      state.matrixHealth = 0x1234;
      mem.write16Bank0(W.NMI_CALLBACK, callback & 0xffff);
      mem.write8(W.NMI_CALLBACK_BANK, callback >>> 16);
      const active = callback === 0x81bec3 && record === JAKE_STATE_RECORD;
      applyCheats(game);
      assert.equal(state.health, live ? 200 : 0);
      assert.equal(state.matrixHealth, active ? 200 : 0x1234);
      assert.equal(state.deckerHealth, active ? 200 : 17);
      assert.equal(state.computerSkill, active ? 6 : 0x7b);
      assert.deepEqual([state.fundsLow, state.fundsHigh], [0xffff, 0xffff]);
      assert.equal(runnerState(mem, 0).magicPoints, 200);
      runnerState(mem, 0).magicPoints = 7;
      applyCheats(game);
      assert.equal(runnerState(mem, 0).magicPoints, 7);
      game.vm.cheats = 0;
      const before = toWram(mem);
      applyCheats(game);
      assert.deepEqual(toWram(mem), before);
    }
  });
  test(`health-only assistance keeps the adjacent computer byte (${detached})`, () => {
    const game = fixture(CHEAT.health),
      mem = game.memory,
      state = playOptionsState(mem.wram),
      jake = jakeState(mem);
    state.storyStage = 1;
    jake.body = 3;
    jake.maxHealth = 30;
    state.deckerRecord = JAKE_STATE_RECORD;
    state.computerSkill = 0x7b;
    mem.write16Bank0(W.NMI_CALLBACK, 0xbec3);
    mem.write8(W.NMI_CALLBACK_BANK, 0x81);
    applyCheats(game);
    assert.equal(state.deckerHealth, 30);
    assert.equal(state.computerSkill, 0x7b);
    assert.equal(state.matrixHealth, 30);
    assert.equal(state.health, 0);
  });
  test(`save availability retains control, scene and timer boundaries (${detached})`, () => {
    const game = fixture(),
      state = playOptionsState(game.memory.wram);
    state.sceneRequest = 0xffff;
    state.timer = 0x8000;
    const before = toWram(game.memory);
    assert.equal(saveAnywhereReachable(game), true);
    for (const [owner, name, value] of [
      [game, 'controlNmi', -1],
      [game, 'nmis', 12],
      [game, 'choosing', true],
      [state, 'sceneRequest', 0],
      [state, 'timer', 0x7fff],
    ]) {
      const previous = owner[name];
      owner[name] = value;
      assert.equal(saveAnywhereReachable(game), false, name);
      owner[name] = previous;
    }
    assert.deepEqual(toWram(game.memory), before);
    assert.equal(playOptionsState(game.memory.wram), state);
  });
}
