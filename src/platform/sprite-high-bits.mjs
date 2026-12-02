// The OAM high table patterns in bank 80: per sprite index the byte that sets X bit 8
// (ORed in) and the byte that keeps a wall sprite small (ANDed in). These are phase 5
// presentation contracts; the index is the caller's word.
const HIGH_X_BITS = 0x80b85e,
  SMALL_SPRITE_BITS = 0x80b18a;

export const highXBits = (mem, index) => mem.read8(HIGH_X_BITS + index);
export const smallSpriteBits = (mem, index) => mem.read8(SMALL_SPRITE_BITS + index);
