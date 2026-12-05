// Scene content from loaded records. Cursor tokens bridge callers still using
// original identifiers; packed streams and exceptional indices retain their byte
// boundary. Graphics transfer encoding belongs to phase 5.
import { CYCLE_TABLE, CYCLES } from '../data/palette-cycles.mjs';
import { TILESET_ATTRIBUTES, TILESET_BLOCKS } from '../data/tilesets.mjs';
import { OBJECT_TABLE } from '../data/object-types.mjs';
import { GRAPHIC_TABLE } from '../data/object-graphics.mjs';
import { TILE_TABLE } from '../data/tiles.mjs';
import { cycleRecords } from './cycle-records.mjs';
import { objectRecords, decodedObjectByte } from './object-records.mjs';
import { tilesetRecords, decodedTilesetByte } from './tileset-records.mjs';
import { graphicRecords, decodedGraphicByte } from './graphic-records.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// The scene streams: three bytes per scene at 8B:F9E3 (pointer word, then the bank).
const SCENE_STREAMS = 0x8bf9e3,
  SCENE_STREAM_BANK = 2,
  SCENE_STREAM_BYTES = 3;
// Palette cycles: an entry is the palette byte and the record word; records lie in
// bank 8B with the direction, length, speed and step words before the colours.
const CYCLE_BANK = 0x8b,
  CYCLE_ENTRY_BYTES = 3,
  CYCLE_LENGTH = 2,
  CYCLE_SPEED = 4,
  CYCLE_STEPS = 6,
  CYCLE_COLOURS = 8;
const TYPE_INDEX_MASK = 0x3fff,
  GRAPHIC_BANK_OFFSET = 2,
  GRAPHIC_ENTRY_BYTES = 3;

const readByte = (mem, at) =>
  decodedObjectByte(mem, at & LONG_MASK) ??
  decodedTilesetByte(mem, at & LONG_MASK) ??
  decodedGraphicByte(mem, at & LONG_MASK) ??
  mem.read8(at & LONG_MASK);
const readWord = (mem, at) => readByte(mem, at) | (readByte(mem, at + 1) << BYTE_BITS);

// Banks the scene load publishes with its cursors.
export const TILESET_BANK = TILESET_BLOCKS >>> WORD_BITS,
  DEFINITION_OBJECT_BANK = OBJECT_TABLE >>> WORD_BITS;

// The scene's packed stream: the pointer word, then the bank read as a word.
export function sceneStream(mem, scene) {
  const entry = SCENE_STREAMS + ((scene * SCENE_STREAM_BYTES) & WORD_MASK);
  return {
    get offset() {
      return readWord(mem, entry);
    },
    get bankWord() {
      return readWord(mem, entry + SCENE_STREAM_BANK);
    },
  };
}

// The record of the first cycle whose palette byte matches, or undefined. Only the
// palette bytes up to the match and the match's record word are read.
export function paletteCycleRecord(mem, palette) {
  const catalogue = cycleRecords(mem);
  if (catalogue)
    return catalogue.entries.find((entry) => entry.palette === (palette & BYTE_MASK))?.token;
  for (let x = 0; x !== CYCLES * CYCLE_ENTRY_BYTES; x += CYCLE_ENTRY_BYTES)
    if ((palette & BYTE_MASK) === readByte(mem, CYCLE_TABLE + x))
      return readWord(mem, CYCLE_TABLE + x + 1);
  return undefined;
}

// A cycle record's fields; each is read when requested.
export function paletteCycle(mem, record) {
  const decoded = cycleRecords(mem)?.records.get(record);
  if (decoded) return decoded;
  const word = (offset) => readWord(mem, (CYCLE_BANK << WORD_BITS) + record + offset);
  return {
    get direction() {
      return word(0);
    },
    get bytes() {
      return word(CYCLE_LENGTH);
    },
    get step() {
      return word(CYCLE_SPEED);
    },
    get count() {
      return word(CYCLE_STEPS);
    },
    colours: record + CYCLE_COLOURS,
  };
}

// The tileset's block and attribute table offsets (the tileset doubled).
export function sceneTileset(mem, doubled) {
  const set = doubled % 2 ? undefined : tilesetRecords(mem)?.sets[doubled / 2];
  if (set)
    return { blocks: set.blocksToken & WORD_MASK, attributes: set.attributesToken & WORD_MASK };
  return {
    get blocks() {
      return readWord(mem, TILESET_BLOCKS + doubled);
    },
    get attributes() {
      return readWord(mem, TILESET_ATTRIBUTES + doubled);
    },
  };
}

// The object definition offset of a doubled object word (its type bits).
export function sceneObjectDefinition(mem, doubled) {
  const offset = doubled & TYPE_INDEX_MASK;
  const record = offset % 2 ? undefined : objectRecords(mem)?.[offset / 2];
  return record ? record.token & WORD_MASK : readWord(mem, OBJECT_TABLE + offset);
}

// A byte of the object definition at the long address definition.
export const objectDefinitionByte = (mem, definition, offset) => readByte(mem, definition + offset);

// A graphic's source: its bank byte is read before the offset word.
export function sceneGraphic(mem, index) {
  const graphic =
    index % GRAPHIC_ENTRY_BYTES
      ? undefined
      : graphicRecords(mem)?.graphics[index / GRAPHIC_ENTRY_BYTES];
  if (graphic) return { bank: graphic.token >>> WORD_BITS, offset: graphic.token & WORD_MASK };
  return {
    get bank() {
      return readByte(mem, GRAPHIC_TABLE + GRAPHIC_BANK_OFFSET + index);
    },
    get offset() {
      return readWord(mem, GRAPHIC_TABLE + index);
    },
  };
}

// A byte or word of scene content (packed records, shapes, tileset blocks and
// attributes, definitions, graphics) at a published long cursor address + offset;
// each byte carries into the next bank.
export const sceneCursorByte = (mem, address, offset) => readByte(mem, address + offset);
export const sceneCursorWord = (mem, address, offset) => readWord(mem, address + offset);

// The packed source offset of a scene tile key (the key halved indexes the tile table).
export const sceneTileSource = (mem, key) => readWord(mem, TILE_TABLE + (key >>> 1));
