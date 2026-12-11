// The camera's map edge uploads and layer scroll register writes. The game names the
// layer map column or row (0-31) an edge fills; its VRAM word address is derived here
// from the BG1 and BG2 map bases of the game screen: a column starts at its word in map
// row 0 and steps by 32 words, a row starts at its first word and steps by one. The
// transfer order and DMA parameters are those of the original (81:8954).
import { readStateByte, writeStateByte } from '../state/objects.mjs';
import {
  CAMERA_X,
  CAMERA_Y,
  MAP_COLUMN_UPLOAD,
  MAP_COLUMN_TILE,
  MAP_ROW_UPLOAD,
  MAP_ROW_TILE,
} from '../data/wram.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { MAP_EDGE_LAYOUT, MAP_LINE_BYTES } from './map-edge-buffers.mjs';
import { BG1_MAP_VRAM, BG2_MAP_VRAM } from './game-screen-video.mjs';
import { BG_1, BG_2, VMAINC_INCREMENT_AFTER_HIGH, VMAINC_STEP_32 } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
const MAP_CHANNEL = 3,
  SCROLL_SHIFT = 2;
const MAP_ROW_WORDS_SHIFT = 5;
const word = (wram, at) => readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
const setWord = (wram, at, value) => {
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK);
};
export function uploadMapEdges(wram, video) {
  const v = videoOf(video);
  for (const [pending, bg1, bg2, tile, shift, increment] of [
    [
      MAP_COLUMN_UPLOAD,
      MAP_EDGE_LAYOUT.columnHigh,
      MAP_EDGE_LAYOUT.columnLow,
      MAP_COLUMN_TILE,
      0,
      VMAINC_INCREMENT_AFTER_HIGH | VMAINC_STEP_32,
    ],
    [
      MAP_ROW_UPLOAD,
      MAP_EDGE_LAYOUT.rowHigh,
      MAP_EDGE_LAYOUT.rowLow,
      MAP_ROW_TILE,
      MAP_ROW_WORDS_SHIFT,
      VMAINC_INCREMENT_AFTER_HIGH,
    ],
  ]) {
    if (!word(wram, pending)) continue;
    const offset = word(wram, tile) << shift;
    v.transfer(
      MAP_CHANNEL,
      { to: 'vram', source: bg1, bytes: MAP_LINE_BYTES, address: BG1_MAP_VRAM + offset, increment },
      ['source', 'bytes', 'address', 'increment', 'start'],
    );
    v.transfer(
      MAP_CHANNEL,
      { to: 'vram', source: bg2, bytes: MAP_LINE_BYTES, address: BG2_MAP_VRAM + offset },
      ['source', 'bytes', 'address', 'start'],
    );
    setWord(wram, pending, 0);
  }
  // Each scroll offset takes the low byte, then a zero high byte: both horizontal
  // offsets, then both vertical ones.
  for (const [position, vertical] of [
    [CAMERA_X, false],
    [CAMERA_Y, true],
  ]) {
    const scroll = (word(wram, position) >>> SCROLL_SHIFT) & BYTE_MASK;
    for (const layer of [BG_1, BG_2])
      if (vertical) v.setVerticalScroll(layer, scroll);
      else v.setHorizontalScroll(layer, scroll);
  }
}
