// Move along each axis, climb low steps, fall and update draw depth.
import { walkTowardsTarget } from './object-target.mjs';
import {
  heightCells,
  lowerXEdge,
  lowerYEdge,
  upperXEdge,
  upperYEdge,
} from './object-collision.mjs';
import { objectIndex, objectTable } from '../state/objects.mjs';
import { MOVEMENT_FLAGS } from '../state/movement.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// A blocking height below 5 is climbed, each unit 4 height units up; a height below
// 0100 is never reached.
const STEP_LIMIT = 5,
  STEP_HEIGHT = 4,
  FALL_FLOOR = 0x100,
  FALL_STEP = 1;
// Each axis: position, velocity and the edge tests towards higher and lower values.
const AXES = [
  { position: 'x', velocity: 'velocityX', upper: upperXEdge, lower: lowerXEdge },
  { position: 'y', velocity: 'velocityY', upper: upperYEdge, lower: lowerYEdge },
];

// Move the object with its walk towards the target; a is the
// accessor of the tasks the walk sends its arrival to.
export function moveObject(wram, a, slot) {
  const objects = objectTable(wram),
    i = objectIndex(slot);
  if (objects.motionActive[i]) walkTowardsTarget(a, slot);
  objects.flags[i] &= ~MOVEMENT_FLAGS.blocked;
  for (const axis of AXES) {
    const position = objects[axis.position],
      old = position[i],
      velocity = objects[axis.velocity][i];
    if (!velocity) continue;
    const sum = old + velocity;
    position[i] = sum;
    if (!(objects.flags[i] & MOVEMENT_FLAGS.collides)) continue;
    const found = (sum > WORD_MASK ? axis.lower : axis.upper)(wram, slot);
    if (found.free) continue;
    if (found.height < STEP_LIMIT) {
      objects.height[i] += found.height * STEP_HEIGHT;
      objects.velocityZ[i] = 0;
    } else {
      position[i] = old;
      objects.flags[i] |= MOVEMENT_FLAGS.blocked;
    }
  }
  if (objects.flags[i] & MOVEMENT_FLAGS.falls) objects.velocityZ[i] -= FALL_STEP;
  const height = objects.height[i],
    next = (height + objects.velocityZ[i]) & WORD_MASK;
  let reached = next >= FALL_FLOOR;
  if (reached && next !== height) {
    objects.height[i] = next;
    if (objects.flags[i] & MOVEMENT_FLAGS.collides) reached = heightCells(wram, slot).free;
  }
  if (!reached) {
    objects.height[i] = height;
    objects.velocityZ[i] = 0;
  }
  // CLC, x + y, LSR: the carry out of the addition is lost.
  objects.diagonal[i] = ((objects.y[i] + objects.x[i]) & WORD_MASK) >>> 1;
}
