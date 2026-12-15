// Pointer and back input (phase 6 group pointer, docs/READABLE-GAME.md; user decisions
// 2026-10-30 and 2026-12-15). The platform delivers, per pad read, the held buttons and a
// neutral pointer: position in screen pixels, clicks, the buttons its bindings give, a back
// request and wheel steps. This module gives them their meaning in the game: in free play a
// pointer move opens the glove and sets it under the pointer, a keyboard direction or back
// closes it; in menus the wheel steps up/down, the primary click is B and the secondary
// click and back are Select (no back before the first player control). On the open hand A
// or X from the keyboard toggle to the crosshair or spell (gamepads keep the original).
// Behaviour, ROM evidence (player control, glove move and hit test, lists, title menu,
// text wait) and the decision table: docs/CONTROLS.md, "Evidence from the ROM" and
// "Implementation".
import { BUTTON, DIRECTION_BUTTONS } from '../constants/buttons.mjs';
import { BYTE_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { waitingTask } from '../script/task-api.mjs';
import { gloveState } from '../state/glove.mjs';
import { objectWordIn } from '../state/objects.mjs';

const HAND = 0xffff;
// Glove position range of 80:BE6D in pixels.
const RANGE_X = [3, 239],
  RANGE_Y = [3, 206];
const { b: B, a: A, x: X, r: R, select: SELECT, up: UP, down: DOWN } = BUTTON,
  HOLD = 4;
// One wheel step: two frames pressed, two frames released (every menu poll sees the new button).
const PULSE_ON = 2,
  PULSE_FRAMES = 4,
  WHEEL_QUEUE = 8,
  PLAYING = 6;
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(v)));
// Wait words of the object's task chain (see useEvent): any of ACTION_EVENTS
// offers an action, USE_EVENTS selects the event of R, and USE_NONE alone is none.
const ACTION_EVENTS = 0x67f2,
  USE_EVENTS = 0x0610,
  USE_NONE = 0x0600;
