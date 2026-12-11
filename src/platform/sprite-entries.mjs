// The object pass's sprite entries on the SNES picture: per sprite of the game's list
// (state.sprites, src/state/sprites.mjs, by index) the low table entry (X, the top
// line, character name, attributes) and the two bits per sprite of the OAM high table
// (X bit 8, large size) through the loaded patterns of src/platform/sprite-high-bits.mjs
// (Book I PDF 198, A-3), written through the list's OAM form
// (src/platform/sprite-buffer.mjs).
import { highXBits, smallSpriteBits } from './sprite-high-bits.mjs';
import { setOamSpriteByte, setSpriteHighByte, spriteHighByte } from './sprite-buffer.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_FLIP_MASK,
  OAM_HIGH_TABLE_BYTES,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  OAM_NAME_HIGH,
} from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { SPRITE_COUNT } from '../state/sprites.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { STATE_LAYOUT } from '../state/state-layout.mjs';

const OAM_ATTRIBUTE_BYTE = OAM_NAME_BYTE + 1,
  // Four sprites share a high table byte.
  QUARTER_SHIFT = 2,
  PALETTE_SHIFT = 1,
  PRIORITY_SHIFT = 4,
  X_HIGH = 0x100,
  // The buffer's work RAM address, for the stop's index.
  BUFFER = STATE_LAYOUT.sprites.x;
const outside = (at) => taskStop('state_index_open', { name: 'sprites', index: BUFFER + at });

// Whether the sprite list has no sprite left at index.
export const spriteListFull = (index) => index >= SPRITE_COUNT;
// The sprite after index.
export const nextSprite = (index) => (index + 1) & WORD_MASK;

function entry(index) {
  if (index >= SPRITE_COUNT) outside(index * OAM_ENTRY_BYTES);
  return index;
}
const write = (state, index, part, value) =>
  setOamSpriteByte(state.sprites, entry(index) * OAM_ENTRY_BYTES + part, value);
// The screen position of the sprite at index: the column's low 8 bits and the top line.
export function setSpritePosition(state, index, x, y) {
  const list = state.sprites,
    n = entry(index);
  list.x[n] = (list.x[n] & X_HIGH) | (x & BYTE_MASK);
  list.y[n] = y & BYTE_MASK;
}
// A wall sprite's tile word in the second character table: its name and attribute bytes.
export function setWallSpriteTile(state, index, tile) {
  const word = tile | OAM_NAME_HIGH;
  write(state, index, OAM_NAME_BYTE, word & BYTE_MASK);
  write(state, index, OAM_ATTRIBUTE_BYTE, (word >>> BYTE_BITS) & BYTE_MASK);
}
// An object part's character, the flips of its picture cell, its palette slot and its
// priority (0-3). The slot's bits land in the attribute byte from bit 1 on, as the
// original ORs the slot's upload list offset into it.
export function setPartSpriteTile(state, index, character, cell, slot, priority) {
  write(state, index, OAM_NAME_BYTE, character);
  write(
    state,
    index,
    OAM_ATTRIBUTE_BYTE,
    (cell & OAM_FLIP_MASK) | ((slot << PALETTE_SHIFT) & BYTE_MASK) | (priority << PRIORITY_SHIFT),
  );
}

// The high table byte of the sprite before index: the pattern's X bit 8 set (or), or
// the pattern's small size kept (and). The pattern byte stays in the scratch byte.
function highBits(mem, state, index, table, or) {
  const before = (index - 1) & WORD_MASK,
    bits = table(mem, before);
  state.scratchByte = bits;
  const quarter = (before & ~BYTE_MASK) | ((before & BYTE_MASK) >>> QUARTER_SHIFT);
  if (quarter >= OAM_HIGH_TABLE_BYTES) outside(OAM_LOW_TABLE_BYTES + quarter);
  const list = state.sprites,
    old = spriteHighByte(list, quarter);
  setSpriteHighByte(list, quarter, or ? bits | old : bits & old);
}
// The sprite before index lies right of X 255.
export const markSpriteHighX = (mem, state, index) => highBits(mem, state, index, highXBits, true);
// The sprite before index is small.
export const markSpriteSmall = (mem, state, index) =>
  highBits(mem, state, index, smallSpriteBits, false);
