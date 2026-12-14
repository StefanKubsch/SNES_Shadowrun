// Palette copies preserve ordered publications and exceptional source failures.
import { paletteSourceByte } from './transfer-sources.mjs';
import { writeStateByte } from '../state/objects.mjs';
import { videoOf } from '../video/picture-video.mjs';
import {
  BANK_SIZE,
  BYTE_BITS,
  BYTE_MASK,
  LONG_MASK,
  WORD_BITS,
  WORD_MASK,
} from '../constants/bits.mjs';

// The scene colour shadow in work RAM (7E:0D1E, written by the scene lists; in the game
// the same word holds the tile slot free list).
export const PALETTE_SHADOW = 0x0d1e;

// Copy count colours from CGRAM colour first, or a full word turn of bytes for count
// zero. Each shadow write precedes the next live source read. Oversized copies
// continue into the following object storage (original-index contract, 2026-12-04).
export function copyPalette(mem, video, source, first, count) {
  const bytes = (count * 2) & WORD_MASK || BANK_SIZE,
    colours = [];
  let shadow = first * 2;
  for (let offset = 0; offset < bytes; offset++, shadow++) {
    const value = paletteSourceByte(mem, (source + offset) & LONG_MASK);
    writeStateByte(mem.wram, PALETTE_SHADOW + (shadow & WORD_MASK), value & BYTE_MASK);
    colours.push(value);
  }
  videoOf(video).setColourBytes(first, colours);
}

export function copySceneListPalette(mem, video, command) {
  const { colours, bankWord, sourceOffset } = command;
  copyPalette(
    mem,
    video,
    ((bankWord & BYTE_MASK) << WORD_BITS) | sourceOffset,
    colours >>> BYTE_BITS,
    colours & BYTE_MASK,
  );
}
