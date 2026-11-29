// Walk towards a point or another object, preserving turn and arrival ordering.
// Encoded step tables and caller arguments remain compatibility boundaries.
import { dataBankWord } from '../system/data-bank.mjs';
import { turnObject } from './object-turn.mjs';
import { lowObjectWord, objectIndex, objectTable, objectWord } from '../state/objects.mjs';
import { movementState, MOVEMENT_FLAGS } from '../state/movement.mjs';
import { sendEvents, tasksOf } from '../script/task-api.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// Mode bits: axis by axis, y preferred; the noted direction above them.
const MODE_AXES = 1,
  MODE_Y_FIRST = 2,
  MODE_DIRECTION_SHIFT = 2,
  MODE_NOTED = 2;
// Frames to the next step, normally and after being blocked.
const STEP_DELAY = 2,
  BLOCKED_DELAY = 0x1e;
const ARRIVAL_DISTANCE = 0x10,
  AXIS_SWITCH_DISTANCE = 12,
  MOTION_END_EVENT = 4;
// The eight directions (0 is y plus).
const Y_PLUS = 0,
  X_PLUS_Y_PLUS = 1,
  X_PLUS = 2,
  X_PLUS_Y_MINUS = 3,
  Y_MINUS = 4,
  X_MINUS_Y_MINUS = 5,
  X_MINUS = 6,
  X_MINUS_Y_PLUS = 7;
// The step tables (src/data/tables.mjs): a, or b when the selection is 2.
const STEPS_X_A = 0xc7cc,
  STEPS_Y_A = 0xc7dc,
  STEPS_X_B = 0xc7ec,
  STEPS_Y_B = 0xc7fc,
  SELECTION_STEPS_B = 2;
// Walk towards the target; the optional turn callback reads shared arguments.
export function walkTowardsTarget(a, slot, turn = (mem) => turnObject(mem, mem.wram)) {
  const { mem } = a,
    { wram } = mem;
  const state = movementState(wram),
    objects = objectTable(wram),
    i = objectIndex(slot);

  // The frames to the next step; true when it is due.
  const due = () => {
    return --objects.motionActive[i] === 0;
  };
  // Measure distances to the target and return their sum.
  const distance = () => {
    state.negativeX = 0;
    state.negativeY = 0;
    let targetX, targetY;
    if (objects.motionX[i] !== 0) {
      targetX = objects.motionX[i];
      targetY = objects.motionY[i];
    } else {
      // A missing target retains the existing out-of-range object lookup.
      const object = objects.motionY[i];
      targetX = objectWord(mem, 'x', object);
      targetY = objectWord(mem, 'y', object);
    }
    const measure = (target, own, negative) => {
      const difference = (target - own) & WORD_MASK;
      if (!(difference & WORD_SIGN)) return difference;
      state[negative] = difference;
      return -difference & WORD_MASK;
    };
    const dx = measure(targetX, objects.x[i], 'negativeX'),
      dy = measure(targetY, objects.y[i], 'negativeY');
    state.distanceX = dx;
    state.distanceY = dy;
    return (dy + dx) & WORD_MASK;
  };
  // Arrived: stop and send the event to the waiting task of the object's task chain.
  const arrive = () => {
    objects.velocityX[i] = 0;
    objects.velocityY[i] = 0;
    const task = lowObjectWord(wram, 'task', slot);
    if (!(task & WORD_SIGN)) sendEvents(tasksOf(a), task, MOTION_END_EVENT);
  };
  // Note the turn's object and direction for the turn; after it, take the direction's
  // steps as the velocity.
  const noteTurn = (direction) => {
    state.objectArgument = slot;
    state.directionArgument = direction;
  };
  const step = (direction) => {
    const offset = (direction << 1) & WORD_MASK,
      tables =
        lowObjectWord(wram, 'selection', slot) === SELECTION_STEPS_B
          ? [STEPS_X_B, STEPS_Y_B]
          : [STEPS_X_A, STEPS_Y_A],
      steps = tables.map((table) => dataBankWord(mem, table, offset));
    [objects.velocityX[i], objects.velocityY[i]] = steps;
  };

  // Walk axis by axis.
  const walkAxes = () => {
    if (!due()) return;
    if (distance() < ARRIVAL_DISTANCE) return arrive();
    let yAxis;
    if (objects.flags[i] & MOVEMENT_FLAGS.blocked) {
      objects.motionActive[i] = BLOCKED_DELAY;
      yAxis = !(objects.motionMode[i] & MODE_Y_FIRST);
    } else {
      objects.motionActive[i] = STEP_DELAY;
      yAxis = (objects.motionMode[i] & MODE_Y_FIRST) !== 0;
      if (state[yAxis ? 'distanceY' : 'distanceX'] < AXIS_SWITCH_DISTANCE) {
        const mode = (objects.motionMode[i] ^= MODE_Y_FIRST);
        yAxis = (mode & MODE_Y_FIRST) !== 0;
      }
    }
    const negative = state[yAxis ? 'negativeY' : 'negativeX'] !== 0,
      direction = yAxis ? (negative ? Y_MINUS : Y_PLUS) : negative ? X_MINUS : X_PLUS;
    noteTurn(direction);
    turn(mem);
    step(direction);
  };

  // Walk directly in one of eight directions.
  const walkDirect = () => {
    if (!due()) return;
    if (distance() < ARRIVAL_DISTANCE) return arrive();
    const dx = state.distanceX,
      dy = state.distanceY,
      xNegative = state.negativeX !== 0,
      yNegative = state.negativeY !== 0;
    let direction;
    if (dy >>> 1 >= dx) direction = yNegative ? Y_MINUS : Y_PLUS;
    else if (dx >>> 1 >= dy) direction = xNegative ? X_MINUS : X_PLUS;
    else if (xNegative) direction = yNegative ? X_MINUS_Y_MINUS : X_MINUS_Y_PLUS;
    else direction = yNegative ? X_PLUS_Y_MINUS : X_PLUS_Y_PLUS;
    const mode = objects.motionMode[i],
      changed = mode !== 0 && mode >>> MODE_DIRECTION_SHIFT !== direction;
    noteTurn(direction);
    if (mode === 0 || changed)
      objects.motionMode[i] = (direction << MODE_DIRECTION_SHIFT) | MODE_NOTED;
    if (!changed) turn(mem);
    step(direction);
    objects.motionActive[i] = STEP_DELAY;
  };

  if (objects.motionMode[i] & MODE_AXES) walkAxes();
  else walkDirect();
}
