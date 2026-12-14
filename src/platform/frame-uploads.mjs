// The game NMI uploads for the SNES picture. Each job reads its live request,
// sends it through the video interface and acknowledges it in source order.
import { combatState } from '../state/combat.mjs';
import { sceneRoomState } from '../state/scene-room.mjs';
import * as W from '../data/wram.mjs';
import { spriteTable } from '../state/sprites.mjs';
import { videoOf } from '../video/picture-video.mjs';
import {
  GLOVE_KIND_CROSSHAIR,
  GLOVE_KIND_SPELL,
} from '../script/native-glove-crosshair-limits.mjs';
import { cycleRecords } from '../content/cycle-records.mjs';
import { CYCLE_TABLE } from '../data/palette-cycles.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { characterSource, slotAddress } from './object-tile-uploads.mjs';
import { BG3_MAP_VRAM, textTileWord } from './game-screen-video.mjs';
import { writePortraitTileChannel } from './portrait-tiles.mjs';
import { WINDOW_BUFFER_LAYOUT } from './window-buffers.mjs';
import { frameRequests } from './frame-requests.mjs';
import { uploadRecordWord } from './transfer-buffers.mjs';
import { objectWork } from '../state/object-work.mjs';
import { servicePointers } from '../state/service-pointers.mjs';
import { paletteBuffers } from './palette-buffers.mjs';
import { paletteState } from './palette-state.mjs';
import { OAM_BYTES, OAMADDH_PRIORITY_ROTATION, OAM_PRIORITY_3 } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

export const PICTURE_UPLOAD_BYTES = 0x40;

// The presentation buffers in work RAM that the NMI sends: the OAM buffer, the window
// map, the text mask and the picture byte buffer.
export const FRAME_BUFFERS = Object.freeze({
  sprites: W.SPRITE_BUFFER,
  windowMap: WINDOW_BUFFER_LAYOUT.map,
  textMask: WINDOW_BUFFER_LAYOUT.mask,
  pictureBytes: PICTURE_UPLOAD_BYTES,
});

// The palettes and the 15 colours sent from colour 1 of a slot: the scene palettes
// (bank 8C, 32 bytes each) to the BG slots, the object palettes (bank 8D, 16 bytes each)
// to the OBJ slots from CGRAM colour 128.
const SCENE_PALETTES = 0x8cf624,
  SCENE_PALETTE_SHIFT = 5,
  OBJECT_PALETTES = 0x8df1ba,
  PALETTE_SHIFT = 4,
  OBJ_FIRST_COLOUR = 0x81,
  // The list index (two bytes per entry) times 8 is the slot's first colour.
  LIST_TO_COLOUR_SHIFT = 3,
  // ASL into the carry: the bit that leaves a word or a byte.
  WORD_TOP = 15,
  BYTE_TOP = 7;
// The carry the original's last ASL leaves when it shifts a word (or a byte) by shift.
const wordShiftCarry = (value, shift) => (value >>> (WORD_TOP - (shift - 1))) & 1,
  byteShiftCarry = (value, shift) => ((value & BYTE_MASK) >>> (BYTE_TOP - (shift - 1))) & 1;
// A palette's source: the table's offset plus the palette number shifted (with the
// shift's carry), in the table's bank.
const paletteSource = (table, palette, shift) =>
  (table & ~WORD_MASK) |
  (((palette << shift) + (table & WORD_MASK) + wordShiftCarry(palette, shift)) & WORD_MASK);

// 81:A919: with open NMI job lists, each object palette of the upload list (from the
// last entry down) to its OBJ palette slot by DMA on channel 4. The original's shifts
// carry into its additions: the source gets bit 12 of the palette number, the colour
// bit 5 of the list index (0 for the game's lists).
export function uploadObjectPalettes(wram, port) {
  const { jobs, objectPaletteBytes } = frameRequests(wram);
  if (!jobs[0]) return;
  const video = videoOf(port);
  const bytes = objectPaletteBytes[0];
  if (!bytes) return;
  const { objectPaletteList, objectPaletteSlots } = paletteBuffers(wram);
  let y = (bytes - 2) & WORD_MASK;
  do {
    const index = y >>> 1,
      palette =
        (y & 1
          ? undefined
          : (objectPaletteList[index] ?? objectPaletteSlots[index - objectPaletteList.length])) ??
        paletteState(wram).readUpload(y);
    video.sendPalette(
      paletteSource(OBJECT_PALETTES, palette, PALETTE_SHIFT),
      (y << LIST_TO_COLOUR_SHIFT) + OBJ_FIRST_COLOUR + byteShiftCarry(y, LIST_TO_COLOUR_SHIFT),
    );
    y = (y - 2) & WORD_MASK;
  } while (!(y & WORD_SIGN));
}

