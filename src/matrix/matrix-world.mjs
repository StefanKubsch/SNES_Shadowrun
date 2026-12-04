// The matrix grid, its objects and the persona control state.
// map of a system, the objects on it (persona, gates, falling IC), the persona's
// states and what A and B do on the node ahead. Positions are pixels; a map tile
// is 16 pixels and the persona acts only on the tile grid.
import { taskStop } from '../system/task-stop.mjs';
import { protectedJakeHealth } from '../game/cheats.mjs';
import {
  MATRIX_BUFFERS,
  matrixBankAddress,
  matrixBankWord,
  setMatrixBankWord,
} from '../state/matrix-bank.mjs';
import { queueVramCopy } from '../platform/matrix-transfers.mjs';
import { queueText } from './matrix-text.mjs';
import { entryOf } from './matrix-tables.mjs';
import { matrixWorldState, MATRIX_RULES, MATRIX_WORLD_CONTENT } from '../state/matrix-world.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import {
  APU_COMMAND_SOUND,
  APU_COMMAND_SOUND_LEVEL,
  APU_COMMAND_SOUND_VOICES,
  APU_COMMAND_SOUND_VOLUME,
} from '../constants/sound-commands.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_HIGH_TABLE_BYTES,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  OAM_Y_BYTE,
  SCREEN_MAP_BYTES,
} from '../constants/ppu.mjs';

// The map: 32 x 32 words in the Matrix bank (state/matrix-bank.mjs); bits 0-9 are the tile, bits 10-15 its BG
// attributes. Tile 59 marks the persona's start; tiles 21-27 are the nodes whose
// column and row the upload records.
export const MATRIX_MAP_VRAM = 0x2000;
const MAP_TILES = 0x20,
  MAP_ROW_BYTES = MAP_TILES * 2,
  MAP_ROW_SHIFT = 5,
  TILE_NUMBER_MASK = 0x3ff,
  TILE_ROW_BITS = 0x3f8,
  TILE_COLUMN_BITS = 7,
  TILE_ATTRIBUTE_BITS = 0xfc00,
  PERSONA_TILE = 0x59,
  MAP_ROW_OFFSET_MASK = 0xffc0,
  MAP_COLUMN_OFFSET_MASK = 0x3e,
  // A map byte offset to pixels: a row of 64 bytes is 16 pixels, a column of 2 bytes too.
  ROW_OFFSET_PIXEL_SHIFT = 2,
  COLUMN_OFFSET_PIXEL_SHIFT = 3,
  FIRST_NODE_TILE = 0x21,
  NODE_TILE_END = 0x28,
  NODE_TABLE_BYTES = (NODE_TILE_END - FIRST_NODE_TILE) * 2,
  NO_NODE = WORD_MASK;
const TILE_PIXEL_SHIFT = 4,
  TILE_PIXELS = 1 << TILE_PIXEL_SHIFT,
  GRID_MASK = TILE_PIXELS - 1,
  HALF_TILE = TILE_PIXELS / 2,
  TILE_ROW_MASK = WORD_MASK - GRID_MASK;
// Map values (docs/ROM-FREE.md "Matrix rules seen"): 00 edge, 01 and 02 paths; 07 costs
// one health under B; IC 08-0F; data nodes 10-17 and 18-1F; the CPU node 20 with
// gates; 21-27 need a password; 58 and 10-4F block the way. A data node 10-17 taken
// becomes 40, B on 40 makes 41 (guard IC destroyed), a download makes 42. Words
// written back to VRAM carry palette 4.
const TILE_EDGE = 0,
  TILE_PATH = 1,
  TILE_FAST_PATH = 2,
  NODE_COSTS_HEALTH = 7,
  IC_FIRST = 8,
  IC_END = 0x10,
  DATA_FIRST = 0x10,
  DATA_END = 0x18,
  DOWNLOAD_FIRST = 0x18,
  DOWNLOAD_END = 0x20,
  NODE_CPU = 0x20,
  PASSWORD_FIRST = 0x21,
  CPU_END = 0x28,
  BLOCKING_NODE = 0x58,
  BLOCKING_FIRST = 0x10,
  BLOCKING_END = 0x50,
  NODE_DATA_TAKEN = 0x40,
  NODE_GUARD_DOWN = 0x41,
  NODE_DOWNLOADED = 0x42,
  NODE_PALETTE = 0x1000;

// The control tables of bank 81 come by name from m.tables (src/matrix/matrix-tables.mjs);
// tables by heading take the heading (0, 2,... 14) as entryOf(heading). There are four
// sides (up, right, down, left) and eight neighbours around a tile.
const SIDES = 4,
  NEIGHBOURS = 8,
  // B on a taken data node (40) indexes matrix_bits with 30; the word there is
  // entries 4 and 5 of matrix_amounts_10 , which go into the data bits.
  TAKEN_NODE_BITS_LOW = 4,
  TAKEN_NODE_BITS_HIGH = 5;
