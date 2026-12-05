// Named movement words; exceptional indices retain the original table boundary.
import { tableWord } from '../data/named-tables.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
export const padDirection = (mem, index) => tableWord(mem, 'pad_directions', index * 2);
export const playerWalkStep = (mem, offset, axis) =>
  tableWord(mem, axis === 'x' ? 'walk_step_x' : 'walk_step_y', offset);
export function targetWalkStep(mem, direction, alternate) {
  const offset = (direction << 1) & WORD_MASK;
  return alternate
    ? [tableWord(mem, 'motion_x_b', offset), tableWord(mem, 'motion_y_b', offset)]
    : [tableWord(mem, 'motion_x_a', offset), tableWord(mem, 'motion_y_a', offset)];
}
