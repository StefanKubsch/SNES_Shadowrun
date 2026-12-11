// Path and wave movement retain live member reads and shared phase aliases.
import { swarmState } from '../state/swarm.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { tableLowByte } from '../data/named-tables.mjs';
import { swarmWaypointWord } from '../content/room-lists.mjs';
import { PHASE_MASK, QUARTER_PHASE } from './object-bob.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { setObjectWord } from '../state/objects.mjs';

const MEMBER_BYTES = 2,
  STEP = 2;
// Along a path: the wave's centre, the phase biases and the members' end offset.
const WAVE_CENTRE = 0x40,
  XY_PHASE_BIAS = 0x10,
  HEIGHT_PHASE_BIAS = 0x20,
  XY_SPEED_SHIFT = 2,
  HEIGHT_SPEED_SHIFT = 1,
  XY_SHIFT = 1,
  HEIGHT_SHIFT = 2,
  PATH_MEMBERS_END = 0x0a;
// As a wave: the target mode, the point list pointer, the phase steps, the base height,
// the members' spacing and their end offset.
const SET_TARGET = 1,
  POINT_SHIFT = 2,
  WAVE_PHASE_STEP = 0x0a,
  WAVE_SECOND_PHASE_STEP = 0xfff8,
  WAVE_BASE_HEIGHT = 0xe8,
  WAVE_MEMBER_SPACING = 0x18,
  WAVE_MEMBER_PHASE_STEP = 0x0ffe,
  WAVE_MEMBER_SECOND_PHASE_STEP = 0x1e,
  WAVE_MEMBERS_END = 0x1a;
// The point's X, Y and height words (offsets in its entry).
const POINT_FIELDS = [
  ['x', 'waveTargetX'],
  ['y', 'waveTargetY'],
  ['height', 'waveTargetHeight'],
];

const member = (mem, offset) => swarmState(mem).readMember(offset);
const ramp = (mem, phase) => tableLowByte(mem, 'color_ramp', phase);
// A member axis sum swings with the ramp at its phase.
const swing = (mem, phase, sum) => (ramp(mem, phase) - WAVE_CENTRE + sum) & WORD_MASK;
// A phase advances by the ramp at its speed, skipping the quarter phase itself.
function advance(mem, speed, phase, height) {
  const at = speed & PHASE_MASK,
    swung = ramp(mem, at === QUARTER_PHASE ? at + 1 : at);
  return height
    ? (swung >>> HEIGHT_SPEED_SHIFT) - HEIGHT_PHASE_BIAS + phase
    : (swung >>> XY_SPEED_SHIFT) - XY_PHASE_BIAS + phase;
}
const towards = (value, goal) =>
  value === goal ? value : value > goal ? value - STEP : value + STEP;

// 80:D85B: move the swarm along its path.
export function moveSwarmAlongPath(mem) {
  const state = swarmState(mem);
  state.swarmX = state.swarmOriginX << 1;
  state.swarmY = state.swarmOriginY << 1;
  state.swarmHeight = state.swarmOriginHeight << 2;
  state.pathPhaseXy = state.pathStartXy;
  state.pathPhaseHeight = state.pathStartHeight;
  for (let offset = 0; offset !== PATH_MEMBERS_END; offset += MEMBER_BYTES) {
    state.swarmX = swing(mem, state.pathPhaseXy & PHASE_MASK, state.swarmX);
    setObjectWord(mem, 'x', member(mem, offset), state.swarmX >>> XY_SHIFT);
    state.swarmY = swing(mem, (state.pathPhaseXy + QUARTER_PHASE) & PHASE_MASK, state.swarmY);
    setObjectWord(mem, 'y', member(mem, offset), state.swarmY >>> XY_SHIFT);
    state.swarmHeight = swing(mem, state.pathPhaseHeight & PHASE_MASK, state.swarmHeight);
    setObjectWord(mem, 'height', member(mem, offset), state.swarmHeight >>> HEIGHT_SHIFT);
    state.pathPhaseXy = advance(mem, state.pathSpeedXy, state.pathPhaseXy, false);
    state.pathPhaseHeight = advance(mem, state.pathSpeedHeight, state.pathPhaseHeight, true);
  }
  // Each speed and start moves one step towards its goal.
  state.pathSpeedXy = towards(state.pathSpeedXy, state.pathSpeedXyGoal);
  state.pathSpeedHeight = towards(state.pathSpeedHeight, state.pathSpeedHeightGoal);
  state.pathStartHeight = towards(state.pathStartHeight, state.pathStartHeightGoal);
  state.pathStartXy = towards(state.pathStartXy, state.pathStartXyGoal);
}

// 80:D2E7: move the swarm as a wave, or set the wave's target (first argument 1, the
// point in the second). The members' PHY pushes lie only in free stack bytes and are not
// reproduced (game state only).
export function moveSwarmWave(mem, mode, point) {
  const state = swarmState(mem);
  if (mode === SET_TARGET) {
    for (const [field, target] of POINT_FIELDS) {
      const pointer = roomTransitionState(mem.wram).points.address;
      state[target] = swarmWaypointWord(mem, pointer, point, field) << POINT_SHIFT;
    }
    return;
  }
  let value = state.swarmOriginX;
  state.swarmOriginX = value >= state.waveTargetX ? value - STEP : value + STEP;
  value = state.swarmOriginY;
  state.swarmOriginY = value >= state.waveTargetY ? value - STEP : value + STEP;
  state.swarmX = state.swarmOriginX;
  state.swarmY = state.swarmOriginY;
  state.swarmHeight = state.swarmOriginHeight;
  const phase = (state.wavePhase + WAVE_PHASE_STEP) & PHASE_MASK;
  state.wavePhase = phase;
  state.waveMemberPhase = phase;
  const secondSum = state.waveSecondPhase + WAVE_SECOND_PHASE_STEP,
    second = secondSum & PHASE_MASK;
  state.waveSecondPhase = second;
  state.waveMemberSecondPhase = second;
  // The carry into the first member's height: the second phase's step; later members
  // follow the comparison of the member offset (below the end: clear).
  let carry = secondSum > WORD_MASK ? 1 : 0;
  for (let offset = 0; offset !== WAVE_MEMBERS_END; offset += MEMBER_BYTES) {
    state.waveHeightPart = tableLowByte(mem, 'color_ramp', state.waveMemberPhase);
    const height =
      tableLowByte(mem, 'color_ramp', state.waveMemberSecondPhase) + state.waveHeightPart + carry;
    const slot = member(mem, offset);
    setObjectWord(mem, 'height', slot, (height + WAVE_BASE_HEIGHT) & WORD_MASK);
    setObjectWord(mem, 'x', slot, state.swarmX);
    const y = (state.swarmY - WAVE_MEMBER_SPACING) & WORD_MASK;
    state.swarmY = y;
    setObjectWord(mem, 'y', slot, y);
    state.waveMemberPhase = (state.waveMemberPhase + WAVE_MEMBER_PHASE_STEP) & PHASE_MASK;
    state.waveMemberSecondPhase =
      (state.waveMemberSecondPhase + WAVE_MEMBER_SECOND_PHASE_STEP) & PHASE_MASK;
    carry = 0;
  }
}
