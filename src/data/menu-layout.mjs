import { languageTextWidth } from './language.mjs';
import { tableOrMemoryWord } from './named-tables.mjs';
import { windowManagerState } from '../state/windows.mjs';

const TILE_PIXELS = 8,
  BORDER_COLUMNS = 2,
  MAX_COLUMNS = 30;
// Menu rows cannot wrap: each entry has one separately positioned line.
// Preserve the right edge while fitting translated labels and value columns.
export function translatedListWindow(memory, shape, ids, { column = 1, valueColumns = 0 } = {}) {
  let widest = 0;
  for (const id of ids) widest = Math.max(widest, languageTextWidth(memory, id) ?? 0);
  const columns = Math.min(
    MAX_COLUMNS,
    Math.max(
      shape.columns,
      Math.ceil((widest + 1) / TILE_PIXELS) + BORDER_COLUMNS + column + valueColumns,
    ),
  );
  return { ...shape, columns, left: Math.max(1, shape.left + shape.columns - columns) };
}

// Read menu labels from a loaded table or a live list, up to its zero terminator.
export function listTextIds(memory, pointer, count) {
  const ids = [];
  for (let row = 0; row < count; row++) {
    const id = tableOrMemoryWord(memory, pointer + 2 * row);
    if (!id) break;
    ids.push(id);
  }
  return ids;
}

// Fit the shared opening arguments before tile allocation. Measurements capture
// the original shape; only left and columns are published after all labels succeed.
export function fitListWindow(memory, ids, options) {
  if (!memory?.language) return;
  const opening = windowManagerState(memory.wram).opening,
    shape = translatedListWindow(
      memory,
      {
        left: opening.left,
        top: opening.top,
        columns: opening.columns,
        rows: opening.rows,
      },
      ids,
      options,
    );
  opening.left = shape.left;
  opening.columns = shape.columns;
}
