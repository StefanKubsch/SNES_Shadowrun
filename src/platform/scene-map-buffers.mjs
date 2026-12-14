// Shared scene layer storage: the frontend uses these same words for fonts,
// palettes, maps and window tables before the game constructs its scene.
import { SCENE_LAYER_HIGH, SCENE_LAYER_LOW, SCENE_LAYER_BYTES } from '../data/wram.mjs';
import { SCENE_STACK_FIELDS, sceneStacks } from './scene-stack-buffers.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

const WORD_BYTES = 2;
const LAYER = Object.freeze({ count: SCENE_LAYER_BYTES / WORD_BYTES, bytes: WORD_BYTES });
export const SCENE_MAP_FIELDS = Object.freeze({ layerHigh: LAYER, layerLow: LAYER });
export const SCENE_MAP_LAYOUT = Object.freeze({
  layerHigh: SCENE_LAYER_HIGH,
  layerLow: SCENE_LAYER_LOW,
});
const tables = new WeakMap();
export function sceneMaps(wram) {
  let table = tables.get(wram);
  if (!table) {
    table = {};
    for (const [name, start] of Object.entries(SCENE_MAP_LAYOUT)) {
      const words = new Uint16Array(LAYER.count);
      for (let i = 0; i < words.length; i++) {
        const at = start + i * WORD_BYTES;
        words[i] = wram[at] | (wram[at + 1] << BYTE_BITS);
      }
      table[name] = words;
    }
    tables.set(wram, table);
  }
  return table;
}
// Two contiguous layers need no retained descriptor for each individual byte.
function layerAt(at) {
  if (!Number.isInteger(at) || at < SCENE_LAYER_HIGH || at >= SCENE_LAYER_LOW + SCENE_LAYER_BYTES)
    return undefined;
  return at < SCENE_LAYER_LOW ? 'layerHigh' : 'layerLow';
}
const owner = Object.freeze({
  schema: SCENE_MAP_FIELDS,
  layout: SCENE_MAP_LAYOUT,
  table: sceneMaps,
  detach: sceneMaps,
  byte(wram, at) {
    const name = layerAt(at);
    if (!name) return undefined;
    const offset = at - SCENE_MAP_LAYOUT[name];
    return (sceneMaps(wram)[name][offset >>> 1] >>> ((offset & 1) * BYTE_BITS)) & BYTE_MASK;
  },
  setByte(wram, at, value) {
    const name = layerAt(at);
    if (!name) return false;
    const offset = at - SCENE_MAP_LAYOUT[name],
      shift = (offset & 1) * BYTE_BITS,
      words = sceneMaps(wram)[name],
      index = offset >>> 1;
    words[index] = (words[index] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
    return true;
  },
});
export const detachSceneMaps = owner.detach;
export const SCENE_MAP_OWNER = Object.freeze({ name: 'sceneMaps', ...owner });

// Camera reads at the right edge continue from high to low, then into the
// first tile stack list, preserving the original-index overlap without copying.
const LAYER_SEQUENCE = Object.freeze(['layerHigh', 'layerLow', 'stackFirst']);
export function readSceneLayerWord(wram, name, offset) {
  let index = offset / WORD_BYTES;
  for (let at = LAYER_SEQUENCE.indexOf(name); at < LAYER_SEQUENCE.length; at++) {
    const field = LAYER_SEQUENCE[at],
      stack = field === 'stackFirst',
      { count } = (stack ? SCENE_STACK_FIELDS : SCENE_MAP_FIELDS)[field];
    if (index < count) return (stack ? sceneStacks(wram) : sceneMaps(wram))[field][index];
    index -= count;
  }
  return taskStop('camera_layer_read_open', { name, offset });
}
