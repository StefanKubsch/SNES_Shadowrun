// Movement requests share the room point cursor and named object fields.
// Encoded waypoint records and byte-offset object IDs remain caller bridges.
import { roomTransitionState } from '../state/room-transition.mjs';
import { objectFacingState } from '../state/object-facing.mjs';
import { LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { setLongObjectWord, setObjectWord } from '../state/objects.mjs';
const MOTION_STRAIGHT = 0,
  MOTION_BY_AXES = 1,
  MOTION_START = 1;
const NO_MOTION = 0,
  POINT_SCALE = 4;

const setField = (mem, field, object, value) => setLongObjectWord(mem, field, object, value);

function startMotion(mem, object, mode, x, y) {
  setField(mem, 'motionMode', object, mode);
  setField(mem, 'motionX', object, x);
  setField(mem, 'motionY', object, y);
  setField(mem, 'motionActive', object, MOTION_START);
}

// 80:C6F3 (straight) and 80:C6F8 (axis by axis): move the object towards target.
export const moveToObject = (mem, object, target, straight = false) =>
  startMotion(mem, object, straight ? MOTION_STRAIGHT : MOTION_BY_AXES, 0, target);
// 80:C716 (straight) and 80:C71D (axis by axis): move the object towards the player
// figure; returns the player's slot for the second argument word.
export function moveToPlayer(mem, object, straight = false) {
  const player = objectFacingState(mem).player;
  moveToObject(mem, object, player, straight);
  return player;
}
// 80:C79C (straight) and 80:C7A1 (axis by axis): move the object towards the point x, y.
export const moveToPoint = (mem, object, x, y, straight = false) =>
  startMotion(
    mem,
    object,
    straight ? MOTION_STRAIGHT : MOTION_BY_AXES,
    (x * POINT_SCALE) & WORD_MASK,
    (y * POINT_SCALE) & WORD_MASK,
  );
// 80:C7C2: stop the object's motion.
export const stopMotion = (mem, object) => setField(mem, 'motionActive', object, NO_MOTION);

const WAYPOINT_SHIFT = 3,
  // The X, Y and height words after the waypoint's first byte.
  WAYPOINT_FIELDS = [1, 3, 5];
// The point list offset of the waypoint as the original forms it.
function waypointEntry(waypoint) {
  const first = ((waypoint << WAYPOINT_SHIFT) & WORD_MASK) - waypoint,
    borrow = first < 0 ? 1 : 0;
  return (first & WORD_MASK) - waypoint - borrow;
}
// The word at offset of the waypoint's entry in the point list, times four.
function waypointWord(mem, waypoint, offset) {
  const list = roomTransitionState(mem.wram).points.address;
  return (
    (mem.read16((list + ((waypointEntry(waypoint) + offset) & WORD_MASK)) & LONG_MASK) *
      POINT_SCALE) &
    WORD_MASK
  );
}
// 80:C6BF (straight) and 80:C6C4 (axis by axis): move the object towards the waypoint.
export function moveToWaypoint(mem, object, waypoint, straight = false) {
  const [x, y] = WAYPOINT_FIELDS.map((offset) => waypointWord(mem, waypoint, offset));
  startMotion(mem, object, straight ? MOTION_STRAIGHT : MOTION_BY_AXES, x, y);
}
// 80:D105: place the object on the waypoint and stop its motion.
export function placeOnWaypoint(mem, object, waypoint) {
  ['x', 'y', 'height'].forEach((field, n) =>
    setObjectWord(mem, field, object, waypointWord(mem, waypoint, WAYPOINT_FIELDS[n])),
  );
  stopMotion(mem, object);
}
