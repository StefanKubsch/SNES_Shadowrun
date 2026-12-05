// Decoded scene-part graphics with named cells, depth values and palette attributes.
import { HEX_RADIX } from '../constants/bits.mjs';
import { contentRecordAt } from './record-ranges.mjs';

// Header: dimensions minus one and palette/depth mode (src/data/object-graphics.mjs).
const HEADER_BYTES = 2;
const cache = new WeakMap();
export function graphicRecords(mem) {
  const content = mem.gameContent;
  if (!content?.graphicLayout) return null;
  let catalogue = cache.get(content);
  if (!catalogue) {
    const graphics = content.graphicRows.map((row, index) => {
      const layout = content.graphicLayout[index],
        rows = row.rows.map((row) => row.split(' ')),
        cells = [];
      let at = layout.token + HEADER_BYTES;
      for (const row of rows)
        for (const value of row) {
          const parts = value.split('.'),
            depth = parts.length === 2 ? parseInt(parts[0], HEX_RADIX) : null,
            tile = parseInt(parts.at(-1), HEX_RADIX),
            end = at + 2 + (depth === null ? 0 : 1);
          cells.push({ token: at, end, depth, tile });
          at = end;
        }
      return {
        ...layout,
        attribute: row.attribute,
        rowDepth: row.depth === 'row',
        rows: rows.length,
        columns: rows[0].length,
        cells,
      };
    });
    catalogue = { graphics, ranges: [...graphics].sort((a, b) => a.token - b.token) };
    cache.set(content, catalogue);
  }
  return catalogue;
}
export function sceneGraphicRecord(mem, address) {
  const record = contentRecordAt(graphicRecords(mem)?.ranges, address);
  return record?.token === address ? record : undefined;
}
