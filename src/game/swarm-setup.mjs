// Script goals and initialization for the shared swarm and orbit state.
import { swarmState } from '../state/swarm.mjs';
import { HALF_PHASE, WAVE_WORD_INDEX_MASK } from './object-bob.mjs';

// Frames to the first circle follower, the start phase of the sixteen member phases and
// their end offset.
export const FIRST_FOLLOWER_FRAMES = 0x64,
  ORBIT_START_PHASE = 0x180,
  ORBIT_PHASES_END = 0x20;
const PHASE_BYTES = 2,
  CIRCLE_START_PHASE = HALF_PHASE;

const setGoal = (mem, goal, value) => (swarmState(mem)[goal] = value & WAVE_WORD_INDEX_MASK);

// 80:D97C: the goal of the height wave's start phase.
export const setSwarmHeightPhaseGoal = (mem, value) => setGoal(mem, 'pathStartHeightGoal', value);
// 80:D985: the goal of the path wave's start phase.
export const setSwarmPathPhaseGoal = (mem, value) => setGoal(mem, 'pathStartXyGoal', value);
// 80:D98E: the goal of the path wave's speed.
export const setSwarmPathSpeedGoal = (mem, value) => setGoal(mem, 'pathSpeedXyGoal', value);
// 80:D997: the goal of the height wave's speed.
export const setSwarmHeightSpeedGoal = (mem, value) => setGoal(mem, 'pathSpeedHeightGoal', value);

// 80:D622: reset the swarm orbit.
export function resetSwarmOrbit(mem) {
  swarmState(mem)['circleFollowerIndex'] = 0;
  swarmState(mem)['circleFollowerCountdown'] = FIRST_FOLLOWER_FRAMES;
  for (let phase = 0; phase < ORBIT_PHASES_END; phase += PHASE_BYTES)
    swarmState(mem).writeMember(phase, ORBIT_START_PHASE);
}

// 80:D604: start the swarm orbit around the leader object. The return word of its JSR to
// the reset lies only in free stack bytes and is not reproduced (game state only).
export function startSwarmOrbit(mem, leader) {
  swarmState(mem)['circleLeader'] = leader;
  swarmState(mem)['circlePhase'] = CIRCLE_START_PHASE;
  for (const word of [
    'circleHeightPhase',
    'bobPhase',
    'bobSecondPhase',
    'circleSpeed',
    'circlePhaseSpeed',
  ])
    swarmState(mem)[word] = 0;
  resetSwarmOrbit(mem);
}
