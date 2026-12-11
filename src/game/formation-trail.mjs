// Record the leader's movement in the party trail. A hit or an unchanged position
// marks it stationary. Room entry clears heights, keeping the other old step fields.
import { formationState, FORMATION_STEPS } from '../state/formation.mjs';
export function recordFormationStep(mem) {
  const trail = formationState(mem);
  if (trail.hitFrames) {
    trail.moving = false;
    return;
  }
  const leader = trail.leader(trail.player),
    x = leader.x,
    y = leader.y,
    height = leader.height,
    previous = trail.step(trail.head);
  if (x === previous.x && y === previous.y && height === previous.height) {
    trail.moving = false;
    return;
  }
  const step = trail.retreat();
  step.x = x;
  step.y = y;
  step.height = height;
  step.direction = leader.direction;
  trail.moving = true;
}

export function resetFormationTrail(mem) {
  const trail = formationState(mem);
  trail.head = 0;
  trail.step(0).x = trail.step(0).y = 0;
  for (let index = FORMATION_STEPS - 1; index >= 0; index--) trail.step(index).height = 0;
}
