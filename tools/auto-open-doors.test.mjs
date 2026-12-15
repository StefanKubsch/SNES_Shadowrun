// Auto-open doors (gameplay key autoOpenDoors, src/game/auto-open-doors.mjs, docs/CONTROLS.md):
// in the morgue of a new game Jake walks to the partition wall (x 450, y 472) and then against
// the Wooden Door (x 463, y 479; door script 1B2) along +x. With the option on, the door gets
// the Open event after the eighth blocked frame, opens and then waits for Close (script 074); off,
// as in the original, it keeps waiting for Open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { livePlanDriver } from './live-plan-driver.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import {
  DEFAULT_GAMEPLAY,
  ORIGINAL_GAMEPLAY,
  gameplaySettings,
  storedGameplay,
} from '../src/game/bugfixes.mjs';
import { DOOR_KINDS } from '../src/content/kinds.mjs';
import { OBJECT_SLOTS, lowObjectWord, objectIndex, objectTable } from '../src/state/objects.mjs';
import { motionCollisionState } from '../src/state/motion-collision.mjs';
import { MOVEMENT_FLAGS } from '../src/state/movement.mjs';
import { waitingTask } from '../src/script/task-api.mjs';
import { EVENT } from '../src/scripts/runtime.mjs';

const DOOR_X = 463,
  DOOR_Y = 479,
  PUSH_FRAMES = 8,
  PLAN = [
    ['walk', 'x', 450, 472],
    ['hold', 'up+left', 40],
    ['wait', 60],
  ];

// Runs the plan; returns the door's wait mask after it and the player's blocked frames
// up to the frame its wait mask left Open.
function pushAgainstDoor(autoOpenDoors) {
  let driver = null;
  const game = new LiveGame(cartridge, {
    gameplay: { ...DEFAULT_GAMEPLAY, autoOpenDoors },
    pad: (k) => {
      if (k < 5000) return k >= 3000 && k < 3400 && k % 150 < 4 ? 0x1000 : 0;
      driver ??= livePlanDriver(PLAN, game.memory.wram, () => game.loop.rounds);
      return driver.pad(k);
    },
  });
  const doorWait = () => {
    const wram = game.memory.wram,
      objects = objectTable(wram);
    for (let slot = 0; slot < OBJECT_SLOTS * 2; slot += 2) {
      const i = objectIndex(slot);
      if (objects.x[i] >> 2 !== DOOR_X || objects.y[i] >> 2 !== DOOR_Y) continue;
      if (!DOOR_KINDS.has(objects.kind[i])) continue;
      return game.tasks.wait(waitingTask(game.tasks, lowObjectWord(wram, 'task', slot)));
    }
    return null;
  };
  let blocked = 0,
    blockedBeforeOpen = null;
  while (!(driver && driver.done()) && game.nmis < 9000) {
    game.step();
    if (!driver) continue;
    const wram = game.memory.wram,
      player = motionCollisionState(wram).player;
    if (objectTable(wram).flags[objectIndex(player)] & MOVEMENT_FLAGS.blocked) blocked++;
    if (blockedBeforeOpen === null && blocked && doorWait() !== EVENT.OPEN)
      blockedBeforeOpen = blocked;
  }
  assert.equal(driver?.done(), true, 'the plan ran to its end');
  return { wait: doorWait(), blockedBeforeOpen };
}

test(
  'walking against the morgue door opens it only with autoOpenDoors',
  { timeout: 600000 },
  () => {
    const on = pushAgainstDoor(true);
    // Open is sent after the eighth blocked frame; the door's task takes it in the next one.
    assert.equal(on.blockedBeforeOpen, PUSH_FRAMES + 1, 'took Open after the eighth blocked frame');
    assert.equal(on.wait, EVENT.CLOSE, 'open and waiting for Close');
    const off = pushAgainstDoor(false);
    assert.equal(off.blockedBeforeOpen, null, 'never left its Open wait');
    assert.equal(off.wait, EVENT.OPEN, 'still closed');
  },
);

test('autoOpenDoors is off by default, in the original and in settings without the key', () => {
  assert.equal(DEFAULT_GAMEPLAY.autoOpenDoors, false);
  assert.equal(ORIGINAL_GAMEPLAY.autoOpenDoors, false);
  const { autoOpenDoors, ...without } = DEFAULT_GAMEPLAY;
  assert.equal(autoOpenDoors, false);
  assert.equal(gameplaySettings(without).autoOpenDoors, false);
  assert.equal(storedGameplay(JSON.stringify(without)).autoOpenDoors, false);
  assert.equal(
    storedGameplay(JSON.stringify({ ...without, autoOpenDoors: true })).autoOpenDoors,
    true,
  );
  assert.throws(() => gameplaySettings({ ...DEFAULT_GAMEPLAY, autoOpenDoors: 1 }));
});
