// The game screen on the SNES picture: mode 1 with its map and character bases (81:B064),
// the DMA channels of the game NMI jobs, the OAM fill (81:A772), the font (81:AB2C) and
// the window style tiles and colours (81:AA9C).
import { BBAD0, CGDATA, DMA_CHANNEL_STRIDE, DMAP0 } from '../constants/hardware-registers.mjs';
import * as PPU from '../constants/ppu.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, NIBBLE_BITS, WORD_BITS } from '../constants/bits.mjs';
import { writeStateByte } from '../state/objects.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { clearScreenShadows, screenShadow, setScreenShadow } from './screen-shadows.mjs';
import { setGameScreenOff } from './display.mjs';

// VRAM word addresses of the game screen (Book I PDF 119, 2-27-5): the BG1, BG2 and
// BG3 maps and the character segments of BG1/BG2 and BG3.
export const BG1_MAP_VRAM = 0x7000,
  BG2_MAP_VRAM = 0x7400;
const BG3_MAP_VRAM = 0x7800,
  BG12_CHARACTER_VRAM = 0x1000,
  BG3_CHARACTER_VRAM = 0x5000;
// A text tile (2 bits per pixel, 8 VRAM words) by its number from the BG3 character base;
// the sum wraps in the word as the original's address arithmetic did.
const TEXT_TILE_WORDS = 8;
export const textTileWord = (tile) => (BG3_CHARACTER_VRAM + tile * TEXT_TILE_WORDS) & 0xffff;
const screenBase = (vram) => (vram * PPU.VRAM_WORD_BYTES) >> PPU.BGSC_BASE_SHIFT,
  characterSegment = (vram) => (vram * PPU.VRAM_WORD_BYTES) / PPU.CHARACTER_BASE_STEP;
// DMA channels of the game screen: 1 VRAM records, 2 the OAM, 3 the map edges, 4 the
// palettes, 5 the text mask readback, 6 the text tile clear, 7 WRAM copies to VRAM.
// Channel set-ups that leave the source word open take bank 7E.
const RECORD_CHANNEL = 1,
  OAM_CHANNEL = 2,
  MAP_CHANNEL = 3,
  PALETTE_CHANNEL = 4,
  READBACK_CHANNEL = 5,
  CLEAR_CHANNEL = 6,
  WRAM_COPY_CHANNEL = 7,
  WRAM_SOURCE = WRAM_BANK << WORD_BITS;
// The byte at 81:A7FB fills the OAM.
const OAM_FILL_SOURCE = 0x81a7fb;
// The font (2 bits per pixel) and its colours from bank 95, and the zero source of the
// text tile clear.
const FONT_SOURCE = 0x95f160,
  FONT_BYTES = 0x170,
  FONT_COLOURS_SOURCE = 0x95f140,
  FONT_COLOURS_BYTES = 0x30,
  TEXT_CLEAR_SOURCE = 0x81ac8c;
// The window style's tiles follow the font in VRAM; its six colour bytes go to CGRAM
// from colour 13 (src/platform/window-styles.mjs).
const WINDOW_TILES_VRAM = BG3_CHARACTER_VRAM + FONT_BYTES / PPU.VRAM_WORD_BYTES,
  WINDOW_COLOURS_FIRST = 0x0d;

// Set up the hardware layers before clearing the screen shadows and forcing blank.
export function prepareGameScreenLayers(wram, video) {
  video.enableHdma(0);
  video.setBgMode(PPU.BGMODE_MODE_1 | PPU.BGMODE_BG3_PRIORITY);
  video.setObjectSelectByte(0);
  video.setMapBase(PPU.BG_1, screenBase(BG1_MAP_VRAM));
  video.setMapBase(PPU.BG_2, screenBase(BG2_MAP_VRAM));
  video.setMapBase(PPU.BG_3, screenBase(BG3_MAP_VRAM));
  const bg12 = characterSegment(BG12_CHARACTER_VRAM);
  video.setCharacterBases(PPU.BG_1, bg12 | (bg12 << NIBBLE_BITS));
  video.setCharacterBases(PPU.BG_3, characterSegment(BG3_CHARACTER_VRAM));
  clearScreenShadows(wram);
  setGameScreenOff(wram);
}

// The map edge channel: WRAM to VRAM.
export function setUpMapChannel(video) {
  video.setUpDma([[MAP_CHANNEL, { to: 'vram', source: WRAM_SOURCE }]], ['mode', 'target', 'bank']);
}

