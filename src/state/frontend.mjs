// Shared frontend input/display state and script-controlled scene motion.
// Intro/title/cutscene objects, fonts, maps, HDMA and random bytes already alias
// independent object/camera/window/scene owners; they must not be copied again.
// The shared script bytes keep their original values without inferred meanings.
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
const field = (base, count = 1, bytes = 2, stride = bytes) =>
  Object.freeze({ base, count, bytes, stride });
export const FRONTEND_FIELDS = Object.freeze({
  padHeld: field(W.PAD_HELD),
  padPrevious: field(W.PAD_PREVIOUS),
  padPressed: field(W.PAD_PRESSED),
  brightness: field(W.INIDISP_SHADOW),
  mainLayers: field(W.TM_SHADOW),
  subLayers: field(W.TS_SHADOW),
  windowLayers: field(W.TMW_SHADOW),
  hdmaChannels: field(W.HDMAEN_SHADOW),
  // The NMITIMEN shadow that the frame wait reads (step 281). It is the high byte of
  // the scratch slot word at direct page 2F (scratch-slots.mjs, interruptMaskSlotWord).
  interruptMask: field(W.NMITIMEN_SHADOW, 1, 1),
  fade: field(W.BRIGHTNESS_FADE),
  fadeFrames: field(W.BRIGHTNESS_FADE_FRAMES),
  options: field(W.GAME_OPTIONS),
  randomState: field(W.RANDOM_STATE),
  // The long NMI callback pointer (an opaque frame job token, live-frame-jobs.mjs).
  nmiCallback: field(W.NMI_CALLBACK),
  nmiCallbackBank: field(W.NMI_CALLBACK_BANK, 1, 1),
  randomByte: field(W.RANDOM_BYTE, 1, 1),
  scriptedMotion: field(W.MAIN_MENU_WINDOW + 2, (W.PLAYER_IDLE - W.MAIN_MENU_WINDOW - 2) / 2),
  sharedScriptBytes: field(
    W.SCRIPT_GLOVE_CHOICE + 2,
    W.SPELL_CHOICE_HEADER - W.SCRIPT_GLOVE_CHOICE - 2,
    1,
  ),
});
const owner = workOwner(FRONTEND_FIELDS);
export const frontendState = owner.table,
  detachFrontend = owner.detach,
  frontendByte = owner.byte,
  setFrontendByte = owner.setByte;

// Words of the script-controlled motion (swarms, orbits, paths, bobbing) by name.
// Members and orbit phases intentionally share words, so these are names of entries
// of scriptedMotion rather than fields of their own.
const SCRIPTED_MOTION_WORDS = Object.freeze({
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
});
export const SCRIPTED_MOTION_NAMES = Object.freeze(Object.keys(SCRIPTED_MOTION_WORDS));
export function scriptedMotionWord(wram, name) {
  const index = (SCRIPTED_MOTION_WORDS[name] - FRONTEND_FIELDS.scriptedMotion.base) / 2;
  // Configurable, so a diagnostic can observe single reads.
  return {
    enumerable: true,
    configurable: true,
    get: () => frontendState(wram).scriptedMotion[index],
    set(value) {
      frontendState(wram).scriptedMotion[index] = value;
    },
  };
}
