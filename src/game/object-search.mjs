// Search drawn objects from front to back, retain the marked offset and show its name.
// Object projection arithmetic and live aliases retain their original behaviour.
import { gloveState } from '../state/glove.mjs';
import { lowObjectWord, longObjectWord, isObjectSlot, objectTable } from '../state/objects.mjs';
import { segmentSequence } from '../system/sequence-runner.mjs';
import { releaseGloveNameWindowSequence } from './window-release.mjs';
import { printText } from './text-print.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { openWindow } from './window-open.mjs';
import { measure } from './text-width.mjs';
import { GLOVE_KIND_SPELL } from '../script/native-glove-crosshair-limits.mjs';
import { KIND_ITEM_CLASS_MASK, KIND_NO_NAME } from '../data/kinds.mjs';
import { kindName } from '../content/kinds.mjs';
import { runnerNameForObject } from '../content/runners.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// Kind 0B is only offered to the spell glove or an open spell aim or script choice.
const RESTRICTED_KIND = 0x0b,
  // The glove snaps to the marked object while it stays within FF of the offset.
  SNAP_RANGE = BYTE_MASK,
  // Kind class 3 (object flags bits 0 and 1) names a runner.
  RUNNER_CLASS = 3,
  // The screen and object positions are in quarter pixels.
  QUARTER_SHIFT = 2;
// The name window at the bottom right: three rows from row 17, (width + 18) / 8 columns
// left of column 1E, palette 2.
const WINDOW_PADDING = 0x18,
  WINDOW_PIXEL_SHIFT = 3,
  WINDOW_RIGHT = 0x1e,
  WINDOW_TOP = 0x17,
  WINDOW_ROWS = 3,
  WINDOW_PALETTE = 2;
// Word arithmetic as the original's SEC; SBC, ASL and LSR.
const sub = (left, right) => (left - right) & WORD_MASK,
  shiftLeft = (value) => (value << 1) & WORD_MASK;
// A value in place of a slot reads each searched field word anew, as the original: an
// object table field in bank 7E, any other field below 2000 in the data bank 80.
const LONG_FIELDS = new Set(['kind', 'boxX1', 'boxY1', 'boxX2', 'boxY2', 'boxHeight']);
const exceptionalWord = (mem, name, slot) =>
  LONG_FIELDS.has(name) ? longObjectWord(mem, name, slot) : lowObjectWord(mem.wram, name, slot);
const exceptionalFields = (mem, slot) =>
  new Proxy({}, { get: (_, name) => [exceptionalWord(mem, name, slot)] });

