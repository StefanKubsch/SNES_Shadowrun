import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cartridgeFront,
  cartridgeY,
  consoleCaseHeight,
  projectLoadingPoint,
  ejectButtonOffset,
} from '../src/browser/loading-animation.mjs';

const project = (point) => {
  const output = new Float64Array(4);
  projectLoadingPoint(point, output);
  return output;
};

test('equal-width front and rear edges converge with distance rather than widening at the back', () => {
  const frontLeft = project([-100, 0, 100]),
    frontRight = project([100, 0, 100]);
  const rearLeft = project([-100, 0, -100]),
    rearRight = project([100, 0, -100]);
  const frontWidth = frontRight[0] - frontLeft[0],
    rearWidth = rearRight[0] - rearLeft[0];
  assert.ok(frontWidth > 200);
  assert.ok(rearWidth < 200);
  assert.ok(frontWidth > rearWidth, 'distant body edges must shrink despite equal model widths');
  assert.equal(frontLeft[0] + frontRight[0], 0);
  assert.equal(rearLeft[0] + rearRight[0], 0);
  assert.ok(frontLeft[2] < rearLeft[2], 'nearer geometry retains the smaller depth-test value');
  assert.ok(frontLeft[3] < rearLeft[3], 'clip W carries the perspective correction into textures');
});

test('the camera centre plane preserves coordinates and symmetric vertical framing', () => {
  assert.deepEqual(Array.from(project([25, 40, 0])), [25, 40, -0, 1]);
  const above = project([0, 40, 100]),
    below = project([0, -40, 100]);
  assert.equal(above[1], -below[1]);
});

test('the case reaches the official height while the cartridge keeps its insertion depth', () => {
  assert.equal(consoleCaseHeight(1), 0);
  assert.equal(consoleCaseHeight(62.2), 72);
  const oldDeck = 56,
    oldBottom = 39.5;
  const newDeck = consoleCaseHeight(oldDeck);
  const newBottom = oldBottom + newDeck - oldDeck;
  assert.equal(newDeck - newBottom, oldDeck - oldBottom);
});

test('the eject key stays down until contact and rises with the final insertion', () => {
  assert.equal(ejectButtonOffset(116), -4.4);
  assert.equal(ejectButtonOffset(56), -4.4);
  assert.equal(ejectButtonOffset(47.75), -2.2);
  assert.equal(ejectButtonOffset(39.5), 0);
  assert.equal(ejectButtonOffset(0), 0);
  let previous = -4.4;
  for (let bottom = 56; bottom >= 39.5; bottom -= 0.5) {
    const offset = ejectButtonOffset(bottom);
    assert.ok(offset >= previous && offset <= 0);
    previous = offset;
  }
});

// User measurement of a PAL cartridge, 2026-12-01: 127 by 88 mm, 20 mm thick in
// the middle and about 17 mm at the screws. Only the front tapers, linearly
// from the centre line; the back is flat at 10 mm behind the seam.
test('the cartridge follows the measured height and front taper', () => {
  assert.equal(cartridgeY(0), 0);
  assert.equal(cartridgeY(92), 88);
  // The label zone only moves down, so the label keeps its measured size.
  assert.equal(cartridgeY(85) - cartridgeY(50), 35);
  const back = 10;
  assert.equal(back + cartridgeFront(0), 20);
  assert.equal(back + cartridgeFront(57), 17);
  assert.equal(back + cartridgeFront(-57), 17);
  assert.equal(back + cartridgeFront(63.5), 17);
  assert.equal(back + cartridgeFront(28.5), 18.5);
  assert.equal(cartridgeFront(-20), cartridgeFront(20));
});
