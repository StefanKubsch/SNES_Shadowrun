// Control the player for one input frame: menus, walking, facing and weapon/spell aim.
// Caller arguments stay live across animation selection and the optional aim-release fix.
import { playerControlState } from '../state/player-control.mjs';
import { runnerState } from '../state/runners.mjs';
import { readSaveSettings } from '../storage/srm.mjs';
import { openWindow } from './window-open.mjs';
import { printText } from './text-print.mjs';
import { waitForConfirmKey } from './confirm-key.mjs';
import { selectObjectAnimation, turnObject } from './object-turn.mjs';
import { releaseWindowSequence, putGloveAwaySequence } from './window-release.mjs';
import { START_ENTRY, ITEMS_ENTRY, statusScreen } from './status-screen.mjs';
import { partyStatus } from './party-status.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { segmentSequence } from '../system/sequence-runner.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { placeGloveOverPlayer, setGloveLimits } from './glove-target.mjs';
import { GLOVE_LIMITS } from '../script/native-glove-crosshair-limits.mjs';
import {
  AIM_ACTION,
  AIM_BUTTONS,
  DIRECTION_MASK,
  FACING_DIRECTIONS,
  GLOVE_BUTTONS,
  GLOVE_FACING,
  HEAVY_AIM_ACTION,
  HEAVY_WEAPON_DAMAGE,
  NO_DIRECTION,
  NOTICE_WINDOW,
  PAD_DIRECTION_TABLE,
  RELEASE_BUTTONS,
  SPELL_ACTION,
  SPELL_NOTICE,
  SUMMON_SPIRIT_SCRIPT,
  WALK_ACTION,
  WALK_STEP_X,
  WALK_STEP_Y,
  WEAPON_NOTICE,
} from '../data/native-player-control.mjs';
import { PAD_A, PAD_DIRECTIONS, PAD_SELECT, PAD_START, PAD_X, PAD_Y } from '../data/wram.mjs';
import { fitListWindow } from '../data/menu-layout.mjs';
import { aimReleaseFixed } from './bugfixes.mjs';
import { BYTE_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord, setObjectWord } from '../state/objects.mjs';

// The callees and their call sites.
// The idle action, the set mark and the weapon kind whose aim takes both buttons.
const IDLE = 0,
  MARK_SET = WORD_MASK,
  TWO_BUTTON_WEAPON = 1,
  PIXEL_SHIFT = 2;

const negative = (value) => (value & WORD_SIGN) !== 0;
// left - right - borrow and left + right + carry on words.
const subtract = (left, right, carry = true) => (left - right - (carry ? 0 : 1)) & WORD_MASK;
const add = (left, right, carry = false) => (left + right + (carry ? 1 : 0)) & WORD_MASK;
const magnitude = (value) => (negative(value) ? -value & WORD_MASK : value);

// 80:DEC7: the leader Y walks by the pad's directions (80:DF4B, turned by the camera's
// rotation word in SRAM and kept even) with the steps of 80:DF27 and 80:DF39 and
// turns that way (80:AAAF); without a direction the idle action is set once.
function* walkByPadSequence(h, player) {
  const { mem } = h.a,
    state = playerControlState(mem);
  let direction, idle;
  yield () => {
    const pressed = state.glove.held & PAD_DIRECTIONS,
      entry = dataBankWord(mem, PAD_DIRECTION_TABLE, pressed >>> (BYTE_BITS - 1));
    direction = entry;
    if (entry < NO_DIRECTION) {
      const rotation = readSaveSettings(mem.sram).controlMusicWord,
        turned = subtract(subtract(entry, rotation), rotation);
      direction = turned & DIRECTION_MASK;
    }
    setObjectWord(mem, 'velocityX', player, dataBankWord(mem, WALK_STEP_X, direction));
    setObjectWord(mem, 'velocityY', player, dataBankWord(mem, WALK_STEP_Y, direction));
    idle = state.idle;
  };
  if (direction === NO_DIRECTION) {
    if (idle) return;
    yield () => (state.valueArgument = IDLE);
    yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
    yield () => (state.idle = MARK_SET);
    return;
  }
  if (idle) {
    yield () => (state.valueArgument = WALK_ACTION);
    yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
    yield () => (state.idle = 0);
  }
  yield () => {
    state.valueArgument = direction >>> 1;
    state.actorArgument = state.glove.player;
  };
  yield* segmentSequence(() => turnObject(h.a.mem, h.a.mem.wram));
}

// 80:BC67, 80:BC80 or 80:BC99: the glove over the leader (80:BC36) with its limits and
// kind.
function putGloveOn(h, limits) {
  placeGloveOverPlayer(h);
  setGloveLimits(h.a.mem, limits);
}