export function* objectSearch(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    glove = gloveState(mem.wram);
  // The searched slot's fields (f) and their entry (e).
  let objects = null,
    f = null,
    e = 0;
  const publishKindIndex = (kind) => {
    glove.search.kindIndex = shiftLeft(kind);
    return kind;
  };

  // Does the object in slot hold the glove? With the original's direct page words.
  const holds = (slot, screenX, screenY) => {
    const regular = isObjectSlot(slot);
    f = regular ? (objects ??= objectTable(mem.wram)) : exceptionalFields(mem, slot);
    e = regular ? slot >>> 1 : 0;
    if (!f.actionDirections[e]) return false;
    const kind = f.kind[e];
    if (
      kind === RESTRICTED_KIND &&
      glove.kind !== GLOVE_KIND_SPELL &&
      !(glove.aimingSpell | glove.scriptChoice)
    )
      return false;
    const checkedKind = publishKindIndex(kind);
    glove.search.kindIndex = slot;
    if (kindName(mem, checkedKind) === KIND_NO_NAME) return false;
    // Vertical: the glove's height on the screen above the object's base.
    const rise = sub(sub(sub(glove.baseY, f.diagonal[e]), f.height[e]), glove.camera.y);
    if (rise & WORD_SIGN) return false;
    const objectY = rise >>> QUARTER_SHIFT;
    glove.search.objectY = objectY;
    const top = sub(sub(shiftLeft(objectY), f.boxX1[e]), f.boxY1[e]);
    if (top & WORD_SIGN || top >>> 1 < screenY) return false;
    const bottom = sub(sub(shiftLeft(sub(objectY, f.boxHeight[e])), f.boxX2[e]), f.boxY2[e]);
    if (!(bottom & WORD_SIGN) && bottom >>> 1 >= screenY) return false;
    // Horizontal: the glove across the object's base; a negative distance is shifted
    // with its sign twice (SEC; ROR) before the two plain shifts.
    let across = (glove.baseX + f.y[e] - f.x[e] - glove.camera.x) & WORD_MASK;
    if (across & WORD_SIGN) across = WORD_SIGN | (WORD_SIGN >>> 1) | (across >>> QUARTER_SHIFT);
    const objectX = across >>> QUARTER_SHIFT;
    glove.search.objectX = objectX;
    const left = (sub(objectX, f.boxX1[e]) + f.boxY2[e]) & WORD_MASK;
    if (left & WORD_SIGN || left < screenX) return false;
    const right = sub((objectX + f.boxY1[e]) & WORD_MASK, f.boxX2[e]);
    return (right & WORD_SIGN) !== 0 || right < screenX;
  };

  let slot = null,
    tag;
  yield () => {
    let y = glove.drawIndex;
    if (!(y & WORD_SIGN)) {
      const screenX = glove.x >>> BYTE_BITS,
        screenY = glove.y >>> BYTE_BITS;
      glove.search.screenX = screenX;
      glove.search.screenY = screenY;
      for (;;) {
        const candidate = glove.drawObject(y);
        if (holds(candidate, screenX, screenY)) {
          slot = candidate;
          break;
        }
        y = (y - 2) & WORD_MASK;
        if (y & WORD_SIGN) break;
      }
    }
    tag = glove.targetTag;
  };
  const marked = !(tag & WORD_SIGN);
  if (slot === null) {
    if (marked) yield* releaseGloveNameWindowSequence(h, events);
    return;
  }
  let same = false;
  if (marked)
    yield () => {
      same = tag === f.kind[e] && slot === glove.targetObject;
    };
  if (same) {
    // The same object: the glove goes to the recorded offset, or lets go further away;
    // x, then y. XBA: the distance becomes the high byte.
    let away = false;
    yield () => {
      const distance = sub(glove.search.objectX, glove.snapX);
      away = distance >= SNAP_RANGE;
      if (!away) glove.x = distance << BYTE_BITS;
    };
    if (!away)
      yield () => {
        const distance = sub(glove.search.objectY, glove.snapY);
        away = distance >= SNAP_RANGE;
        if (!away) glove.y = distance << BYTE_BITS;
      };
    if (away) yield* releaseGloveNameWindowSequence(h, events);
    return;
  }
  // Another object was marked: it lets go first. The original keeps the slot and later
  // the name text on the stack; those words lie only in free stack bytes and are kept in
  // locals here (game state only, user decision 2026-11-17).
  if (marked) yield* releaseGloveNameWindowSequence(h, events);
  let text;
  yield () => {
    // The glove's offset from the object, its kind and slot, and its name.
    glove.snapX = sub(glove.search.objectX, glove.search.screenX);
    glove.snapY = sub(glove.search.objectY, glove.search.screenY);
    const kind = f.kind[e];
    glove.targetTag = kind;
    glove.targetObject = slot;
    if ((f.flags[e] & KIND_ITEM_CLASS_MASK) === RUNNER_CLASS) {
      // The name of the runner whose object number it is (content search).
      text = runnerNameForObject(mem, f.number[e]);
    } else text = kindName(mem, publishKindIndex(kind));
    glove.windows.windowArgument = text;
  };
  yield* segmentSequence(() => measure(h));
  yield () => {
    // The window's columns from the text width (DP BA), and its place.
    let columns = ((glove.decoding.width + WINDOW_PADDING) & WORD_MASK) >>> WINDOW_PIXEL_SHIFT;
    // Edited names can exceed the screen; FB39 clips their remaining glyphs.
    if (mem.language) columns = Math.min(columns, WINDOW_RIGHT - 1);
    glove.windows.opening.columns = columns;
    glove.windows.opening.left = sub(WINDOW_RIGHT, columns);
    glove.windows.opening.top = WINDOW_TOP;
    glove.windows.opening.rows = WINDOW_ROWS;
    glove.windows.opening.palette = WINDOW_PALETTE;
  };
  yield* openWindow(h, events);
  yield () => {
    glove.nameWindow = glove.windows.windowArgument;
    glove.windows.valueArgument = text;
  };
  yield* printText(h, events, renderBuffer);
}
