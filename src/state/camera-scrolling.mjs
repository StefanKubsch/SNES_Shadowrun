// Named camera edge requests and scrolling workspace over the existing map owner.
import { serviceWords } from './service-words.mjs';
import { cameraState } from './camera.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { ownedField } from './named-fields.mjs';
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
  const edge = (prefix) =>
    Object.defineProperties(
      {},
      {
        pending: ownedField(wram, cameraMaps, prefix + 'Pending'),
        // The layer map column or row to fill, 0-31.
        tile: ownedField(wram, cameraMaps, prefix + 'Tile'),
      },
    );
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      columnEdge: edge('column'),
      rowEdge: edge('row'),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
