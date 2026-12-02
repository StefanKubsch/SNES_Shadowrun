// The intro window's edge table in bank 81 (intro_window_hdma and the byte after it),
// copied for H-DMA channel 7. A phase 5 presentation contract.
const WINDOW_SOURCE = 0x81d687;

export const introWindowByte = (mem, n) => mem.read8(WINDOW_SOURCE + n);
