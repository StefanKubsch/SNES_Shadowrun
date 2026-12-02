// Named camera edge buffers and scrolling workspace over the existing map owner.
// Offsets retain byte units until the map/presentation representation is migrated.
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { cameraState } from './camera.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { ownedField } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
const SCROLL_SCRATCH = {
  column: 0x0e,
  oldColumn: 0x11,
  row: 0x14,
  oldRow: 0x17,
  rowOffset: 0x1a,
  columnOffset: 0x1d,
  columnEnd: 0x20,
};
// A camera at the right map edge copies the column one past the last layer column
// (and a row copy there reads its last word): the original reads on in memory, where
// the low layer follows the high layer and the tile stacks' first ids follow the low
// layer. The edge buffers keep those words, so the reads continue in this order.
const LAYER_SEQUENCE = Object.freeze(['layerHigh', 'layerLow', 'stackFirst']);
const BYTES_PER_WORD = 2;
function layerWord(maps, name, offset) {
  let index = offset / BYTES_PER_WORD;
  for (let at = LAYER_SEQUENCE.indexOf(name); at < LAYER_SEQUENCE.length; at++) {
    const field = LAYER_SEQUENCE[at],
      { count } = CAMERA_MAP_FIELDS[field];
    if (index < count) return maps[field][index];
    index -= count;
  }
  return taskStop('camera_layer_read_open', { name, offset });
}
const states = new WeakMap();
export function cameraScrollingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const mem = workspaceMemory(wram),
    descriptors = {};
  for (const [name, at] of Object.entries(SCROLL_SCRATCH))
    descriptors[name] = workspaceWord(mem, at);
  // Edge offsets wrap after one map line (src/game/camera-scroll.mjs), so they stay
  // inside the edge buffers.
  const edge = (prefix) => {
    const high = prefix + 'Bg1',
      low = prefix + 'Bg2';
    return Object.defineProperties(
      {
        writeHigh(offset, value) {
          cameraMaps(wram)[high][offset / BYTES_PER_WORD] = value;
        },
        writeLow(offset, value) {
          cameraMaps(wram)[low][offset / BYTES_PER_WORD] = value;
        },
      },
      {
        pending: ownedField(wram, cameraMaps, prefix + 'Pending'),
        addressHigh: ownedField(wram, cameraMaps, prefix + 'VramBg1'),
        addressLow: ownedField(wram, cameraMaps, prefix + 'VramBg2'),
      },
    );
  };
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      columnEdge: edge('column'),
      rowEdge: edge('row'),
      readHigh: (offset) => layerWord(cameraMaps(wram), 'layerHigh', offset),
      readLow: (offset) => layerWord(cameraMaps(wram), 'layerLow', offset),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
