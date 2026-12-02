// Align party members with the room and compose action selection with turning.
import { partyState } from '../state/party.mjs';
import { objectActionState } from '../state/object-actions.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { applyObjectActionAndDirection, prepareObjectAction } from './object-turn.mjs';
import { roomFacingDirection, selectionStep } from '../content/room-facing.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { setObjectWord, objectWord } from '../state/objects.mjs';

const SECOND_MEMBER = 2,
  THIRD_MEMBER = 4,
  DIRECTION_MASK = 7,
  WALKING = 2;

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
    roomDirection = roomFacingDirection(mem, roomTransitionState(wram).room);
  state.roomDirection = roomDirection;
  const index = memberIndex(mem, objectWord(mem, 'number', object));
  let direction = roomDirection;
  if (index === SECOND_MEMBER) direction++;
  else if (index === THIRD_MEMBER) direction--;
  direction &= DIRECTION_MASK;
  const action = prepareObjectAction(mem, direction);
  const step = selectionStep(mem, direction);
  setObjectWord(mem, 'velocityX', object, step.x);
  setObjectWord(mem, 'velocityY', object, step.y);
  action.select(WALKING);
}

// The native action/direction entry shares the service's capture and restore rules.
export { applyObjectActionAndDirection as setActionAndDirection };
