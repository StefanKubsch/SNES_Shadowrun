import { STATE_LAYOUT } from '../src/state/state-layout.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { loadSave } from './mesen-plans.mjs';
import { livePlanDriver } from './live-plan-driver.mjs';
import { BADGE_BUY_LIVE_PLAN } from './live-plans.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { applyCheats, JAKE_STATE_RECORD } from '../src/game/cheats.mjs';
import { sceneRoomState } from '../src/state/scene-room.mjs';
import { CHEAT_MASK } from '../src/game/cheat-settings.mjs';
import { counterBytes } from '../src/platform/devices.mjs';

test(
  'enabling all cheats during play keeps every real gunshot at full Stamina',
  { timeout: 180000 },
  () => {
    // The established apartment-to-alley route, ending under the orc's fire.
    // Observe real damage stores in the named actor record, excluding pad refills.
    const plan = [...BADGE_BUY_LIVE_PLAN.slice(3, 39), ['wait', 1500]];
    let game,
      driver,
      applyingCheats = false;
    game = new LiveGame(cartridge, {
      sram: new Uint8Array(loadSave('apartment')),
      counter: counterBytes(0x1234567),
      pad: (k) => {
        game.vm.cheats = k < 5000 ? 0 : CHEAT_MASK;
        applyingCheats = true;
        try {
          applyCheats(game);
        } finally {
          applyingCheats = false;
        }
        if (k < 5000)
          return [3000, 3300, 3600].some((at) => k >= at && k < at + 4)
            ? 0x1000
            : k >= 3150 && k < 3154
              ? 0x0400
              : 0;
        driver ??= livePlanDriver(plan, game.memory.wram, () => game.loop.rounds);
        return driver.pad(k);
      },
    });
    const hits = [];
    const owner = sceneRoomState(game.memory.wram),
      healthIndex = JAKE_STATE_RECORD + 2 - STATE_LAYOUT.sceneRoom.actorRecords;
    owner.actorRecords = new Proxy(owner.actorRecords, {
      get(records, key) {
        const value = Reflect.get(records, key, records);
        return typeof value === 'function' ? value.bind(records) : value;
      },
      set(records, index, value) {
        if (!applyingCheats && game.nmis >= 5000 && index === String(healthIndex)) {
          // The trace identifies the actual damage path; other health writes do not
          // establish that the enemy has hit Jake. This observer stays test-only.
          if (new Error().stack.includes('at damageRecord (')) hits.push(value);
        }
        return Reflect.set(records, index, value);
      },
    });
    while (!driver?.done() && game.nmis < 18000) game.step();
    assert.ok(driver?.done(), 'the live route completes');
    assert.ok(hits.length >= 3, 'several enemy shots actually reach the damage store');
    assert.ok(
      hits.every((value) => value === 200),
      `all actual hit results remain full: ${hits}`,
    );
    assert.equal(game.memory.read8(0x7e33de), 200);
    assert.equal(game.vm.cheats, CHEAT_MASK);
  },
);
