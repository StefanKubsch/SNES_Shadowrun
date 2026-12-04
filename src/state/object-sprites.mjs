// Per-object sprite projection and occlusion workspace over shared state owners:
// the scene owner's occlusion buffers, wall map, heights and tiles and entered
// object, and the sprite list. Each access runs in source order; an offset outside
// its field stops the task, except for the wall tables (see wall below).
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS, objectListWordField, tileEntryInLowMirror } from './object-lists.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { SPRITE_FIELDS, spriteByte, setSpriteByte } from './sprites.mjs';
import { ownedField } from './named-fields.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { cameraState } from './camera.mjs';
import { serviceWords } from './service-words.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const SPRITE_FLAGS = Object.freeze({
  cellBits: W.CELL_BITS,
  frontWall: W.CELL_FRONT_WALL,
  open: W.CELL_OPEN,
  covered: W.OBJECT_COVERED,
  hidden: W.OBJECT_HIDDEN,
  onScreen: W.OBJECT_ON_SCREEN,
});
export const OCCLUSION_LAYOUT = Object.freeze({
  columnBytes: W.OCCLUSION_COLUMN_BYTES,
  cellBytes: W.WALL_CELL_BYTES,
  wordCells: W.WALL_WORD_CELLS,
});
const FIELDS = {
    picture: 14,
    pictureBank: 16,
    screenX: 17,
    screenXHigh: 18,
    topY: 20,
    screenY: 23,
    anchorX: 26,
    anchorY: 29,
    columns: 32,
    rows: 35,
    rowsLeft: 38,
    tile: 41,
    paletteSlot: 44,
    cellX: 47,
    cellY: 50,
    cellRows: 56,
    cellColumns: 59,
    mapWord: 65,
    cellOffset: 68,
    firstWordCells: 71,
    wordCells: 74,
    cellRowsLeft: 77,
    columnWord: 83,
    columnsLeft: 86,
    depthOrder: 89,
    columnAligned: 89,
    rowOffset: 92,
    firstCellY: 95,
    topCellY: 98,
    cameraX: 101,
    scratch: 107,
    oamOffset: 132,
  },
  // The depth word at 35 and the camera y copy at 68 keep frame state between
  // services (the scratch probe, step 257) and stay shared.
  SHARED_FIELDS = { depth: 53, priority: 53, cameraY: 104 },
  // Picture parts start at part 3; part n's priority is occlusion mask n - 3.
  FIRST_PART_OFFSET = 6,
  SPRITE_LIST = SPRITE_FIELDS.x.base,
  SIZE_TABLE = SPRITE_FIELDS.sizes.base;
// The sprite pass's words (direct page addresses in decimal), its own service words
// (service-words.mjs); the sprite list (sprite-pass.mjs) shares the OAM offset.
export const spriteDrawWords = serviceWords(FIELDS);
// The low byte of a word descriptor; a write keeps the high byte.
const lowByte = (word) => ({
  enumerable: true,
  get: () => word.get() & BYTE_MASK,
  set: (value) => word.set((word.get() & (BYTE_MASK << BYTE_BITS)) | (value & BYTE_MASK)),
});
const states = new WeakMap();
export function objectSpriteState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const { wram } = mem;
  // A scene owner word field at a byte offset.
  const word = (name, offset) => {
    const index = offset / 2;
    if (!Number.isInteger(index) || index < 0 || index >= SCENE_ROOM_FIELDS[name].count)
      taskStop('state_index_open', { name, index: offset });
    return index;
  };
  const buffer = (name) => ({
    read: (offset) => sceneRoomState(wram)[name][word(name, offset)],
    write: (offset, value) => {
      sceneRoomState(wram)[name][word(name, offset)] = value;
    },
  });
  // A wall table word. The original reads it long in bank 7F at the table plus the
  // 16-bit offset, so an object above or left of the map reaches the end of bank 7F
  // (offset FFF6 reaches its last words) and the wrapped offset comes back to the
  // table's start.
  // Words inside the table read its owner; any other word reads whatever owns that
  // bank 7F address. Only the last byte of bank 7F has no following byte there.
  const wall = (name) => {
    const { base, count } = SCENE_ROOM_FIELDS[name],
      outside = new Map();
    return (offset) => {
      const index = offset / 2;
      if (Number.isInteger(index) && index >= 0 && index < count)
        return sceneRoomState(wram)[name][index];
      const at = base + offset;
      if (at + 1 >= wram.length) taskStop('state_index_open', { name, index: offset });
      let field = outside.get(offset);
      if (!field) outside.set(offset, (field = workspaceWord(wram, at)));
      return field.get();
    };
  };
  // A sprite list byte at its offset in the list or in the size table.
  const sprite = (at) =>
    spriteByte(wram, at) ?? taskStop('state_index_open', { name: 'sprites', index: at });
  const setSprite = (at, value) => {
    if (!setSpriteByte(wram, at, value))
      taskStop('state_index_open', { name: 'sprites', index: at });
  };
  const masks = buffer('occlusionMasks'),
    words = spriteDrawWords(wram);
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      masks,
      tiles: buffer('occlusionTiles'),
      partPriority: (offset) => masks.read(offset - FIRST_PART_OFFSET),
      // The next VRAM tile of the slot chain: the low byte of its list word, with the
      // list's whole-word guard.
      nextTile(offset) {
        const field = OBJECT_LIST_FIELDS.nextTile;
        if (!tileEntryInLowMirror(field, offset))
          taskStop('object_slot_required', { field, index: offset });
        return objectListWordField(wram, field + offset).get() & BYTE_MASK;
      },
      wallMap: wall('wallMap'),
      wallHeight: wall('wallHeights'),
      wallTile: wall('wallTiles'),
      writeSpriteByte: (offset, value) => setSprite(SPRITE_LIST + offset, value),
      readSizeByte: (offset) => sprite(SIZE_TABLE + offset),
      writeSizeByte: (offset, value) => setSprite(SIZE_TABLE + offset, value),
    },
    {
      ...words,
      ...Object.fromEntries(
        Object.entries(SHARED_FIELDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      enteredObject: ownedField(wram, sceneRoomState, 'enteredObject'),
      enteredFlags: ownedField(wram, sceneRoomState, 'enteredFlags'),
      pictureBankByte: lowByte(words.pictureBank),
      screenXHigh: lowByte(words.screenXHigh),
      tileByte: lowByte(words.tile),
      paletteSlotByte: lowByte(words.paletteSlot),
      priorityByte: workspaceByte(wram, SHARED_FIELDS.priority),
      scratchByte: lowByte(words.scratch),
    },
  );
  states.set(mem, state);
  return state;
}
