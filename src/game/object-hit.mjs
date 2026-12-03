// Apply harmless-hit penalties or damage, wake defeated tasks and place hit effects.
// Actor count bytes and the negative-task word store keep their distinct widths.
import { hitState, DAMAGE_FLAGS } from '../state/hits.mjs';
import { actorRecordState } from '../state/actor-records.mjs';
import { printText } from './text-print.mjs';
import { waitForConfirmKey } from './confirm-key.mjs';
import { releaseWindowSequence } from './window-release.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { waitForCounterWord } from '../system/frame-wait.mjs';
import { openWindow } from './window-open.mjs';
import { drawWindowListSequence } from './window-list.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { drawBelowInDirectPage } from '../system/random.mjs';
import { playSoundEffect } from '../apu/sound-effect.mjs';
import { fitListWindow } from '../data/menu-layout.mjs';
import { createObjectAt, prepareObjectAt } from './object-create.mjs';
import { protectedJakeHealth } from './cheats.mjs';
import {
  HARMLESS_NOTICE_ROWS,
  HARMLESS_PENALTY,
  HARMLESS_WARNING,
  HIT_EFFECT_KIND,
  HIT_EFFECT_RAISE,
  HIT_EFFECT_SCRIPT,
  HIT_EVENT,
  IMPACT_FACINGS,
  IMPACT_KIND,
  IMPACT_OFFSETS,
  IMPACT_SCRIPT,
  KARMA_PENALTY,
  NOTICE_COUNTER_WAITS,
  PLAYER_HIT_SOUND,
  PLAYER_HIT_SOUND_LEVEL,
  PLAYER_HIT_SOUND_VOICES,
  PLAYER_HIT_STUN,
} from '../data/native-object-hit.mjs';
import { sendEvents, tasksOf } from '../script/task-api.mjs';
import { BYTE_MASK, BYTE_SIGN, HIGH_BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { longObjectWord, objectWord, setLongObjectWord } from '../state/objects.mjs';

// Box units: coordinates over 4; the result of a notice.
const BOX_SHIFT = 2,
  NOTICE_RESULT = 1;

// A notice of the harmless hits: its window, text, thirty word waits, the confirm key
// and the release.
function* noticeSequence(h, events, renderBuffer, notice) {
  const { mem } = h.a,
    state = hitState(mem.wram);
  yield () => {
    state.windows.opening.left = notice.margin;
    state.windows.opening.top = notice.margin;
    state.windows.opening.columns = notice.columns;
    state.windows.opening.rows = HARMLESS_NOTICE_ROWS;
    state.windows.opening.attributes = 0;
    fitListWindow(mem, [notice.text], { column: 0 });
  };
  yield* openWindow(h, events);
  yield () => {
    state.windows.valueArgument = notice.text;
  };
  yield* printText(h, events, renderBuffer);
  for (let left = NOTICE_COUNTER_WAITS; left > 0; left--) yield* waitForCounterWord(h, events);
  yield* waitForConfirmKey(h, events);
  yield* releaseWindowSequence(h, events);
}

// A hit on a target that cannot be damaged: counted when it means no harm.
function* harmlessSequence(h, events, renderBuffer, flags) {
  const { mem } = h.a,
    state = hitState(mem.wram);
  if (!(flags & DAMAGE_FLAGS.hittable)) return;
  const hits = (state.harmlessHits + 1) & WORD_MASK;
  state.harmlessHits = hits;
  if (hits === HARMLESS_WARNING.hits) {
    yield* noticeSequence(h, events, renderBuffer, HARMLESS_WARNING);
    yield () => {
      state.result = NOTICE_RESULT;
    };
    return;
  }
  if (hits !== HARMLESS_PENALTY.hits) return;
  let karma = 0;
  if (state.karma >= KARMA_PENALTY) {
    yield* noticeSequence(h, events, renderBuffer, HARMLESS_PENALTY);
    karma = state.karma - KARMA_PENALTY;
    if (karma < 0) karma = 0;
  }
  yield () => {
    state.karma = karma;
    state.harmlessHits = 0;
    state.result = NOTICE_RESULT;
  };
}

// The damage on the target's record: its count byte lowered, or the root task woken.
// draw is the random word, damage the low byte; returns nothing.
function damageRecord(h, target, draw, damage) {
  const { mem } = h.a,
    state = hitState(mem.wram),
    record = objectWord(mem, 'record', target);
  // The accumulator's low byte at the store: the damage, or the count left.
  let low = damage;
  if (record !== 0) {
    let count = actorRecordState(mem.wram, record).count - damage;
    if (count < 0) count = 0;
    count = protectedJakeHealth(h.a, record, count) & BYTE_MASK;
    actorRecordState(mem.wram, record).count = count;
    if (count !== 0) return;
    low = 0;
  }
  const task = objectWord(mem, 'task', target);
  if (task & WORD_SIGN) {
    actorRecordState(mem.wram, task).countWord = low | (draw & HIGH_BYTE_MASK);
    return;
  }
  sendEvents(tasksOf(h.a), task, HIT_EVENT);
  state.result = WORD_MASK;
}

// The hit effect object above the target's box; its armour word the draw's high byte
// with the damage, less 1.
function placeHitEffect(h, target, armour) {
  const { mem } = h.a,
    field = (name) => objectWord(mem, name, target);
  const created = createObjectAt(mem, h.a, {
    kind: HIT_EFFECT_KIND,
    get x() {
      return field('x') >>> BOX_SHIFT;
    },
    get y() {
      return field('y') >>> BOX_SHIFT;
    },
    script: HIT_EFFECT_SCRIPT,
    get height() {
      // Two additions without a clear carry between them.
      const raised = (field('height') >>> BOX_SHIFT) + longObjectWord(mem, 'boxHeight', target),
        carry = raised > WORD_MASK ? 1 : 0;
      return raised + HIT_EFFECT_RAISE + carry;
    },
  });
  setLongObjectWord(mem, 'armour', created, (armour - 1) & WORD_MASK);
}

// The impact object at the target, one unit towards the shooter's facing.
function placeImpact(h, target, shooter) {
  const { mem } = h.a,
    field = (name) => objectWord(mem, name, target),
    box = longObjectWord(mem, 'boxHeight', target),
    half = ((field('height') + box) & WORD_MASK) >>> 1,
    facing = (objectWord(mem, 'direction', shooter) << 1) & WORD_MASK,
    offset = dataBankWord(mem, IMPACT_OFFSETS, facing);
  const creation = prepareObjectAt(mem, {
    kind: IMPACT_KIND,
    height: ((half + box) & WORD_MASK) >>> 1,
    get x() {
      return (field('x') >>> BOX_SHIFT) + offset;
    },
    get y() {
      return (field('y') >>> BOX_SHIFT) + offset;
    },
    script: IMPACT_SCRIPT,
  });
  const armour = dataBankWord(mem, IMPACT_FACINGS, facing);
  const created = creation.create(h.a);
  setLongObjectWord(mem, 'armour', created, armour);
}

// 80:881C: the player figure hit.
function* playerHitSequence(h, events, target) {
  const { mem } = h.a,
    state = hitState(mem.wram);
  if (target !== state.player) return;
  yield () => {
    state.argument = target;
    state.sound.level = PLAYER_HIT_SOUND_LEVEL;
    state.sound.voices = PLAYER_HIT_SOUND_VOICES;
    state.sound.effect = PLAYER_HIT_SOUND;
    playSoundEffect(mem, accessorPort(h.a), {
      object: target,
      effect: PLAYER_HIT_SOUND,
      level: PLAYER_HIT_SOUND_LEVEL,
      voices: PLAYER_HIT_SOUND_VOICES,
    });
    state.frames = PLAYER_HIT_STUN;
  };
  yield* drawWindowListSequence(h, events);
}

// 80:8691: the hit with the damage on the target by the shooter, for lifted callers
// without the JSR frame (the caller's return word lies only in free stack bytes).
// renderBuffer draws text. Its live callers run with the direct page at 0; no register
// is checked (the register-level caller in tools/register-forms/object-hit.mjs keeps that check).
export function* hitObject(h, events, renderBuffer = drawTextBuffer, damage, target, shooter) {
  const { mem } = h.a,
    state = hitState(mem.wram);
  state.argument = damage;
  const flags = objectWord(mem, 'flags', target);
  if (!(flags & DAMAGE_FLAGS.damageable)) yield* harmlessSequence(h, events, renderBuffer, flags);
  else {
    yield () => {
      state.shooter = shooter;
      const draw = drawBelowInDirectPage(mem, accessorPort(h.a), damage),
        dealt = (draw + 1 - (longObjectWord(mem, 'armour', target) & BYTE_MASK)) & BYTE_MASK;
      if (dealt === 0 || dealt & BYTE_SIGN) return;
      const armour = (draw & HIGH_BYTE_MASK) | dealt;
      state.damageLow = dealt;
      damageRecord(h, target, draw, dealt);
      placeHitEffect(h, target, armour);
    };
    yield () => {
      if (!(shooter & WORD_SIGN)) placeImpact(h, target, shooter);
    };
    yield* playerHitSequence(h, events, target);
  }
}
