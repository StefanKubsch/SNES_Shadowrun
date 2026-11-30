// Place a party object at its spacing in the leader's recorded trail. A step
// without a recorded height leaves the object untouched.
import { partyState } from '../state/party.mjs';
import { formationState } from '../state/formation.mjs';
import { formationSpacing } from '../content/formation.mjs';
import { selectObjectAnimation, turnObject } from './object-turn.mjs';
import { setObjectWord, objectWord } from '../state/objects.mjs';
import { objectActionState } from '../state/object-actions.mjs';

const WALKING = 2,
  STANDING = 0;
export function placeInFormation(mem) {
  const { wram } = mem,
    action = objectActionState(wram),
    object = action.actorArgument,
    number = objectWord(mem, 'number', object),
    party = partyState(mem),
    trail = formationState(mem);
  let member = party.lastMember;
  while (number !== party.member(member).number) {
    member--;
    if (member < 0) break;
  }
  const step = trail.following(formationSpacing(mem, member));
  if (step.height === 0) return;
  setObjectWord(mem, 'height', object, step.height);
  setObjectWord(mem, 'x', object, step.x);
  setObjectWord(mem, 'y', object, step.y);
  action.actionArgument = step.direction;
  turnObject(mem, wram);
  action.actionArgument = trail.moving ? WALKING : STANDING;
  action.actorArgument = object;
  selectObjectAnimation(mem, wram);
}
