// The camera's map edge uploads and layer scroll register writes. The game names the
// layer map column or row (0-31) an edge fills; its VRAM word address is derived here
// from the BG1 and BG2 map bases of the game screen: a column starts at its word in map
// row 0 and steps by 32 words, a row starts at its first word and steps by one. The
// transfer order and DMA parameters are those of the original (81:8954).
import { cameraMaps } from '../state/camera-maps.mjs';
import { frameJobsState } from '../state/frame-jobs.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { MAP_EDGE_LAYOUT, MAP_LINE_BYTES } from './map-edge-buffers.mjs';
import { BG1_MAP_VRAM, BG2_MAP_VRAM } from './game-screen-video.mjs';
import { BG_1, BG_2, VMAINC_INCREMENT_AFTER_HIGH, VMAINC_STEP_32 } from '../constants/ppu.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
const MAP_CHANNEL = 3,
  SCROLL_SHIFT = 2;
const MAP_ROW_WORDS_SHIFT = 5;
const MAP_EDGES = [
  [
    'columnPending',
    'columnTile',
    MAP_EDGE_LAYOUT.columnHigh,
    MAP_EDGE_LAYOUT.columnLow,
    0,
    VMAINC_INCREMENT_AFTER_HIGH | VMAINC_STEP_32,
  ],
  [
    'rowPending',
    'rowTile',
    MAP_EDGE_LAYOUT.rowHigh,
    MAP_EDGE_LAYOUT.rowLow,
    MAP_ROW_WORDS_SHIFT,
    VMAINC_INCREMENT_AFTER_HIGH,
  ],
];

// The game NMI sends map edges only with open jobs and no hold (81:8949).
export function uploadReadyMapEdges(wram, video) {
  const state = frameJobsState(wram);
  if (state.mapHeld || !state.jobs) return;
  uploadMapEdges(wram, video);
}

export function uploadMapEdges(wram, video) {
  const v = videoOf(video),
    maps = cameraMaps(wram);
  for (const [request, tile, bg1, bg2, shift, increment] of MAP_EDGES) {
    const pending = maps[request];
    if (!pending[0]) continue;
    const offset = maps[tile][0] << shift;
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
    pending[0] = 0;
  }
  // Each scroll offset takes the low byte, then a zero high byte: both horizontal
  // offsets, then both vertical ones.
  const x = (maps.x[0] >>> SCROLL_SHIFT) & BYTE_MASK;
  v.setHorizontalScroll(BG_1, x);
  v.setHorizontalScroll(BG_2, x);
  const y = (maps.y[0] >>> SCROLL_SHIFT) & BYTE_MASK;
  v.setVerticalScroll(BG_1, y);
  v.setVerticalScroll(BG_2, y);
}
