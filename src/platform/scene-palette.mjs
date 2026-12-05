// Encode loaded colour words only at the presentation boundary. Exceptional
// starts and packed-stream overlaps keep byte reads and partial-copy ordering.
import { paletteRange } from '../content/palette-records.mjs';
import { frameControlState } from '../state/frame-control.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';

function exceptionalByte(mem, address) {
  const record = paletteRange(mem, address);
  if (!record) return mem.read8(address);
  const offset = address - record.token,
    colour = record.values[offset >>> 1];
  return offset % 2 ? colour >>> BYTE_BITS : colour & BYTE_MASK;
}
// Copy count colours, or a full word turn of bytes for count zero.
export function copyPalette(mem, video, source, first, count) {
  const bytes = (count * 2) & WORD_MASK,
    state = frameControlState(mem.wram),
    colours = [];
  let shadow = first * 2,
    offset = 0;
  const write = (value) => {
    state.writeSceneColourByte(shadow & WORD_MASK, value);
    colours.push(value);
    shadow++;
    offset = (offset + 1) & WORD_MASK;
  };
  do {
    const address = (source + offset) & LONG_MASK,
      record = paletteRange(mem, address),
      index = record ? (address - record.token) / 2 : -1,
      colour = Number.isInteger(index) ? record?.values[index] : undefined;
    if (colour !== undefined) {
      write(colour & BYTE_MASK);
      write(colour >>> BYTE_BITS);
    } else {
      write(exceptionalByte(mem, (source + offset) & LONG_MASK));
      write(exceptionalByte(mem, (source + offset) & LONG_MASK));
    }
  } while (offset !== bytes);
  videoOf(video).setColourBytes(first, colours);
}
