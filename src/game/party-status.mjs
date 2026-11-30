import { findRunnerIndex } from '../content/runners.mjs';
import { textId } from '../content/member-menus.mjs';
import { memberMenuState } from '../state/member-menu.mjs';
import { partyState } from '../state/party.mjs';
import { partyDisplayState } from '../state/party-display.mjs';
// One row per participating member, with health and magic and their maxima.
// The leader-only mode limits the display to its first row.
import { openWindowAt } from './window-open.mjs';
import {
  releaseWindowSequence,
  releaseNoticeWindowsSequence,
  putGloveAwaySequence,
} from './window-release.mjs';
import { setTextCursorAt, printNumber } from './window-text.mjs';
import { printText } from './text-print.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { waitForConfirmKey } from './confirm-key.mjs';
import { TEXT_SLASH } from '../system/native-status-screen.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

// Window shape, title and the health/magic columns of each member row.
const PARTY_WINDOW = Object.freeze({ left: 1, top: 1, columns: 0x1e, baseRows: 5 }),
  TEXT_PARTY_STATUS = 0x74f9,
  COLUMNS = Object.freeze({ count: 0x0b, countSlash: 0x0e, magic: 0x14, magicSlash: 0x17 }),
  FIRST_ROW = 2,
  MAGIC_FACTOR = 10;
// The member at the group's word index: its runner (from the last; none leaves FFFE)
// with name and record, its state count and its magic maximum, and its cursor row.
function prepareMember(mem, member) {
  const display = partyDisplayState(mem);
  display.member = member;
  const slot = partyState(mem).member(member / 2).slot,
    number = partyState(mem).member(member / 2).number;
  const state = memberMenuState(mem);
  state.runnerIndex = findRunnerIndex(mem, number);
  state.recordPosition = 0;
  display.name = textId(state.details.name);
  memberMenuState(mem).health = display.readHealth(slot);
  // Ten times the magic byte.
  display.maximumMagic = (memberMenuState(mem).stats.magic * MAGIC_FACTOR) & WORD_MASK;
  display.text.valueArgument = 0;
}

// Show participating members and wait for confirmation before closing.
export function* partyStatus(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    display = partyDisplayState(mem);
  // Text and number rendering share the value argument.
  const withArgument = function* (value, body) {
    yield () => (display.text.valueArgument = typeof value === 'function' ? value() : value);
    yield* body();
  };
  yield* putGloveAwaySequence(h, events);
  yield* releaseNoticeWindowsSequence(h, events);
  let rows = PARTY_WINDOW.baseRows;
  if (!partyState(mem).leaderOnly) {
    const last = partyState(mem).lastIndex;
    rows = ((last >>> 1) + PARTY_WINDOW.baseRows + (last & 1)) & WORD_MASK;
  }
  memberMenuState(mem).window = yield* openWindowAt(h, events, [
    PARTY_WINDOW.left,
    PARTY_WINDOW.top,
    PARTY_WINDOW.columns,
    rows,
  ]);
  yield* withArgument(TEXT_PARTY_STATUS, () => printText(h, events, renderBuffer));
  let member = 0,
    more;
  const cursor = function* (column = 0) {
    yield () => setTextCursorAt(h, memberMenuState(mem).window, column, (member >>> 1) + FIRST_ROW);
  };
  do {
    yield () => prepareMember(mem, member);
    yield* cursor();
    yield* withArgument(
      () => display.name,
      () => printText(h, events, renderBuffer),
    );
    yield* cursor(COLUMNS.count);
    yield* withArgument(
      () => memberMenuState(mem).health,
      () => printNumber(h, events, renderBuffer),
    );
    yield* cursor(COLUMNS.countSlash);
    yield* withArgument(TEXT_SLASH, () => printText(h, events, renderBuffer));
    yield () => {
      const maximum = memberMenuState(mem).stats.maxHealth;
      memberMenuState(mem).recordPosition = 1;
      display.text.valueArgument = maximum;
    };
    yield* printNumber(h, events, renderBuffer);
    yield* cursor(COLUMNS.magic);
    yield* withArgument(
      () => memberMenuState(mem).resources.magicPoints,
      () => printNumber(h, events, renderBuffer),
    );
    yield* cursor(COLUMNS.magicSlash);
    yield* withArgument(TEXT_SLASH, () => printText(h, events, renderBuffer));
    yield* withArgument(
      () => display.maximumMagic,
      () => printNumber(h, events, renderBuffer),
    );
    yield () => {
      const next = (display.member + 1) & WORD_MASK;
      member = (next + 1) & WORD_MASK;
      more = next < partyState(mem).lastIndex && partyState(mem).leaderOnly === 0;
    };
  } while (more);
  yield* waitForConfirmKey(h, events);
  yield () => (display.text.windowArgument = memberMenuState(mem).window);
  yield* releaseWindowSequence(h, events);
}