// With no neighbouring tile 07, B56F leaves Y = 8. Its row lookup then
// reads 81:B609, the bytes 64 14 (STZ $14), as a word. Keep that original
// displacement; the column lookup aliases entry 0 of matrix_cell_rows.
const NO_SIDE_ROW_STEP = 0x1464;
// Matrix texts (src/data/matrix-texts.mjs).
const TEXT_ATTACKED = 0x81c5c0, // ATTACKED BY IC
  TEXT_COMBAT = 0x81c5d2, // EXEC. COMBAT.EXE
  TEXT_COMBAT_WON = 0x81c5e6, // COMBAT SUCCESSFUL
  TEXT_COMBAT_LOST = 0x81c5fb, // COMBAT FAILED!
  TEXT_TRANSFER = 0x81c642, // EXEC. TRANSFER.EXE
  TEXT_PHONEBOOK = 0x81c658, // PHONEBOOK RECEIVED.
  TEXT_DATA_RECEIVED = 0x81c66f, // DATA RECEIVED.
  TEXT_PROGRAM_MODIFIED = 0x81c681, // PROGRAM MODIFIED.
  TEXT_GUARD_DESTROYED = 0x81c696, // GUARD IC DESTROYED...
  TEXT_LINES_OPENED = 0x81c6b1, // LINES OPENED..
  TEXT_PASSWORD = 0x81c6c3, // PASSWORD NEEDED..
  TEXT_OUT_OF_STORAGE = 0x81c6d8; // ERROR : OUT OF STORAGE

// Objects: 33 slots of the arrays MATRIX_OBJECT_* and MATRIX_PERSONA_* (slot 0 is the
// persona); a slot is a word offset. A new object runs its animation list every 6
// frames and plays sound 5; kinds 2-4 restore their map word when they vanish.
const PERSONA = 0,
  // The eight-picture list 81:BEB1 that ends with FFFE (stop).
  OBJECT_ANIMATION = 0xbeb1,
  OBJECT_ANIMATION_SPEED = 6,
  OBJECT_SOUND = 5,
  OBJECT_IC = 2,
  MARKED_KIND_FIRST = 2,
  MARKED_KIND_END = 5;
// Animation lists hold picture words and end with FFFE (stop) or FFFF (repeat).
const ANIMATION_STOP = 0xfffe,
  ANIMATION_LOOP = WORD_MASK,
  ANIMATION_DONE = WORD_MASK ^ MATRIX_RULES.animating;
// Sprites at a screen X of -8 to F7 and a Y of -8 to D7 are drawn; unused entries
// get X FF and Y F0. The persona's screen Y is one less than its position (the
// original subtracts with a borrow).
const VISIBLE_START = 0xfff8,
  VISIBLE_RIGHT = 0xf8,
  VISIBLE_BOTTOM = 0xd8,
  OAM_HIDDEN = 0xf0ff,
  OAM_HIGH_SLOT_MASK = 3;
// Map edits: a ring of 64 bytes in the Matrix bank that the VRAM copies read from.
const MAP_EDIT_RING_BYTES = 0x40,
  MAP_EDIT_BYTES = 2;
// Sounds: voices 0-3 at full volume; an IC strike plays sound 12; the IC count plays
// sound 16 at full level with the pitch byte 50 + 2 per IC.
const SOUND_VOICES = 0xf,
  FULL_VOLUME = 0xff00,
  IC_ATTACK_SOUND = 0x12,
  FOUND_IC_LEVELS = 0x7f7f,
  FOUND_IC_PITCH = 0x50,
  FOUND_IC_SOUND = 0x16,
  // "FOUND X IC!": the digit and a space over the X.
  DIGIT_ZERO_AND_SPACE = 0x2030;
// Headings: 0 up, 4 right, 8 down, 12 left; turns step by 2 every 5 frames, a turn of
// 8 or more goes anticlockwise.
const DIRECTION_UP = 0,
  DIRECTION_RIGHT = 4,
  DIRECTION_DOWN = 8,
  DIRECTION_LEFT = 12,
  DIRECTION_MASK = 0xf,
  DIRECTION_TURN_STEP = 2,
  DIRECTION_HALF_TURN = 8,
  TURN_STEP_FRAMES = 5;
// The pad nibble (up 8, down 4, left 2, right 1): one direction moves, anything else stops.
const PAD_NIBBLE_SHIFT = 8,
  PAD_HEADINGS = new Map([
    [1, DIRECTION_RIGHT],
    [2, DIRECTION_LEFT],
    [4, DIRECTION_DOWN],
    [8, DIRECTION_UP],
  ]);
