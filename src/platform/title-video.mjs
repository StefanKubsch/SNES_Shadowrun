// The title's frame uploads on the SNES picture (its frame jobs in src/frontend/title.mjs):
// the prologue map, the title sprites, the pan and scroll maps and the scroll colours,
// all by DMA on channel 0; and its layers: the front layer is BG1, the middle layer
// BG2 and the back layer BG3. The picture shows front and middle with character bases
// 3 (BG1) and 1 (BG2); its blend adds the front layer at half to the middle layer on
// the sub screen.
import { sendFrontendSprites } from './sprite-buffer.mjs';
import { tableAt } from '../content/table-value.mjs';
import { titleBuffer, titleBufferAddress, TITLE_RESOURCES } from './title-buffers.mjs';
import {
  BG_1,
  BG_2,
  BG_3,
  CGADSUB_HALF,
  CGSWSEL_SUB_SCREEN,
  LAYER_BG1,
  LAYER_BG2,
} from '../constants/ppu.mjs';
import { WORD_BITS, WORD_SIGN } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

// The prologue map goes to VRAM word 1000; a title map of 800 bytes comes from bank 7E;
// the scroll colours (96 bytes) go to CGRAM from colour 16.
const PROLOGUE_MAP_VRAM = 0x1000,
  WRAM_SOURCE = (TITLE_RESOURCES.sourceBase >>> WORD_BITS) << WORD_BITS,
  MAP_BYTES = 0x800,
  UPLOAD_ENTRY_WORDS = 3,
  SCROLL_FIRST_COLOUR = 0x10,
  COLOUR_BYTES = 2,
  SCROLL_COLOURS_BYTES = 0x60,
  FADE_STEPS_PER_ENTRY_SHIFT = 2;
const PICTURE_LAYERS = LAYER_BG1 | LAYER_BG2,
  PICTURE_CHARACTERS = 0x13,
  BLEND_MATH = CGADSUB_HALF | LAYER_BG1;

// Show the title picture: front and middle layer, the middle one at line view.
export function showTitlePicture(video, view) {
  video.setMainLayers(PICTURE_LAYERS);
  video.setCharacterBases(BG_1, PICTURE_CHARACTERS);
  video.setVerticalScroll(BG_2, view);
}
// Show the picture's middle layer at line view.
export function setTitlePictureView(video, view) {
  video.setVerticalScroll(BG_2, view);
}
// Show the front layer only.
export function showTitleFrontLayer(video) {
  video.setMainLayers(LAYER_BG1);
}
// Start the blend: the front layer on the main screen, the middle one behind it.
export function startTitleBlend(video) {
  video.setMainLayers(LAYER_BG1);
  video.setSubLayers(LAYER_BG2);
  video.setColourSelect(CGSWSEL_SUB_SCREEN);
  video.setColourMathLayers(BLEND_MATH);
}
// End the blend: the front layer alone, nothing behind it.
export function endTitleBlend(video) {
  video.setMainLayers(LAYER_BG1);
  video.setSubLayers(0);
}
// Parallax positions share the title's captured position for the frame.
const QUARTER_SHIFT = 2,
  EIGHTH_SHIFT = 3,
  MIDDLE_SCROLL_END = 0x78;

export function scrollTitleAcross(video, position) {
  video.setHorizontalScroll(BG_1, position);
  video.setHorizontalScroll(BG_2, position >>> QUARTER_SHIFT);
  video.setHorizontalScroll(BG_3, position >>> EIGHTH_SHIFT);
}

export function scrollTitleDown(video, position) {
  const middle = position >>> EIGHTH_SHIFT;
  video.setVerticalScroll(BG_1, position >>> QUARTER_SHIFT);
  if (middle < MIDDLE_SCROLL_END) video.setVerticalScroll(BG_2, middle);
  else sendTitleColours(video);
}

