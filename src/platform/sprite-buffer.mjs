// The SNES form of the game's sprite list (src/state/sprites.mjs): the OAM buffer
// 7E:3D08-3F27 that the game NMI's OAM job (81:A98E) sends to the OAM. Book I PDF 198,
// A-3: per sprite a low table entry of four bytes (X low 8 bits, the line above the top
// line, the character name's low 8 bits, then V flip, H flip, priority, palette and the
// name's ninth bit from bit 7 down), and per four sprites one high table byte with two
// bits each (X bit 8, large size).
//
// The list owner of the state registry (src/state/state-owners.mjs) routes the old
// buffer bytes here: byte writers at the legacy boundary (the dialog portrait entries)
// and the diagnostic projection see the OAM bytes, the game holds the neutral fields.
import { detachSprites, frontendSprites, SPRITE_COUNT } from '../state/sprites.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { STATE_LAYOUT } from '../state/state-layout.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_HIGH_TABLE_BYTES,
  OAM_LOW_TABLE_BYTES,
  OAM_NAME_BYTE,
  OAM_Y_BYTE,
} from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const OAM_ATTRIBUTE_BYTE = OAM_NAME_BYTE + 1,
  OAM_BYTES = OAM_LOW_TABLE_BYTES + OAM_HIGH_TABLE_BYTES,
  ENTRY_SHIFT = 2,
  ENTRY_PART_MASK = OAM_ENTRY_BYTES - 1,
  // The attribute byte's fields.
  V_FLIP_BIT = 7,
  H_FLIP_BIT = 6,
  PRIORITY_SHIFT = 4,
  PRIORITY_MASK = 3,
  PALETTE_SHIFT = 1,
  PALETTE_MASK = 7,
  // Four sprites share a high table byte, two bits each.
  SPRITES_PER_HIGH_BYTE = 4,
  HIGH_BITS = 2,
  LARGE_BIT = 1,
  X_HIGH = 0x100,
  PICTURE_HIGH = 0x100;
const field = (count, stride = 1) => Object.freeze({ count, bytes: 1, stride });
// The buffer's byte fields over the state layout (bases in STATE_LAYOUT.sprites).
export const SPRITE_BUFFER_FIELDS = Object.freeze({
  x: field(SPRITE_COUNT, OAM_ENTRY_BYTES),
  y: field(SPRITE_COUNT, OAM_ENTRY_BYTES),
  name: field(SPRITE_COUNT, OAM_ENTRY_BYTES),
  attributes: field(SPRITE_COUNT, OAM_ENTRY_BYTES),
  sizes: field(OAM_HIGH_TABLE_BYTES),
});
const BUFFER = STATE_LAYOUT.sprites.x;

const attributes = (list, n) =>
  (list.vFlip[n] << V_FLIP_BIT) |
  (list.hFlip[n] << H_FLIP_BIT) |
  (list.priority[n] << PRIORITY_SHIFT) |
  (list.palette[n] << PALETTE_SHIFT) |
  (list.picture[n] >>> BYTE_BITS);
function setAttributes(list, n, value) {
  list.vFlip[n] = (value >>> V_FLIP_BIT) & 1;
  list.hFlip[n] = (value >>> H_FLIP_BIT) & 1;
  list.priority[n] = (value >>> PRIORITY_SHIFT) & PRIORITY_MASK;
  list.palette[n] = (value >>> PALETTE_SHIFT) & PALETTE_MASK;
  list.picture[n] = (list.picture[n] & BYTE_MASK) | ((value & 1) << BYTE_BITS);
}
const highBits = (list, n) => (list.x[n] >>> BYTE_BITS) | (list.large[n] << LARGE_BIT);
function highByte(list, quarter) {
  let value = 0;
  for (let k = 0; k < SPRITES_PER_HIGH_BYTE; k++)
    value |= highBits(list, quarter * SPRITES_PER_HIGH_BYTE + k) << (k * HIGH_BITS);
  return value;
}
// One high table byte: the X bit 8 and the large size of its four sprites.
export function setSpriteHighByte(list, quarter, value) {
  for (let k = 0; k < SPRITES_PER_HIGH_BYTE; k++) {
    const n = quarter * SPRITES_PER_HIGH_BYTE + k,
      bits = value >>> (k * HIGH_BITS);
    list.x[n] = (list.x[n] & BYTE_MASK) | ((bits & 1) << BYTE_BITS);
    list.large[n] = (bits >>> LARGE_BIT) & 1;
  }
}
export const spriteHighByte = highByte;

// The buffer byte at offset (0-543) of the list.
export function oamSpriteByte(list, offset) {
  if (offset >= OAM_LOW_TABLE_BYTES) return highByte(list, offset - OAM_LOW_TABLE_BYTES);
  const n = offset >>> ENTRY_SHIFT;
  switch (offset & ENTRY_PART_MASK) {
    case 0:
      return list.x[n] & BYTE_MASK;
    case OAM_Y_BYTE:
      return (list.y[n] - 1) & BYTE_MASK;
    case OAM_NAME_BYTE:
      return list.picture[n] & BYTE_MASK;
    default:
      return attributes(list, n);
  }
}
export function setOamSpriteByte(list, offset, value) {
  if (offset >= OAM_LOW_TABLE_BYTES)
    return setSpriteHighByte(list, offset - OAM_LOW_TABLE_BYTES, value);
  const n = offset >>> ENTRY_SHIFT;
  switch (offset & ENTRY_PART_MASK) {
    case 0:
      list.x[n] = (list.x[n] & X_HIGH) | value;
      break;
    case OAM_Y_BYTE:
      list.y[n] = value + 1;
      break;
    case OAM_NAME_BYTE:
      list.picture[n] = (list.picture[n] & PICTURE_HIGH) | value;
      break;
    default:
      setAttributes(list, n, value);
  }
}

