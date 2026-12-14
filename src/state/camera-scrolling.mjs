// Named camera edge buffers and scrolling workspace over the existing map owner.
// Offsets retain byte units until the map/presentation representation is migrated.
import { serviceWords } from './service-words.mjs';
import { cameraState } from './camera.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { ownedField } from './named-fields.mjs';
import { readSceneLayerWord } from '../platform/scene-map-buffers.mjs';
import { writeMapEdgeWord } from '../platform/map-edge-buffers.mjs';
const SCROLL_SCRATCH = {
  column: 0x0e,
  oldColumn: 0x11,
  row: 0x14,
  oldRow: 0x17,
  rowOffset: 0x1a,
  columnOffset: 0x1d,
  columnEnd: 0x20,
};
const scrollWords = serviceWords(SCROLL_SCRATCH);
const states = new WeakMap();
export function cameraScrollingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = scrollWords(wram);
  // Edge offsets wrap after one map line (src/game/camera-scroll.mjs), so they stay
  // inside the edge buffers.
  const edge = (prefix) =>
    Object.defineProperties(
      {
        writeHigh: (offset, value) => writeMapEdgeWord(wram, prefix, 'High', offset, value),
        writeLow: (offset, value) => writeMapEdgeWord(wram, prefix, 'Low', offset, value),
      },
      {
        pending: ownedField(wram, cameraMaps, prefix + 'Pending'),
        // The layer map column (column edge) or row (row edge) to fill, 0-31.
        tile: ownedField(wram, cameraMaps, prefix + 'Tile'),
      },
    );
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      columnEdge: edge('column'),
      rowEdge: edge('row'),
      readHigh: (offset) => readSceneLayerWord(wram, 'layerHigh', offset),
      readLow: (offset) => readSceneLayerWord(wram, 'layerLow', offset),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
