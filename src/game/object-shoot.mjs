import { runnerState } from '../state/runners.mjs';
import { shootingState } from '../state/shooting.mjs';
// Resolve weapon bonuses, line of sight, facing and the hit roll, then place a hit
// or miss effect. Caller arguments and creation scratch remain explicit bridges.
import { hitObject } from './object-hit.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { drawBelowInDirectPage } from '../system/random.mjs';
import { playSoundEffect } from '../apu/sound-effect.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { lineOfSight } from './line-of-sight.mjs';
import { turnObject } from './object-turn.mjs';
import { createObject } from './object-create.mjs';
import {
  CLOSE_KIND_LIMIT,
  CLOSE_KIND,
  DAMAGE_BONUS_KIND,
  DAMAGE_BONUS_ROLL_OFFSET,
  FACING,
  HIT_ROLL_OFFSET,
  HIT_ROLL_SIDES,
  MISS_FACINGS,
  MISS_HEIGHT_RAISE,
  MISS_KIND,
  MISS_OFFSETS_X,
  MISS_OFFSETS_Y,
  MISS_SCRIPT,
  MISS_SPOTS,
  RANGED_REACH,
  RECORD_BONUS_CLOSE,
  RECORD_BONUS_KIND_5,
  RECORD_BONUS_RANGED,
  SHOT_SOUND_KIND_0,
  SHOT_SOUND_KIND_1,
  SHOT_SOUND_KIND_6,
  SHOT_SOUND_LEVEL_VOICES,
  WEAPON_OWNERS,
  WEAPON_OWNERS_END,
  WEAPON_RECORD_BANKS,
  WEAPON_RECORDS,
  WEAPON_SEARCH_LIMIT,
} from '../data/native-object-shoot.mjs';
import { OBJECT_ATTACKED } from '../data/wram.mjs';
import {
  BYTE_MASK,
  BYTE_SIGN,
  HIGH_BYTE_MASK,
  LONG_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { objectWord, objectWordIn, setObjectWord, setObjectWordIn } from '../state/objects.mjs';

// The result when the glove's sight is blocked.
const GLOVE_BLOCKED = 1,
  // Box units: coordinates over 4.
  BOX_SHIFT = 2,
  // A low box lowers the close bonus by this much.
  LOW_BOX_PENALTY = 2;

const negative = (value) => (value & WORD_SIGN) !== 0;
// left - right - borrow on words, with the borrow passed on as the 65816 carry.
function subtract(left, right, carry = true) {
  const difference = left - right - (carry ? 0 : 1);
  return { value: difference & WORD_MASK, carry: difference >= 0 };
}
// The size of a signed word (8000 stays).
const magnitude = (value) => (negative(value) ? -value & WORD_MASK : value);

function shotRuntime(h) {
  const { mem } = h.a;
  return { h, mem, wram: mem.wram, state: shootingState(mem), port: accessorPort(h.a) };
}
// 80:C51F: a draw below range into DP 00 (src/system/random.mjs).
const drawBelow = ({ mem, port }, range) => drawBelowInDirectPage(mem, port, range);

// The shot sound of a weapon kind, or null.
const shotSound = (kind) =>
  kind === 0
    ? SHOT_SOUND_KIND_0
    : kind === 1
      ? SHOT_SOUND_KIND_1
      : kind === CLOSE_KIND
        ? SHOT_SOUND_KIND_6
        : null;
// 80:8860: the weapon of the shooter into the direct page (the record pointer in DP AB
// and AD is overwritten by the close bonus). An unknown object number searches for ever
// in the original; it stops after one pass over all owners' indices.
function takeWeapon(run, shooter) {
  const { mem, state, port } = run,
    number = objectWord(mem, 'number', shooter);
  let owner = WEAPON_OWNERS_END;
  for (let n = 0; ; n++) {
    if (n === WEAPON_SEARCH_LIMIT)
      taskStop('task_native_8860_weapon_search_unbounded', { object: number });
    owner = (owner - 2) & WORD_MASK;
    if (dataBankWord(mem, WEAPON_OWNERS, owner) === number) break;
  }
  const pointer = dataBankWord(mem, WEAPON_RECORDS, owner),
    bank = dataBankWord(mem, WEAPON_RECORD_BANKS, owner),
    record = (offset) =>
      mem.read8(((pointer | ((bank & BYTE_MASK) << WORD_BITS)) + offset) & LONG_MASK);
  state.record = pointer;
  state.recordBank = bank;
  const stats = runnerState(mem, owner / 2).stats;
  state.unarmedBonus = stats ? stats.skills.unarmedCombat : record(RECORD_BONUS_KIND_5);
  const ranged = stats ? stats.skills.armedCombat : record(RECORD_BONUS_RANGED);
  state.rangedBonus = (ranged >>> 1) + (ranged & 1);
  state.closeBonus = stats ? stats.skills.firearms : record(RECORD_BONUS_CLOSE);
  const weapon = runnerState(mem, owner / 2).weapon,
    kind = weapon.kind,
    range = weapon.range;
  state.kind = kind;
  state.damage = weapon.damage;
  state.penalty = range >= BYTE_SIGN ? range | HIGH_BYTE_MASK : range;
  const sound = shotSound(kind);
  if (sound === null) return;
  // 80:88EB: the sound for the shooter at full level on all voices; DP 00 and 02 come
  // back from the stack, the level and voices stay in DP 04 and 06.
  state.hit.sound.level = SHOT_SOUND_LEVEL_VOICES;
  state.hit.sound.voices = SHOT_SOUND_LEVEL_VOICES;
  playSoundEffect(mem, port, {
    object: shooter,
    effect: sound,
    level: SHOT_SOUND_LEVEL_VOICES,
    voices: SHOT_SOUND_LEVEL_VOICES,
  });
}

// The line of sight from the shooter to the target; true when it is blocked. A low box
// on an open line lowers the close bonus by 2, not below 0 (80:8A43).
function sightBlocked(run, shooter, target) {
  const { mem, state, port } = run,
    { blocked, lowBox } = lineOfSight(mem, port, shooter, target);
  if (blocked) return true;
  if (lowBox) {
    const lowered = (state.closeBonus - LOW_BOX_PENALTY) & WORD_MASK;
    state.closeBonus = negative(lowered) ? 0 : lowered;
  }
  return false;
}

// The direction from the signs of the target's offset on the dominant axis, or of both
// when neither axis is twice the other.
function facingDirection(offsetX, offsetY, minusX, minusY) {
  if (offsetY >>> 1 >= offsetX) return minusY ? FACING.minusY : FACING.y;
  if (offsetX >>> 1 >= offsetY) return minusX ? FACING.minusX : FACING.x;
  if (minusX) return minusY ? FACING.minusXMinusY : FACING.minusXY;
  return minusY ? FACING.xMinusY : FACING.xy;
}
// 80:8497: the shooter turns towards the target (80:AAAF with the shooter in DP 00 and
// the direction in DP 02). The negative offsets stay in DP C0 and C3, the sizes in BA
// and BD.
function faceTarget(run, shooter, target) {
  const { mem, wram, state } = run,
    down = (objectWord(mem, 'y', target) - objectWord(mem, 'y', shooter)) & WORD_MASK,
    across = (objectWord(mem, 'x', target) - objectWord(mem, 'x', shooter)) & WORD_MASK,
    minusY = negative(down) ? down : 0,
    minusX = negative(across) ? across : 0,
    offsetY = magnitude(down),
    offsetX = magnitude(across);
  state.minusX = minusX;
  state.minusY = minusY;
  state.offsetY = offsetY;
  state.offsetX = offsetX;
  state.actorArgument = shooter;
  state.targetArgument = facingDirection(offsetX, offsetY, minusX, minusY);
  turnObject(mem, wram);
}

// A roll: a draw below 8; true for a hit, when draw + 1 - offset - bonus - range penalty
// is negative (borrows passed on).
function rollHits(run, offset, bonus) {
  const { state } = run,
    draw = drawBelow(run, HIT_ROLL_SIDES);
  let left = subtract((draw + 1) & WORD_MASK, offset);
  left = subtract(left.value, state[bonus], left.carry);
  left = subtract(left.value, state.penalty, left.carry);
  return negative(left.value);
}
// 80:8691 with the weapon damage for the target by the shooter.
function* hitSequence(run, hitCall, shooter, target) {
  const { state } = run;
  let damage;
  yield () => {
    damage = state.damage;
  };
  yield* hitCall(damage, target, shooter);
}
// 80:89B0: a miss marker (object E6, script 80) in a free slot near the target: its
// height a draw below (box height + 0A) * 4 plus the target's height, over 4; one of
// eight spots around the target (80:8A23, 80:8A33); its armour word the spot's facing
// (80:8A13). The shooter waits in DP B7.
function placeMiss(run, shooter, target) {
  const { h, mem, wram, state } = run,
    field = (offset, slot) => dataBankWord(mem, offset, slot);
  state.hit.shooter = shooter;
  const range = ((objectWordIn(wram, 'boxHeight', target) + MISS_HEIGHT_RAISE) << 2) & WORD_MASK,
    height = (drawBelow(run, range) + objectWord(mem, 'height', target)) & WORD_MASK;
  state.hit.creation.height = height >>> BOX_SHIFT;
  const spot = (drawBelow(run, MISS_SPOTS) << 1) & WORD_MASK;
  state.hit.creation.x = (objectWord(mem, 'x', target) >>> BOX_SHIFT) + field(MISS_OFFSETS_X, spot);
  state.hit.creation.y = (objectWord(mem, 'y', target) >>> BOX_SHIFT) + field(MISS_OFFSETS_Y, spot);
  const facing = field(MISS_FACINGS, spot);
  state.hit.creation.script = MISS_SCRIPT;
  state.hit.creation.kind = MISS_KIND;
  createObject(mem, wram, h.a);
  setObjectWordIn(wram, 'armour', state.actorArgument, facing);
}
// A roll's outcome: the hit, or the miss marker.
function* rolledSequence(run, hitCall, shooter, target, offset, bonus) {
  if (rollHits(run, offset, bonus)) yield* hitSequence(run, hitCall, shooter, target);
  else placeMiss(run, shooter, target);
}
// 80:8904: the hit roll of the shooter at the target with the weapon in the direct page.
function* shotSequence(run, hitCall, shooter, target) {
  const { mem, state } = run,
    kind = state.kind;
  if (kind < CLOSE_KIND_LIMIT || kind === CLOSE_KIND) {
    yield* rolledSequence(run, hitCall, shooter, target, HIT_ROLL_OFFSET, 'closeBonus');
    return;
  }
  const far = ['x', 'y', 'height'].some(
    (offset) =>
      magnitude((objectWord(mem, offset, target) - objectWord(mem, offset, shooter)) & WORD_MASK) >=
      RANGED_REACH,
  );
  if (far) placeMiss(run, shooter, target);
  else if (kind !== DAMAGE_BONUS_KIND)
    yield* rolledSequence(run, hitCall, shooter, target, HIT_ROLL_OFFSET, 'rangedBonus');
  else if (!rollHits(run, DAMAGE_BONUS_ROLL_OFFSET, 'unarmedBonus'))
    placeMiss(run, shooter, target);
  else {
    state.damage = (state.unarmedBonus >>> 1) + state.damage;
    yield* hitSequence(run, hitCall, shooter, target);
  }
}

// The result word into DP 00 (the hit's result by default), then the native's RTS.
function* finishSequence(run, value) {
  const { state } = run;
  yield () => {
    state.actorArgument = value ?? state.hit.result;
  };
}

// 80:8AB5: the object DP 00 shoots at the object DP 02 (none when negative) with the hit
// bonus DP 04, kind DP 06, damage DP 08 and range penalty DP 0A. A sequence that ends
// with the native's RTS.
export function* shootAtObjectSequence(h, events, renderBuffer = drawTextBuffer) {
  const run = shotRuntime(h),
    { state } = run,
    shooter = state.actorArgument,
    target = state.targetArgument;
  state.hit.result = 0;
  if (negative(target)) return yield* finishSequence(run);
  const bonus = state.bonusArgument;
  state.unarmedBonus = bonus;
  state.rangedBonus = bonus;
  state.closeBonus = bonus;
  state.kind = state.kindArgument;
  state.damage = state.damageArgument;
  state.penalty = state.penaltyArgument;
  if (sightBlocked(run, shooter, target)) return yield* finishSequence(run, WORD_MASK);
  faceTarget(run, shooter, target);
  yield* shotSequence(
    run,
    (damage, target, shooter) => hitObject(h, events, renderBuffer, damage, target, shooter),
    shooter,
    target,
  );
  return yield* finishSequence(run);
}

// 80:8A51: the player figure shoots with its weapon at the object under the glove (none
// when 7E:01DA or the slot 7E:01DE is negative), which is marked as attacked. A
// sequence that ends with the native's RTS.
export function* shootAtGloveTargetSequence(h, events, renderBuffer = drawTextBuffer) {
  const run = shotRuntime(h),
    { mem, state } = run,
    player = state.hit.player;
  state.hit.result = 0;
  takeWeapon(run, player);
  const target = state.glove.targetObject;
  if (negative(state.glove.targetTag) || negative(target)) return yield* finishSequence(run);
  if (sightBlocked(run, player, target)) return yield* finishSequence(run, GLOVE_BLOCKED);
  setObjectWord(mem, 'flags', target, objectWord(mem, 'flags', target) | OBJECT_ATTACKED);
  yield* shotSequence(
    run,
    (damage, target, shooter) => hitObject(h, events, renderBuffer, damage, target, shooter),
    player,
    target,
  );
  return yield* finishSequence(run);
}

// 80:8A8C: the object DP 00 shoots with its weapon at the object DP 02. A sequence that
// ends with the native's RTS.
export function* shootWithOwnWeaponSequence(h, events, renderBuffer = drawTextBuffer) {
  const run = shotRuntime(h),
    { state } = run,
    shooter = state.actorArgument;
  state.hit.result = 0;
  takeWeapon(run, shooter);
  const target = state.targetArgument;
  if (sightBlocked(run, shooter, target)) return yield* finishSequence(run, WORD_MASK);
  faceTarget(run, shooter, target);
  yield* shotSequence(
    run,
    (damage, target, shooter) => hitObject(h, events, renderBuffer, damage, target, shooter),
    shooter,
    target,
  );
  return yield* finishSequence(run);
}