// COMBAT.EXE wins when a draw of 0-6 lies below the Computer skill; an IC strike
// blinks the persona 15 times. Memory holds at most 40; the CPU nodes cost 0A.
const COMBAT_RANGE = 7,
  HIT_BLINK_STEPS = 0xf,
  MEMORY_MAX = 0x40,
  CPU_PROGRAM_MEMORY = 0xa,
  ENTER_CONTROL = 0;

// Evaluate a supplied table value before reading the field it advances.
const advanceField = (record, name, value) => {
  record[name] += value;
};
const onGrid = (state) => ((state.persona.x | state.persona.y) & GRID_MASK) === 0;
const isIc = (tile) => tile >= IC_FIRST && tile < IC_END;

// ---- Map ----

// The BG tilemap word of a map word: the tile sheet has 8 tiles of 16 x 16 pixels
// per row, so tile t starts at character 2 (t & 7) + 32 (t >> 3).
export const tilemapEntry = (value) =>
  (((((value & TILE_ROW_BITS) << 1) | (value & TILE_COLUMN_BITS)) << 1) |
    (value & TILE_ATTRIBUTE_BITS)) &
  WORD_MASK;
// Write a map (offset in the Matrix bank) to the BG map at a VRAM word address and record the
// column and row of each node tile.
export function uploadMap(m, map, vram) {
  const state = matrixWorldState(m.mem);
  const { mem, video } = m;
  for (let node = 0; node < NODE_TABLE_BYTES; node += 2) {
    state.node(node).column = NO_NODE;
    state.node(node).row = NO_NODE;
  }
  let offset = 0;
  for (let row = 0; row < MAP_TILES; row++)
    for (let column = 0; column < MAP_TILES; column++, offset += 2) {
      const value = matrixBankWord(mem, map + offset);
      video.setVramWord((row * MAP_TILES) | column | vram, tilemapEntry(value));
      const tile = value & TILE_NUMBER_MASK;
      if (tile >= FIRST_NODE_TILE && tile < NODE_TILE_END) {
        const node = (tile - FIRST_NODE_TILE) * 2;
        state.node(node).column = column;
        state.node(node).row = row;
      }
    }
}
// Put the persona on the first start tile of the map.
export function placePersonaAtStart(m) {
  const state = matrixWorldState(m.mem);
  const { mem } = m,
    map = state.map;
  let offset = 0;
  while (offset !== SCREEN_MAP_BYTES) {
    if ((matrixBankWord(mem, map + offset) & TILE_NUMBER_MASK) === PERSONA_TILE) break;
    offset += 2;
  }
  state.persona.y = (offset & MAP_ROW_OFFSET_MASK) >>> ROW_OFFSET_PIXEL_SHIFT;
  state.persona.x = (offset & MAP_COLUMN_OFFSET_MASK) << COLUMN_OFFSET_PIXEL_SHIFT;
}
// The map offset in the Matrix bank of the tile under the centre of object slot, plus a byte
// offset.
function tileAddress(m, slot, offset) {
  const state = matrixWorldState(m.mem);
  const column = ((state.object(slot).x + HALF_TILE) & WORD_MASK) >>> TILE_PIXEL_SHIFT,
    row = (((state.object(slot).y + HALF_TILE) & TILE_ROW_MASK) << 1) & WORD_MASK,
    index = (((row | column) << 1) & WORD_MASK) + ((offset + state.map) & WORD_MASK);
  return index & WORD_MASK;
}
const readTile = (m, slot, offset) =>
  matrixBankWord(m.mem, tileAddress(m, slot, offset)) & TILE_NUMBER_MASK;
const writeTile = (m, slot, offset, value) =>
  setMatrixBankWord(m.mem, tileAddress(m, slot, offset), value);
// The tile beside node at a byte offset in the map.
function readNodeSideTile(m, node, offset) {
  const state = matrixWorldState(m.mem);
  const rows = (state.node(node).row << MAP_ROW_SHIFT) & WORD_MASK,
    index = (((rows + state.node(node).column) & WORD_MASK) << 1) & WORD_MASK,
    pointer = (index + ((offset + state.map) & WORD_MASK)) & WORD_MASK;
  return matrixBankWord(m.mem, pointer) & TILE_NUMBER_MASK;
}
// Show a changed map word under object slot plus a tile step: it goes to the edit
// ring and its VRAM copy is queued.
function showMapEdit(m, slot, tileStep, value) {
  const state = matrixWorldState(m.mem);
  const { mem } = m;
  let edit = (state.mapEdit + MAP_EDIT_BYTES) & WORD_MASK;
  if (edit >= MAP_EDIT_RING_BYTES) edit = 0;
  state.mapEdit = edit;
  setMatrixBankWord(mem, MATRIX_BUFFERS.mapEdits + edit, tilemapEntry(value));
  const column = ((state.object(slot).x + HALF_TILE) & WORD_MASK) >>> TILE_PIXEL_SHIFT,
    row = (((state.object(slot).y + HALF_TILE) & TILE_ROW_MASK) << 1) & WORD_MASK,
    vram = ((row | column | MATRIX_MAP_VRAM) + tileStep) & WORD_MASK;
  queueVramCopy(m.wram, MAP_EDIT_BYTES, matrixBankAddress(MATRIX_BUFFERS.mapEdits + edit), vram);
  state.dmaRecords = 1;
}

