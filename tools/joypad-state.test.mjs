import test from 'node:test';
import assert from 'node:assert/strict';
import { gameFrameState } from '../src/state/game-frame.mjs';
import { detachFrontend, frontendState } from '../src/state/frontend.mjs';
import { readJoypad, takePadPresses } from '../src/system/joypad.mjs';
for (const detached of [false, true]) {
  test('input edges retain held, previous, invalid and reset boundaries (' + detached + ')', () => {
    const wram = new Uint8Array(0x20000);
    if (detached) detachFrontend(wram);
    const state = gameFrameState(wram);
    for (const [held, previous, pressed] of [
      [0x8400, 0x0400, 0x8000],
      [0, 0xffff, 0],
      [0xfff0, 0, 0xfff0],
      [0x8000, 0x8000, 0],
    ]) {
      state.padHeld = held;
      state.padPrevious = previous;
      takePadPresses(wram);
      assert.deepEqual([state.padHeld, state.padPrevious, state.padPressed], [held, held, pressed]);
    }
    for (const invalid of [1, 2, 4, 8, 0x8001, 0xffff]) {
      state.padHeld = invalid;
      state.padPrevious = 0;
      takePadPresses(wram);
      assert.deepEqual([state.padHeld, state.padPrevious, state.padPressed], [0, invalid, 0]);
    }
    state.padHeld = 0x8000;
    takePadPresses(wram);
    assert.equal(state.padPressed, 0);
    state.padHeld = 0x3030;
    state.padPrevious = 0x1000;
    assert.throws(
      () => takePadPresses(wram),
      (error) => error.reason === 'task_reset_source_required' && error.target === 0x809e3d,
    );
    assert.deepEqual(
      [state.padHeld, state.padPrevious, state.padPressed],
      [0x3030, 0x3030, 0x2030],
    );
    if (detached)
      assert.deepEqual(
        [
          frontendState(wram).padHeld[0],
          frontendState(wram).padPrevious[0],
          frontendState(wram).padPressed[0],
        ],
        [0x3030, 0x3030, 0x2030],
      );
  });
}
test('controller sampling retains word-wide busy polls and returns the full latched word', () => {
  const statuses = [1, 0x81, 0x80],
    reads = [],
    port = {
      read(address, width, site) {
        reads.push([address, width, site]);
        return address === 0x4212 ? statuses.shift() : 0x3030;
      },
    };
  assert.equal(readJoypad(port), 0x3030);
  assert.deepEqual(reads, [...Array(3).fill([0x4212, 2, 0x809e0b]), [0x4218, 2, 0x809e13]]);
});