// The prologue map, with the text layer's vertical scroll set between the channel's
// set-up and its start.
export function sendPrologueMap(video, scroll) {
  const map = {
    to: 'vram',
    source: titleBufferAddress('prologueMap'),
    bytes: TITLE_RESOURCES.prologueMapBytes,
    address: PROLOGUE_MAP_VRAM,
  };
  video.transfer(0, map, ['address', 'modeAndTarget', 'source', 'bytes']);
  video.setVerticalScroll(BG_3, scroll);
  video.transfer(0, map, ['increment', 'bank', 'start']);
}
// The title sprite buffer into the OAM.
export function sendTitleSprites(video, wram) {
  sendFrontendSprites(video, wram);
}
// A title map: 800 bytes from source (an address word in bank 7E) to the VRAM word vram.
function sendTitleMap(video, source, vram) {
  video.transfer(0, { to: 'vram', source: WRAM_SOURCE | source, bytes: MAP_BYTES, address: vram }, [
    'increment',
    'mode',
    'target',
    'source',
    'bank',
    'bytes',
    'address',
    'start',
  ]);
}
// The title map of an upload entry (the word index of its time) in one of the title's
// upload tables (frontend_pan_copies for the pan, frontend_scroll_copies for the scroll):
// after the time word, its source word in bank 7E and its VRAM word, which follow the
// title scene list's map and character bases.
function sendTitleUpload(video, table, entry) {
  sendTitleMap(video, tableAt(table, entry + 1), tableAt(table, entry + 2));
}
// The pan searches the time words through their signed terminator.
export function uploadTitlePanMap(mem, video, next) {
  const t = mem.gameContent.frontendTables.title;
  for (let n = 0; !(tableAt(t.panUploads, n) & WORD_SIGN); n += UPLOAD_ENTRY_WORDS)
    if (tableAt(t.panUploads, n) === next) {
      sendTitleUpload(video, t.panUploads, n);
      break;
    }
}

// The vertical scroll publishes the next byte offset before reading the map record.
export function uploadTitleScrollMap(mem, video, state, position) {
  const t = mem.gameContent.frontendTables.title,
    upload = state.upload;
  if (upload & 1)
    taskStop('title_table_index_frontier', { table: 'frontend_scroll_copies', upload });
  const n = upload >>> 1;
  if (tableAt(t.scrollUploads, n) < position) {
    state.upload = upload + UPLOAD_ENTRY_WORDS * 2;
    sendTitleUpload(video, t.scrollUploads, n);
  }
}

// The scroll colours occupy the first 48 words. Write from the last colour down.
function fillTitleScrollColours(mem, colour) {
  const palette = titleBuffer(mem, 'palette');
  for (let at = SCROLL_COLOURS_BYTES - COLOUR_BYTES; at >= 0; at -= COLOUR_BYTES)
    palette.setWord(at, colour);
}
export function clearTitleScrollColours(mem) {
  fillTitleScrollColours(mem, 0);
}
// The source masks zero before shifting. Both table reads still precede the fill.
export function fadeTitleBlend(mem, step) {
  const tables = mem.gameContent.frontendTables.title,
    entry = step >>> FADE_STEPS_PER_ENTRY_SHIFT,
    colour = (0 & tableAt(tables.fadeMasks, entry)) >>> tableAt(tables.fadeShifts, entry);
  fillTitleScrollColours(mem, colour);
}
// Stop the title's display programs (HDMAEN 0). The exit by a held button writes the
// word 0, which also clears MEMSEL (420D) after HDMAEN, as the original does.
export function stopTitlePrograms(video, held) {
  if (held) video.enableHdmaWord(0);
  else video.enableHdma(0);
}
// The title palette buffer's scroll colours.
function sendTitleColours(video) {
  video.transfer(
    0,
    {
      to: 'cgram',
      address: SCROLL_FIRST_COLOUR,
      source: titleBufferAddress('palette'),
      bytes: SCROLL_COLOURS_BYTES,
    },
    ['address', 'mode', 'target', 'source', 'bank', 'bytes', 'start'],
  );
}
