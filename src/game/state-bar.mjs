// Draw Jake's state bar as named cells (right cap, segments, left end, empty segments
// and a partial segment); src/platform/state-bar-tiles.mjs encodes them in the window map.
import { jakeState } from '../state/jake.mjs';
import { partyState } from '../state/party.mjs';
import { stateBarState } from '../state/state-bar.mjs';
import { wordQuotient, wordRemainder } from '../system/word-division.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { actorRecordReference } from '../content/actors.mjs';
import { ACTOR_BYTES } from '../data/actors.mjs';
import { writeStateBarCell, writeStateBarPartial } from '../platform/state-bar-tiles.mjs';

// The bar's right cap stands at column 30 of the window map, its segments run left from
// column 29 in the top, middle and bottom rows.
const CAP_COLUMN = 30,
  FIRST_COLUMN = 29,
  ROWS = ['top', 'middle', 'bottom'];
// One segment per 20 points; the current value is rounded up by 19, or by 9 when the
// maximum leaves a remainder.
const SEGMENT_POINTS = 20,
  ROUND_UP = 19,
  PARTIAL_ROUND_UP = 9,
  // Values below 11 under a maximum with a remainder take their partial tile 11
  // entries further in the table.
  SMALL_VALUE = 11,
  SMALL_VALUE_TABLE_BIAS = 11;
// The record reference of this actor locates the shown value (offset from 7E:0002).
const BAR_ACTOR = 318;
// Write the cell in each row at the column, one column left, count times (0 counts as
// 65536; src/platform/state-bar-tiles.mjs wraps the far columns). Returns the column.
function drawColumns(wram, rows, cell, column, count) {
  do {
    for (const row of rows) writeStateBarCell(wram, row, column, cell);
    column--;
    count = (count - 1) & WORD_MASK;
  } while (count !== 0);
  return column;
}

// Draw Jake's state bar into the window map buffer (81:AF1F); nothing without a
// dialog window or with an empty group. m: {mem, wram}. Game state only (user decision
// 2026-11-17): the original's divider results are not left behind.
export function drawJakeStateBar({ mem, wram }) {
  const state = stateBarState(wram);
  if (state.dialogWindow === 0) return;
  if (partyState(mem).lastIndex & WORD_SIGN) return;
  // The frame: the caps, one segment per 20 points of the maximum, the left end.
  const maximum = jakeState(mem).maxHealth;
  for (const row of ROWS) writeStateBarCell(wram, row, CAP_COLUMN, 'cap');
  const segments = wordQuotient(maximum, SEGMENT_POINTS);
  let column = drawColumns(wram, ROWS, 'segment', FIRST_COLUMN, segments);
  const end = wordRemainder(maximum, SEGMENT_POINTS) ? 'partialEnd' : 'end';
  for (const row of ROWS) writeStateBarCell(wram, row, column, end);
  // The maximum is divided again (its byte read again: a frame of 65536 segments
  // overwrites it), then the current value is rounded up.
  const maximumAgain = jakeState(mem).maxHealth;
  const value = state.readValue(actorRecordReference(mem, BAR_ACTOR * ACTOR_BYTES));
  state.value = value;
  const maximumSegments = wordQuotient(maximumAgain, SEGMENT_POINTS);
  state.maximumSegments = maximumSegments;
  const maximumRest = wordRemainder(maximumAgain, SEGMENT_POINTS);
  state.maximumRemainder = maximumRest;
  const rounded = (value + (maximumRest ? PARTIAL_ROUND_UP : ROUND_UP)) & WORD_MASK,
    valueRest = wordRemainder(rounded, SEGMENT_POINTS);
  // The middle row: the segments above the value, from the right end.
  column = FIRST_COLUMN;
  const valueSegments = wordQuotient(rounded, SEGMENT_POINTS),
    above = (maximumSegments - valueSegments) & WORD_MASK;
  if (above !== 0) column = drawColumns(wram, ['middle'], 'emptySegment', column, above);
  // The partial tile at the next column, by the value's remainder.
  let entry;
  if (maximumRest === 0) {
    if (value === 0) return;
    entry = valueRest;
  } else if (value < SMALL_VALUE) entry = (valueRest + SMALL_VALUE_TABLE_BIAS) & WORD_MASK;
  else entry = valueRest;
  writeStateBarPartial(mem, column, entry);
}