// The palette channel: one port to CGRAM. Without video (the scene load 81:A117 runs it
// with data bank 7E), the channel's mode and B-bus target bytes land in WRAM at the
// register addresses 7E:4340 and 7E:4341 instead of the hardware.
export function setUpPaletteChannel(wram, video) {
  if (video) {
    video.setUpDma([[PALETTE_CHANNEL, { to: 'cgram' }]], ['mode', 'target']);
    return;
  }
  const channel = PALETTE_CHANNEL * DMA_CHANNEL_STRIDE;
  writeStateByte(wram, DMAP0 + channel, PPU.DMAP_ONE_PORT);
  writeStateByte(wram, BBAD0 + channel, CGDATA & BYTE_MASK);
}

// The VRAM record channel, then the OAM filled from its fixed source byte with the
// priority rotation bit, and the OAM channel left on bank 7E for the OAM buffer.
export function fillSpriteTable(video) {
  const v = videoOf(video);
  v.setUpDma([[RECORD_CHANNEL, { to: 'vram' }]], ['mode', 'target']);
  v.transfer(
    OAM_CHANNEL,
    {
      to: 'oam',
      fixed: true,
      source: OAM_FILL_SOURCE,
      bytes: PPU.OAM_BYTES,
      address: PPU.OAMADDH_PRIORITY_ROTATION << BYTE_BITS,
    },
    ['target', 'bytes', 'source', 'bank', 'mode', 'address', 'start'],
  );
  v.setUpDma([[OAM_CHANNEL, { to: 'oam', source: WRAM_SOURCE }]], ['mode', 'bank']);
}

// The window style's unpacked tiles (bytes of the buffer at source) after the font, and
// its colours.
export function sendWindowStyle(video, source, bytes, colours) {
  video.transfer(WRAM_COPY_CHANNEL, { to: 'vram', bytes, source, address: WINDOW_TILES_VRAM }, [
    'bytes',
    'source',
    'address',
    'increment',
    'start',
  ]);
  video.setColourBytes(WINDOW_COLOURS_FIRST, colours);
}

// The font and its colours, the channels of the text transfers (7 WRAM copies, 6 the
// tile clear, 5 the read-back), and colour math on the backdrop and all layers.
export function sendTextFont(video) {
  video.transfer(
    0,
    { to: 'vram', source: FONT_SOURCE, bytes: FONT_BYTES, address: BG3_CHARACTER_VRAM },
    ['address', 'bytes', 'source', 'bank', 'target', 'increment', 'mode', 'start'],
  );
  video.transfer(
    0,
    { to: 'cgram', source: FONT_COLOURS_SOURCE, bytes: FONT_COLOURS_BYTES, address: 0 },
    ['bytes', 'source', 'bank', 'address', 'target', 'mode', 'start'],
  );
  video.setUpDma(
    [
      [WRAM_COPY_CHANNEL, { to: 'vram', source: WRAM_SOURCE }],
      [CLEAR_CHANNEL, { to: 'vram', fixed: true, source: TEXT_CLEAR_SOURCE }],
      [READBACK_CHANNEL, { to: 'vramRead', source: WRAM_SOURCE }],
    ],
    ['mode', 'target', 'bank'],
  );
  video.setColourSelect(PPU.CGSWSEL_SUB_SCREEN);
  video.setColourMathLayers(
    PPU.CGADSUB_BACKDROP | PPU.LAYER_OBJ | PPU.LAYER_BG3 | PPU.LAYER_BG2 | PPU.LAYER_BG1,
  );
}

const showMainLayers = (wram, layers) =>
  setScreenShadow(wram, 'mainLayers', screenShadow(wram, 'mainLayers') | layers);
// The game screen's layers join the main screen layers the game NMI shows (its shadow,
// screen-shadows.mjs): the near and far map layers (BG1, BG2) with the sprites, or
// the text layer (BG3).
export function showGameLayers(wram) {
  showMainLayers(wram, PPU.LAYER_BG1 | PPU.LAYER_BG2 | PPU.LAYER_OBJ);
}
export function showGameTextLayer(wram) {
  showMainLayers(wram, PPU.LAYER_BG3);
}
// The text layer (BG3) unscrolled.
export function resetTextLayerScroll(video) {
  video.setVerticalScroll(PPU.BG_3, 0);
  video.setHorizontalScroll(PPU.BG_3, 0);
}
