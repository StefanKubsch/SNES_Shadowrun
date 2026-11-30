import { velocityState } from '../state/velocity.mjs';
import { randomState } from '../state/random.mjs';
import { readStateByte, writeStateByte } from '../state/objects.mjs';
// Script natives without frame waits that run lifted code (docs/MAIN-LOOP-LIFT.md):
// each takes its arguments from the direct page words the script interpreter fills,
// calls the lifted function and returns with the native's RTS. The interpreter's
// $F509 replaces A, X, Y and the direct page afterwards and reads the result from the
// direct page word 00, so the registers the original leaves are not produced.
// Register-level references: proof/game-reference/fight-list-append.mjs,
// proof/apu-reference/sound-stereo.mjs, proof/replay/native-audio-compose.mjs (80:C46E) and
// proof/replay/native-random.mjs (80:C51F, 80:C560), which register-level callers still use,
// proof/game-reference/enemy-target-choice.mjs (80:8BC5) and proof/replay/native-combat.mjs (80:8C08,
// 80:8C8D, 80:8CCF, 80:8D7F, 80:8D3F, 80:8D4E).
import { FIRST_ARGUMENT, SECOND_ARGUMENT, finishLeaf } from '../system/native-leaf-support.mjs';
import { appendToFightList } from '../game/fight-list.mjs';
import { sendApuCommand } from '../apu/apu-command.mjs';
import { playSoundEffect, soundLevels } from '../apu/sound-effect.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { randomBelow, randomWord, rangeMask } from '../system/random.mjs';
import { addRise, listPoint, objectPoint, setVelocityTowards } from '../game/object-velocity.mjs';
import { APU_COMMAND_SONG_LEVEL } from '../constants/sound-commands.mjs';
import {
  NO_TARGET,
  canAttack,
  chooseEnemyTarget,
  chooseRandomFightTarget,
  findNearestVisibleMember,
} from '../game/combat-targets.mjs';
import { payNuyen, setActorStateHolder } from '../game/script-records.mjs';
import { faceRoomDirection } from '../game/member-facing.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';

// The sound effect's direct page words.
const DP_OBJECT = 0,
  DP_EFFECT = 2,
  DP_LEVEL = 4,
  DP_VOICES = 6;
const argument = (wram, at) => readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
const setArgument = (wram, at, value) => {
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK);
};
// The script arguments lie in the WRAM words from 0; the natives read them there and
// check no direct page register (the dispatcher in natives.mjs enters every native
// with D = 0; user decision 2026-11-17).
function leafRuntime(a) {
  return { mem: a.mem, wram: a.mem.wram, port: accessorPort(a) };
}

// 80:8521: append the object (first argument) to the fight list (src/game/fight-list.mjs).
export function appendToFightListNative(a) {
  const { mem, wram, port } = leafRuntime(a);
  appendToFightList(mem, port, argument(wram, FIRST_ARGUMENT));
  return finishLeaf(a);
}
// 80:C461: the song level (second argument) panned to the screen position of the object
// (first argument), sent as the sound driver's song level command.
export function panSongLevelToObject(a) {
  const { wram, port } = leafRuntime(a),
    levels = soundLevels(
      wram,
      port,
      argument(wram, FIRST_ARGUMENT),
      argument(wram, SECOND_ARGUMENT),
    );
  sendApuCommand(wram, port, APU_COMMAND_SONG_LEVEL, levels);
  return finishLeaf(a);
}
// 80:C46E: the sound effect with the object, effect, level and voices in the direct
// page words 0 to 6 (src/apu/sound-effect.mjs).
export function playSoundEffectNative(a) {
  const { mem, wram, port } = leafRuntime(a);
  playSoundEffect(mem, port, {
    object: argument(wram, DP_OBJECT),
    effect: argument(wram, DP_EFFECT),
    level: argument(wram, DP_LEVEL),
    voices: argument(wram, DP_VOICES),
  });
  return finishLeaf(a);
}
// 80:C51F: a random number below the limit (first argument) as the result; a limit of 0
// leaves it. The original keeps the limit in the second argument word and the mask in
// the direct page word 04. Returns the draws, the mask and whether the limit was 0 as
// the register-level native reports them.
export function randomBelowNative(a) {
  const { mem, wram, port } = leafRuntime(a),
    state = randomState(wram),
    range = state.draw;
  if (range === 0) return { ...finishLeaf(a), zeroLimit: true, attempts: 0, mask: null };
  const mask = rangeMask(mem, range),
    counter = {};
  state.range = range;
  state.mask = mask;
  state.draw = randomBelow(mem, port, range, counter);
  return { ...finishLeaf(a), zeroLimit: false, attempts: counter.draws, mask };
}
// 80:C560: a random word (two random bytes) as the result.
export function randomByteNative(a) {
  const { mem, wram, port } = leafRuntime(a);
  randomState(wram).draw = randomWord(mem, port);
  return finishLeaf(a);
}

// Movement and jump natives retain their caller workspace after calculating all
// three velocities. A move requests extra halving; a jump then adds vertical rise.
const MOVE_HALVING = 0,
  JUMP_HALVING = 1;
