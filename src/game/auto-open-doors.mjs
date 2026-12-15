// Auto-open doors (quality-of-life option autoOpenDoors, docs/CONTROLS.md, user decision
// 2026-12-15, off by default): when the player walks against a closed door for
// PUSH_FRAMES frames in a row, the door gets the Open event that the glove's Open action
// sends, once per push. A closed door is an object of a door kind (DOOR_KINDS) whose task
// waits for Open alone; locked doors wait for Examine as well and keep the manual action,
// like cabinets and every other object.
import { ownersAhead } from './object-collision.mjs';
import { DOOR_KINDS } from '../content/kinds.mjs';
import {
  isObjectSlot,
  lowObjectWord,
  objectIndex,
  objectTable,
  objectWordIn,
} from '../state/objects.mjs';
import { MOVEMENT_FLAGS } from '../state/movement.mjs';
import { motionCollisionState } from '../state/motion-collision.mjs';
import { sendEvents, tasksOf, waitingTask } from '../script/task-api.mjs';
import { EVENT } from '../scripts/runtime.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';

const PUSH_FRAMES = 8;
// The door the player pushes against, the frames so far and whether it was sent Open,
// per session accessor.
const pushes = new WeakMap();

// The task word of a closed door's object, or null.
function closedDoorTask(a, object) {
  const { wram } = a.mem;
  if (!isObjectSlot(object) || !DOOR_KINDS.has(objectWordIn(wram, 'kind', object))) return null;
  const task = lowObjectWord(wram, 'task', object);
  if (task & WORD_SIGN) return null;
  return tasksOf(a).wait(waitingTask(tasksOf(a), task)) === EVENT.OPEN ? task : null;
}

// The closed door the blocked player walks against along either axis, or null.
function doorAhead(a, player) {
  const { wram } = a.mem,
    objects = objectTable(wram),
    i = objectIndex(player);
  if (!(objects.flags[i] & MOVEMENT_FLAGS.blocked)) return null;
  for (const [dx, dy] of [
    [objects.velocityX[i], 0],
    [0, objects.velocityY[i]],
  ]) {
    if (!dx && !dy) continue;
    for (const object of ownersAhead(wram, player, dx, dy)) {
      const task = closedDoorTask(a, object);
      if (task !== null) return { object, task };
    }
  }
  return null;
}

// After movement: count the frames against one door and open it on the last.
export function autoOpenDoor(a) {
  if (a.vm?.gameplay?.autoOpenDoors !== true) return;
  const player = motionCollisionState(a.mem.wram).player,
    door = isObjectSlot(player) ? doorAhead(a, player) : null,
    last = pushes.get(a),
    same = door && last?.object === door.object;
  if (!door) return void pushes.delete(a);
  const frames = same ? last.frames + 1 : 1,
    sent = same && last.sent;
  pushes.set(a, { object: door.object, frames, sent: sent || frames >= PUSH_FRAMES });
  if (!sent && frames >= PUSH_FRAMES) sendEvents(tasksOf(a), door.task, EVENT.OPEN);
}
