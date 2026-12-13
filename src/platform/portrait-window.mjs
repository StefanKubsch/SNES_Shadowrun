// The portrait window on the SNES picture (presentation layer, docs/READABLE-GAME.md;
// lifted from 80:8F3A, 80:8F97 and the window edges 80:8EFE).
//
// The game describes the portrait window as a rectangle that opens and closes: its
// opening grows from 2 to 32 and shrinks back. Here the opening becomes the original's
// two PPU windows (W12SEL 22 on both halves, WBGLOG 0), whose edges an HDMA table
// drives: channel 0 writes the four edges (WH0 to WH3, mode 1) from the table 7E:0144,
// supplied by loaded edge records. Beginning the window enables the HDMA shadow
// (7E:01C4 bit 0) and sets the window layers (TMW shadow 7E:01C2, 0F); ending it clears
// the layers and the channel. The edges are the table's bytes 7E:0148/0149 and
// 7E:014E/014F around the screen's centre (Book I 2-27, the window registers 2126 to
// 2129).
import { tableByte } from '../data/named-tables.mjs';
import { readStateByte, writeStateByte } from '../state/objects.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { DIALOG_WINDOW_EDGES, PORTRAIT_WINDOW_EDGES } from './window-edges.mjs';
import { PROGRAMS_SHADOW, WINDOW_LAYERS_SHADOW } from './screen-shadows.mjs';
import { WH0 } from '../constants/hardware-registers.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';

// The window edges in work RAM: the portrait window of the status and member menus
// (written by 80:E41F) and the four edges of the dialog table (80:8EFE).
export const PORTRAIT_WINDOW_LEFT = 0x1f43; // window edges written by 80:E41F
export const PORTRAIT_WINDOW_RIGHT = 0x1f44;
export const LEFT_WINDOW_LEFT_EDGE = 0x148;
export const LEFT_WINDOW_RIGHT_EDGE = 0x149;
export const RIGHT_WINDOW_LEFT_EDGE = 0x14e;
export const RIGHT_WINDOW_RIGHT_EDGE = 0x14f;

// The portrait windows of the dialog and of the member portrait: the W12SEL/W34SEL word
// and TMW layers, HDMA channel 0 in mode 1 to WH0/WH1 from bank 7E, and the edges'
// biases: the opening is added to them for the right edges and its complement for the
// left edges of the left and the right window.
export const PORTRAIT_WINDOW = Object.freeze({
  select: 0x2222,
  layers: 0x0f,
  hdmaMode: 1,
  hdmaTarget: WH0 & BYTE_MASK,
  hdmaChannel: 1,
  leftWindowRightBias: 0x39,
  leftWindowLeftBias: 0x3b,
  rightWindowRightBias: 0xc5,
  rightWindowLeftBias: 0xc7,
});

const HDMA_LAST_BYTE = 0x0f,
  WRAM_BANK = 0x7e;
const setWord = (wram, at, value) => {
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK);
};

// Set up the portrait window, still closed: window select and logic, the edge table and
// its HDMA channel, and the window layers.
export function beginPortraitWindow(h) {
  const { mem, wram, port } = sceneRuntime(h),
    video = videoOf(port);
  video.setWindowSelect(PORTRAIT_WINDOW.select);
  video.setWindowLogic(0);
  for (let x = HDMA_LAST_BYTE; x >= 0; x--)
    writeStateByte(wram, DIALOG_WINDOW_EDGES + x, tableByte(mem, 'dialog_window_edges', x));
  video.setUpHdmaTable(
    PORTRAIT_WINDOW.hdmaMode,
    PORTRAIT_WINDOW.hdmaTarget,
    (WRAM_BANK << WORD_BITS) | DIALOG_WINDOW_EDGES,
  );
  writeStateByte(
    wram,
    PROGRAMS_SHADOW,
    readStateByte(wram, PROGRAMS_SHADOW) | PORTRAIT_WINDOW.hdmaChannel,
  );
  setWord(wram, WINDOW_LAYERS_SHADOW, PORTRAIT_WINDOW.layers);
}