// ---- Objects ----

// Sound at full volume on the matrix voices.
function playSound(m, sound) {
  m.sound(APU_COMMAND_SOUND_VOICES, SOUND_VOICES);
  m.sound(APU_COMMAND_SOUND_VOLUME, sound | FULL_VOLUME);
}
// Add an object of kind at x, y in the first free slot.
function addObject(m, x, y, kind) {
  const state = matrixWorldState(m.mem);
  for (let slot = 0; slot < MATRIX_RULES.objectEnd; slot += 2)
    if (state.object(slot).kind === 0) {
      state.object(slot).x = x;
      state.object(slot).y = y;
      state.object(slot).kind = kind;
      state.object(slot).animation = OBJECT_ANIMATION;
      state.object(slot).animationStep = 0;
      state.object(slot).animationSpeed = OBJECT_ANIMATION_SPEED;
      state.object(slot).animationClock = 1;

      state.object(slot).flags |= MATRIX_RULES.animating;
      playSound(m, OBJECT_SOUND);
      return;
    }
}
// Empty every slot; the flags keep only "shown".
export function resetObjects(m) {
  const state = matrixWorldState(m.mem);
  for (let slot = 0; slot < MATRIX_RULES.objectEnd; slot += 2) {
    state.object(slot).kind = 0;
    state.object(slot).flags = MATRIX_RULES.shown;
    state.object(slot).speedX = 0;
    state.object(slot).speedY = 0;
  }
}
// Start the persona animation list unless it already runs.
function setPersonaAnimation(m, list) {
  const state = matrixWorldState(m.mem);
  if (list === state.persona.animation) return;
  state.persona.animation = list;
  state.persona.animationStep = 0;
  state.persona.animationClock = 1;
  state.persona.flags = state.persona.flags | MATRIX_RULES.animating;
}
// Move and animate object slot and put its sprite into the OAM buffer at oam; returns
// the next OAM offset.
function drawObject(m, slot, oam) {
  const state = matrixWorldState(m.mem);
  const object = state.object(slot);
  advanceField(object, 'x', state.object(slot).speedX);
  advanceField(object, 'y', state.object(slot).speedY);
  object.flags = object.flags | MATRIX_RULES.animating;
  if (!(object.flags & MATRIX_RULES.shown)) return oam;
  const screenX = (object.x - state.scrollX) & WORD_MASK,
    screenY = (object.y - state.scrollY - 1) & WORD_MASK;
  const ticks = (object.animationClock - 1) & WORD_MASK;
  object.animationClock = ticks;
  if (ticks === 0) {
    object.animationClock = state.object(slot).animationSpeed;
    const list = state.object(slot).animation;
    let step = state.object(slot).animationStep,
      value;
    for (;;) {
      value = m.tables.animation(list, step);
      if (value === ANIMATION_STOP) {
        object.flags = object.flags & ANIMATION_DONE;
        return oam;
      }
      if (value !== ANIMATION_LOOP) break;
      object.flags = object.flags & ANIMATION_DONE;
      step = 0;
    }
    object.picture = value;
    state.object(slot).animationStep = step + 2;
  }
  if (screenX < VISIBLE_START && screenX >= VISIBLE_RIGHT) return oam;
  if (screenY < VISIBLE_START && screenY >= VISIBLE_BOTTOM) return oam;
  // Three overlapping word writes leave X, Y and the picture word in the entry.
  state.sprites.write(oam, screenX);
  state.sprites.write(OAM_Y_BYTE + oam, screenY);
  state.sprites.write(OAM_NAME_BYTE + oam, object.picture);
  const next = oam + OAM_ENTRY_BYTES;
  if (screenX & WORD_SIGN) {
    // X bit 8 of a sprite left of the screen. The original indexes the high table
    // with the slot within its byte, so the bit always lands in the first word.
    const slotInByte = ((next >>> 2) - 1) & OAM_HIGH_SLOT_MASK,
      bit = m.tables.oamXBits(slotInByte);
    state.sizes.write(0, bit | state.sizes.read(0));
  }
  return next;
}
// Rebuild the OAM buffer from the objects (81:BD7C with 81:EDD7 and 81:EE0C).
export function drawObjects(m) {
  const state = matrixWorldState(m.mem);
  for (let offset = 0; offset < OAM_HIGH_TABLE_BYTES; offset += 2) state.sizes.write(offset, 0);
  let oam = 0;
  for (let slot = 0; slot < MATRIX_RULES.objectEnd; slot += 2)
    if (state.object(slot).kind !== 0) oam = drawObject(m, slot, oam);
  // Hide the rest of the low table; an offset off the entry grid runs on to the
  // word wrap as the original loop does.
  do {
    state.sprites.write(oam, OAM_HIDDEN);
    oam = (oam + OAM_ENTRY_BYTES) & WORD_MASK;
  } while (oam !== OAM_LOW_TABLE_BYTES);
}
// Remove the objects of kinds 2-4 whose animation has ended; each restores its map
// word, the removal also on screen.
export function removeFinishedObjects(m) {
  const state = matrixWorldState(m.mem);
  for (let slot = 0; slot < MATRIX_RULES.objectEnd; slot += 2) {
    const kind = state.object(slot).kind;
    if (kind < MARKED_KIND_FIRST || kind >= MARKED_KIND_END) continue;
    const mark = m.tables.objectMarks(kind);
    writeTile(m, slot, 0, mark);
    if (state.object(slot).flags & MATRIX_RULES.animating) continue;
    state.object(slot).kind = 0;
    showMapEdit(m, slot, 0, mark);
  }
}
// An object at each of the four sides of a cell whose tile holds the side's value;
// returns their count (shared by 81:B609 and 81:B56F). origin() gives the cell's x
// and y for each side.
function addSideObjects(m, readSide, origin) {
  const t = m.tables;
  let opened = 0;
  for (let side = 0; side < SIDES; side++) {
    if (readSide(t.sideOffsets(side)) !== t.sideValues(side)) continue;
    opened++;
    const [x, y] = origin();
    addObject(
      m,
      (x + t.sideX(side)) & WORD_MASK,
      (y + t.sideY(side)) & WORD_MASK,
      t.sideKinds(side),
    );
  }
  return opened;
}
// Gate objects around the persona ; returns their count.
function openGatesAroundPersona(m) {
  const state = matrixWorldState(m.mem);
  return addSideObjects(
    m,
    (offset) => readTile(m, PERSONA, offset),
    // Read for each side: a gate added in a free persona slot moves the persona.
    () => [state.persona.x, state.persona.y],
  );
}
// Open the gates of the nodes whose bits are set: each such node's cell moves one
// step toward its side with tile 07, and gates appear around it. Returns
// the number of gates.
export function openNodeGates(m, bits) {
  const state = matrixWorldState(m.mem);
  const t = m.tables;
  let opened = 0;
  for (let node = 0; node !== NODE_TABLE_BYTES; node += 2) {
    const nodeState = state.node(node);
    if (nodeState.column & WORD_SIGN) break;
    // Node n has bit n + 1 (bit 0 is the CPU node 20).
    const bit = t.bits(entryOf(node) + 1);
    if (!(bits & bit)) continue;
    state.cpuBits = state.cpuBits | bit;
    let side = 0;
    while (side !== SIDES) {
      if (readNodeSideTile(m, node, t.sideOffsets(side)) === NODE_COSTS_HEALTH) break;
      side++;
    }
    advanceField(nodeState, 'column', side === SIDES ? t.cellRows(0) : t.cellColumns(side));
    advanceField(nodeState, 'row', side === SIDES ? NO_SIDE_ROW_STEP : t.cellRows(side));
    const cell = [
      (nodeState.column << TILE_PIXEL_SHIFT) & WORD_MASK,
      (nodeState.row << TILE_PIXEL_SHIFT) & WORD_MASK,
    ];
    opened += addSideObjects(
      m,
      (offset) => readNodeSideTile(m, node, offset),
      () => cell,
    );
  }
  return opened;
}
// The room around the persona: from its tile, left and up to the edge (tiles 0-2),
// then right and down to the next zero tile. Every IC tile in it falls as an object
// ; returns their count.
function dropRoomIcs(m) {
  const state = matrixWorldState(m.mem);
  const { mem } = m;
  let pointer = tileAddress(m, PERSONA, 0),
    x = state.persona.x,
    y = state.persona.y;
  const tileAt = (offset) => matrixBankWord(mem, pointer + offset) & TILE_NUMBER_MASK,
    isEdge = () => tileAt(0) <= TILE_FAST_PATH;
  while (!isEdge()) {
    pointer = (pointer - 2) & WORD_MASK;
    x = (x - TILE_PIXELS) & WORD_MASK;
  }
  pointer = (pointer + 2) & WORD_MASK;
  x = (x + TILE_PIXELS) & WORD_MASK;
  while (!isEdge()) {
    pointer = (pointer - MAP_ROW_BYTES) & WORD_MASK;
    y = (y - TILE_PIXELS) & WORD_MASK;
  }
  pointer = (pointer + MAP_ROW_BYTES) & WORD_MASK;
  y = (y + TILE_PIXELS) & WORD_MASK;
  let columns = 0,
    rows = 0;
  for (let offset = 0; tileAt(offset) !== TILE_EDGE; offset = (offset + 2) & WORD_MASK) columns++;
  for (let offset = 0; tileAt(offset) !== TILE_EDGE; offset = (offset + MAP_ROW_BYTES) & WORD_MASK)
    rows++;
  const left = x;
  let dropped = 0;
  do {
    x = left;
    let offset = 0,
      count = columns;
    do {
      if (isIc(tileAt(offset))) {
        addObject(m, x, y, OBJECT_IC);
        dropped++;
      }
      x = (x + TILE_PIXELS) & WORD_MASK;
      offset = (offset + 2) & WORD_MASK;
      count = (count - 1) & WORD_MASK;
    } while (count !== 0);
    pointer = (pointer + MAP_ROW_BYTES) & WORD_MASK;
    y = (y + TILE_PIXELS) & WORD_MASK;
    rows = (rows - 1) & WORD_MASK;
  } while (rows !== 0);
  return dropped;
}