// 80:999A: with a scene palette request, the scene palettes of the list (from the entry
// at twice the count down to the one at index 2; the word at index 0 is not sent) to the
// BG palette slots by DMA on channel 4, then the backdrop colour; the request is then
// cleared. The source gets the shifts' carry (bit 11 of the palette number); the slot's
// first colour is the list index times 8 plus 1.
export function uploadScenePalettes(wram, port) {
  const { paletteUpload, paletteCount } = frameRequests(wram);
  if (!paletteUpload[0]) return;
  const video = videoOf(port);
  const count = paletteCount[0];
  if (!count) return;
  const { paletteList } = paletteBuffers(wram);
  let y = (count << 1) & WORD_MASK;
  do {
    const index = y >>> 1,
      palette = paletteList[index] ?? taskStop('state_index_open', { name: 'paletteList', index });
    video.sendPalette(
      paletteSource(SCENE_PALETTES, palette, SCENE_PALETTE_SHIFT),
      (y << LIST_TO_COLOUR_SHIFT) + 1,
    );
    y = (y - 2) & WORD_MASK;
  } while (y);
  video.setColour(0, sceneRoomState(wram).backdrop[0]);
  paletteUpload[0] = 0;
}

// The source of a palette cycle step at a colour position (src/data/palette-cycles.mjs):
// with loaded records the token of its colour range, else the record word's colours in
// the cycle bank. A position outside the loaded colours stops at the frontier.
export function paletteCycleSource(mem, position) {
  const ranges = cycleRecords(mem)?.colours;
  if (!ranges) return (CYCLE_TABLE & ~WORD_MASK) | position;
  for (const range of ranges)
    if (position >= range.position && position < range.position + 2 * range.values.length)
      return range.token + position - range.position;
  return taskStop('palette_cycle_step_open', { position });
}

// A cycle slot's direction word holds the scene palette slot in bits 4-7 and the cycle's
// first colour in that palette in bits 0-3 (src/game/scene-load.mjs). In mode 1 the BG
// palettes take 16 colours each from CGRAM colour 0 (Book I, book1_text.pdf PDF 212,
// A-17), so its low byte is the CGRAM colour.
function cycleCgramColour(wram, slot) {
  const index = slot / 2;
  const direction = paletteBuffers(wram).paletteDirection[index];
  if (direction === undefined) taskStop('state_index_open', { name: 'paletteDirection', index });
  return direction & BYTE_MASK;
}

// 81:80C4: a requested palette cycle step by DMA on channel 0 from the source of its
// colour position to its slot's first colour; the length is the single PALETTE_BYTES
// word. The request is then cleared. Returns whether a step was sent (channel 0 then
// holds the step's registers).
export function uploadPaletteCycleStep(mem, port) {
  const { wram } = mem;
  const { paletteRequestPointer, paletteRequestSlot } = frameRequests(wram);
  const position = paletteRequestPointer[0];
  if (!position) return false;
  const slot = paletteRequestSlot[0];
  videoOf(port).sendPaletteStep(
    paletteCycleSource(mem, position),
    paletteBuffers(wram).paletteBytes[0],
    cycleCgramColour(wram, slot),
  );
  paletteRequestPointer[0] = 0;
  return true;
}

// 81:A958: with open NMI job lists, each VRAM upload record (from the index in the
// direct page down to 0) by DMA on channel 1: a fixed-size picture from its object
// character's source to its tile slot's VRAM word address. The index is left past the
// first record (negative).
export function uploadPictureRecords(mem, port) {
  const { wram } = mem;
  if (!frameRequests(wram).jobs[0]) return;
  const { uploadIndex } = objectWork(wram);
  let x = uploadIndex[0];
  if (x & WORD_SIGN) return;
  const video = videoOf(port);
  do {
    video.sendVramRecord(
      characterSource(uploadRecordWord(wram, 'sources', x)),
      FRAME_BUFFERS.pictureBytes,
      slotAddress(mem, uploadRecordWord(wram, 'addresses', x)),
    );
    x = (x - 2) & WORD_MASK;
  } while (!(x & WORD_SIGN));
  uploadIndex[0] = x;
}

// A portrait record's colours follow 3 bytes after it; a sent request is negative.
const PORTRAIT_COLOURS_OFFSET = 3,
  REQUEST_SENT = WORD_MASK;
// The glove pictures (bank 8D), one per glove kind, sent as two halves to the OBJ
// characters 0 and 0x10 (VRAM words 0 and 100); the glove is OAM entry 0, hidden at
// Y F0 without a glove.
const GLOVE_CROSSHAIR_PICTURE = 0x8dfb78,
  GLOVE_ACTION_PICTURE = 0x8dfbf8,
  GLOVE_SPELL_PICTURE = 0x8dfc78,
  GLOVE_HALF_BYTES = 0x40,
  GLOVE_LOWER_VRAM = 0x100,
  HIDDEN_Y = 0xf0;

