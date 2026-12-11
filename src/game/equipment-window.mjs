import { memberMenuState } from '../state/member-menu.mjs';
import { NATIVE_TEXT } from '../data/native-texts.mjs';
import { textReference } from '../content/texts.mjs';
import { jakeState } from '../state/jake.mjs';
import { statusDisplayState } from '../state/status-display.mjs';
// The selected member's spell, weapon and armour rows. Dermal armour adds two
// to the leader's displayed rating.
import { segmentSequence } from '../system/sequence-runner.mjs';
import { setTextCursor, printNumber } from './window-text.mjs';
import { printText } from './text-print.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { STATUS_LAYOUT } from '../data/native-member-spell-menu.mjs';
import { actorKindReference } from '../content/actors.mjs';
import { kindName } from '../content/kinds.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// The leader's dermal armour bonus.
const DERMAL_ARMOUR_BONUS = 2;

// Resolve the captured item's name. The doubled kind is published before the name
// read; the kind content keeps the original six-byte index carry.
function* itemText(h, events, renderBuffer, item) {
  const { mem } = h.a,
    state = statusDisplayState(mem);
  yield () => {
    let text = NATIVE_TEXT.none;
    if (!(item & WORD_SIGN)) {
      const kind = actorKindReference(mem, item);
      state.kindIndex = (kind << 1) & WORD_MASK;
      text = kindName(mem, kind);
    }
    state.text.valueArgument = text;
  };
  yield* printText(h, events, renderBuffer);
}

// Draw the selected member's equipment with live leader checks between rows.
export function* equipmentRows(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    state = statusDisplayState(mem);
  const leader = () => memberMenuState(mem).object === state.player;
  // The cursor at the value column of row.
  const cursor = function* (row) {
    yield () => {
      state.text.valueArgument = STATUS_LAYOUT.valueColumn;
      state.text.cursorRowArgument = row;
    };
    yield* segmentSequence(() => setTextCursor(h));
  };
  const text = function* (value) {
    yield () => (state.text.valueArgument = typeof value === 'function' ? value() : value);
    yield* printText(h, events, renderBuffer);
  };
  let isLeader;
  yield () => {
    state.text.windowArgument = memberMenuState(mem).window;
    isLeader = leader();
  };
  if (isLeader) {
    yield* cursor(STATUS_LAYOUT.spellRow);
    yield* text(() => textReference(mem, state.spellName));
  }
  yield* cursor(STATUS_LAYOUT.weaponRow);
  // Armour, rating and weapon are read before the rows (the original pushes them).
  let armour, rating, weapon;
  yield () => {
    const runner = memberMenuState(mem).equipment;
    armour = runner.armour.object;
    rating = runner.armour.rating;
    if (leader() && jakeState(mem).dermalArmour) rating += DERMAL_ARMOUR_BONUS;
    rating &= BYTE_MASK;
    weapon = runner.weapon.object;
  };
  yield* text(NATIVE_TEXT.blankField);
  yield* cursor(STATUS_LAYOUT.weaponRow);
  yield* itemText(h, events, renderBuffer, weapon);
  yield* cursor(STATUS_LAYOUT.armourRow);
  yield* text(NATIVE_TEXT.blankField);
  yield* cursor(STATUS_LAYOUT.armourRow);
  yield () => (state.text.valueArgument = rating);
  yield* printNumber(h, events, renderBuffer);
  yield* itemText(h, events, renderBuffer, armour);
}
