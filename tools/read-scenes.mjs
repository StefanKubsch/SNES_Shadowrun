// Original scene-record decoding, kept outside the shipped game. Format and
// source contract: src/data/scenes.mjs and docs/SCENE-STREAM-EDITING.md.
import { VmFault } from '../src/vm/memory.mjs';
import {
  BYTE_BITS,
  HEX_RADIX,
  WORD_HEX_DIGITS,
  INT8_MAX,
  BYTE_VALUES,
} from '../src/constants/bits.mjs';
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

const hex4 = (v) => v.toString(HEX_RADIX).toUpperCase().padStart(WORD_HEX_DIGITS, '0');
const signed8 = (v) => (v > INT8_MAX ? v - BYTE_VALUES : v);
const signed9 = (byte, high) => (high ? byte - BYTE_VALUES : byte);

export function decodeScene(bytes) {
  let p = 0;
  const byte = () => {
    if (p >= bytes.length) throw new VmFault('scene_length_required');
    return bytes[p++];
  };
  const word = () => byte() | (byte() << BYTE_BITS);
  const scene = { backdrop: hex4(word()), tileset: byte(), shapes: [] };
  for (let n = byte(); n > 0; n--) {
    const at = word(),
      row = (at >> GRID_ROW_SHIFT) & GRID_POSITION_MASK,
      column = at & GRID_POSITION_MASK,
      alternate = !!(at & SHAPE_ALTERNATE);
    if (at & SHAPE_RECT)
      scene.shapes.push({
        kind: 'rect',
        row,
        column,
        border: alternate,
        value: byte(),
        width: byte(),
        height: byte(),
      });
    else
      scene.shapes.push({
        kind: 'line',
        row,
        column,
        step: alternate ? LINE_STEP_ALTERNATE : LINE_STEP,
        value: byte(),
        length: byte(),
      });
  }
  for (const list of ['objects_76a8', 'objects_46a8']) {
    scene[list] = [];
    for (let n = byte(); n > 0; n--) {
      const w = word(),
        z = byte(),
        x = byte(),
        y = byte();
      scene[list].push({
        type: w & OBJECT_TYPE_MASK,
        flip: !!(w & OBJECT_FLIP),
        z: signed8(z),
        x: signed9(x, w & OBJECT_X_HIGH),
        y: signed9(y, w & OBJECT_Y_HIGH),
      });
    }
  }
  if (p !== bytes.length) throw new VmFault('scene_length_required');
  return scene;
}
