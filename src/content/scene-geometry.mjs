// Loaded scene geometry and the compatibility publications still used by scene
// state. Shapes and placements stay as named records, rather than a byte image.
import { decodeOnce } from '../data/named-tables.mjs';
import { HEX_RADIX } from '../constants/bits.mjs';
const HEADER_BYTES = 4,
  LINE_BYTES = 4,
  RECTANGLE_BYTES = 5,
  OBJECT_BYTES = 5,
  ROW_SHIFT = 7,
  RECTANGLE = 0x8000,
  ALTERNATE = 0x4000,
  RIGHT_STEP = 0x82,
  OBJECT_FLIP = 0x8000,
  X_NEGATIVE = 0x2000,
  Y_NEGATIVE = 0x4000;
export const sceneShapeWord = (shape) =>
  (shape.row << ROW_SHIFT) |
  shape.column |
  (shape.kind === 'rect'
    ? RECTANGLE | (shape.border ? ALTERNATE : 0)
    : shape.step === RIGHT_STEP
      ? ALTERNATE
      : 0);
export const scenePlacementWord = (object) =>
  object.type |
  (object.flip ? OBJECT_FLIP : 0) |
  (object.x < 0 ? X_NEGATIVE : 0) |
  (object.y < 0 ? Y_NEGATIVE : 0);
export function sceneGeometry(mem, index, start) {
  if (!mem.gameContent?.sceneRows || !Number.isInteger(index) || index < 0) return undefined;
  return decodeOnce(mem, 'scene_geometry', ({ gameContent }) =>
    gameContent.sceneRows.map((row) => {
      let token =
        start +
        HEADER_BYTES +
        row.shapes.reduce(
          (bytes, shape) => bytes + (shape.kind === 'rect' ? RECTANGLE_BYTES : LINE_BYTES),
          0,
        );
      const lists = [row.objects_76a8, row.objects_46a8].map((entries) => {
        const list = { token, entries };
        token += 1 + entries.length * OBJECT_BYTES;
        return list;
      });
      return { ...row, backdrop: parseInt(row.backdrop, HEX_RADIX), lists };
    }),
  )[index];
}
