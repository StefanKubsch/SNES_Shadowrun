// Path and wave movement retain live member reads and shared phase aliases.
import { swarmState } from '../state/swarm.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { pointerWord } from '../system/open-bus.mjs';
import { PHASE_MASK, QUARTER_PHASE, WAVE_TABLE } from './object-bob.mjs';
import { BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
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
  POINT_TIMES_EIGHT_SHIFT = 3,
  WAVE_PHASE_STEP = 0x0a,
  WAVE_SECOND_PHASE_STEP = 0xfff8,
  WAVE_BASE_HEIGHT = 0xe8,
  WAVE_MEMBER_SPACING = 0x18,
  WAVE_MEMBER_PHASE_STEP = 0x0ffe,
  WAVE_MEMBER_SECOND_PHASE_STEP = 0x1e,
  WAVE_MEMBERS_END = 0x1a;
// The point's X, Y and height words (offsets in its entry).
const POINT_FIELDS = [
  [1, 'waveTargetX'],
  [3, 'waveTargetY'],
  [5, 'waveTargetHeight'],
];

const waveByte = (mem, phase) => dataBankWord(mem, WAVE_TABLE, phase) & BYTE_MASK;
const member = (mem, offset) => swarmState(mem).readMember(offset);

// 80:D85B: move the swarm along its path.
export function moveSwarmAlongPath(mem) {
  const state = swarmState(mem);
  state.swarmX = state.swarmOriginX << 1;
  state.swarmY = state.swarmOriginY << 1;
  state.swarmHeight = state.swarmOriginHeight << 2;
  state.pathPhaseXy = state.pathStartXy;
  state.pathPhaseHeight = state.pathStartHeight;
  for (let offset = 0; offset !== PATH_MEMBERS_END; offset += MEMBER_BYTES) {
    const axis = (phase, sum, field, shift) => {
      const value = (waveByte(mem, phase) - WAVE_CENTRE + state[sum]) & WORD_MASK;
      state[sum] = value;
      setObjectWord(mem, field, member(mem, offset), value >>> shift);
    };
    axis(state.pathPhaseXy & PHASE_MASK, 'swarmX', 'x', XY_SHIFT);
    axis((state.pathPhaseXy + QUARTER_PHASE) & PHASE_MASK, 'swarmY', 'y', XY_SHIFT);
    axis(state.pathPhaseHeight & PHASE_MASK, 'swarmHeight', 'height', HEIGHT_SHIFT);
    const advance = (speed, shift, bias, phase) => {
      let at = state[speed] & PHASE_MASK;
      if (at === QUARTER_PHASE) at++;
      state[phase] = (waveByte(mem, at) >>> shift) - bias + state[phase];
    };
    advance('pathSpeedXy', XY_SPEED_SHIFT, XY_PHASE_BIAS, 'pathPhaseXy');
    advance('pathSpeedHeight', HEIGHT_SPEED_SHIFT, HEIGHT_PHASE_BIAS, 'pathPhaseHeight');
  }
  for (const [value, goal] of [
    ['pathSpeedXy', 'pathSpeedXyGoal'],
    ['pathSpeedHeight', 'pathSpeedHeightGoal'],
    ['pathStartHeight', 'pathStartHeightGoal'],
    ['pathStartXy', 'pathStartXyGoal'],
  ]) {
    const current = state[value],
      target = state[goal];
    if (current !== target) state[value] = current > target ? current - STEP : current + STEP;
  }
}

// 80:D2E7: move the swarm as a wave, or set the wave's target (first argument 1, the
// point in the second). The members' PHY pushes lie only in free stack bytes and are not
// reproduced (game state only).
export function moveSwarmWave(mem, mode, point) {
  const state = swarmState(mem);
  if (mode === SET_TARGET) {
    // Six times the point by ASL three times and two SBCs, the second keeping the
    // borrow of the first.
    const eight = (point << POINT_TIMES_EIGHT_SHIFT) & WORD_MASK,
      first = eight - point,
      entry = (first - point - (first < 0 ? 1 : 0)) & WORD_MASK;
    for (const [offset, target] of POINT_FIELDS) {
      const pointer = roomTransitionState(mem.wram).points.address;
      state[target] = pointerWord(mem, pointer, (entry + offset) & WORD_MASK) << POINT_SHIFT;
    }
    return;
  }
  for (const [origin, target] of [
    ['swarmOriginX', 'waveTargetX'],
    ['swarmOriginY', 'waveTargetY'],
  ]) {
    const value = state[origin];
    state[origin] = value >= state[target] ? value - STEP : value + STEP;
  }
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
    state.waveHeightPart = waveByte(mem, state.waveMemberPhase);
    const height = waveByte(mem, state.waveMemberSecondPhase) + state.waveHeightPart + carry;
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
