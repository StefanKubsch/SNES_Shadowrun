// Named scene-construction state over existing independent owners. Encoded cursors
// remain compatibility bridges until the content migration. Buffer offsets stay byte
// offsets; an offset outside its buffer stops the task (the scene audits find none in
// the original scenes).
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { windowsText } from './windows-text.mjs';
import { textPointerUpperWord } from './matrix.mjs';
import { fillStateBytes } from './objects.mjs';
import { ownedField } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { servicePointers, servicePointer } from './service-pointers.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { serviceWords } from './service-words.mjs';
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
// The drawing words at 35 (on the Matrix text pointer's bytes, step 265) and 68 (on
// the action menu's window, step 269) stay shared; the other drawing and shape words are the scene
// builder's own (service-words.mjs).

const drawWords = serviceWords({
  layerBase: 0x5c,
  layerBits: 0x65,
  wallNext: 0x23,
  gridOffset: 0x23,
  layerOffset: 0x26,
  paletteBits: 0x29,
  wallCells: 0x65,
  objectFlip: 0x29,
  position: 0x2c,
  depth: 0x2f,
  parts: 0x32,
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
});
const CONTENT_CURSORS = { blocks: 0x11, attributes: 0x14 };
const shapeWords = serviceWords({ value: 0x23, cells: 0x26, rows: 0x29, width: 0x2c });
const BUILD_FIELDS = { count: 0x17, scratch: 0x6b },
  RECORD_CURSOR = 0x0e;
const BYTES_PER_WORD = 2;
// A word buffer of an owner, addressed by byte offset.
function wordBuffer(wram, schema, owner, name) {
  const { count } = schema[name],
    index = (offset) => {
      const at = offset / BYTES_PER_WORD;
      if (!Number.isInteger(at) || at < 0 || at >= count)
        taskStop('scene_buffer_offset_open', { name, offset });
      return at;
    };
  return {
    read: (offset) => owner(wram)[name][index(offset)],
    write(offset, value) {
      owner(wram)[name][index(offset)] = value;
    },
  };
}
const states = new WeakMap();
export function sceneBuildingState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const fields = (layout) =>
      Object.fromEntries(
        Object.entries(layout).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
    buffer = (schema, owner, name) => wordBuffer(wram, schema, owner, name),
    grid = buffer(SCENE_ROOM_FIELDS, sceneRoomState, 'shapeGrid');
  const record = Object.defineProperties(
    {},
    { offset: workspaceWord(wram, RECORD_CURSOR), bank: workspaceByte(wram, RECORD_CURSOR + 2) },
  );
  Object.defineProperty(record, 'address', {
    get: () => record.offset | (record.bank << WORD_BITS),
  });
  const cursor = (at) => {
    const value = Object.defineProperties(
      {},
      {
        offset: workspaceWord(wram, at),
        bank: workspaceByte(wram, at + 2),
        bankWord: workspaceWord(wram, at + 2),
      },
    );
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (value.bank << WORD_BITS),
    });
    return value;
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
      // The object list cursor keeps frame state (service-pointers.mjs).
      objects: servicePointer(wram, 'sceneObjects'),
      draw: Object.defineProperties(
        {},
        {
          flip: ownedField(wram, windowsText, 'actionWindow'),
          tilePalette: ownedField(wram, windowsText, 'actionWindow'),
          x: textPointerUpperWord(wram),
          partFlip: textPointerUpperWord(wram),
          ...drawWords(wram),
          graphicDepthMode: ownedField(wram, servicePointers, 'graphicDepthMode'),
        },
      ),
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
          const name = ['layerLow', 'layerHigh'].find((n) => CAMERA_MAP_FIELDS[n].base === base);
          if (!name) taskStop('scene_buffer_offset_open', { name: 'layer', offset: base });
          layer = buffer(CAMERA_MAP_FIELDS, cameraMaps, name);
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
      shape: Object.defineProperties({}, shapeWords(wram)),
      readGrid: grid.read,
      writeGrid: grid.write,
    },
    {
      ...fields(BUILD_FIELDS),
      backdrop: ownedField(wram, sceneRoomState, 'backdrop'),
    },
  );
  states.set(wram, state);
  return state;
}
