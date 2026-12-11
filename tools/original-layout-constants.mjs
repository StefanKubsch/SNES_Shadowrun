// Original layout constants that only tools use (raw ROM maps, image writers and the
// register forms); src/ holds none of them.
import { TILESET_ATTRIBUTES, TILESETS } from '../src/data/tilesets.mjs';
import { ACTOR_BYTES, ACTOR_TABLE, ACTORS } from '../src/data/actors.mjs';
import { KIND_BYTES, KIND_TABLE, KINDS } from '../src/data/kinds.mjs';
import { ACTION_TABLE } from '../src/data/actions.mjs';
import { ROOM_ENTRIES, ROOM_ENTRY_BYTES, ROOM_TABLE } from '../src/data/rooms.mjs';

/** The second byte wraps inside the 16-bit bank (direct page, stack, bank 0). */
export const BANK_WRAP = 16;
// The object graphics shared by every scene.
export const GRAPHIC_SHARED = [0x8dfd78, 0x8dfdb8];
// Graphic attribute bit 7: one depth byte per row instead of per cell.
export const ROW_DEPTH = 0x80;
// The commands the scene list command table may name (81:EC28 JMP (EC2F,X));
// src/data/scene-commands.mjs resolves them.
export const SCENE_LIST_COMMAND_TARGETS = Object.freeze([
  0x81ec41, 0x81ec42, 0x81ec4f, 0x81ec68, 0x81ecb7, 0x81ecce, 0x81eccf, 0x81ecd0,
]);
// Object type header: the part count, the screen field words (unflipped, flipped), the
// DP 2F word and the box count. Part: graphic word (bit 15 flips it), column, row and
// depth. Box: signed start and size byte per axis x, y, z.
export const HEADER_PART_COUNT = 0,
  HEADER_OFFSET = 1,
  HEADER_OFFSET_FLIPPED = 3,
  HEADER_OFFSET_2F = 5,
  HEADER_BOX_COUNT = 7,
  PART_COLUMN = 2,
  PART_ROW = 3,
  PART_DEPTH = 4,
  PART_FLIP = 0x8000,
  BOX_X_SIZE = 1,
  BOX_Y = 2,
  BOX_Y_SIZE = 3,
  BOX_Z = 4,
  BOX_Z_SIZE = 5,
  OBJECT_BANK_BASE = 0x8a0000;
// Runner equipment rows (80:97A9): eight bytes, armour rating, weapon object word,
// kind and range.
export const EQUIPMENT_BYTES = 8,
  ARMOUR_RATING = 2,
  WEAPON_OBJECT = 3,
  WEAPON_KIND = 5,
  WEAPON_RANGE = 7;
// Dialog records: the entries after the record flags; per entry the flag byte (bits 4-6
// unused); the mirror bit of the flags.
export const RECORD_ENTRIES = 4,
  ENTRY_FLAG = 2,
  FLAG_UNUSED = 0x70,
  MIRROR_SHIFT = 7;
// Table ends and bank bases for the ROM map and readers.
export const ACTOR_END = ACTOR_TABLE + ACTOR_BYTES * ACTORS,
  KIND_END = KIND_TABLE + KIND_BYTES * KINDS,
  ACTION_END = ACTION_TABLE + 2 * KINDS,
  ACTION_BANK_BASE = 0x8c0000,
  ROOM_TABLE_END = ROOM_TABLE + ROOM_ENTRY_BYTES * ROOM_ENTRIES,
  CYCLE_BANK_BASE = 0x8b0000;
// The dialog record bank, the portrait colours after the long stream pointer and that
// pointer's bank byte.
export const DIALOG_BANK_BASE = 0x8d0000,
  PORTRAIT_COLOURS_START = 3,
  PORTRAIT_RECORD_BANK_BYTE = 2;
// The karma menu lists in WRAM: names, values and choice indices.
export const KARMA_MENU_NAMES = 0x1da9,
  KARMA_MENU_VALUES = 0x1eaf,
  KARMA_MENU_INDICES = 0x1e2d;
export const TILESET_END = TILESET_ATTRIBUTES + 2 * TILESETS,
  TILESET_BANK_BASE = 0x8d0000;
