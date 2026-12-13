// Cutscene presentation views over shared camera and object storage. The picture
// map is also the line-scroll program; text, layer-program and glyph bytes remain
// views of the bus, including offsets past a buffer and long-address carry.
import { namedBuffers } from '../state/named-buffers.mjs';
import { SCENE_LAYER_HIGH, WRAM } from '../data/wram.mjs';

export const CUTSCENE_MAP_BYTES = 0x800,
  CHARACTER_MAP = 0x56a8;
const PICTURE = WRAM + SCENE_LAYER_HIGH;
const buffers = namedBuffers({
  picture: PICTURE,
  lineScroll: PICTURE,
  textMap: 0x7e4ea8,
  layerTable: 0x7e5ea8,
  characterMap: WRAM + CHARACTER_MAP,
});
export const cutsceneBuffer = buffers.buffer,
  cutsceneBufferAddress = buffers.address;
