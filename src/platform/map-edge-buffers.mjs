// The camera's map edge buffers: the words of a newly visible map column and row of the
// high and low scene layers (BG1 and BG2), which the camera scroll fills (81:8A91) and
// the game NMI sends to the layer maps (map-edges.mjs, 81:8954). The platform owns their
// storage: this owner is registered in the state owner registry
// (src/state/state-owners.mjs), so the byte boundary and the diagnostic projection
// (tools/to-wram.mjs) find their bytes at the original addresses.
import { workOwner } from '../state/work-owner.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { readSceneLayerWord, sceneMaps } from './scene-map-buffers.mjs';

// One edge is a map line of 32 words; an edge offset wraps after it.
export const MAP_LINE_BYTES = 0x40;
const LINE = Object.freeze({ count: MAP_LINE_BYTES / 2, bytes: 2 });
export const MAP_EDGE_FIELDS = Object.freeze({
  rowHigh: LINE,
  rowLow: LINE,
  columnHigh: LINE,
  columnLow: LINE,
});
// The four lines lie back to back from 7E:2CE0, after the text mask.
const EDGE_LINES = 0x2ce0;
export const MAP_EDGE_LAYOUT = Object.freeze(
  Object.fromEntries(
    Object.keys(MAP_EDGE_FIELDS).map((name, line) => [name, EDGE_LINES + line * MAP_LINE_BYTES]),
  ),
);
const owner = workOwner(MAP_EDGE_FIELDS, MAP_EDGE_LAYOUT);
export const detachMapEdges = owner.detach;
// The registry entry (src/state/state-owners.mjs).
export const MAP_EDGE_OWNER = Object.freeze({ name: 'mapEdges', ...owner });

const COPY_LAYOUT = {
  column: ['columnHigh', 'columnLow', 2],
  row: ['rowHigh', 'rowLow', 0x80],
};

// Copy the two layers in source order. The destination wraps after a map line;
// a layer overflow follows the original overlap into the next named buffer.
export function stageMapEdge(wram, edge, from, start) {
  const [high, low, step] = COPY_LAYOUT[edge],
    buffers = owner.table(wram),
    highEdge = buffers[high],
    lowEdge = buffers[low],
    { layerHigh, layerLow } = sceneMaps(wram),
    first = start / 2;
  let destination = first;
  do {
    const source = from / 2;
    highEdge[destination] =
      source < layerHigh.length ? layerHigh[source] : readSceneLayerWord(wram, 'layerHigh', from);
    lowEdge[destination] =
      source < layerLow.length ? layerLow[source] : readSceneLayerWord(wram, 'layerLow', from);
    from = (from + step) & WORD_MASK;
    destination++;
    if (destination === highEdge.length) destination = 0;
  } while (destination !== first);
}
