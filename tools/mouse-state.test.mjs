import test from 'node:test';
import assert from 'node:assert/strict';
import { MouseControl, useEvent } from '../src/browser/mouse-control.mjs';
import { gloveState } from '../src/state/glove.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import { GLOVE_TARGET_OBJECT, GLOVE_LIMIT_KIND, WRAM } from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`mouse motion retains fractional positions, target offsets and clamping (${detached})`, () => {
    const mem = blankMemory(),
      game = { memory: mem, controlNmi: 10, choosing: false };
    const mouse = new MouseControl(game),
      glove = gloveState(mem);
    if (detached) detachCombat(mem.wram);
    glove.kind = 0xffff;
    glove.targetTag = 1;
    glove.x = 0x64ff;
    glove.y = 0x32aa;
    glove.speedX = glove.speedY = 1;
    glove.snapX = 0xfffe;
    glove.snapY = 2;
    assert.equal(mouse.pad(10, { mouse: { seq: 1, x: 120.5, y: 300 } }), 0);
    assert.deepEqual([glove.x, glove.y, glove.speedX, glove.speedY], [121 << 8, 206 << 8, 0, 0]);
    assert.deepEqual(
      [glove.snapX, glove.snapY],
      [(0xfffe + 100 - 121) & 0xffff, (2 + 50 - 206) & 0xffff],
    );
    glove.targetTag = 0xffff;
    mouse.pad(10, { mouse: { seq: 2, x: -10, y: 20 } });
    assert.deepEqual([glove.pixelX, glove.pixelY], [3, 20]);
    assert.deepEqual([glove.snapX, glove.snapY], [65513, 65382]);
  });

  test(`mouse use queries the selected object's waiting task and preserves failures (${detached})`, () => {
    const mem = blankMemory();
    if (detached) {
      detachCombat(mem.wram);
      detachObjectStorage(mem.wram);
    }
    // Pin the original selected-object field independently of the named adapter.
    mem.write16(WRAM + GLOVE_TARGET_OBJECT, 2);
    mem.write16(WRAM + GLOVE_LIMIT_KIND, 4);
    setObjectWord(mem, 'task', 2, 4);
    setObjectWord(mem, 'task', 4, 0xffff);
    const calls = [];
    const tasks = {
      wait(task) {
        calls.push(['wait', task]);
        return task === 4 ? 0xffff : 0x610;
      },
      previous(task) {
        calls.push(['previous', task]);
        return 6;
      },
    };
    assert.equal(useEvent(mem.wram, tasks), 0x610);
    assert.deepEqual(calls, [
      ['wait', 4],
      ['previous', 4],
      ['wait', 6],
      ['wait', 6],
    ]);
    tasks.wait = () => {
      throw { taskBoundary: true };
    };
    assert.equal(useEvent(mem.wram, tasks), 0);
    tasks.wait = () => {
      throw new Error('task failure');
    };
    assert.throws(() => useEvent(mem.wram, tasks), /task failure/);
    setObjectWord(mem, 'task', 2, 0xffff);
    assert.equal(useEvent(mem.wram, tasks), 0);
  });
}
