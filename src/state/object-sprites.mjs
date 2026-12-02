// Per-object sprite projection and occlusion workspace over shared state owners.
// Each checked access runs in source order; records introduce no preflight guards.
import * as W from '../data/wram.mjs';
import { OBJECT_LIST_FIELDS } from './object-lists.mjs';
import { readStateByte, readStateWord, writeStateWord } from './objects.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { cameraState } from './camera.mjs';
import { BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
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
    depth: 53,
    priority: 53,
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
    cameraY: 104,
    scratch: 107,
    oamOffset: 132,
  },
  LOW_END = 0x2000;
const states = new WeakMap();
export function objectSpriteState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const { wram } = mem,
    raw = workspaceMemory(wram);
  const at = (field, index) => {
    if (field + index + 1 >= LOW_END) taskStop('object_slot_required', { field, index });
    return field + index;
  };
  const checked = (field) => ({
    enumerable: true,
    get: () => readStateWord(wram, at(field, 0)),
    set: (value) => writeStateWord(wram, at(field, 0), value),
  });
  const buffer = (base) => ({
    read: (index) => readStateWord(wram, at(base, index)),
    write: (index, value) => writeStateWord(wram, at(base, index), value),
  });
  const longWord = (address) =>
    mem.read8(address & LONG_MASK) | (mem.read8((address + 1) & LONG_MASK) << BYTE_BITS);
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      masks: buffer(W.OCCLUSION_MASKS),
      tiles: buffer(W.OCCLUSION_TILES),
      partPriority: (index) => readStateWord(wram, at(W.OCCLUSION_MASKS - 6, index)),
      nextTile: (index) => readStateByte(wram, at(OBJECT_LIST_FIELDS.nextTile, index)),
      wallMap: (index) => longWord(W.WALL_MAP + index),
      wallHeight: (index) => longWord(W.WALL_HEIGHTS + index),
      wallTile: (index) => longWord(W.WALL_TILES + index),
      writeSpriteByte: (offset, value) =>
        mem.write8((W.WRAM + W.OAM_BUFFER + offset) & LONG_MASK, value),
      readSizeByte: (offset) => mem.read8((W.WRAM + W.OAM_HIGH_TABLE + offset) & LONG_MASK),
      writeSizeByte: (offset, value) =>
        mem.write8((W.WRAM + W.OAM_HIGH_TABLE + offset) & LONG_MASK, value),
    },
    {
      ...Object.fromEntries(
        Object.entries(FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      enteredObject: checked(W.ENTERED_OBJECT),
      enteredFlags: checked(W.ENTERED_OBJECT_FLAGS),
      pictureBankByte: workspaceByte(wram, FIELDS.pictureBank),
      screenXHigh: workspaceByte(wram, FIELDS.screenXHigh),
      tileByte: workspaceByte(wram, FIELDS.tile),
      paletteSlotByte: workspaceByte(wram, FIELDS.paletteSlot),
      priorityByte: workspaceByte(wram, FIELDS.priority),
      scratchByte: workspaceByte(wram, FIELDS.scratch),
    },
  );
  states.set(mem, state);
  return state;
}
