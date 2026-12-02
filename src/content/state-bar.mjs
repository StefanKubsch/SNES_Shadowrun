// Live state bar content: a ROM word locates the shown value in the work state (its
// offset from 7E:0002). The pointer remains a phase 4 content reference.
import { BYTE_BITS } from '../constants/bits.mjs';

const VALUE_POINTER = 0x8db8d2;

export const stateBarValueOffset = (mem) =>
  mem.read8(VALUE_POINTER) | (mem.read8(VALUE_POINTER + 1) << BYTE_BITS);