// 80:DF6B: the leader faces the glove (80:AAAF with the leader in DP 00 and the
// direction in DP 02): the leader's screen position as 80:BC36 projects it against the
// glove's pixel (its position over 4), compared on the dominant axis or on both.
function* faceGloveSequence(h) {
  const { mem } = h.a,
    state = playerControlState(mem);
  yield () => {
    const gloveX = state.glove.x >>> PIXEL_SHIFT,
      gloveY = state.glove.y >>> PIXEL_SHIFT,
      player = state.glove.player,
      field = (name) => objectWord(mem, name, player);
    state.facing.gloveX = gloveX;
    state.facing.gloveY = gloveY;
    let down = subtract(GLOVE_FACING.yBase, field('diagonal'));
    down = subtract(down, field('height'));
    down = subtract(down, state.glove.camera.y);
    down = subtract(down, GLOVE_FACING.yOffset, false);
    down = subtract((down << GLOVE_FACING.shift) & WORD_MASK, gloveY);
    let across = add(GLOVE_FACING.xBase, field('y'));
    across = subtract(across, field('x'));
    across = subtract(across, state.glove.camera.x);
    across = subtract((across << GLOVE_FACING.shift) & WORD_MASK, gloveX);
    const signY = negative(down) ? down : 0,
      signX = negative(across) ? across : 0,
      sizeY = magnitude(down),
      sizeX = magnitude(across);
    state.facing.signX = signX;
    state.facing.signY = signY;
    state.facing.sizeY = sizeY;
    state.facing.sizeX = sizeX;
    let directions,
      sign = signY;
    if (sizeY >>> 1 >= sizeX) directions = FACING_DIRECTIONS.vertical;
    else if (sizeX >>> 1 >= sizeY) {
      directions = FACING_DIRECTIONS.horizontal;
      sign = signX;
    } else {
      directions = signX
        ? FACING_DIRECTIONS.diagonalNegativeX
        : FACING_DIRECTIONS.diagonalPositiveX;
    }
    const [ifSet, ifZero] = directions;
    state.actorArgument = player;
    state.valueArgument = sign ? ifSet : ifZero;
  };
  yield* segmentSequence(() => turnObject(h.a.mem, h.a.mem.wram));
}

// A notice with its window, text, direct key wait and release, then
// the leader in DP 00 and the neutral action.
function* noticeSequence(h, events, notice, renderBuffer) {
  const { mem } = h.a,
    state = playerControlState(mem);
  yield () => {
    state.glove.windows.opening.left = NOTICE_WINDOW.left;
    state.glove.windows.opening.top = NOTICE_WINDOW.top;
    state.glove.windows.opening.columns = notice.columns;
    state.glove.windows.opening.rows = NOTICE_WINDOW.rows;
    state.glove.windows.opening.attributes = 0;
    // Another language fits the window to the text.
    fitListWindow(mem, [notice.text], { column: 0 });
  };
  yield* openWindow(h, events);
  yield () => (state.valueArgument = notice.text);
  yield* printText(h, events, renderBuffer);
  yield* waitForConfirmKey(h, events);
  yield* releaseWindowSequence(h, events);
  yield () => (state.actorArgument = state.glove.player);
  yield* neutralSequence(h);
}
// The neutral action (80:A985 with DP 02 = 0).
function* neutralSequence(h) {
  yield () => (playerControlState(h.a.mem).valueArgument = IDLE);
  yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
}

// The aim's result with A or X held (80:E13E); returns it.
function aimResult(h) {
  const { mem } = h.a,
    state = playerControlState(mem),
    pressed = (mask) => state.glove.pressed & mask;
  // Both buttons: the held A or the newly pressed X.
  const both = () => pressed(PAD_X) | (state.glove.held & PAD_A);
  if (state.aimingSpell && state.spellScript === SUMMON_SPIRIT_SCRIPT) return both();
  if (!negative(state.glove.targetTag)) {
    const target = state.glove.targetObject;
    if (negative(objectWord(mem, 'flags', target))) {
      state.aimTarget = target;
      if (runnerState(mem, 0).weapon.kind === TWO_BUTTON_WEAPON) return both();
      return pressed(AIM_BUTTONS);
    }
  }
  return pressed(PAD_A);
}

