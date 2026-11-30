import { runnerState } from '../state/runners.mjs';
import { partyState } from '../state/party.mjs';
import { sceneAdditionState } from '../state/scene-addition.mjs';
import { jakeState } from '../state/jake.mjs';
import { ROOM_ACTOR_CLASS_MASK } from '../state/room-placement.mjs';
// Add a party member, create its object and assign actor, depth and armour fields.
// The slot saved across the turn differs from the live creation result used for Jake.
import { taskStop } from '../system/task-stop.mjs';
import { prepareObjectAt } from './object-create.mjs';
import { prepareObjectFacing } from './object-turn.mjs';
import { ACTOR_DEPTH_FLAGS, ACTOR_RECORD, ACTOR_SCRIPT, ACTOR_TABLE } from '../data/actors.mjs';
import { RUNNER_LAST_INDEX } from '../data/runners.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { bankObjectWord, setBankObjectWord, setLongObjectWord } from '../state/objects.mjs';

// The position's coarse step (/ 8).
const POSITION_SHIFT = 3;
const ENTRY_BYTES = 2,
  INDEX_TURN = (WORD_MASK + 1) / ENTRY_BYTES,
  TOP_BIT = WORD_BITS - 1;

const actorWord = (mem, offset) => mem.read16((ACTOR_TABLE + offset) & LONG_MASK);

// 80:A1E6: add the group member's object of the arguments to the scene.
export function addSceneObject(mem, a) {
  const { wram } = mem,
    state = sceneAdditionState(wram),
    party = partyState(mem);
  const index = party.lastMember + 1;
  party.lastMember = index;
  party.member(index).kind = state.kindArgument;
  // The position plus the coarse position times the row factor (16-bit sums).
  const rows = jakeState(mem).skills.leadership;
  state.scratch = state.position >>> POSITION_SHIFT;
  let position = 0;
  for (let n = rows; n; n--) position = (position + state.scratch) & WORD_MASK;
  party.member(index).position = position + state.position;
  const number = state.number;
  party.member(index).number = number;
  // The creation takes the actor's script; the direction waits in word 6B.
  state.scratch = state.directionArgument;
  const creation = prepareObjectAt(mem, {
    get script() {
      return actorWord(mem, ACTOR_SCRIPT + number);
    },
  });
  // The original keeps the new slot and the number on the stack over the turn.
  const slot = creation.create(a),
    actor = number;
  const facing = prepareObjectFacing(mem, {
    get direction() {
      return state.scratch;
    },
  });
  facing.turn();
  if (party.lastMember === 0) state.setPlayer(a, facing.result);
  setBankObjectWord(a, 'number', slot, actor);
  // The depth flags (bits 6 and 7) go to the high byte, then rotate left by one.
  const flags = (actorWord(mem, actor) & ACTOR_DEPTH_FLAGS) << BYTE_BITS;
  setBankObjectWord(a, 'depthOrder', slot, (flags << 1) + (flags >>> TOP_BIT));
  setBankObjectWord(a, 'record', slot, actorWord(mem, ACTOR_RECORD + actor));
  if (party.lastMember === 0)
    setBankObjectWord(a, 'flags', slot, bankObjectWord(a, 'flags', slot) | ROOM_ACTOR_CLASS_MASK);
  party.member(party.lastMember).slot = slot;
  // The runner with the object's number, searched from the last one down.
  const objectNumber = bankObjectWord(a, 'number', slot);
  let runner = RUNNER_LAST_INDEX;
  for (let step = 0; state.runnerNumber(a, runner) !== objectNumber; step++) {
    if (step === INDEX_TURN) taskStop('runner_number_required', { number: objectNumber });
    runner = (runner - ENTRY_BYTES) & WORD_MASK;
  }
  const rating = runnerState(mem, runner / 2).armour.rating;
  setLongObjectWord(mem, 'armour', slot, rating & BYTE_MASK);
}
