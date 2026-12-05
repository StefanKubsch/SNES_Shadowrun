// Live scene command lists (title, intro, cutscenes and the Matrix): command bytes
// with their arguments at a long list address, and the colour bytes a palette
// command copies from its long source. Each byte's address wraps within the 24-bit
// space; the list encoding remains phase 4 content.
import { LONG_MASK } from '../constants/bits.mjs';
import { cycleColourByte } from './cycle-records.mjs';

export const sceneListByte = (mem, list, at) => mem.read8((list + at) & LONG_MASK);
export const paletteSourceByte = (mem, source, offset) =>
  cycleColourByte(mem, (source + offset) & LONG_MASK) ?? mem.read8((source + offset) & LONG_MASK);
