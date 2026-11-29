// Create swarm members and advance the circle leader using shared named state.
import { swarmState } from '../state/swarm.mjs';
import { objectCreationState } from '../state/object-creation.mjs';
import { movementState } from '../state/movement.mjs';
import { createObject } from './object-create.mjs';
import { turnObject } from './object-turn.mjs';
import { PHASE_MASK, QUARTER_PHASE, WAVE_TABLE } from './object-bob.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord, setObjectWord } from '../state/objects.mjs';

const MEMBER_BYTES = 2;
// The path swarm (D7DD).
const FOUR_SWARM_FLAG = 0x80,
  FOUR_KIND = 0x8c,
  FOUR_FLAGGED_KIND = 0x106,
  FOUR_SCRIPT = 0x032f,
  FOUR_POSITION_SHIFT = 2,
  FOUR_MEMBERS_END = 8,
  FOUR_GOAL = 0x100;
// The wave swarm (D260).
const TWELVE_SWARM_FLAG = 1,
  TWELVE_KIND = 0x4d,
  TWELVE_FLAGGED_KIND = 0xdf,
  TWELVE_X = 0xa0,
  TWELVE_Y = 0x17c,
  TWELVE_HEIGHT = 0x40,
  TWELVE_SCRIPTS = 0xd2dd,
  TWELVE_LAST_SCRIPT = 8,
  TWELVE_MEMBERS_END = 0x18;
// The circling leader (D63C).
const CIRCLE_SPEED_LIMIT = 0x14,
  CIRCLE_SPEED_FLOOR = 0xffec,
  CIRCLE_HEIGHT_SHIFT = 1,
  CIRCLE_BASE_HEIGHT = 0x160,
  CIRCLE_BASE_X = 0x680,
  CIRCLE_BASE_Y = 0xac8,
  FACING_ROUNDING = 0x20,
  FACING_SHIFT = 2,
  FACING_MASK = 7,
  FOLLOWER_KIND = 0x78,
  FOLLOWER_X = 0x19b,
  FOLLOWER_Y = 0x293,
  FOLLOWER_HEIGHT = 0x65,
  FOLLOWER_SCRIPTS = 0xd704,
  FOLLOWER_INTERVAL = 8,
  FOLLOWERS_END = 0x10,
  NO_MORE_FOLLOWERS = WORD_MASK;

const waveByte = (mem, phase) => dataBankWord(mem, WAVE_TABLE, phase) & BYTE_MASK;

// The swarm's origin: the object (masked) kept, its position the origin. Returns the
// unmasked argument.
function takeOrigin(mem, mask, keep) {
  const argument = objectCreationState(mem.wram).kind,
    object = argument & mask;
  swarmState(mem)[keep] = object;
  swarmState(mem).swarmOriginX = objectWord(mem, 'x', object);
  swarmState(mem).swarmOriginY = objectWord(mem, 'y', object);
  swarmState(mem).swarmOriginHeight = objectWord(mem, 'height', object);
  return argument;
}
// Create the object of the direct page arguments. The calls' return words and the words
// the original pushes around them lie only in free stack bytes and are not reproduced
// (game state only, user decision 2026-11-17).
const create = (mem, a) => createObject(mem, mem.wram, a);
// The created member's slot (its low byte) at the member offset.
const keepMember = (mem, offset) =>
  swarmState(mem).writeMember(offset, objectCreationState(mem.wram).kind & BYTE_MASK);

// 80:D7DD: start the path swarm around the object in word 00.
export function startPathSwarm(mem, a) {
  const { wram } = mem,
    state = swarmState(mem),
    creation = objectCreationState(wram),
    argument = takeOrigin(mem, WORD_MASK ^ FOUR_SWARM_FLAG, 'swarmFourOrigin');
  for (let offset = 0; offset !== FOUR_MEMBERS_END; offset += MEMBER_BYTES) {
    creation.kind = argument & FOUR_SWARM_FLAG ? FOUR_FLAGGED_KIND : FOUR_KIND;
    for (const field of ['x', 'y', 'height'])
      creation[field] = objectWord(mem, field, argument) >>> FOUR_POSITION_SHIFT;
    creation.script = FOUR_SCRIPT;
    create(mem, a);
    keepMember(mem, offset);
  }
  for (const at of [
    'pathSpeedXy',
    'pathSpeedHeight',
    'pathStartHeightGoal',
    'pathSpeedHeightGoal',
    'pathStartXy',
    'pathStartHeight',
  ])
    state[at] = 0;
  state.pathStartXyGoal = FOUR_GOAL;
  state.pathSpeedXyGoal = FOUR_GOAL;
}

