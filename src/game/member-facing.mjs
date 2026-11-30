// Align party members with the room and compose action selection with turning.
import { partyState } from '../state/party.mjs';
import { objectActionState } from '../state/object-actions.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { applyObjectActionAndDirection, prepareObjectAction } from './object-turn.mjs';
import { BYTE_BITS, LONG_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { setObjectWord, objectWord } from '../state/objects.mjs';

const ROOM_DIRECTIONS = 0x8d929f,
  // The record index: the room times 8 (ASL thrice, the last one's carry is bit 13)
  // plus the room with that carry.
  ROOM_SHIFT = 3,
  ROOM_CARRY_BIT = 13,
  STEPS_X = 0x80bbfa,
  STEPS_Y = 0x80bc0a,
  SECOND_MEMBER = 2,
  THIRD_MEMBER = 4,
  DIRECTION_MASK = 7,
  WALKING = 2;
const romWord = (mem, at) => mem.read8(at) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);

// The group index of the object number, from the last member down; negative if none.
function memberIndex(mem, number) {
  let index = partyState(mem).lastIndex;
  while (partyState(mem).member(index / 2).number !== number) {
    index = (index - 2) & WORD_MASK;
    if (index & WORD_SIGN) break;
  }
  return index;
}

// 80:BBA0: the member object (the direct page word 00) faces the room's direction.
export function faceRoomDirection(mem) {
  const { wram } = mem,
    state = objectActionState(wram),
    object = state.actorArgument,
    room = roomTransitionState(wram).room,
    record =
      (((room << ROOM_SHIFT) & WORD_MASK) + room + ((room >>> ROOM_CARRY_BIT) & 1)) & WORD_MASK,
    roomDirection = mem.read8((ROOM_DIRECTIONS + record) & LONG_MASK);
  state.roomDirection = roomDirection;
  const index = memberIndex(mem, objectWord(mem, 'number', object));
  let direction = roomDirection;
  if (index === SECOND_MEMBER) direction++;
  else if (index === THIRD_MEMBER) direction--;
  direction &= DIRECTION_MASK;
  const action = prepareObjectAction(mem, direction);
  const step = direction << 1;
  setObjectWord(mem, 'velocityX', object, romWord(mem, STEPS_X + step));
  setObjectWord(mem, 'velocityY', object, romWord(mem, STEPS_Y + step));
  action.select(WALKING);
}

// The native action/direction entry shares the service's capture and restore rules.
export { applyObjectActionAndDirection as setActionAndDirection };
