import { SCENE_WALL_FIELDS, sceneWalls } from '../platform/scene-wall-buffers.mjs';
// Named scene-construction state over existing independent owners. Encoded cursors
// remain compatibility bridges until the content migration. Buffer offsets stay byte
// offsets; an offset outside its buffer stops the task (the scene audits find none in
// the original scenes).
import { STATE_LAYOUT } from './state-layout.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { SCENE_MAP_FIELDS, sceneMaps } from '../platform/scene-map-buffers.mjs';
import { windowsText } from './windows-text.mjs';
import { textPointerUpperWord } from './matrix.mjs';
import { fillStateBytes } from './objects.mjs';
import { joinedWord, ownedByte, ownedField } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { servicePointers, servicePointer } from './service-pointers.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlots, scratchSlotField, lowPageWord } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
export const SHAPE_GEOMETRY = Object.freeze({
  bytes: SCENE_ROOM_FIELDS.shapeGrid.count * 2,
  rowBytes: 0x80,
  hiddenRows: 8,
});
export const SCENE_RECORD_START = STATE_LAYOUT.sceneRoom.record & WORD_MASK;
export const SCENE_GEOMETRY = Object.freeze({
  layerBytes: SCENE_MAP_FIELDS.layerHigh.count * 2,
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
// The blocks cursor is the object work pointer (offset at 11, bank at 13, whose bank
// word reaches the tile count's low byte at 14); the attributes cursor is the tile
// count (14) with the slot tail at 16 as bank and the low page word at 16 as bank word.
const shapeWords = serviceWords({ value: 0x23, cells: 0x26, rows: 0x29, width: 0x2c });
// The build count is the object work slot change (17), the build scratch the slot at
// 6B; the record cursor is the scratch slot word at 0E with the slot tail at 10 as bank.
const BUILD_SCRATCH_SLOT = 0x6b,
  RECORD_CURSOR = 0x0e,
  BANK_WORD_16 = 0x16;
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
  const buffer = (schema, owner, name) => wordBuffer(wram, schema, owner, name),
    grid = buffer(SCENE_ROOM_FIELDS, sceneRoomState, 'shapeGrid');
  const record = Object.defineProperties(
    {},
    {
      offset: scratchSlotField(wram, RECORD_CURSOR),
      bank: ownedField(wram, scratchSlots, 'tail10'),
    },
  );
  Object.defineProperty(record, 'address', {
    get: () => record.offset | (record.bank << WORD_BITS),
  });
  const cursor = (fields) => {
    const value = Object.defineProperties({}, fields);
    Object.defineProperty(value, 'address', {
      get: () => value.offset | (value.bank << WORD_BITS),
    });
    return value;
  };
  const blocks = cursor({
      offset: ownedField(wram, objectWork, 'pointerOffset'),
      bank: ownedField(wram, objectWork, 'pointerBank'),
      bankWord: joinedWord(
        ownedField(wram, objectWork, 'pointerBank'),
        ownedByte(wram, objectWork, 'tileCount', 0, 0),
      ),
    }),
    attributes = cursor({
      offset: ownedField(wram, objectWork, 'tileCount'),
      bank: ownedField(wram, scratchSlots, 'tail16'),
      bankWord: lowPageWord(wram, BANK_WORD_16),
    }),
    low = buffer(SCENE_MAP_FIELDS, sceneMaps, 'layerLow'),
    high = buffer(SCENE_MAP_FIELDS, sceneMaps, 'layerHigh'),
    layers = new Map([
      [STATE_LAYOUT.cameraMaps.layerLow, low],
      [STATE_LAYOUT.cameraMaps.layerHigh, high],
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
        tiles: buffer(SCENE_WALL_FIELDS, sceneWalls, 'wallTiles'),
      },
      selectLayer(name) {
        state.draw.layerBase = STATE_LAYOUT.cameraMaps[name === 'low' ? 'layerLow' : 'layerHigh'];
      },
      layer(base) {
        let layer = layers.get(base);
        if (!layer) {
          const name = ['layerLow', 'layerHigh'].find((n) => STATE_LAYOUT.cameraMaps[n] === base);
          if (!name) taskStop('scene_buffer_offset_open', { name: 'layer', offset: base });
          layer = buffer(SCENE_MAP_FIELDS, sceneMaps, name);
          layers.set(base, layer);
        }
        return layer;
      },
      clearLayers() {
        const start = STATE_LAYOUT.cameraMaps.layerHigh;
        fillStateBytes(wram, 0, start, start + 2 * SCENE_GEOMETRY.layerBytes);
      },
      clearWallMap() {
        const start = STATE_LAYOUT.sceneRoom.wallMap;
        fillStateBytes(wram, WORD_MASK, start, start + SCENE_GEOMETRY.wallMapBytes);
      },
      shape: Object.defineProperties({}, shapeWords(wram)),
      readGrid: grid.read,
      writeGrid: grid.write,
    },
    {
      count: ownedField(wram, objectWork, 'slotChange'),
      scratch: scratchSlotField(wram, BUILD_SCRATCH_SLOT),
      backdrop: ownedField(wram, sceneRoomState, 'backdrop'),
    },
  );
  states.set(wram, state);
  return state;
}
