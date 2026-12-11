// Scene content from loaded records. Cursor tokens bridge callers still using
// original identifiers; packed streams and exceptional indices retain their byte
// boundary. Graphics transfer encoding belongs to phase 5.
import { CYCLE_TABLE, CYCLES } from '../data/palette-cycles.mjs';
import { TILESET_ATTRIBUTES, TILESET_BLOCKS } from '../data/tilesets.mjs';
import { OBJECT_TABLE } from '../data/object-types.mjs';
import { GRAPHIC_TABLE } from '../data/object-graphics.mjs';
import { TILE_TABLE } from '../data/tiles.mjs';
import { SCENE_TABLE } from '../data/lz-streams.mjs';
import { cycleRecords } from './cycle-records.mjs';
import { objectRecords } from './object-records.mjs';
import { encodeReference } from './reference-codec.mjs';
import { tilesetRecords } from './tileset-records.mjs';
import { graphicRecords } from './graphic-records.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  LONG_MASK,
  LONG_BYTES,
  WORD_BITS,
  WORD_MASK,
} from '../constants/bits.mjs';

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

const readByte = (mem, at) => mem.read8(at & LONG_MASK);
const readWord = (mem, at) => readByte(mem, at) | (readByte(mem, at + 1) << BYTE_BITS);

// Banks the scene load publishes with its cursors.
export const TILESET_BANK = TILESET_BLOCKS >>> WORD_BITS,
  DEFINITION_OBJECT_BANK = OBJECT_TABLE >>> WORD_BITS;

// The scene's packed stream: the pointer word, then the bank read as a word.
export function sceneStream(mem, scene) {
  const source = mem.gameContent?.sceneSources?.[scene];
  if (source) return source;
  const entry = SCENE_TABLE + ((scene * LONG_BYTES) & WORD_MASK);
  return {
    get offset() {
      return readWord(mem, entry);
    },
    get bankWord() {
      return readWord(mem, entry + 2);
    },
  };
}

// The first cycle whose palette byte matches: its index from 1 (without loaded content
// the record word, reading the palette bytes up to the match and its word), or undefined.
export function paletteCycleRecord(mem, palette) {
  const catalogue = cycleRecords(mem);
  if (catalogue) return catalogue.byPalette.get(palette & BYTE_MASK);
  for (let x = 0; x !== CYCLES * CYCLE_ENTRY_BYTES; x += CYCLE_ENTRY_BYTES)
    if ((palette & BYTE_MASK) === readByte(mem, CYCLE_TABLE + x))
      return readWord(mem, CYCLE_TABLE + x + 1);
  return undefined;
}

// A cycle record's fields; each is read when requested.
export function paletteCycle(mem, record) {
  const decoded = cycleRecords(mem)?.records[record - 1];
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

// The published block and attribute words of the tileset doubled: its index from 1, or
// the encoded table words of an exceptional tileset, blocks read first.
export function sceneTileset(mem, doubled) {
  const index = doubled % 2 === 0 && tilesetRecords(mem)?.sets[doubled / 2] ? doubled / 2 + 1 : 0,
    codecs = mem.gameContent?.tilesetReferences,
    blocks = index || encodeReference(codecs?.blocks, readWord(mem, TILESET_BLOCKS + doubled));
  return [
    blocks,
    index || encodeReference(codecs?.attributes, readWord(mem, TILESET_ATTRIBUTES + doubled)),
  ];
}

// The definition reference of a doubled object word (its type bits): the record index
// from 1, or the encoded table word of an exceptional type.
export function sceneObjectDefinition(mem, doubled) {
  const offset = doubled & TYPE_INDEX_MASK;
  if (offset % 2 === 0 && objectRecords(mem)?.[offset / 2]) return offset / 2 + 1;
  return encodeReference(mem.gameContent?.objectReferences, readWord(mem, OBJECT_TABLE + offset));
}

// The published graphic pointer of a table entry: its bank and its table index from 1,
// or the encoded word of an exceptional entry in its bank, the bank read first.
export function sceneGraphicPointer(mem, index) {
  const n = index / GRAPHIC_ENTRY_BYTES,
    graphic = graphicRecords(mem)?.graphics[n];
  if (graphic) return [graphic.token >>> WORD_BITS, n + 1];
  const bank = readByte(mem, GRAPHIC_TABLE + GRAPHIC_BANK_OFFSET + index),
    word = (bank << WORD_BITS) | readWord(mem, GRAPHIC_TABLE + index);
  return [bank, encodeReference(mem.gameContent?.graphicReferences, word) & WORD_MASK];
}

// A byte or word of scene content (packed records, shapes, tileset blocks and
// attributes, definitions, graphics) at a published long cursor address + offset;
// each byte carries into the next bank.
export const sceneCursorByte = (mem, address, offset) => readByte(mem, address + offset);
export const sceneCursorWord = (mem, address, offset) => readWord(mem, address + offset);

// The packed source offset of a scene tile key (the key halved indexes the tile table).
export const sceneTileSource = (mem, key) => {
  const source =
    Number.isInteger(key / 4) && key >= 0 ? mem.gameContent?.roomTileSources?.[key / 4] : undefined;
  return source === undefined ? readWord(mem, TILE_TABLE + (key >>> 1)) : source & WORD_MASK;
};
