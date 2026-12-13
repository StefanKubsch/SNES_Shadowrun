// The window of the intro and the cutscenes on the SNES picture (presentation layer,
// docs/READABLE-GAME.md, phase 5 screen-setups).
//
// H-DMA channel 7 writes the edges of window 1 (WH0, WH1; Book I, book1_text.pdf PDF
// 126, 2-27-12) per line from a table of edge entries. Window 1 inverted (W12SEL,
// W34SEL, WOBJSEL, same page) masks BG1-BG3 and the sprites on the main screen (TMW, PDF
// 129, 2-27-15) for the layers the scene names; the window logic (WBGLOG, WOBJLOG, PDF
// 127) stays OR.
import { tableByte } from '../data/named-tables.mjs';
import {
  frontendBufferByte,
  setFrontendBufferByte,
  frontendBufferAddress,
} from './frontend-map-buffers.mjs';
import {
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_OBJ,
  WINDOW_1_ENABLE,
  WINDOW_1_INVERT,
  WINDOW_HIGH_LAYER_SHIFT,
} from '../constants/ppu.mjs';
import { BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';

const WINDOW_CHANNEL = 7,
  HDMA_CHANNEL_7 = 1 << WINDOW_CHANNEL,
  WINDOW = WINDOW_1_ENABLE | WINDOW_1_INVERT,
  INTRO_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_BG3 | LAYER_OBJ,
  CUTSCENE_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ,
  // The cutscene window tables lie in bank 81.
  CUTSCENE_WINDOW_BANK = 0x81,
  // The original copies 14 bytes: the 13 of intro_window_edges and the byte after it.
  INTRO_WINDOW_BYTES = 14;

// A byte of the loaded intro window edges; the byte after the table keeps its
// exceptional read.
export const introWindowByte = (mem, n) => tableByte(mem, 'intro_window_edges', n);

// Start the edge program and mask the layers with the window.
function maskLayers(video, layers) {
  video.enableHdma(HDMA_CHANNEL_7);
  video.setWindowAreas(WINDOW | (WINDOW << WINDOW_HIGH_LAYER_SHIFT), WINDOW, WINDOW);
  video.setMainWindowLayers(layers);
  video.setWindowLogicBytes(0, 0);
}

// The intro window: its edge table copied to work RAM, the near, far and text layers
// and the sprites masked.
export function showIntroWindow(mem, video) {
  const edges = { to: 'windowEdges', source: frontendBufferAddress('introWindow') };
  video.transfer(WINDOW_CHANNEL, edges, ['source']);
  for (let n = 0; n < INTRO_WINDOW_BYTES; n++)
    setFrontendBufferByte(mem.wram, 'introWindow', n, introWindowByte(mem, n));
  video.transfer(WINDOW_CHANNEL, edges, ['mode', 'target', 'bank']);
  maskLayers(video, INTRO_LAYERS);
}
// A cutscene window from its edge table (an offset in bank 81): the near and far
// layers and the sprites masked.
export function showCutsceneWindow(video, table) {
  video.transfer(
    WINDOW_CHANNEL,
    { to: 'windowEdges', source: (CUTSCENE_WINDOW_BANK << WORD_BITS) | table },
    ['source', 'mode', 'target', 'bank'],
  );
  maskLayers(video, CUTSCENE_LAYERS);
}

export const INTRO_WINDOW_ENTRY_BYTES = 3;
// Narrow the first entry to one line, growing both following entries from the
// second count. Keep the byte wrap and the original third-before-second stores.
export function narrowIntroWindow(wram) {
  const byte = (offset) => frontendBufferByte(wram, 'introWindow', offset),
    setByte = (offset, value) => setFrontendBufferByte(wram, 'introWindow', offset, value),
    second = INTRO_WINDOW_ENTRY_BYTES,
    third = 2 * INTRO_WINDOW_ENTRY_BYTES;
  if (byte(0) === 1) return;
  setByte(0, (byte(0) - 1) & BYTE_MASK);
  const grown = (byte(second) + 1) & BYTE_MASK;
  setByte(third, grown);
  setByte(second, grown);
}