function velocityTowards(a, point, move) {
  const { mem, wram, port } = leafRuntime(a),
    state = velocityState(wram),
    object = state.objectArgument,
    { x, y, height, divisor } = setVelocityTowards(mem, port, object, point, move);
  state.pointX = point.x;
  state.pointY = point.y;
  state.pointHeight = point.height;
  state.signX = x.sign;
  state.signY = y.sign;
  state.signHeight = height.sign;
  state.distanceX = x.magnitude;
  state.distanceY = y.magnitude;
  state.halving = move ? MOVE_HALVING : JUMP_HALVING;
  state.objectArgument = divisor;
  state.halfDivisor = divisor >>> 1;
  return { mem, object, divisor };
}
// 80:8D7F: move towards the object in the target argument.
export function moveObjectTowardsObject(a) {
  const { mem } = a;
  velocityTowards(a, objectPoint(mem, velocityState(mem.wram).targetArgument), true);
  return finishLeaf(a);
}
// 80:8D3F: jump towards the object in the target argument.
export function jumpObjectTowardsObject(a) {
  const { mem } = a,
    jump = velocityTowards(a, objectPoint(mem, velocityState(mem.wram).targetArgument), false);
  addRise(jump.mem, jump.object, jump.divisor);
  return finishLeaf(a);
}
// 80:8D4E: jump towards a point in the shared room list. Capture the list before
// reading the point; velocityTowards reads the object argument after those reads.
export function jumpObjectTowardsPoint(a) {
  const { mem } = a,
    state = velocityState(mem.wram),
    list = state.pointList.address,
    jump = velocityTowards(a, listPoint(mem, list, state.targetArgument), false);
  addRise(jump.mem, jump.object, jump.divisor);
  return finishLeaf(a);
}

// The sight natives (src/game/combat-targets.mjs). A random draw leaves its range and
// mask in the direct page words 02 and 04 as 80:C51F does. The line of sight's own
// direct page working bytes (7E:000E-006C) are not produced.
function keepDraw(mem, range) {
  if (range === null) return;
  const state = randomState(mem.wram);
  state.range = range;
  state.mask = rangeMask(mem, range);
}
// 80:8BC5: an enemy's (first argument) target in the group as the result.
export function chooseEnemyTargetNative(a) {
  const { mem, wram, port } = leafRuntime(a),
    { target, range } = chooseEnemyTarget(mem, port, argument(wram, FIRST_ARGUMENT));
  keepDraw(mem, range);
  setArgument(wram, FIRST_ARGUMENT, target);
  return finishLeaf(a);
}
// 80:8C08 keeps the last member's working distance, the nearest distance and the
// nearest member in the direct page.
const DP_MEMBER_DISTANCE = 0xa2,
  DP_NEAREST_DISTANCE = 0xa5,
  DP_NEAREST_MEMBER = 0xa8;
// 80:8C08: the nearest group member the object (first argument) sees as the result.
export function findNearestVisibleMemberNative(a) {
  const { mem, wram, port } = leafRuntime(a),
    nearest = findNearestVisibleMember(mem, port, argument(wram, FIRST_ARGUMENT));
  if (nearest === null) setArgument(wram, FIRST_ARGUMENT, NO_TARGET);
  else
    for (const [at, value] of [
      [DP_MEMBER_DISTANCE, nearest.lastDistance],
      [DP_NEAREST_DISTANCE, nearest.distance],
      [DP_NEAREST_MEMBER, nearest.member],
      [FIRST_ARGUMENT, nearest.member],
    ])
      setArgument(wram, at, value);
  return finishLeaf(a);
}
// 80:8C8D: a random target of the fight list for the object (first argument).
export function chooseRandomFightTargetNative(a) {
  const { mem, wram, port } = leafRuntime(a),
    { target, range } = chooseRandomFightTarget(mem, port, argument(wram, FIRST_ARGUMENT));
  keepDraw(mem, range);
  setArgument(wram, FIRST_ARGUMENT, target);
  return finishLeaf(a);
}
// 80:8CCF: FFFF if the first argument can attack the second, else 0.
export function canAttackNative(a) {
  const { mem, wram, port } = leafRuntime(a),
    yes = canAttack(mem, port, argument(wram, FIRST_ARGUMENT), argument(wram, SECOND_ARGUMENT));
  setArgument(wram, FIRST_ARGUMENT, yes ? WORD_MASK : 0);
  return finishLeaf(a);
}

// 80:CD20: pay the nuyen of the first argument; the result FFFF if paid, else 0
// (src/game/script-records.mjs).
export function payNuyenNative(a) {
  const { wram } = leafRuntime(a);
  setArgument(wram, FIRST_ARGUMENT, payNuyen(wram, argument(wram, FIRST_ARGUMENT)) ? WORD_MASK : 0);
  return finishLeaf(a);
}
// 80:CBF7: the actor of the first argument gets the holder of the second.
export function setActorStateHolderNative(a) {
  const { mem, wram } = leafRuntime(a);
  setActorStateHolder(mem, argument(wram, FIRST_ARGUMENT), argument(wram, SECOND_ARGUMENT));
  return finishLeaf(a);
}
// 80:BBA0: the member object (first argument) faces the room's direction
// (src/game/member-facing.mjs).
export function faceRoomDirectionNative(a) {
  const { mem } = leafRuntime(a);
  faceRoomDirection(mem);
  return finishLeaf(a);
}
