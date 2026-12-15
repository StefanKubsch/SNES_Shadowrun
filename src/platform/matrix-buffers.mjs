// Presentation views over the Matrix bank's shared room-geometry storage.
// All byte and word access still crosses the bus; these offsets add no storage.
// Accepted exception (user decision 2026-12-15, phase 5 close): the bytes stay with the
// room's wall map owner (sceneRoom), which they time-share; owners may not overlap, and the
// Matrix maps from 0216 on are game data the node search reads as well.
export const MATRIX_PRESENTATION_BUFFERS = Object.freeze({
  // The BG3 tile word of each character from 20 on; the gauge tiles are characters
  // 80 to 89 of this table.
  characterTiles: 0x0000,
  gaugeFull: 0x00c0,
  gaugePartial: 0x00c2,
  gaugeEmpty: 0x00d0,
  gaugeCap: 0x00d2,
  // The BG3 scroll H-DMA table: 6 lines, the message window's 44 lines, the rest.
  scrollTable: 0x0150,
  // The row the typed characters gather in before their VRAM copy.
  textRow: 0x015a,
  // The ring of map edit tiles that the VRAM copies read from.
  mapEdits: 0x019a,
  // The width in pixels of the gauge being drawn, then the two gauge rows.
  gaugeWidth: 0x01dc,
  healthGauge: 0x01de,
  memoryGauge: 0x01fa,
});
