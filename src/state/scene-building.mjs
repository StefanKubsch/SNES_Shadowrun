// Named scene-construction state over existing independent owners. Encoded cursors
// and byte-offset aliases remain compatibility bridges until the content migration.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { fillStateBytes } from './objects.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory, scratchByte } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
export const SHAPE_GEOMETRY = Object.freeze({
  bytes: SCENE_ROOM_FIELDS.shapeGrid.count * 2,
  rowBytes: 0x80,
  hiddenRows: 8,
});
export const SCENE_RECORD_START = SCENE_ROOM_FIELDS.record.base & WORD_MASK;
export const SCENE_GEOMETRY = Object.freeze({
  layerBytes: CAMERA_MAP_FIELDS.layerHigh.count * 2,
  layerRowBytes: 0x80,
  wallMapBytes: SCENE_ROOM_FIELDS.wallMap.count * 2,
  wallCellBytes: 6,
  wallWordCells: 4,
});
const DRAW_FIELDS = {
  layerBase: 0x5c,
  layerBits: 0x65,
  wallNext: 0x23,
  gridOffset: 0x23,
  layerOffset: 0x26,
  paletteBits: 0x29,
  wallCells: 0x65,
  flip: 0x68,
  objectFlip: 0x29,
  position: 0x2c,
  depth: 0x2f,
  parts: 0x32,
  x: 0x35,
  partFlip: 0x35,
  y: 0x38,
  cell: 0x38,
  z: 0x3b,
  rowStart: 0x3b,
  objectWord: 0x3e,
  partDepth: 0x3e,
  rowsLeft: 0x41,
  rowCells: 0x44,
  cellsLeft: 0x47,
  palette: 0x4a,
  tile: 0x4d,
  cellDepth: 0x50,
  readOffset: 0x53,
  cellRecord: 0x56,
  layerCell: 0x59,
  stackFull: 0x5f,
  oldTile: 0x62,
  tilePalette: 0x68,
  graphicDepthMode: 0x0d14,
};
const CONTENT_CURSORS = { blocks: 0x11, attributes: 0x14, objects: 0x77 };
const SHAPE_FIELDS = { value: 0x23, cells: 0x26, rows: 0x29, width: 0x2c };
const BUILD_FIELDS = { count: 0x17, scratch: 0x6b },
  RECORD_CURSOR = 0x0e;
const states = new WeakMap();
export function sceneBuildingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    fields = (layout) =>
      Object.fromEntries(
        Object.entries(layout).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
    cells = new Map();
  const cell = (offset) => {
    let access = cells.get(offset);
    if (!access) {
      access = stateField(raw, SCENE_ROOM_FIELDS, sceneRoomState, 'shapeGrid', offset / 2);
      cells.set(offset, access);
    }
    return access;
  };
  const record = Object.defineProperties(
    {},
    { offset: workspaceWord(raw, RECORD_CURSOR), bank: scratchByte(wram, RECORD_CURSOR + 2) },
  );
  Object.defineProperty(record, 'address', {
    get: () => record.offset | (record.bank << WORD_BITS),
  });
  const cursor = (at) => {
    const value = Object.defineProperties(
      {},
      {
        offset: workspaceWord(raw, at),
        bank: scratchByte(wram, at + 2),
        bankWord: workspaceWord(raw, at + 2),
      },
    );
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (value.bank << WORD_BITS),
    });
    return value;
  };
  const buffer = (schema, owner, name) => {
    const entries = new Map(),
      access = (offset) => {
        let field = entries.get(offset);
        if (!field) {
          field = stateField(raw, schema, owner, name, offset / 2);
          entries.set(offset, field);
        }
        return field;
      };
    return {
      read: (offset) => access(offset).get(),
      write: (offset, value) => access(offset).set(value),
    };
  };
  const blocks = cursor(CONTENT_CURSORS.blocks),
    attributes = cursor(CONTENT_CURSORS.attributes),
    low = buffer(CAMERA_MAP_FIELDS, cameraMaps, 'layerLow'),
    high = buffer(CAMERA_MAP_FIELDS, cameraMaps, 'layerHigh'),
    layers = new Map([
      [CAMERA_MAP_FIELDS.layerLow.base, low],
      [CAMERA_MAP_FIELDS.layerHigh.base, high],
    ]);
  state = Object.defineProperties(
    {
      record,
      blocks,
      definition: blocks,
      attributes,
      graphic: attributes,
      objects: cursor(CONTENT_CURSORS.objects),
      draw: Object.defineProperties({}, fields(DRAW_FIELDS)),
      low,
      high,
      walls: {
        map: buffer(SCENE_ROOM_FIELDS, sceneRoomState, 'wallMap'),
        heights: buffer(SCENE_ROOM_FIELDS, sceneRoomState, 'wallHeights'),
        tiles: buffer(SCENE_ROOM_FIELDS, sceneRoomState, 'wallTiles'),
      },
      selectLayer(name) {
        state.draw.layerBase = CAMERA_MAP_FIELDS[name === 'low' ? 'layerLow' : 'layerHigh'].base;
      },
      layer(base) {
        let layer = layers.get(base);
        if (!layer) {
          layer = {
            read: (offset) => raw.read16Bank0(base + offset),
            write: (offset, value) => raw.write16Bank0(base + offset, value),
          };
          layers.set(base, layer);
        }
        return layer;
      },
      clearLayers() {
        const start = CAMERA_MAP_FIELDS.layerHigh.base;
        fillStateBytes(wram, 0, start, start + 2 * SCENE_GEOMETRY.layerBytes);
      },
      clearWallMap() {
        const start = SCENE_ROOM_FIELDS.wallMap.base;
        fillStateBytes(wram, WORD_MASK, start, start + SCENE_GEOMETRY.wallMapBytes);
      },
      shape: Object.defineProperties({}, fields(SHAPE_FIELDS)),
      readGrid: (offset) => cell(offset).get(),
      writeGrid: (offset, value) => cell(offset).set(value),
    },
    {
      ...fields(BUILD_FIELDS),
      backdrop: stateField(raw, SCENE_ROOM_FIELDS, sceneRoomState, 'backdrop'),
    },
  );
  states.set(wram, state);
  return state;
}
