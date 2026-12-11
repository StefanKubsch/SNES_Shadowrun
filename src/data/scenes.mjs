// Validate and encode loaded scene geometry for compatibility placement.
// Layout (81:A117, 81:8DE2, 81:903E): backdrop word, tileset and shape count,
// line/rectangle shapes, then two object lists. Shape words encode position and
// mode; object words encode type, flip and signed coordinate extensions.
// All 165 editable records live in assets/vm-scenes.json.
import { VmFault } from '../vm/memory.mjs';
import {
  BYTE_MASK,
  BYTE_BITS,
  HEX_RADIX,
  WORD_HEX_DIGITS,
  BYTE_VALUES,
  INT8_MAX,
  INT8_MIN,
} from '../constants/bits.mjs';
import { COLOUR_MASK } from '../constants/ppu.mjs';

// Shape word: bit 15 rectangle (else line), bit 14 border or the alternate step,
// grid position row << 7 | column in bits 0-13.
const SHAPE_RECT = 0x8000,
  SHAPE_ALTERNATE = 0x4000,
  GRID_ROW_SHIFT = 7,
  GRID_POSITION_MASK = 0x7f,
  LINE_STEP = 0x7e,
  LINE_STEP_ALTERNATE = 0x82;
// Object word: type in bits 0-12, bit 13/14 the high byte of x/y (FF), bit 15 flip.
const OBJECT_TYPE_MASK = 0x1fff,
  OBJECT_X_HIGH = 0x2000,
  OBJECT_Y_HIGH = 0x4000,
  OBJECT_FLIP = 0x8000;

const need = (ok, reason) => {
  if (!ok) throw new VmFault(reason);
};
const inRange = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;

export const sceneShapeWord = (s) =>
  (s.row << GRID_ROW_SHIFT) |
  s.column |
  (s.kind === 'rect'
    ? SHAPE_RECT | (s.border ? SHAPE_ALTERNATE : 0)
    : s.step === LINE_STEP_ALTERNATE
      ? SHAPE_ALTERNATE
      : 0);
export const scenePlacementWord = (o) =>
  o.type |
  (o.flip ? OBJECT_FLIP : 0) |
  (o.x < 0 ? OBJECT_X_HIGH : 0) |
  (o.y < 0 ? OBJECT_Y_HIGH : 0);

export const encodeScene = (scene) => prepareScene(scene).bytes;
export function prepareScene(scene) {
  const out = [],
    byte = (v) => {
      need(inRange(v, 0, BYTE_MASK), 'scene_value_required');
      out.push(v);
    },
    word = (v) => {
      byte(v & BYTE_MASK);
      byte(v >> BYTE_BITS);
    };
  need(
    new RegExp(`^[0-9A-F]{${WORD_HEX_DIGITS}}$`).test(scene.backdrop) &&
      parseInt(scene.backdrop, HEX_RADIX) <= COLOUR_MASK,
    'scene_backdrop_required',
  );
  const backdrop = parseInt(scene.backdrop, HEX_RADIX),
    lists = [];
  word(backdrop);
  byte(scene.tileset);
  byte(scene.shapes.length);
  for (const s of scene.shapes) {
    need(
      inRange(s.row, 0, GRID_POSITION_MASK) && inRange(s.column, 0, GRID_POSITION_MASK),
      'scene_position_required',
    );
    if (s.kind === 'rect') {
      word(sceneShapeWord(s));
      byte(s.value);
      byte(s.width);
      byte(s.height);
    } else {
      need(
        s.kind === 'line' && (s.step === LINE_STEP || s.step === LINE_STEP_ALTERNATE),
        'scene_shape_required',
      );
      word(sceneShapeWord(s));
      byte(s.value);
      byte(s.length);
    }
  }
  for (const list of ['objects_76a8', 'objects_46a8']) {
    lists.push({ entries: scene[list] });
    byte(scene[list].length);
    for (const o of scene[list]) {
      need(
        inRange(o.type, 0, OBJECT_TYPE_MASK) &&
          inRange(o.z, INT8_MIN, INT8_MAX) &&
          inRange(o.x, -BYTE_VALUES, BYTE_MASK) &&
          inRange(o.y, -BYTE_VALUES, BYTE_MASK),
        'scene_object_required',
      );
      word(scenePlacementWord(o));
      byte(o.z & BYTE_MASK);
      byte(o.x & BYTE_MASK);
      byte(o.y & BYTE_MASK);
    }
  }
  return {
    bytes: Uint8Array.from(out),
    record: {
      address: scene.address,
      backdrop,
      tileset: scene.tileset,
      shapes: scene.shapes,
      lists,
    },
  };
}