// ---- Persona ----

// Subtract damage from the matrix health, not below zero.
export function takeDamage(m, damage) {
  // Damage-only callers may supply state without the scene memory interface.
  const state = matrixWorldState(m.mem ?? { wram: m.wram });
  const health = state.health;
  let left = health >= damage ? health - damage : 0;
  if (m.h.a.vm?.cheats) left = protectedJakeHealth(m.h.a, state.deckerRecord, left);
  state.health = left;
}
// Count the IC around the persona and announce them once, with the count as digit and
// a sound.
function announceNearbyIcs(m) {
  const state = matrixWorldState(m.mem);
  let ics = 0;
  for (let n = NEIGHBOURS - 1; n >= 0; n--)
    if (isIc(readTile(m, PERSONA, m.tables.neighbourOffsets(n)))) ics++;
  if (ics === 0 || state.icCounted !== 0) return;
  state.writeIcCount(ics + DIGIT_ZERO_AND_SPACE);
  queueText(m, MATRIX_WORLD_CONTENT.countText);
  advanceField(state, 'icCounted', 1);
  m.sound(APU_COMMAND_SOUND_VOICES, SOUND_VOICES);
  m.sound(APU_COMMAND_SOUND_LEVEL, FOUND_IC_LEVELS);
  m.sound(
    APU_COMMAND_SOUND,
    (((ics * 2 + FOUND_IC_PITCH) & BYTE_MASK) << BYTE_BITS) | FOUND_IC_SOUND,
  );
}
// On an IC tile the persona takes random damage, is pushed back one tile and blinks
//.
function sufferIcAttack(m) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    tile = readTile(m, PERSONA, 0);
  if (!isIc(tile)) return;
  state.icCounted = 0;
  takeDamage(m, (m.random(t.damage(tile - IC_FIRST)) + 1) & WORD_MASK);
  const direction = entryOf(state.persona.direction);
  advanceField(state.persona, 'x', t.pushX(direction));
  advanceField(state.persona, 'y', t.pushY(direction));
  state.clock = 1;
  state.frames = 1;
  state.phase = MATRIX_RULES.hit;
  state.blink = HIT_BLINK_STEPS;
  state.persona.speedX = 0;
  state.persona.speedY = 0;
  queueText(m, TEXT_ATTACKED);
  playSound(m, IC_ATTACK_SOUND);
}
// Without a pad direction: face the heading, stand still, check for IC.
function stopPersona(m) {
  const state = matrixWorldState(m.mem);
  setPersonaAnimation(m, m.tables.facePictures(entryOf(state.persona.direction)));
  state.persona.speedX = 0;
  state.persona.speedY = 0;
  sufferIcAttack(m);
}
// Turn towards heading, or step along it when the tile ahead is open; on a path the
// persona runs on to the next node.
function movePersona(m, heading) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    direction = state.persona.direction;
  if (heading !== direction) {
    state.persona.speedX = 0;
    state.persona.speedY = 0;
    state.frames = TURN_STEP_FRAMES;
    state.persona.turnTarget = heading;
    const anticlockwise = ((heading - direction) & DIRECTION_MASK) >= DIRECTION_HALF_TURN;
    state.phase = anticlockwise ? MATRIX_RULES.turnLeft : MATRIX_RULES.turnRight;
    sufferIcAttack(m);
    return;
  }
  const entry = entryOf(heading),
    ahead = readTile(m, PERSONA, t.mapSteps(entry));
  if (
    ahead === TILE_EDGE ||
    ahead === BLOCKING_NODE ||
    (ahead >= BLOCKING_FIRST && ahead < BLOCKING_END)
  ) {
    stopPersona(m);
    return;
  }
  state.persona.direction = heading;
  state.icCounted = 0;
  setPersonaAnimation(m, t.movePictures(entry));
  const path = readTile(m, PERSONA, t.mapSteps(entry));
  if (path === TILE_PATH || path === TILE_FAST_PATH) {
    state.persona.speedX = t.fastX(entry);
    state.persona.speedY = t.fastY(entry);
    state.phase = MATRIX_RULES.track;
    return;
  }
  state.persona.speedX = t.stepX(entry);
  state.persona.speedY = t.stepY(entry);
  sufferIcAttack(m);
}
// Control state: on a grid point count the IC around and steer by the pad.
function controlPersona(m) {
  const state = matrixWorldState(m.mem);
  if (!onGrid(state)) return;
  announceNearbyIcs(m);
  const heading = PAD_HEADINGS.get((state.held & MATRIX_RULES.directions) >>> PAD_NIBBLE_SHIFT);
  if (heading === undefined) stopPersona(m);
  else movePersona(m, heading);
}
// Running along a path: speed and moving animation of the heading.
function setTrackSpeed(m) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    direction = entryOf(state.persona.direction);
  state.persona.speedX = t.fastX(direction);
  state.persona.speedY = t.fastY(direction);
  setPersonaAnimation(m, t.movePictures(direction));
}
// The tile under the persona against the track values of its heading: the first keeps
// the heading, a turn value turns. Returns false when the track ends.
function followTrack(m, heading) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    entry = entryOf(heading),
    tile = readTile(m, PERSONA, 0);
  if (tile === t.trackStop(entry)) return true;
  for (const [values, directions] of [
    [t.trackTurn1, t.trackTurn1Direction],
    [t.trackTurn2, t.trackTurn2Direction],
  ])
    if (tile === values(entry)) {
      state.persona.direction = directions(entry);
      setTrackSpeed(m);
      return true;
    }
  return false;
}
// Track state: on a grid point follow the track, or stop and return to control.
function runOnTrack(m) {
  const state = matrixWorldState(m.mem);
  if (!onGrid(state)) return;
  const heading = state.persona.direction;
  // Only the four main headings have a track check (table 81:BC1B).
  if (heading > DIRECTION_LEFT || heading & (DIRECTION_RIGHT - 1))
    taskStop('matrix_control_dispatch_frontier', { pc: 0x81bc09, index: heading });
  if (followTrack(m, heading)) return;
  state.persona.speedX = 0;
  state.persona.speedY = 0;
  state.phase = MATRIX_RULES.control;
}
// Turn states: one step clockwise or anticlockwise until the target heading
// (81:BCC3, 81:BCE8).
function turnPersona(m, step) {
  const state = matrixWorldState(m.mem);
  const direction = state.persona.direction;
  if (direction !== state.persona.turnTarget) {
    const next = (direction + step) & DIRECTION_MASK;
    state.persona.direction = next;
    setPersonaAnimation(m, m.tables.facePictures(entryOf(next)));
    return;
  }
  state.phase = MATRIX_RULES.control;
  state.frames = 1;
}
// Hit state: blink every other frame until the blink steps run out.
function blinkPersona(m) {
  const state = matrixWorldState(m.mem);
  setPersonaAnimation(m, m.tables.facePictures(entryOf(state.persona.direction)));
  if (state.random & 1) return;
  const blink = (state.blink - 1) & WORD_MASK;
  state.blink = blink;
  if (!(blink & WORD_SIGN)) {
    state.persona.flags = state.persona.flags ^ MATRIX_RULES.shown;
    return;
  }
  state.phase = MATRIX_RULES.control;
  state.persona.flags = state.persona.flags | MATRIX_RULES.shown;
  state.frames = 1;
}
// The persona's state runs whenever its frame clock runs out.
export function stepPersona(m) {
  const state = matrixWorldState(m.mem);
  const clock = (state.clock - 1) & WORD_MASK;
  state.clock = clock;
  if (clock !== 0) return;
  state.clock = state.frames;
  const phase = state.phase;
  if (phase === ENTER_CONTROL) state.phase = MATRIX_RULES.control;
  else if (phase === MATRIX_RULES.control) controlPersona(m);
  else if (phase === MATRIX_RULES.track) runOnTrack(m);
  else if (phase === MATRIX_RULES.turnRight) turnPersona(m, DIRECTION_TURN_STEP);
  else if (phase === MATRIX_RULES.turnLeft) turnPersona(m, -DIRECTION_TURN_STEP);
  else if (phase === MATRIX_RULES.hit) blinkPersona(m);
  else taskStop('matrix_control_dispatch_frontier', { pc: 0x81bd52, index: phase });
}

