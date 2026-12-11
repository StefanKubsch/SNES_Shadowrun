// Palette cycles (docs/ROM-FREE.md, step 2). When 81:8CE0 gives palette n a
// slot s, $81:801A looks n up in the table 8B:FD75 (six entries of a byte n
// and a word pointer in bank 8B; X stops at 12) and copies the record into
// the cycle slots (proof/system/main-scene-load.mjs): word 0 | s << 4 to 1CC6
// (first colour; bit 15 runs the cycle backwards), word 2 to 1CCA (DMA
// length in bytes), word 4 to 1CBE (added to 1CC2 each frame, a step when
// bit 7 is reached), word 6 to 1CD2 (steps), record + 8 to 1CCE (colours).
// $81:8076 (src/render/palette-update-8076.mjs) moves the index through 0 to
// steps - 1 and sets 1CDA = colours + 2 index; $81:80C4 sends 1CCA bytes from
// 8B:1CDA by DMA to CGRAM (proof/replay/main-game-nmi.mjs). A record so holds
// 2 (steps - 1) + length bytes of colours. The six records follow the table
// back to back and end at 8B:FE15, where the part graphics begin.
// Native form assets/vm-palette-cycles.json: per entry the palette number and
// its record (first colour, reverse, length, speed, steps, colours as BGR555
// words). A record keeps its size (palette_cycle_layout_changed).
import { VmFault } from '../vm/memory.mjs';
import {
  BYTE_MASK,
  WORD_MASK,
  BYTE_BITS,
  HEX_RADIX,
  BYTE_HEX_DIGITS,
  WORD_HEX_DIGITS,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { COLOUR_MASK } from '../constants/ppu.mjs';

export const CYCLE_TABLE = 0x8bfd75,
  CYCLES = 6,
  CYCLE_END = 0x8bfe15;
// Table entry: palette byte and record pointer word. Record: four words
// (first colour with bit 15 reverse, length, speed, steps), then the colours.
const ENTRY_BYTES = 3,
  HEADER_WORDS = 4,
  HEADER_BYTES = 2 * HEADER_WORDS,
  REVERSE = WORD_SIGN;

// Validated cycle records, looked up by palette as their index from 1; only tools write
// the table bytes through emit(start, bytes) (tools/image-world.mjs). A record's colours
// field is a position in the cycles' colours, counted in bytes from 1 over all records
// in order; the colour range keeps its source token for the presentation layer.
export function paletteCycleRecords({ cycles }, emit = () => {}) {
  if (cycles?.length !== CYCLES) throw new VmFault('palette_cycle_layout_changed', CYCLE_TABLE);
  const addresses = [],
    records = [],
    byPalette = new Map(),
    colours = [],
    bytes = [],
    h = (text, digits) => {
      if (!new RegExp(`^[0-9A-F]{${digits}}$`).test(text ?? ''))
        throw new VmFault('palette_cycle_required', CYCLE_TABLE);
      return parseInt(text, HEX_RADIX);
    };
  const word = (v) => bytes.push(v & BYTE_MASK, v >> BYTE_BITS);
  let record = CYCLE_TABLE + ENTRY_BYTES * CYCLES,
    position = 1;
  for (const [index, c] of cycles.entries()) {
    addresses.push(record);
    const palette = h(c.palette, BYTE_HEX_DIGITS);
    if (!byPalette.has(palette)) byPalette.set(palette, index + 1);
    bytes.push(palette);
    word(record & WORD_MASK);
    record += HEADER_BYTES + 2 * c.colors.length;
  }
  for (const [index, c] of cycles.entries()) {
    const first = h(c.first, WORD_HEX_DIGITS),
      length = h(c.length, WORD_HEX_DIGITS);
    if (
      first & REVERSE ||
      length & 1 ||
      !Number.isInteger(c.steps) ||
      c.steps < 1 ||
      c.steps > WORD_MASK ||
      2 * c.colors.length !== 2 * (c.steps - 1) + length
    )
      throw new VmFault('palette_cycle_required', CYCLE_TABLE);
    const direction = first | (c.reverse ? REVERSE : 0),
      step = h(c.speed, WORD_HEX_DIGITS),
      values = c.colors.map((v) => {
        const w = h(v, WORD_HEX_DIGITS);
        if (w > COLOUR_MASK) throw new VmFault('palette_color_required', CYCLE_TABLE);
        return w;
      }),
      colourStart = addresses[index] + HEADER_BYTES;
    [direction, length, step, c.steps, ...values].forEach(word);
    records.push({ direction, bytes: length, step, count: c.steps, colours: position });
    colours.push({ token: colourStart, end: colourStart + values.length * 2, values, position });
    position += 2 * values.length;
  }
  if (CYCLE_TABLE + bytes.length !== CYCLE_END)
    throw new VmFault('palette_cycle_layout_changed', CYCLE_TABLE + bytes.length);
  emit(CYCLE_TABLE, bytes);
  return { byPalette, records, colours };
}