// 80:8FBA: a requested portrait's characters by DMA on channel 0 (set up by the portrait
// code) to the requested VRAM word address, then its 15 colours by DMA on channel 4
// to the portrait palette: the pointer's loaded portrait (index from 1), else the record
// at its address. The request is then marked as sent.
export function uploadPortraitGraphics(mem, port, cycled = false) {
  const { wram } = mem;
  // A palette cycle replaces channel 0's setup. Restore it for a waiting
  // portrait before sampling the content and request, as in docs/BUGFIXES.md.
  const requests = cycled ? frameRequests(wram) : undefined;
  if (requests && !(requests.portraitRequest[0] & WORD_SIGN)) writePortraitTileChannel(port);
  const portraits = mem.gameContent?.dialogContent?.portraits;
  const { portraitRequest, portraitPaletteStart } = requests ?? frameRequests(wram);
  const request = portraitRequest[0];
  if (request & WORD_SIGN) return;
  videoOf(port).startVramTransfer(request);
  const { portraitOffset, portraitBank } = servicePointers(wram);
  const pointer = portraitOffset[0];
  videoOf(port).sendPalette(
    portraits?.[pointer - 1]?.colours.token ??
      (portraitBank[0] << WORD_BITS) | ((pointer + PORTRAIT_COLOURS_OFFSET) & WORD_MASK),
    portraitPaletteStart[0] & BYTE_MASK,
  );
  portraitRequest[0] = REQUEST_SENT;
}

// 80:C06B: after a glove change the picture of the new kind (crosshair, spell or action
// glove) by DMA on channel 0, then the glove as OAM entry 0: its X, and its Y, tile 0
// and priority 3, or the hidden Y without a glove.
export function uploadGlove(wram, port) {
  const video = videoOf(port),
    glove = combatState(wram),
    kind = glove.gloveLimitKind[0];
  if (kind) {
    const picture =
      kind === GLOVE_KIND_CROSSHAIR
        ? GLOVE_CROSSHAIR_PICTURE
        : kind === GLOVE_KIND_SPELL
          ? GLOVE_SPELL_PICTURE
          : GLOVE_ACTION_PICTURE;
    video.sendSplitPicture(picture, GLOVE_HALF_BYTES, GLOVE_LOWER_VRAM);
    glove.gloveLimitKind[0] = 0;
  }
  const x = glove.gloveX[0] >>> BYTE_BITS;
  if (!glove.gloveKind[0]) video.hideFirstSprite(x, HIDDEN_Y);
  else video.setFirstSprite(x, glove.gloveY[0] >>> BYTE_BITS, 0, OAM_PRIORITY_3);
}

// DMA channels 5 to 7 read the text mask back, clear text tiles from a zero byte,
// and upload the window map and the text mask. The font upload sets up the
// channels (81:AB2C). Requests name text tiles by number.
const TEXT_CLEAR_SOURCE = 0x81ac8c,
  TEXT_TILE_CHUNK = 0x1400,
  TEXT_TILE_BYTES = 0x10,
  WINDOW_MAP_BYTES = 0x740,
  TEXT_READBACK_BYTES = 0x10;

// 81:A9E1: tile clears advance the cursor and remaining count before output.
// The other three requests acknowledge after the completed transfer.
export function clearTextTiles(wram, port) {
  const video = videoOf(port),
    requests = frameRequests(wram);
  if (requests.tileUpload[0]) {
    let bytes = requests.tileBytes[0];
    if (bytes > TEXT_TILE_CHUNK) {
      requests.tileBytes[0] = bytes - TEXT_TILE_CHUNK;
      bytes = TEXT_TILE_CHUNK;
    } else requests.tileUpload[0] = 0;
    const tile = requests.clearTile[0];
    requests.clearTile[0] = tile + TEXT_TILE_CHUNK / TEXT_TILE_BYTES;
    video.clearVramChunk(TEXT_CLEAR_SOURCE, bytes, textTileWord(tile));
  }
  if (requests.mapUpload[0]) {
    video.copyWramToVram(FRAME_BUFFERS.windowMap, WINDOW_MAP_BYTES, BG3_MAP_VRAM);
    requests.mapUpload[0] = 0;
  }
  if (requests.bufferUpload[0]) {
    video.copyWramToVram(
      FRAME_BUFFERS.textMask,
      requests.bufferBytes[0],
      textTileWord(requests.bufferTile[0]),
    );
    requests.bufferUpload[0] = 0;
  }
  if (requests.bufferReadback[0]) {
    video.readVramToWram(
      textTileWord(requests.bufferTile[0]),
      TEXT_READBACK_BYTES,
      FRAME_BUFFERS.textMask,
    );
    requests.bufferReadback[0] = 0;
  }
}

// 81:A98E: with open NMI job lists, the OAM buffer to the OAM by DMA on channel 2 (from
// OAM address 0 with the priority rotation bit); the job lists are then closed. The
// game's sprite list (src/state/sprites.mjs) goes with it: the picture back end takes
// the sprites in their OAM form (src/platform/sprite-buffer.mjs).
export function uploadSprites(wram, port) {
  const { jobs } = frameRequests(wram);
  if (!jobs[0]) return;
  videoOf(port).sendOamBuffer(
    FRAME_BUFFERS.sprites,
    OAM_BYTES,
    OAMADDH_PRIORITY_ROTATION << BYTE_BITS,
    spriteTable(wram),
  );
  jobs[0] = 0;
}