// Open the portrait window this far (80:8EFE): the left window's edges from 39 and 3B,
// the right one's from C5 and C7 around the opening and its complement, 8-bit additions
// with the carry carried along as the original.
export function setPortraitWindowOpening(h, opening) {
  const { wram } = sceneRuntime(h);
  const add = (left, right, carry) => {
    const sum = left + right + (carry ? 1 : 0);
    return { value: sum & BYTE_MASK, carry: sum > BYTE_MASK };
  };
  const step = opening & BYTE_MASK,
    inverse = step ^ BYTE_MASK;
  const leftRight = add(step, PORTRAIT_WINDOW.leftWindowRightBias, false);
  writeStateByte(wram, LEFT_WINDOW_RIGHT_EDGE, leftRight.value);
  const rightRight = add(step, PORTRAIT_WINDOW.rightWindowRightBias, leftRight.carry);
  writeStateByte(wram, RIGHT_WINDOW_RIGHT_EDGE, rightRight.value);
  writeStateByte(
    wram,
    LEFT_WINDOW_LEFT_EDGE,
    add(inverse, PORTRAIT_WINDOW.leftWindowLeftBias, rightRight.carry).value,
  );
  writeStateByte(
    wram,
    RIGHT_WINDOW_LEFT_EDGE,
    add(inverse, PORTRAIT_WINDOW.rightWindowLeftBias, false).value,
  );
}

// Take the portrait window away: no window layers, the edge channel off.
export function endPortraitWindow(h) {
  const { wram } = sceneRuntime(h);
  setWord(wram, WINDOW_LAYERS_SHADOW, 0);
  writeStateByte(
    wram,
    PROGRAMS_SHADOW,
    readStateByte(wram, PROGRAMS_SHADOW) & ~PORTRAIT_WINDOW.hdmaChannel,
  );
}

// The member portrait's window (80:E433, 80:E41F): only the left window, from the
// 13-byte HDMA table 80:E480 copied to 7E:1F3F, with its edges 7E:1F43 and 7E:1F44.
const MEMBER_HDMA_LAST_BYTE = 0x0c;

// Set up the member portrait's window, still closed.
export function beginMemberPortraitWindow(h) {
  const { mem, wram, port } = sceneRuntime(h),
    video = videoOf(port);
  video.setWindowSelect(PORTRAIT_WINDOW.select);
  video.setWindowLogic(0);
  for (let n = 0; n <= MEMBER_HDMA_LAST_BYTE; n++)
    writeStateByte(wram, PORTRAIT_WINDOW_EDGES + n, tableByte(mem, 'portrait_window_edges', n));
  video.setUpHdmaTable(
    PORTRAIT_WINDOW.hdmaMode,
    PORTRAIT_WINDOW.hdmaTarget,
    (WRAM_BANK << WORD_BITS) | PORTRAIT_WINDOW_EDGES,
  );
  writeStateByte(
    wram,
    PROGRAMS_SHADOW,
    readStateByte(wram, PROGRAMS_SHADOW) | PORTRAIT_WINDOW.hdmaChannel,
  );
  setWord(wram, WINDOW_LAYERS_SHADOW, PORTRAIT_WINDOW.layers);
}

// Open the member portrait's window this far: the left window's right edge from 39, its
// left edge from 3B around the complement with that carry.
export function setMemberPortraitWindowOpening(h, opening) {
  const { wram } = sceneRuntime(h),
    edge = opening & BYTE_MASK,
    right = edge + PORTRAIT_WINDOW.leftWindowRightBias,
    left =
      ((edge ^ BYTE_MASK) + PORTRAIT_WINDOW.leftWindowLeftBias + (right >>> BYTE_BITS)) & BYTE_MASK;
  writeStateByte(wram, PORTRAIT_WINDOW_RIGHT, right & BYTE_MASK);
  writeStateByte(wram, PORTRAIT_WINDOW_LEFT, left);
}