// Context-dependent secondary click (user decision 2026-10-30): after 80:BF3B,
// R ('Use') only acts when the object under the hand has a use event: the wait
// mask of the task that runs for the glove's target object; flag&67F2 zero means
// no action at all, otherwise flag&0610 is the event of R (exactly 0600 counts as
// none). Without an event the click opens the action list (B), for example for
// people; this way a click opens, takes or uses directly.
export function useEvent(wram, tasks) {
  const glove = gloveState(wram);
  const task = objectWordIn(wram, 'task', glove.targetObject);
  if (task & WORD_SIGN) return 0;
  let flags;
  try {
    flags = tasks.wait(waitingTask(tasks, task));
  } catch (error) {
    if (error?.taskBoundary) return 0; // no task state of the game
    throw error;
  }
  if (!(flags & ACTION_EVENTS)) return 0;
  const use = flags & USE_EVENTS;
  return use === USE_NONE ? 0 : use;
}
export class PointerControl {
  constructor(game) {
    this.game = game;
    this.seen = 0;
    this.move = null;
    this.held = 0;
    this.want = false;
    this.frames = 0;
    this.open = false;
    this.menu = false;
    this.clicks = [undefined, undefined];
    this.back = null;
    this.wheelSeen = 0;
    this.wheelQueue = 0;
    this.pulse = 0;
    this.keysBefore = 0;
    this.muted = 0;
    this.queue = [];
    this.closing = false;
  }
  // k: NMI of the read. held: the held buttons from the platform; keyDirections:
  // directions from the keyboard alone; keyButtons: A and X from the keyboard alone;
  // pointer {seq,x,y}: screen pixels, seq counts movements; pointerButtons: the
  // buttons the pointer bindings hold; clicks: bit 0 primary, bit 1 secondary held;
  // back: back request held; wheel: sum of the wheel steps (+ = down).
  // Returns the held buttons the game reads.
  pad(
    k,
    {
      held = 0,
      keyDirections = 0,
      keyButtons = 0,
      pointer = null,
      pointerButtons = 0,
      clicks = 0,
      back: backHeld = false,
      wheel = 0,
    } = {},
  ) {
    const wram = this.game.memory.wram,
      glove = gloveState(wram);
    // control: E014 ran in the last frame (condition for injected buttons). For the
    // meaning of the buttons a window counts, because E014 skips single frames in free
    // play (for example while the glove opens).
    const open = (this.open = glove.kind !== 0),
      control = this.game.controlNmi >= k,
      playing = this.game.controlNmi >= k - PLAYING;
    // Open hand without player control: target choice (9BC6, the pointer steers the glove) or
    // action list 99EB (a menu with wheel, click and back; LiveGame choosing).
    // With fluidControls the crosshair and the spell pointer are never a menu: after a
    // shot the player control pauses for 10 to 30 frames, and the pointer keeps moving them.
    const aiming = open && glove.kind !== HAND,
      fluidAim = aiming && this.game.gameplay?.fluidControls === true,
      choosing = !playing && open && !fluidAim && this.game.choosing !== false,
      menu = (this.menu = !playing && !choosing && !fluidAim),
      back = this.game.controlNmi >= 0 ? SELECT : 0;
    const pressed = keyButtons & ~this.keysBefore;
    this.keysBefore = keyButtons;
    if (pointer && pointer.seq !== this.seen) {
      this.seen = pointer.seq;
      this.move = { x: pointer.x, y: pointer.y };
    }
    // The meaning of a click and of back holds from the press until the release:
    // in the crosshair or spell primary is A (fire), secondary nothing (ending is queued); otherwise in
    // the game the binding (zero; secondary with R over an object R, or B according to useEvent), in
    // the menu B/Select, in the target choice (9C40) primary B.
    const context =
      playing && open && !aiming && !(glove.targetTag & WORD_SIGN) && pointerButtons & R;
    for (let c = 0; c < 2; c++) {
      const down = (clicks >> c) & 1;
      if (!down) this.clicks[c] = undefined;
      else if (this.clicks[c] === undefined) {
        this.clicks[c] = aiming
          ? [A, 0][c]
          : menu
            ? [B, back][c]
            : choosing
              ? [B, 0][c]
              : c && context
                ? useEvent(wram, this.game.tasks)
                  ? R
                  : B
                : null;
        if (aiming && c) this.closing = true;
      }
    }
    if (this.clicks.some((v) => v !== null && v !== undefined))
      held =
        (held & ~pointerButtons) |
        (this.clicks[0] ?? (clicks & 1 ? pointerButtons & ~R : 0)) |
        (this.clicks[1] ?? 0);
    if (!backHeld) this.back = null;
    else if (this.back === null) {
      this.back = menu ? back : 0;
      if (open && (playing || aiming)) this.closing = true;
    }
    if (!open) this.closing = false;
    held |= this.back ?? 0;
    held |= this.wheel(wheel, menu);
    // After a toggle, a held A/X key of the keyboard only counts after it is released.
    this.muted &= keyButtons | this.queue.reduce((m, b) => m | b, 0) | this.held;
    held &= ~this.muted;
    // An injected button stays until the glove has toggled (at most HOLD frames).
    if (this.held) {
      if (open !== this.want && ++this.frames < HOLD) return held | this.held;
      this.held = 0;
    }
    // Toggling from the hand: after closing, one frame without a button, then until open.
    if (this.queue.length) {
      const next = this.queue.shift();
      return next ? this.inject(next, true, held) : held;
    }
    if (glove.kind === HAND && control && pressed) {
      const button = pressed & A || X;
      this.muted |= button;
      this.queue = [0, button];
      this.move = null;
      return this.inject(button, false, held);
    }
    if (open && control && (this.closing || keyDirections & DIRECTION_BUTTONS)) {
      this.closing = false;
      this.move = null;
      return this.inject(glove.aimingWeapon | glove.aimingSpell ? B : A, false, held);
    }
    if (!open) {
      // A movement from a dialog or menu, or while WASD is held, opens nothing later.
      if (this.move && control && !(keyDirections & DIRECTION_BUTTONS))
        return this.inject(B, true, held);
      this.move = null;
      return held;
    }
    // In an action list the hand stands still; pointer movements there are dropped.
    if (menu) this.move = null;
    if (this.move) {
      const x = clamp(this.move.x, RANGE_X),
        y = clamp(this.move.y, RANGE_Y);
      // Over an object (target tag not negative) BCBE sets the position to the object minus the
      // recorded offset; the offset moves along, otherwise the glove snaps in.
      if (!(glove.targetTag & WORD_SIGN)) {
        glove.snapX = (glove.snapX + glove.pixelX - x) & WORD_MASK;
        glove.snapY = (glove.snapY + glove.pixelY - y) & WORD_MASK;
      }
      glove.x = x << BYTE_BITS;
      glove.y = y << BYTE_BITS;
      glove.speedX = 0;
      glove.speedY = 0;
      this.move = null;
    }
    return held;
  }
  // Wheel steps only in the menu; outside it they are dropped.
  wheel(total, menu) {
    const steps = total - this.wheelSeen;
    this.wheelSeen = total;
    if (!menu) {
      this.wheelQueue = 0;
      this.pulse = 0;
      return 0;
    }
    this.wheelQueue = Math.max(-WHEEL_QUEUE, Math.min(WHEEL_QUEUE, this.wheelQueue + steps));
    if (!this.pulse) {
      if (!this.wheelQueue) return 0;
      this.pulse = Math.sign(this.wheelQueue) * PULSE_FRAMES;
      this.wheelQueue -= Math.sign(this.wheelQueue);
    }
    const left = Math.abs(this.pulse),
      direction = this.pulse > 0 ? DOWN : UP;
    this.pulse -= Math.sign(this.pulse);
    return left > PULSE_FRAMES - PULSE_ON ? direction : 0;
  }
  inject(button, want, held) {
    this.held = button;
    this.want = want;
    this.frames = 0;
    return held | button;
  }
}
