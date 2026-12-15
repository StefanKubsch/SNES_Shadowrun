// Capacity audit of the per-frame object buffers over every object picture. The object
// sprite pass (src/game/object-sprites.mjs) writes occlusion masks and tiles per cell
// column, and object animation queues two VRAM upload records per tile
// (src/game/object-animation.mjs). Both stop the task outside their platform owner fields (READABLE-GAME.md, steps 216 and 217), so these bounds must hold for
// every picture: an edited picture beyond them would stop instead of overrunning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPRITE_OCCLUSION_FIELDS } from '../src/platform/sprite-occlusion-buffers.mjs';
import {
  OCCLUSION_COLUMN_BYTES,
  PICTURE_UPLOAD_BANKS,
  PICTURE_UPLOAD_SOURCES,
} from '../src/data/wram.mjs';

const asset = JSON.parse(
    readFileSync(new URL('../assets/vm-pictures.json', import.meta.url), 'utf8'),
  ),
  pictures = Object.values(asset.pictures ?? asset).filter((picture) => picture?.tiles);
// Cell columns and rows are twice the part columns and rows, plus one when the
// picture is not aligned to a cell.
const cells = (parts) => parts * 2 + 1;
// An empty queue starts at index FFFE; the queue accepts a picture while it stays below
// 0x50 bytes or starts empty, and each tile adds two records (four bytes).
const UPLOAD_LIMIT = 0x50,
  BYTES_PER_TILE = 4,
  EMPTY_INDEX = 2;

test('every object picture fits the occlusion buffers and the upload records', () => {
  assert.ok(pictures.length > 2000);
  const columns = Math.max(...pictures.map((picture) => picture.columns)),
    rows = Math.max(...pictures.map((picture) => picture.rows)),
    tiles = pictures.map((picture) => picture.tiles.length);
  // The last occlusion word: the last cell column's start plus its rows.
  const lastWord = (cells(columns) - 1) * OCCLUSION_COLUMN_BYTES + (cells(rows) - 1) * 2;
  for (const name of ['occlusionMasks', 'occlusionTiles'])
    assert.ok(lastWord < SPRITE_OCCLUSION_FIELDS[name].count * 2, `${name}: ${lastWord}`);
  // A cell column's rows stay inside its column bytes.
  assert.ok(cells(rows) * 2 <= OCCLUSION_COLUMN_BYTES, `rows ${rows}`);
  assert.ok(Math.min(...tiles) >= 1, 'no picture counts its tiles down from 0');
  const lastRecord = Math.max(UPLOAD_LIMIT, Math.max(...tiles) * BYTES_PER_TILE - EMPTY_INDEX);
  assert.ok(lastRecord <= PICTURE_UPLOAD_SOURCES - PICTURE_UPLOAD_BANKS, `records ${lastRecord}`);
});
