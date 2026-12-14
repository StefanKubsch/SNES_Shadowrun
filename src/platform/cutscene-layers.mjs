// The cutscene layers on the SNES picture (src/cutscene/): the near layer is BG1, the far
// layer BG2 and the text layer BG3. The far layer's map (the scene picture) is at VRAM
// word 0000, the text layer's map at word 0800.
import { cutsceneBuffer, cutsceneBufferAddress, CUTSCENE_MAP_BYTES } from './cutscene-buffers.mjs';
import { BG_1, BG_2, TILE_H_FLIP, TILE_PRIORITY } from '../constants/ppu.mjs';
import { sendFrontendSprites } from './sprite-buffer.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const PICTURE_MAP_VRAM = 0,
  TEXT_MAP_VRAM = 0x800,
  MAP_BYTES = CUTSCENE_MAP_BYTES,
  POSITION_SCROLL_SHIFT = 7,
  SCROLL_MIRROR = 0x1ff;
// The mirrored picture 81:CF79: the 30 rows of 32 words swap their halves with the H
// flip; 780 bytes go to VRAM.
const PICTURE_ROWS = 0x1e,
  ROW_BYTES = 0x40,
  HALF_ROW_WORDS = 0x10,
  ROW_MIRROR = 0x3e,
  PICTURE_BYTES = 0x780;

// Upload sprites before sampling scroll; capture both layers before the first write.
export function showCutsceneFrame(video, wram, state) {
  sendFrontendSprites(video, wram);
  let farColumn = state.position >>> POSITION_SCROLL_SHIFT;
  if (state.scene & WORD_SIGN) farColumn ^= SCROLL_MIRROR;
  const nearLow = state.scrollLow,
    nearHigh = state.scrollHigh;
  video.setScrollBytes(BG_2, false, farColumn & BYTE_MASK, farColumn >>> BYTE_BITS);
  video.setScrollBytes(BG_1, true, nearLow, nearHigh);
}
// Show the far layer from line.
export function setCutsceneFarLine(video, line) {
  video.setVerticalScroll(BG_2, line);
}
// Mirror the scene picture left to right and show it on the far layer.
export function showMirroredCutscenePicture(mem, video) {
  const picture = cutsceneBuffer(mem, 'picture');
  for (let row = PICTURE_ROWS - 1; row >= 0; row--)
    for (let n = 0, at = row * ROW_BYTES; n < HALF_ROW_WORDS; n++, at += 2) {
      const left = picture.word(at) ^ TILE_H_FLIP,
        mirror = at ^ ROW_MIRROR,
        right = picture.word(mirror) ^ TILE_H_FLIP;
      picture.setWord(mirror, left);
      picture.setWord(at, right);
    }
  const words = [];
  for (let at = 0; at < PICTURE_BYTES; at += 2) words.push(picture.word(at));
  video.setVramWords(PICTURE_MAP_VRAM, words);
}
// Clear the text layer's map to blank tiles in front of the other layers.
export function clearCutsceneText(mem) {
  const map = cutsceneBuffer(mem, 'textMap');
  for (let at = MAP_BYTES - 2; at >= 0; at -= 2) map.setWord(at, TILE_PRIORITY);
}
// Show the text layer's map by DMA on channel 0 (the channel mode and target are one
// 16-bit store).
export function sendCutsceneText(video) {
  video.transfer(
    0,
    {
      to: 'vram',
      source: cutsceneBufferAddress('textMap'),
      bytes: MAP_BYTES,
      address: TEXT_MAP_VRAM,
    },
    ['address', 'modeAndTarget', 'source', 'bytes', 'increment', 'bank', 'start'],
  );
}

// Only the character's low map byte replaces the destination tile word. The
// character lookup wraps to one byte, preserving the original indexed alias.
const FIRST_CHARACTER = 0x20;
export function writeCutsceneTextCharacter(mem, offset, character) {
  const index = ((character - FIRST_CHARACTER) << 1) & BYTE_MASK;
  cutsceneBuffer(mem, 'textMap').setByte(offset, cutsceneBuffer(mem, 'characterMap').byte(index));
}

const CREDITS_CENTRE = 0x380,
  CREDITS_ROW_SHIFT = 6,
  TEXT_COLUMNS = 0x20,
  WORD_OFFSET_MASK = 0xfe,
  TEXT_LINE_BYTES = 0x80,
  MAP_ROW_MASK = 0xffc0;

export function creditsMapStart(lines) {
  return (CREDITS_CENTRE - (lines << CREDITS_ROW_SHIFT)) & WORD_MASK;
}

// A credits text line: its characters (from the character map) centred in the
// 32 columns from start. Returns the next text offset and the next line start
// (81:D336 and 81:D351).
export function writeCreditsLine(mem, textByte, text, start) {
  let columns = TEXT_COLUMNS,
    end = text;
  while (textByte(end) !== 0) {
    end = (end + 1) & WORD_MASK;
    columns = (columns - 1) & WORD_MASK;
  }
  let at = ((columns & WORD_OFFSET_MASK) + start) & WORD_MASK,
    offset = text;
  for (let c = textByte(offset); c !== 0; c = textByte(offset)) {
    writeCutsceneTextCharacter(mem, at, c);
    at = (at + 2) & WORD_MASK;
    offset = (offset + 1) & WORD_MASK;
  }
  return {
    text: (offset + 1) & WORD_MASK,
    start: (at + TEXT_LINE_BYTES) & MAP_ROW_MASK & WORD_MASK,
  };
}
