// Shared swarm, orbit and bob state. Bus accesses retain their order and full
// index carry; members and orbit phases intentionally share the same words.
import * as W from '../data/wram.mjs';
import { dataBankWord, setDataBankWord } from '../system/data-bank.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
const FIELDS = {
  bobPhase: W.BOB_PHASE,
  bobSecondPhase: W.BOB_SECOND_PHASE,
  circleFollowerCountdown: W.CIRCLE_FOLLOWER_COUNTDOWN,
  circleFollowerIndex: W.CIRCLE_FOLLOWER_INDEX,
  circleHeightPhase: W.CIRCLE_HEIGHT_PHASE,
  circleLeader: W.CIRCLE_LEADER,
  circlePhase: W.CIRCLE_PHASE,
  circlePhaseSpeed: W.CIRCLE_PHASE_SPEED,
  circleSpeed: W.CIRCLE_SPEED,
  pathSpeedHeightGoal: W.PATH_SPEED_HEIGHT_GOAL,
  pathSpeedXyGoal: W.PATH_SPEED_XY_GOAL,
  pathStartHeightGoal: W.PATH_START_HEIGHT_GOAL,
  pathStartXyGoal: W.PATH_START_XY_GOAL,
  pathPhaseHeight: W.PATH_PHASE_HEIGHT,
  pathPhaseXy: W.PATH_PHASE_XY,
  pathSpeedHeight: W.PATH_SPEED_HEIGHT,
  pathSpeedXy: W.PATH_SPEED_XY,
  pathStartHeight: W.PATH_START_HEIGHT,
  pathStartXy: W.PATH_START_XY,
  swarmHeight: W.SWARM_HEIGHT,
  swarmOriginHeight: W.SWARM_ORIGIN_HEIGHT,
  swarmOriginX: W.SWARM_ORIGIN_X,
  swarmOriginY: W.SWARM_ORIGIN_Y,
  swarmX: W.SWARM_X,
  swarmY: W.SWARM_Y,
  waveHeightPart: W.WAVE_HEIGHT_PART,
  waveMemberPhase: W.WAVE_MEMBER_PHASE,
  waveMemberSecondPhase: W.WAVE_MEMBER_SECOND_PHASE,
  wavePhase: W.WAVE_PHASE,
  waveSecondPhase: W.WAVE_SECOND_PHASE,
  waveTargetHeight: W.WAVE_TARGET_HEIGHT,
  waveTargetX: W.WAVE_TARGET_X,
  waveTargetY: W.WAVE_TARGET_Y,
  swarmFourOrigin: W.SWARM_FOUR_ORIGIN,
  swarmTwelveOrigin: W.SWARM_TWELVE_ORIGIN,
  waveCleared: W.WAVE_CLEARED,
  bobObject: W.BOB_OBJECT,
  bobSecondObject: W.BOB_SECOND_OBJECT,
};
const states = new WeakMap();
export function swarmState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      readMember: (offset) => dataBankWord(mem, W.SWARM_MEMBERS, offset),
      writeMember: (offset, value) =>
        setDataBankWord(mem, W.SWARM_MEMBERS, offset, value & WORD_MASK),
      writeFollower: (offset, value) =>
        setDataBankWord(mem, W.CIRCLE_FOLLOWERS, offset, value & WORD_MASK),
    },
    Object.fromEntries(
      Object.entries(FIELDS).map(([name, at]) => [
        name,
        {
          enumerable: true,
          get: () => dataBankWord(mem, at),
          set: (value) => setDataBankWord(mem, at, 0, value & WORD_MASK),
        },
      ]),
    ),
  );
  states.set(mem, state);
  return state;
}