// The list as the picture's OAM fields (x, y, name, attributes per sprite, the high
// table bytes), as the OAM job's transfer leaves them.
export function writeOamFields(list, into) {
  for (let n = 0; n < SPRITE_COUNT; n++) {
    into.x[n] = list.x[n];
    into.y[n] = list.y[n] - 1;
    into.name[n] = list.picture[n];
    into.attributes[n] = attributes(list, n);
  }
  for (let quarter = 0; quarter < OAM_HIGH_TABLE_BYTES; quarter++)
    into.sizes[quarter] = highByte(list, quarter);
  return into;
}
// OAM fields as the 544 OAM bytes (low table, then high table): the golden video hash.
export function oamFieldBytes(fields, into = new Uint8Array(OAM_BYTES)) {
  for (let n = 0; n < SPRITE_COUNT; n++) {
    const at = n * OAM_ENTRY_BYTES;
    into[at] = fields.x[n];
    into[at + OAM_Y_BYTE] = fields.y[n];
    into[at + OAM_NAME_BYTE] = fields.name[n];
    into[at + OAM_ATTRIBUTE_BYTE] = fields.attributes[n];
  }
  into.set(fields.sizes, OAM_LOW_TABLE_BYTES);
  return into;
}

// The list owner of the state registry: the list imports the store's buffer bytes when
// it is detached; legacy bytes and the diagnostic projection see the buffer bytes.
function importBuffer(list, wram) {
  for (let offset = 0; offset < OAM_BYTES; offset++)
    setOamSpriteByte(list, offset, wram[BUFFER + offset]);
}
export const detachSpriteBuffer = (wram) => detachSprites(wram, importBuffer);
export const spriteBufferByte = (wram, at) => oamSpriteByte(detachSpriteBuffer(wram), at - BUFFER);
export function setSpriteBufferByte(wram, at, value) {
  setOamSpriteByte(detachSpriteBuffer(wram), at - BUFFER, value & BYTE_MASK);
  return true;
}
export function projectSpriteBuffer(wram, into) {
  const list = detachSpriteBuffer(wram);
  for (let offset = 0; offset < OAM_BYTES; offset++)
    into[BUFFER + offset] = oamSpriteByte(list, offset);
}
export function restoreSpriteBuffer(wram, bytes) {
  const list = detachSpriteBuffer(wram);
  for (let offset = 0; offset < OAM_BYTES; offset++)
    setOamSpriteByte(list, offset, bytes[BUFFER + offset]);
}

// The front end's sprite list (frontendSprites) in its OAM form: offsets count from the
// first sprite entry ('entries') or the first high table byte ('sizes') and may run on
// from the entries into the high table; past the 544 bytes the task stops.
const FRONTEND_TABLES = Object.freeze({ entries: 0, sizes: OAM_LOW_TABLE_BYTES });
function frontendOffset(table, offset) {
  const at = FRONTEND_TABLES[table] + offset;
  if (!Number.isInteger(offset) || at < 0 || at >= OAM_BYTES)
    taskStop('state_index_open', { name: 'frontendSprites', index: offset });
  return at;
}
export const frontendSpriteByte = (wram, table, offset) =>
  oamSpriteByte(frontendSprites(wram), frontendOffset(table, offset));
export const setFrontendSpriteByte = (wram, table, offset, value) =>
  setOamSpriteByte(frontendSprites(wram), frontendOffset(table, offset), value & BYTE_MASK);
export const frontendSpriteWord = (wram, table, offset) =>
  frontendSpriteByte(wram, table, offset) |
  (frontendSpriteByte(wram, table, offset + 1) << BYTE_BITS);
export function setFrontendSpriteWord(wram, table, offset, value) {
  setFrontendSpriteByte(wram, table, offset, value);
  setFrontendSpriteByte(wram, table, offset + 1, value >>> BYTE_BITS);
}
export function clearFrontendSpriteSizes(wram) {
  for (let offset = 0; offset < OAM_HIGH_TABLE_BYTES; offset++)
    setFrontendSpriteByte(wram, 'sizes', offset, 0);
}
// 81:ED8B sends 220 bytes from 7E:0F1E for the Matrix, intro and frontend.
// The legacy DMA source address stays diagnostic; the live list is the sole payload.
export const FRONTEND_SPRITE_BUFFER = 0x0f1e;
const FRONTEND_SPRITE_SOURCE = 0x7e0000 + FRONTEND_SPRITE_BUFFER;
export const sendFrontendSprites = (video, wram) =>
  video.copySpritesToOam(FRONTEND_SPRITE_SOURCE, frontendSprites(wram));
