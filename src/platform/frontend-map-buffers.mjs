import { cameraMaps } from '../state/camera-maps.mjs';
import {
  SCENE_LAYER_HIGH,
  SCENE_LAYER_LOW,
  SCENE_LAYER_BYTES,
  PROLOGUE_TILEMAP,
  PROLOGUE_TILEMAP_BYTES,
  WRAM,
} from '../data/wram.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { TILE_PRIORITY } from '../constants/ppu.mjs';
// The title, prologue and intro keep their buffers in the scene layer storage, which a
// room builds only later: the prologue map in the high layer, the intro map and the
// intro window table in the low layer. One owner holds both uses in turn. A buffer
// byte is its layer word's low or high byte; past the layer the task stops.
const INTRO_WINDOW_EDGES = 0x7e8ea8,
  INTRO_MAP_BYTES = 0x800;
const FRONTEND_BUFFERS = Object.freeze({
  prologueMap: { layer: 'layerHigh', start: PROLOGUE_TILEMAP - WRAM - SCENE_LAYER_HIGH },
  introMap: { layer: 'layerLow', start: 0 },
  introWindow: { layer: 'layerLow', start: INTRO_WINDOW_EDGES - WRAM - SCENE_LAYER_LOW },
});
function bufferAt(buffer, offset) {
  const { layer, start } = FRONTEND_BUFFERS[buffer],
    at = start + offset;
  if (!Number.isInteger(offset) || offset < 0 || at >= SCENE_LAYER_BYTES)
    taskStop('state_index_open', { name: buffer, index: offset });
  return { layer, index: at >>> 1, shift: (at & 1) * BYTE_BITS };
}
export function frontendBufferByte(wram, buffer, offset) {
  const { layer, index, shift } = bufferAt(buffer, offset);
  return (cameraMaps(wram)[layer][index] >>> shift) & BYTE_MASK;
}
export function setFrontendBufferByte(wram, buffer, offset, value) {
  const { layer, index, shift } = bufferAt(buffer, offset),
    words = cameraMaps(wram)[layer];
  words[index] = (words[index] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
}
export const frontendBufferWord = (wram, buffer, offset) =>
  frontendBufferByte(wram, buffer, offset) |
  (frontendBufferByte(wram, buffer, offset + 1) << BYTE_BITS);
export function setFrontendBufferWord(wram, buffer, offset, value) {
  setFrontendBufferByte(wram, buffer, offset, value);
  setFrontendBufferByte(wram, buffer, offset + 1, value >>> BYTE_BITS);
}

export function frontendBufferAddress(buffer) {
  const { layer, start } = FRONTEND_BUFFERS[buffer];
  return WRAM + (layer === 'layerHigh' ? SCENE_LAYER_HIGH : SCENE_LAYER_LOW) + start;
}
// Set the priority bit of every unpacked intro map tile.
export function prioritizeIntroMap(wram) {
  for (let at = 0; at < INTRO_MAP_BYTES; at += 2)
    setFrontendBufferWord(
      wram,
      'introMap',
      at,
      frontendBufferWord(wram, 'introMap', at) | TILE_PRIORITY,
    );
}
export function clearPrologueMap(wram) {
  for (let offset = 0; offset < PROLOGUE_TILEMAP_BYTES; offset++)
    setFrontendBufferByte(wram, 'prologueMap', offset, 0);
}