// 80:D260: start the wave swarm around the object in word 00.
export function startWaveSwarm(mem, a) {
  const { wram } = mem,
    state = swarmState(mem),
    creation = objectCreationState(wram),
    argument = takeOrigin(mem, BYTE_MASK ^ TWELVE_SWARM_FLAG, 'swarmTwelveOrigin');
  for (let offset = 0; offset !== TWELVE_MEMBERS_END; offset += MEMBER_BYTES) {
    creation.kind = argument & TWELVE_SWARM_FLAG ? TWELVE_FLAGGED_KIND : TWELVE_KIND;
    creation.x = TWELVE_X;
    creation.y = TWELVE_Y;
    creation.height = TWELVE_HEIGHT;
    creation.script = dataBankWord(mem, TWELVE_SCRIPTS, Math.min(offset, TWELVE_LAST_SCRIPT));
    create(mem, a);
    keepMember(mem, offset);
  }
  state.waveTargetX = state.swarmOriginX;
  state.waveTargetY = state.swarmOriginY;
  state.waveTargetHeight = state.swarmOriginHeight;
  for (const at of ['wavePhase', 'waveSecondPhase', 'waveCleared']) state[at] = 0;
}

// 80:D63C: move the circling leader one step and, every eighth call, add a follower.
export function circleSwarmLeader(mem, a) {
  const { wram } = mem,
    state = swarmState(mem),
    creation = objectCreationState(wram);
  let speed = state.circleSpeed;
  if (speed >= CIRCLE_SPEED_LIMIT) speed = CIRCLE_SPEED_LIMIT;
  if (speed < CIRCLE_SPEED_FLOOR) speed = CIRCLE_SPEED_FLOOR;
  state.circleSpeed = speed;
  state.circlePhase = (state.circlePhase + state.circlePhaseSpeed) & PHASE_MASK;
  const heightPhase = (state.circleHeightPhase + state.circleSpeed) & PHASE_MASK;
  state.circleHeightPhase = heightPhase;
  const leader = state.circleLeader;
  setObjectWord(
    mem,
    'height',
    leader,
    (waveByte(mem, heightPhase) >>> CIRCLE_HEIGHT_SHIFT) + CIRCLE_BASE_HEIGHT,
  );
  setObjectWord(mem, 'x', leader, waveByte(mem, state.circlePhase) + CIRCLE_BASE_X);
  setObjectWord(
    mem,
    'y',
    leader,
    waveByte(mem, (state.circlePhase + QUARTER_PHASE) & PHASE_MASK) + CIRCLE_BASE_Y,
  );
  movementState(wram).objectArgument = leader;
  // The facing: the phase plus half a facing, times four, its high byte (XBA).
  const facing =
    (((state.circlePhase + FACING_ROUNDING) & PHASE_MASK) << FACING_SHIFT) >>> BYTE_BITS;
  movementState(wram).directionArgument = facing & FACING_MASK;
  turnObject(mem, wram);
  if (state.circleFollowerCountdown & WORD_SIGN) return;
  const count = (state.circleFollowerCountdown - 1) & WORD_MASK;
  state.circleFollowerCountdown = count;
  if (count !== 0) return;
  const index = state.circleFollowerIndex;
  creation.kind = FOLLOWER_KIND;
  creation.x = FOLLOWER_X;
  creation.y = FOLLOWER_Y;
  creation.height = FOLLOWER_HEIGHT;
  creation.script = dataBankWord(mem, FOLLOWER_SCRIPTS, index);
  create(mem, a);
  state.writeFollower(index, creation.kind);
  const next = (index + MEMBER_BYTES) & WORD_MASK;
  state.circleFollowerIndex = next;
  state.circleFollowerCountdown = FOLLOWER_INTERVAL;
  if (next === FOLLOWERS_END) state.circleFollowerCountdown = NO_MORE_FOLLOWERS;
}