// 80:E014: one frame of the player's control (see above). A sequence that ends with the
// native's RTS.
export function* controlPlayerSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = playerControlState(mem);
  const finish = function* (result = 0) {
    yield () => (state.actorArgument = result);
  };
  let path, player;
  yield () => {
    const pressed = state.glove.pressed;
    player = state.glove.player;
    state.actorArgument = player;
    const test = (mask) => (pressed & mask) !== 0;
    if (test(PAD_SELECT)) path = 'party';
    else if (test(PAD_START)) path = 'status';
    else if (test(PAD_Y)) path = 'items';
    else path = state.glove.kind ? 'glove' : 'free';
  };
  if (path === 'party') {
    yield* partyStatus(h, events, renderBuffer);
    return yield* finish();
  }
  if (path === 'status') {
    yield* statusScreen(h, events, START_ENTRY, renderBuffer);
    return yield* finish();
  }
  if (path === 'items') {
    yield* statusScreen(h, events, ITEMS_ENTRY, renderBuffer);
    return yield* finish();
  }
  if (path === 'free') return yield* freeSequence(h, events, finish, renderBuffer, player);
  return yield* gloveSequence(h, events, finish);
}

// Without a glove (80:E04B).
function* freeSequence(h, events, finish, renderBuffer, player) {
  const { mem } = h.a,
    state = playerControlState(mem),
    pressed = state.glove.pressed;
  const test = (mask) => (pressed & mask) !== 0;
  if (!test(GLOVE_BUTTONS)) {
    yield* walkByPadSequence(h, player);
    return yield* finish();
  }
  yield () => {
    if (state.idle) return;
    state.idle = MARK_SET;
    setObjectWord(mem, 'velocityX', player, 0);
    setObjectWord(mem, 'velocityY', player, 0);
  };
  if (test(PAD_A)) {
    let armed;
    yield () => {
      armed = !negative(runnerState(mem, 0).weapon.object);
      if (!armed) return;
      putGloveOn(h, GLOVE_LIMITS.crosshair);
      const heavy = runnerState(mem, 0).weapon.damage >= HEAVY_WEAPON_DAMAGE,
        action = heavy ? HEAVY_AIM_ACTION : AIM_ACTION;
      state.valueArgument = action;
      state.aimAction = action + 1;
      state.aimingWeapon = MARK_SET;
    };
    if (!armed) {
      yield* noticeSequence(h, events, WEAPON_NOTICE, renderBuffer);
      return yield* finish();
    }
    yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
    return yield* finish();
  }
  if (test(PAD_X)) {
    let selected;
    yield () => {
      selected = state.spellScript !== 0;
      if (!selected) return;
      putGloveOn(h, GLOVE_LIMITS.spell);
      state.aimingSpell = MARK_SET;
      state.valueArgument = SPELL_ACTION;
    };
    if (!selected) {
      yield* noticeSequence(h, events, SPELL_NOTICE, renderBuffer);
      return yield* finish();
    }
    yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
    return yield* finish();
  }
  yield () => putGloveOn(h, GLOVE_LIMITS.action);
  yield* neutralSequence(h);
  return yield* finish();
}

// With a glove (80:E12B).
function* gloveSequence(h, events, finish) {
  const state = playerControlState(h.a.mem);
  yield* faceGloveSequence(h);
  let step;
  yield () => {
    const pressed = state.glove.pressed,
      aiming = state.aimingWeapon | state.aimingSpell;
    // B, L or R end the aim and take the glove off; without one nothing happens.
    const release = () => (pressed & RELEASE_BUTTONS ? 'end' : 'done');
    if (!aiming) {
      if (pressed & AIM_BUTTONS) return (step = 'away');
      step = negative(state.glove.targetTag) ? release() : 'done';
      return;
    }
    const held = state.glove.held & AIM_BUTTONS;
    if (!held) return (step = release());
    step = 'aim';
  };
  if (step === 'aim') {
    let result;
    yield () => {
      result = aimResult(h);
    };
    return yield* finish(result);
  }
  if (step === 'end') {
    yield () => {
      state.aimingWeapon = 0;
      state.aimingSpell = 0;
      state.valueArgument = IDLE;
      // 80:E1AA selects the idle action for the object in DP 00 without reloading it.
      // A turn in this frame (80:AAAF through 80:A985) left the leader's action entry
      // pointer there; the original then indexes the object tables with it, reading
      // bank 80 code bytes kept in the data package, and the leader keeps the aim
      // (docs/BUGFIXES.md). The correction reloads the leader first.
      if (aimReleaseFixed(h.a)) state.actorArgument = state.glove.player;
    };
    yield* segmentSequence(() => selectObjectAnimation(h.a.mem, h.a.mem.wram));
  }
  if (step === 'end' || step === 'away') yield* putGloveAwaySequence(h, events);
  return yield* finish();
}
