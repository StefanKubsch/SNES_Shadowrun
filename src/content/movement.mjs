// Movement tables by purpose. Regular directions use decoded numeric content;
// odd and out-of-table indices keep the original word-access boundary.
import { decodeOnce, tableEntries } from '../data/named-tables.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { PAD_DIRECTION_TABLE, WALK_STEP_X, WALK_STEP_Y } from '../data/native-player-control.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const MOTION_X_A = 0xc7cc,
  MOTION_Y_A = 0xc7dc,
  MOTION_X_B = 0xc7ec,
  MOTION_Y_B = 0xc7fc,
  WORD_BYTES = 2;
const names = [
  'pad_directions',
  'walk_step_x',
  'walk_step_y',
  'motion_x_a',
  'motion_y_a',
  'motion_x_b',
  'motion_y_b',
  'selection_steps_x',
  'selection_steps_y',
];
export const movementTables = (mem) =>
  decodeOnce(mem, 'movement_content', (image) =>
    Object.fromEntries(names.map((name) => [name, tableEntries(image, name)])),
  );

function value(mem, name, offset, originalOffset) {
  if (
    mem.gameContent?.tables &&
    Number.isInteger(offset) &&
    offset >= 0 &&
    !(offset % WORD_BYTES)
  ) {
    const entries = movementTables(mem)[name],
      index = offset / WORD_BYTES;
    if (index < entries.length) return entries[index];
  }
  return dataBankWord(mem, originalOffset, offset);
}
export const padDirection = (mem, index) =>
  value(mem, 'pad_directions', index * WORD_BYTES, PAD_DIRECTION_TABLE);
export const playerWalkStep = (mem, offset, axis) =>
  axis === 'x'
    ? value(mem, 'walk_step_x', offset, WALK_STEP_X)
    : value(mem, 'walk_step_y', offset, WALK_STEP_Y);
export function targetWalkStep(mem, direction, alternate) {
  const offset = (direction << 1) & WORD_MASK;
  return alternate
    ? [value(mem, 'motion_x_b', offset, MOTION_X_B), value(mem, 'motion_y_b', offset, MOTION_Y_B)]
    : [value(mem, 'motion_x_a', offset, MOTION_X_A), value(mem, 'motion_y_a', offset, MOTION_Y_A)];
}
