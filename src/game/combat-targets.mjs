// Choose visible combat targets from shared fight and party state.
import { fightState, TARGET_FLAGS } from '../state/fight.mjs';
import { partyState } from '../state/party.mjs';
import { lineOfSight } from './line-of-sight.mjs';
import { randomBelow } from '../system/random.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

// No target: the result word FFFF.
export const NO_TARGET = WORD_MASK;

// The object fields, the fight list and the group's slots are read through the data
// bank 80 as the original does (src/system/data-bank.mjs): an object index FFFF (none),
// which scripts pass on, reads the WRAM word below the field.
const flags = (mem, object) => objectWord(mem, 'flags', object);
const onScreen = (mem, object) => (flags(mem, object) & TARGET_FLAGS.onScreen) !== 0;
const isNoTarget = (mem, object) => (flags(mem, object) & TARGET_FLAGS.excluded) !== 0;
const fightListEntry = (mem, index) => fightState(mem).readObject(index);
const groupSlot = (mem, index) => partyState(mem).member(index / 2).slot;
const negative = (index) => (index & WORD_SIGN) !== 0;
const sees = (mem, port, viewer, target) => !lineOfSight(mem, port, viewer, target).blocked;

// A random entry of a word list whose last index is lastIndex: a number below
// lastIndex / 2 + 1, doubled. Returns the index and the range drawn from.
function randomEntry(mem, port, lastIndex) {
  const range = (lastIndex >>> 1) + 1;
  return { index: (randomBelow(mem, port, range) << 1) & WORD_MASK, range };
}

// 80:8BC5: an enemy's target, a random member of the group (only the first while the
// group's leader goes alone) if the enemy sees it. Returns { target, range }: the
// target or NO_TARGET, and the random range or null without a draw.
export function chooseEnemyTarget(mem, port, enemy) {
  if (!onScreen(mem, enemy)) return { target: NO_TARGET, range: null };
  let index = 0,
    range = null;
  if (partyState(mem).leaderOnly === 0)
    ({ index, range } = randomEntry(mem, port, partyState(mem).lastIndex));
  const member = groupSlot(mem, index);
  if (isNoTarget(mem, member) || !sees(mem, port, enemy, member))
    return { target: NO_TARGET, range };
  return { target: member, range };
}

// The distance of two objects as the sum of their axis distances in 16 bits. Returns
// the sum and the partial sum of x and y, which the original keeps.
function axisDistance(mem, from, to) {
  const axis = (name) => {
    const a = objectWord(mem, name, to),
      b = objectWord(mem, name, from);
    return a >= b ? a - b : b - a;
  };
  const plane = (axis('x') + axis('y')) & WORD_MASK;
  return { distance: (plane + axis('height')) & WORD_MASK, plane };
}

// 80:8C08: the nearest group member the object sees (strictly nearer wins, from the
// last member down; only the first while the leader goes alone). Returns null for an
// object off screen, else { member, distance, lastDistance }: the member or
// NO_TARGET, its distance (FFFF without one) and the original's working distance of
// the last member (its full distance when that was nearer, else its x plus y).
export function findNearestVisibleMember(mem, port, object) {
  if (!onScreen(mem, object)) return null;
  let index = partyState(mem).leaderOnly === 0 ? partyState(mem).lastIndex : 0,
    member = NO_TARGET,
    nearest = WORD_MASK,
    lastDistance;
  do {
    const candidate = groupSlot(mem, index),
      { distance, plane } = axisDistance(mem, object, candidate);
    lastDistance = distance < nearest ? distance : plane;
    if (distance < nearest) {
      if (!isNoTarget(mem, candidate) && sees(mem, port, object, candidate)) {
        member = candidate;
        nearest = distance;
      }
    }
    index = (index - 2) & WORD_MASK;
  } while (!negative(index));
  return { member, distance: nearest, lastDistance };
}

// 80:8C8D: a random entry of the fight list as the object's target, if it is on screen,
// not marked as no target and seen. Returns { target, range } as chooseEnemyTarget.
export function chooseRandomFightTarget(mem, port, object) {
  if (!onScreen(mem, object)) return { target: NO_TARGET, range: null };
  const lastIndex = fightState(mem).lastIndex;
  if (negative(lastIndex)) return { target: NO_TARGET, range: null };
  const { index, range } = randomEntry(mem, port, lastIndex),
    candidate = fightListEntry(mem, index);
  if (isNoTarget(mem, candidate) || !onScreen(mem, candidate)) return { target: NO_TARGET, range };
  return { target: sees(mem, port, object, candidate) ? candidate : NO_TARGET, range };
}

// 80:8CCF: whether attacker can attack target: both on screen, the target not marked
// as no target, in the fight list and seen.
export function canAttack(mem, port, attacker, target) {
  if (!onScreen(mem, attacker)) return false;
  if (isNoTarget(mem, target) || !onScreen(mem, target)) return false;
  let index = fightState(mem).lastIndex;
  if (negative(index)) return false;
  while (fightListEntry(mem, index) !== target) {
    index = (index - 2) & WORD_MASK;
    if (negative(index)) return false;
  }
  return sees(mem, port, attacker, target);
}
