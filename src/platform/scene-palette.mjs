// Palette copies preserve ordered publications and exceptional source failures.
import { paletteSourceByte } from './transfer-sources.mjs';
import { writeStateByte } from '../state/objects.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { BYTE_MASK, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

// The scene colour shadow in work RAM (7E:0D1E, written by the scene lists; in the game
// the same word holds the tile slot free list).
export const PALETTE_SHADOW = 0x0d1e;

// The scene's colour shadow (CGRAM bytes from colour 0 at 7E:0D1E) by byte offset. A
// long copy runs on past its 512 bytes into the object storage that follows, as the
// original's does (an original-index contract, user decision 2026-12-04; moved here
// from src/state/frame-control.mjs in step 523).
const writeSceneColourByte = (wram, offset, value) =>
  writeStateByte(wram, PALETTE_SHADOW + offset, value & BYTE_MASK);

// Copy count colours from CGRAM colour first, or a full word turn of bytes for count
// zero, into the colour shadow and CGRAM.
export function copyPalette(mem, video, source, first, count) {
  const bytes = (count * 2) & WORD_MASK,
    colours = [];
  let shadow = first * 2,
    offset = 0;
  const write = (value) => {
    writeSceneColourByte(mem.wram, shadow & WORD_MASK, value);
    colours.push(value);
    shadow++;
    offset = (offset + 1) & WORD_MASK;
  };
  do {
    write(paletteSourceByte(mem, (source + offset) & LONG_MASK));
    write(paletteSourceByte(mem, (source + offset) & LONG_MASK));
  } while (offset !== bytes);
  videoOf(video).setColourBytes(first, colours);
}