// ---- Actions on the node ahead ----

// The tile one step ahead of the persona when A or B was just pressed on a grid
// point in the control state; null otherwise.
function tileAheadOnPress(m, button) {
  const state = matrixWorldState(m.mem);
  if (state.phase !== MATRIX_RULES.control || !onGrid(state)) return null;
  if (!(state.pressed & button)) return null;
  return readTile(m, PERSONA, m.tables.mapSteps(entryOf(state.persona.direction)));
}
// Write a node's new value on the map and on screen.
function changeNodeAhead(m, value) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    direction = entryOf(state.persona.direction);
  writeTile(m, PERSONA, t.mapSteps(direction), value);
  showMapEdit(m, PERSONA, t.tileSteps(direction), NODE_PALETTE | value);
}
// B: health cost on 07, gates at the CPU node, password check, IC combat or the
// guard IC of a taken data node.
export function useNodeAhead(m) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    tile = tileAheadOnPress(m, MATRIX_RULES.buttonB);
  if (tile === null) return;
  if (tile === NODE_COSTS_HEALTH) {
    takeDamage(m, 1);
    return;
  }
  if (tile === NODE_CPU) {
    if (openGatesAroundPersona(m) !== 0) {
      queueText(m, TEXT_COMBAT);
      queueText(m, TEXT_LINES_OPENED);
    }
    return;
  }
  if (tile >= PASSWORD_FIRST && tile < CPU_END) {
    if (!(state.cpuBits & t.bits(tile - NODE_CPU))) queueText(m, TEXT_PASSWORD);
    return;
  }
  if (isIc(tile)) {
    state.foughtIc = tile;
    queueText(m, TEXT_COMBAT);
    const draw = m.random(COMBAT_RANGE);
    if ((draw - (state.computerSkill & BYTE_MASK)) & WORD_SIGN) {
      const direction = entryOf(state.persona.direction);
      addObject(
        m,
        (state.persona.x + t.aheadX(direction)) & WORD_MASK,
        (state.persona.y + t.aheadY(direction)) & WORD_MASK,
        OBJECT_IC,
      );
      queueText(m, TEXT_COMBAT_WON);
      return;
    }
    const strike = t.damage(state.foughtIc - IC_FIRST);
    takeDamage(m, (m.random(strike) + 1) & WORD_MASK);
    queueText(m, TEXT_COMBAT_LOST);
    return;
  }
  if (tile !== NODE_DATA_TAKEN && (tile < DATA_FIRST || tile >= DATA_END)) return;
  const bit =
    tile === NODE_DATA_TAKEN
      ? t.amounts10(TAKEN_NODE_BITS_LOW) | (t.amounts10(TAKEN_NODE_BITS_HIGH) << BYTE_BITS)
      : t.bits(tile - DATA_FIRST);
  state.dataBits = state.dataBits | bit;
  changeNodeAhead(m, NODE_GUARD_DOWN);
  queueText(m, TEXT_COMBAT);
  if (dropRoomIcs(m) !== 0) queueText(m, TEXT_GUARD_DESTROYED);
}
// Add a download of size to the deck memory; returns true (and says so) when it does
// not fit.
function storeDownload(m, size) {
  const state = matrixWorldState(m.mem);
  let memory = ((size & BYTE_MASK) + state.memory) & WORD_MASK;
  if (memory >= state.memoryLimit) memory = MEMORY_MAX;
  if (memory >= MEMORY_MAX) {
    queueText(m, TEXT_OUT_OF_STORAGE);
    return true;
  }
  state.memory = memory;
  queueText(m, TEXT_TRANSFER);
  return false;
}
// A: read the CPU memory, take a data node or download one; a download can open
// lines.
export function readNodeAhead(m) {
  const state = matrixWorldState(m.mem);
  const t = m.tables,
    tile = tileAheadOnPress(m, MATRIX_RULES.buttonA);
  if (tile === null) return;
  if (tile >= NODE_CPU && tile < CPU_END) {
    if (!storeDownload(m, CPU_PROGRAM_MEMORY)) queueText(m, TEXT_PHONEBOOK);
    return;
  }
  if (tile < DATA_FIRST) return;
  if (tile < DATA_END) {
    const index = tile - DATA_FIRST;
    state.dataBits = state.dataBits | t.bits(index);
    if (storeDownload(m, t.amounts10(index))) return;
    changeNodeAhead(m, NODE_DATA_TAKEN);
    queueText(m, TEXT_PROGRAM_MODIFIED);
    return;
  }
  if (tile < DOWNLOAD_FIRST || tile >= DOWNLOAD_END) return;
  const index = tile - DOWNLOAD_FIRST,
    bit = t.bits(index);
  state.downloadBits = state.downloadBits | bit;
  if (storeDownload(m, t.amounts18(index))) return;
  if (openNodeGates(m, bit) !== 0) queueText(m, TEXT_LINES_OPENED);
  changeNodeAhead(m, NODE_DOWNLOADED);
  queueText(m, TEXT_DATA_RECEIVED);
}
