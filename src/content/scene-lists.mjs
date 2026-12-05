// Raw command bytes for exceptional list starts; regular commands are loaded records.
import { LONG_MASK } from '../constants/bits.mjs';
export const sceneListByte = (mem, list, at) => mem.read8((list + at) & LONG_MASK);
